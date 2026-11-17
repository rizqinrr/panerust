use std::time::Duration;

use axum::{
    body::Body,
    http::{HeaderName, HeaderValue, Request, Response, StatusCode, Uri, header},
};
use http_body_util::BodyExt;
use hyper::client::conn::http1;
use hyper_util::rt::TokioIo;
use tokio::net::{TcpStream, UnixStream};

use crate::error::AppError;

use super::manifest::PluginTransport;

const PROXY_TIMEOUT: Duration = Duration::from_secs(15);
const MAX_PROXY_BODY: usize = 16 * 1024 * 1024; // 16 MiB

/// Forward an authenticated HTTP/1.1 request to a local plugin (Unix socket or 127.0.0.1 only).
/// Strips `Cookie` so plugins never see admin session secrets, and injects `X-PaneRust-User`.
pub async fn forward_to_plugin(
    transport: &PluginTransport,
    upstream_path_and_query: &str,
    req: Request<Body>,
    admin_user: &str,
) -> Result<Response<Body>, AppError> {
    let (parts, body) = req.into_parts();
    let collected = http_body_util::Limited::new(body, MAX_PROXY_BODY)
        .collect()
        .await
        .map_err(|_| AppError::BadRequest("Body request ke plugin terlalu besar (>16 MiB).".to_string()))?;
    let bytes = collected.to_bytes();

    let uri: Uri = upstream_path_and_query
        .parse()
        .map_err(|_| AppError::BadRequest("Path upstream plugin tidak valid.".to_string()))?;

    let mut builder = Request::builder().method(parts.method).uri(uri);
    for (name, value) in &parts.headers {
        // Strip sensitive session cookies and hop-by-hop headers.
        if name == header::COOKIE
            || name == header::HOST
            || name == header::CONNECTION
            || name == header::TRANSFER_ENCODING
            || name == header::CONTENT_LENGTH
        {
            continue;
        }
        builder = builder.header(name, value);
    }

    builder = builder.header(header::HOST, "localhost");
    if !bytes.is_empty() {
        builder = builder.header(header::CONTENT_LENGTH, bytes.len().to_string());
    }
    if let Ok(user_val) = HeaderValue::from_str(admin_user) {
        builder = builder.header(HeaderName::from_static("x-panerust-user"), user_val);
    }

    let upstream_req = builder
        .body(http_body_util::Full::new(bytes))
        .map_err(|e| AppError::Internal(format!("Gagal membangun request plugin: {e}")))?;

    let upstream_resp = match transport {
        PluginTransport::Unix { socket } => {
            let stream = tokio::time::timeout(PROXY_TIMEOUT, UnixStream::connect(socket))
                .await
                .map_err(|_| AppError::ServiceUnavailable("Timeout menghubungi socket plugin.".to_string()))?
                .map_err(|e| {
                    AppError::ServiceUnavailable(format!(
                        "Plugin tidak dapat dihubungi di unix://{socket}: {e}"
                    ))
                })?;
            send_http1(TokioIo::new(stream), upstream_req).await?
        }
        PluginTransport::Tcp { port } => {
            if *port == 0 {
                return Err(AppError::BadRequest("Port TCP plugin tidak valid.".to_string()));
            }
            let addr = format!("127.0.0.1:{port}");
            let stream = tokio::time::timeout(PROXY_TIMEOUT, TcpStream::connect(&addr))
                .await
                .map_err(|_| AppError::ServiceUnavailable("Timeout menghubungi port plugin.".to_string()))?
                .map_err(|e| {
                    AppError::ServiceUnavailable(format!(
                        "Plugin tidak dapat dihubungi di {addr}: {e}"
                    ))
                })?;
            send_http1(TokioIo::new(stream), upstream_req).await?
        }
        PluginTransport::None => {
            return Err(AppError::BadRequest(
                "Plugin ini bertipe UI-only dan tidak menyediakan backend proxy.".to_string(),
            ));
        }
    };

    let (resp_parts, resp_body) = upstream_resp.into_parts();
    let resp_bytes = resp_body
        .collect()
        .await
        .map_err(|e| AppError::ServiceUnavailable(format!("Gagal membaca respons plugin: {e}")))?
        .to_bytes();

    let mut out = Response::builder().status(resp_parts.status);
    for (name, value) in &resp_parts.headers {
        if name == header::SET_COOKIE
            || name == header::TRANSFER_ENCODING
            || name == header::CONNECTION
        {
            continue;
        }
        out = out.header(name, value);
    }

    out.body(Body::from(resp_bytes))
        .map_err(|_| AppError::Internal("Gagal merangkai respons plugin.".to_string()))
}

async fn send_http1<T>(
    io: TokioIo<T>,
    req: Request<http_body_util::Full<axum::body::Bytes>>,
) -> Result<Response<hyper::body::Incoming>, AppError>
where
    T: tokio::io::AsyncRead + tokio::io::AsyncWrite + Unpin + Send + 'static,
{
    let (mut sender, conn) = http1::handshake(io)
        .await
        .map_err(|e| AppError::ServiceUnavailable(format!("Handshake HTTP plugin gagal: {e}")))?;

    tokio::spawn(async move {
        if let Err(err) = conn.await {
            tracing::debug!(%err, "Plugin HTTP connection closed");
        }
    });

    tokio::time::timeout(PROXY_TIMEOUT, sender.send_request(req))
        .await
        .map_err(|_| {
            AppError::ServiceUnavailable(format!(
                "Respons plugin melebihi batas waktu ({}).",
                StatusCode::GATEWAY_TIMEOUT
            ))
        })?
        .map_err(|e| AppError::ServiceUnavailable(format!("Permintaan ke plugin gagal: {e}")))
}
