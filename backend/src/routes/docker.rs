use std::{collections::HashMap, convert::Infallible, time::Duration};

use axum::{
    Json, Router,
    extract::{Path, Query, State},
    http::HeaderMap,
    response::sse::{Event, KeepAlive, Sse},
    routing::{get, post},
};
use futures_util::{Stream, StreamExt};
use serde::Deserialize;

use crate::{
    auth::RequireAuth,
    config::load_apps_config,
    docker::{
        ContainerHistoryPoint, ContainerInfo, ContainerStat, DiscoveredDockerConfig,
        DockerDiskUsage, DockerPruneRequest, DockerPruneResult,
    },
    error::AppError,
    state::AppState,
};

#[derive(Deserialize)]
struct LogsQuery {
    tail: Option<usize>,
}

pub fn router() -> Router<AppState> {
    Router::new()
        .route("/containers", get(list_containers))
        .route("/stats", get(get_stats))
        .route("/disk", get(get_disk_usage))
        .route("/prune", post(prune_disk))
        .route("/discover", get(discover_services))
        .route("/containers/{id}/{action}", post(container_action))
        .route("/containers/{id}/logs", get(container_logs))
        .route("/containers/{id}/history", get(container_history))
}

fn extract_request_host(headers: &HeaderMap) -> Option<String> {
    let raw = headers
        .get("x-forwarded-host")
        .or_else(|| headers.get("host"))
        .and_then(|v| v.to_str().ok())?
        .split(',')
        .next()?
        .trim();
    if raw.is_empty() {
        return None;
    }
    let host = if let Some(rest) = raw.strip_prefix('[') {
        rest.split(']').next().unwrap_or(raw)
    } else {
        raw.split(':').next().unwrap_or(raw)
    }
    .trim();
    if host.is_empty() {
        None
    } else {
        Some(host.to_string())
    }
}

async fn discover_services(
    _auth: RequireAuth,
    State(state): State<AppState>,
    headers: HeaderMap,
) -> Result<Json<DiscoveredDockerConfig>, AppError> {
    let host = state
        .settings
        .public_host()
        .or_else(|| extract_request_host(&headers))
        .unwrap_or_else(|| state.system.snapshot().lan_ip);
    let discovered = state.docker.discover_services(&host).await?;
    Ok(Json(discovered))
}

async fn list_containers(
    _auth: RequireAuth,
    State(state): State<AppState>,
) -> Result<Json<Vec<ContainerInfo>>, AppError> {
    let apps = load_apps_config(&state.config.apps_config_path);
    let containers = state
        .docker
        .list_containers(&apps.protected_containers)
        .await?;
    Ok(Json(containers))
}

async fn get_stats(
    _auth: RequireAuth,
    State(state): State<AppState>,
) -> Result<Json<HashMap<String, ContainerStat>>, AppError> {
    let stats = state.docker.get_stats_cached().await?;
    Ok(Json(stats))
}

async fn get_disk_usage(
    _auth: RequireAuth,
    State(state): State<AppState>,
) -> Result<Json<DockerDiskUsage>, AppError> {
    let usage = state.docker.disk_usage().await?;
    Ok(Json(usage))
}

async fn prune_disk(
    _auth: RequireAuth,
    State(state): State<AppState>,
    Json(payload): Json<DockerPruneRequest>,
) -> Result<Json<DockerPruneResult>, AppError> {
    let apps = load_apps_config(&state.config.apps_config_path);
    let result = state
        .docker
        .prune_disk(&payload, &apps.protected_containers)
        .await?;
    Ok(Json(result))
}

async fn container_history(
    _auth: RequireAuth,
    State(state): State<AppState>,
    Path(id): Path<String>,
) -> Json<Vec<ContainerHistoryPoint>> {
    Json(state.docker.get_container_history(&id).await)
}

async fn container_action(
    _auth: RequireAuth,
    State(state): State<AppState>,
    Path((id, action)): Path<(String, String)>,
) -> Result<Json<serde_json::Value>, AppError> {
    state.docker.perform_action(&id, &action).await?;
    Ok(Json(serde_json::json!({ "ok": true, "id": id, "action": action })))
}

async fn container_logs(
    _auth: RequireAuth,
    State(state): State<AppState>,
    Path(id): Path<String>,
    Query(query): Query<LogsQuery>,
) -> Result<Sse<impl Stream<Item = Result<Event, Infallible>>>, AppError> {
    let tail = query.tail.unwrap_or(200);
    let (permit, raw_stream) = state.docker.stream_logs(&id, tail)?;

    // Move `permit` into the stream closure so disconnecting drops the permit automatically.
    let sse_stream = futures_util::stream::unfold((raw_stream, permit), |(mut st, permit)| async move {
        let item = st.next().await?;
        let event = match item {
            Ok(line) => Event::default().data(line),
            Err(err) => Event::default().event("error").data(err.to_string()),
        };
        Some((Ok(event), (st, permit)))
    });

    Ok(Sse::new(sse_stream).keep_alive(
        KeepAlive::new()
            .interval(Duration::from_secs(15))
            .text("keep-alive"),
    ))
}

#[cfg(test)]
mod tests {
    use super::*;
    use axum::http::HeaderValue;

    #[test]
    fn extract_request_host_prefers_forwarded_and_strips_ports() {
        let mut headers = HeaderMap::new();
        headers.insert("host", HeaderValue::from_static("10.11.36.28:1111"));
        assert_eq!(extract_request_host(&headers).as_deref(), Some("10.11.36.28"));

        headers.insert(
            "x-forwarded-host",
            HeaderValue::from_static("panel.example.com:443, 10.0.0.1"),
        );
        assert_eq!(
            extract_request_host(&headers).as_deref(),
            Some("panel.example.com")
        );

        let mut ipv6_headers = HeaderMap::new();
        ipv6_headers.insert("host", HeaderValue::from_static("[2001:db8::1]:1111"));
        assert_eq!(
            extract_request_host(&ipv6_headers).as_deref(),
            Some("2001:db8::1")
        );
    }
}
