use std::{
    collections::HashMap,
    net::IpAddr,
    sync::Mutex,
    time::{Duration, Instant},
};

use argon2::{
    Algorithm, Argon2, Params, Version,
    password_hash::{PasswordHasher, PasswordVerifier, phc::PasswordHash},
};
use axum::{
    extract::{FromRef, FromRequestParts},
    http::request::Parts,
};
use axum_extra::extract::cookie::{Cookie, Key, SameSite, SignedCookieJar};
use time::Duration as CookieDuration;

use crate::error::AppError;

pub const SESSION_COOKIE_NAME: &str = "panerust_session";
const RATE_LIMIT_WINDOW: Duration = Duration::from_secs(60);
const RATE_LIMIT_MAX_ATTEMPTS: usize = 5;

/// Derive a deterministic 64-byte cookie signing key from `SESSION_SECRET`.
pub fn derive_cookie_key(secret: &str) -> Key {
    let src = secret.as_bytes();
    let mut key_bytes = [0u8; 64];
    for (i, slot) in key_bytes.iter_mut().enumerate() {
        let a = src[i % src.len()];
        let b = src[(i * 31 + 7) % src.len()];
        *slot = a.wrapping_add(b).rotate_left((i % 7) as u32);
    }
    Key::from(&key_bytes)
}

/// Build Argon2id with Celeron-friendly parameters (19 MiB RAM, 2 iterations, 1 lane).
fn argon2_instance() -> Argon2<'static> {
    let params = Params::new(19_456, 2, 1, None).expect("valid Argon2id params");
    Argon2::new(Algorithm::Argon2id, Version::V0x13, params)
}

/// Ask glibc to return freed Argon2 scratchpad pages to the OS immediately.
#[cfg(all(target_os = "linux", target_env = "gnu"))]
fn trim_allocator_memory() {
    // SAFETY: malloc_trim(0) only releases unused heap pages back to the kernel.
    unsafe {
        libc::malloc_trim(0);
    }
}

#[cfg(not(all(target_os = "linux", target_env = "gnu")))]
fn trim_allocator_memory() {}

/// Hash a plaintext password into a PHC Argon2id string.
pub fn hash_password(plain: &str) -> Result<String, String> {
    let res = argon2_instance()
        .hash_password(plain.as_bytes())
        .map(|h| h.to_string())
        .map_err(|e| format!("Failed to hash password: {e}"));
    trim_allocator_memory();
    res
}

/// Verify a plaintext password against a stored PHC Argon2id hash.
pub fn verify_password(plain: &str, phc_hash: &str) -> bool {
    let Ok(parsed) = PasswordHash::new(phc_hash) else {
        return false;
    };
    let ok = Argon2::default()
        .verify_password(plain.as_bytes(), &parsed)
        .is_ok();
    trim_allocator_memory();
    ok
}

/// Build the HttpOnly, SameSite=Lax session cookie (HTTP LAN compatible).
pub fn build_session_cookie(username: String) -> Cookie<'static> {
    Cookie::build((SESSION_COOKIE_NAME, username))
        .path("/")
        .http_only(true)
        .same_site(SameSite::Lax)
        .max_age(CookieDuration::days(7))
        .build()
}

/// Build an expired cookie to clear the session on logout.
pub fn build_logout_cookie() -> Cookie<'static> {
    Cookie::build((SESSION_COOKIE_NAME, ""))
        .path("/")
        .http_only(true)
        .same_site(SameSite::Lax)
        .max_age(CookieDuration::ZERO)
        .build()
}

/// Simple in-memory sliding-window rate limiter for failed logins (5/min per IP).
pub struct LoginRateLimiter {
    attempts: Mutex<HashMap<IpAddr, Vec<Instant>>>,
}

impl LoginRateLimiter {
    pub fn new() -> Self {
        Self {
            attempts: Mutex::new(HashMap::new()),
        }
    }

    pub fn check(&self, ip: IpAddr) -> Result<(), u64> {
        let mut guard = self.attempts.lock().unwrap_or_else(|e| e.into_inner());
        let now = Instant::now();
        let entry = guard.entry(ip).or_default();
        entry.retain(|&ts| now.duration_since(ts) < RATE_LIMIT_WINDOW);

        if entry.len() >= RATE_LIMIT_MAX_ATTEMPTS {
            let oldest = entry[0];
            let elapsed = now.duration_since(oldest);
            let retry_after = RATE_LIMIT_WINDOW
                .saturating_sub(elapsed)
                .as_secs()
                .max(1);
            return Err(retry_after);
        }
        Ok(())
    }

    pub fn record_failure(&self, ip: IpAddr) {
        let mut guard = self.attempts.lock().unwrap_or_else(|e| e.into_inner());
        let now = Instant::now();
        let entry = guard.entry(ip).or_default();
        entry.retain(|&ts| now.duration_since(ts) < RATE_LIMIT_WINDOW);
        entry.push(now);
    }

    pub fn clear(&self, ip: IpAddr) {
        let mut guard = self.attempts.lock().unwrap_or_else(|e| e.into_inner());
        guard.remove(&ip);
    }
}

/// Trait implemented by AppState so `RequireAuth` can validate sessions cleanly.
pub trait AuthState {
    fn admin_user(&self) -> String;
}

/// Axum extractor that rejects unauthenticated requests with 401 Unauthorized.
#[derive(Debug, Clone)]
pub struct RequireAuth;

impl<S> FromRequestParts<S> for RequireAuth
where
    S: Send + Sync + AuthState,
    Key: FromRef<S>,
{
    type Rejection = AppError;

    async fn from_request_parts(parts: &mut Parts, state: &S) -> Result<Self, Self::Rejection> {
        let jar = SignedCookieJar::<Key>::from_request_parts(parts, state)
            .await
            .map_err(|_| AppError::Unauthorized("Sesi tidak valid".to_string()))?;

        let expected_user = state.admin_user();
        match jar.get(SESSION_COOKIE_NAME) {
            Some(cookie) if cookie.value() == expected_user.as_str() => Ok(RequireAuth),
            _ => Err(AppError::Unauthorized(
                "Silakan login terlebih dahulu".to_string(),
            )),
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::net::Ipv4Addr;

    #[test]
    fn password_hash_and_verify_roundtrip() {
        let hash = hash_password("secret-panel-123").expect("hash should succeed");
        assert!(hash.starts_with("$argon2id$"));
        assert!(verify_password("secret-panel-123", &hash));
        assert!(!verify_password("wrong-password", &hash));
    }

    #[test]
    fn rate_limiter_blocks_after_five_failures() {
        let limiter = LoginRateLimiter::new();
        let ip = IpAddr::V4(Ipv4Addr::new(192, 168, 10, 50));
        for _ in 0..5 {
            assert!(limiter.check(ip).is_ok());
            limiter.record_failure(ip);
        }
        let blocked = limiter.check(ip);
        assert!(blocked.is_err());
        limiter.clear(ip);
        assert!(limiter.check(ip).is_ok());
    }
}
