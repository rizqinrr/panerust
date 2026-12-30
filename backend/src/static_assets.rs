use axum::{
    body::Body,
    http::{HeaderValue, StatusCode, Uri, header},
    response::{IntoResponse, Response},
};
use rust_embed::Embed;

#[derive(Embed)]
#[folder = "../frontend/dist"]
struct FrontendAssets;

/// Serve embedded frontend SPA with immutable caching on hashed assets and local fonts.
pub async fn serve_spa(uri: Uri) -> Response {
    let raw_path = uri.path().trim_start_matches('/');
    if raw_path.starts_with("api/") || raw_path == "api" {
        return StatusCode::NOT_FOUND.into_response();
    }

    let lookup = if raw_path.is_empty() {
        "index.html"
    } else {
        raw_path
    };

    if let Some(file) = FrontendAssets::get(lookup) {
        let is_immutable = lookup.starts_with("assets/") || lookup.starts_with("fonts/");
        return build_asset_response(lookup, file.data.into_owned(), is_immutable);
    }

    // SPA fallback to index.html for client-side routes
    match FrontendAssets::get("index.html") {
        Some(index) => build_asset_response("index.html", index.data.into_owned(), false),
        None => (
            StatusCode::SERVICE_UNAVAILABLE,
            "Frontend dist/ belum dibangun. Jalankan `npm run build` di folder frontend/.",
        )
            .into_response(),
    }
}

fn build_asset_response(path: &str, bytes: Vec<u8>, immutable: bool) -> Response {
    let mime = mime_guess::from_path(path).first_or_octet_stream();
    let cache = if immutable {
        "public, max-age=31536000, immutable"
    } else {
        "no-cache"
    };

    let mut resp = Response::new(Body::from(bytes));
    if let Ok(ct) = HeaderValue::from_str(mime.as_ref()) {
        resp.headers_mut().insert(header::CONTENT_TYPE, ct);
    }
    resp.headers_mut()
        .insert(header::CACHE_CONTROL, HeaderValue::from_static(cache));
    resp
}
