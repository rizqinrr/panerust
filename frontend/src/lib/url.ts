export function isPrivateHost(host: string): boolean {
  const h = host.trim().toLowerCase();
  if (!h) return false;
  if (h === "localhost" || h === "127.0.0.1" || h === "::1" || h === "[::1]") return true;
  if (h.startsWith("10.") || h.startsWith("192.168.")) return true;
  const m = /^172\.(\d+)\./.exec(h);
  if (m) {
    const second = Number(m[1]);
    if (second >= 16 && second <= 31) return true;
  }
  return false;
}

export function resolveReachableUrl(
  rawUrl: string,
  pageHost: string = typeof window !== "undefined" ? window.location.hostname : "",
): string {
  try {
    const parsed = new URL(rawUrl);
    if (pageHost && !isPrivateHost(pageHost) && isPrivateHost(parsed.hostname)) {
      parsed.hostname = pageHost;
      return parsed.toString().replace(/\/$/, "");
    }
  } catch {
    // Keep original URL if not a standard absolute URL
  }
  return rawUrl;
}
