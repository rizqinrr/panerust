use std::time::Duration;

use axum::{
    body::Body,
    http::{HeaderName, HeaderValue, Request, Response, StatusCode, Uri, header},
};
use hyper::client::conn::http1;
use hyper_util::rt::TokioIo;
use tokio::net::{TcpStream, UnixStream};

use crate::error::AppError;

use super::manifest::PluginTransport;

const CONNECT_TIMEOUT: Duration = Duration::from_secs(10);
const RESPONSE_HEADER_TIMEOUT: Duration = Duration::from_secs(120);

/// Forward an HTTP/1.1 request to a local plugin (Unix socket or 127.0.0.1 only)
/// with streaming request & response bodies (no full-body RAM buffering).
/// When `admin_user` is `Some(user)`, strips `Cookie`/`Set-Cookie` and injects `X-PaneRust-User`.
/// When `admin_user` is `None` (opt-in public route), strips only `panerust_session` cookie
/// so public share cookies (`share_auth_*`) still work safely.
pub async fn forward_to_plugin(
    transport: &PluginTransport,
    upstream_path_and_query: &str,
    req: Request<Body>,
    admin_user: Option<&str>,
    client_ip: Option<&str>,
) -> Result<Response<Body>, AppError> {
    let (parts, body) = req.into_parts();
    let is_public = admin_user.is_none();

    let uri: Uri = upstream_path_and_query
        .parse()
        .map_err(|_| AppError::BadRequest("Invalid plugin upstream path.".to_string()))?;

    let mut builder = Request::builder().method(parts.method).uri(uri);
    for (name, value) in &parts.headers {
        if name == header::HOST
            || name == header::CONNECTION
            || name == header::TRANSFER_ENCODING
        {
            continue;
        }
        if name == header::COOKIE {
            if !is_public {
                continue;
            }
            // On public routes, forward cookies EXCEPT PaneRust's admin session cookie.
            if let Ok(raw_cookie) = value.to_str() {
                let filtered: Vec<&str> = raw_cookie
                    .split(';')
                    .map(str::trim)
                    .filter(|kv| !kv.starts_with("panerust_session="))
                    .collect();
                if !filtered.is_empty() {
                    builder = builder.header(header::COOKIE, filtered.join("; "));
                }
            }
            continue;
        }
        builder = builder.header(name, value);
    }

    builder = builder.header(header::HOST, "localhost");
    if let Some(ip) = client_ip {
        if let Ok(ip_val) = HeaderValue::from_str(ip) {
            builder = builder.header(HeaderName::from_static("x-panerust-client-ip"), ip_val);
        }
    }
    if let Some(user) = admin_user {
        if let Ok(user_val) = HeaderValue::from_str(user) {
            builder = builder.header(HeaderName::from_static("x-panerust-user"), user_val);
        }
    }

    let upstream_req = builder
        .body(body)
        .map_err(|e| AppError::Internal(format!("Failed to build plugin request: {e}")))?;

    let upstream_resp = match transport {
        PluginTransport::Unix { socket } => {
            let stream = tokio::time::timeout(CONNECT_TIMEOUT, UnixStream::connect(socket))
                .await
                .map_err(|_| AppError::ServiceUnavailable("Timeout connecting to plugin socket.".to_string()))?
                .map_err(|e| {
                    AppError::ServiceUnavailable(format!(
                        "Plugin unreachable at unix://{socket}: {e}"
                    ))
                })?;
            send_http1(TokioIo::new(stream), upstream_req).await?
        }
        PluginTransport::Tcp { port } => {
            if *port == 0 {
                return Err(AppError::BadRequest("Invalid plugin TCP port.".to_string()));
            }
            let addr = format!("127.0.0.1:{port}");
            let stream = tokio::time::timeout(CONNECT_TIMEOUT, TcpStream::connect(&addr))
                .await
                .map_err(|_| AppError::ServiceUnavailable("Timeout connecting to plugin port.".to_string()))?
                .map_err(|e| {
                    AppError::ServiceUnavailable(format!(
                        "Plugin unreachable at {addr}: {e}"
                    ))
                })?;
            send_http1(TokioIo::new(stream), upstream_req).await?
        }
        PluginTransport::None => {
            return Err(AppError::BadRequest(
                "This plugin is UI-only and does not provide a backend proxy.".to_string(),
            ));
        }
    };

    let (resp_parts, resp_body) = upstream_resp.into_parts();
    let mut out = Response::builder().status(resp_parts.status);
    for (name, value) in &resp_parts.headers {
        if name == header::TRANSFER_ENCODING || name == header::CONNECTION {
            continue;
        }
        if name == header::SET_COOKIE && !is_public {
            continue;
        }
        out = out.header(name, value);
    }

    out.body(Body::new(resp_body))
        .map_err(|_| AppError::Internal("Failed to assemble plugin response.".to_string()))
}

async fn send_http1<T>(
    io: TokioIo<T>,
    req: Request<Body>,
) -> Result<Response<hyper::body::Incoming>, AppError>
where
    T: tokio::io::AsyncRead + tokio::io::AsyncWrite + Unpin + Send + 'static,
{
    let (mut sender, conn) = http1::handshake(io)
        .await
        .map_err(|e| AppError::ServiceUnavailable(format!("Plugin HTTP handshake failed: {e}")))?;

    tokio::spawn(async move {
        if let Err(err) = conn.await {
            tracing::debug!(%err, "Plugin HTTP connection closed");
        }
    });

    tokio::time::timeout(RESPONSE_HEADER_TIMEOUT, sender.send_request(req))
        .await
        .map_err(|_| {
            AppError::ServiceUnavailable(format!(
                "Plugin response timed out ({}).",
                StatusCode::GATEWAY_TIMEOUT
            ))
        })?
        .map_err(|e| AppError::ServiceUnavailable(format!("Plugin request failed: {e}")))
}
