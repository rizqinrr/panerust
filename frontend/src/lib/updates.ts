export interface UpdateReleaseInfo {
  latestVersion: string;
  url: string;
  publishedAt: string | null;
  hasUpdate: boolean;
}

interface CachedRelease {
  checkedAt: number;
  latestVersion: string;
  url: string;
  publishedAt: string | null;
}

const CACHE_KEY = "panerust_update_cache_v1";
const DISMISS_KEY = "panerust_dismissed_update_v1";
const CACHE_TTL_MS = 12 * 60 * 60 * 1000; // 12 hours

function parseSemver(raw: string): [number, number, number] {
  const cleaned = raw.trim().replace(/^v/i, "").split("-")[0];
  const parts = cleaned.split(".").map((n) => Number.parseInt(n, 10) || 0);
  return [parts[0] ?? 0, parts[1] ?? 0, parts[2] ?? 0];
}

export function isNewerVersion(latest: string, current: string): boolean {
  const [lMaj, lMin, lPat] = parseSemver(latest);
  const [cMaj, cMin, cPat] = parseSemver(current);
  if (lMaj !== cMaj) return lMaj > cMaj;
  if (lMin !== cMin) return lMin > cMin;
  return lPat > cPat;
}

export function isUpdateDismissed(version: string): boolean {
  try {
    return localStorage.getItem(DISMISS_KEY) === version;
  } catch {
    return false;
  }
}

export function dismissUpdateVersion(version: string): void {
  try {
    localStorage.setItem(DISMISS_KEY, version);
  } catch {
    // Ignore storage quota errors
  }
}

export async function checkGithubUpdate(
  repo: string,
  currentVersion: string,
  forceRefresh = false,
): Promise<UpdateReleaseInfo | null> {
  if (!forceRefresh) {
    try {
      const raw = localStorage.getItem(CACHE_KEY);
      if (raw) {
        const cached = JSON.parse(raw) as CachedRelease;
        if (Date.now() - cached.checkedAt < CACHE_TTL_MS && cached.latestVersion) {
          return {
            latestVersion: cached.latestVersion,
            url: cached.url,
            publishedAt: cached.publishedAt,
            hasUpdate: isNewerVersion(cached.latestVersion, currentVersion),
          };
        }
      }
    } catch {
      // Ignore corrupt cache
    }
  }

  try {
    const res = await fetch(`https://api.github.com/repos/${repo}/releases/latest`, {
      headers: { Accept: "application/vnd.github+json" },
    });
    if (!res.ok) return null;
    const data = await res.json();
    const tag = typeof data?.tag_name === "string" ? data.tag_name : "";
    if (!tag) return null;

    const latestVersion = tag.replace(/^v/i, "");
    const url =
      typeof data?.html_url === "string"
        ? data.html_url
        : `https://github.com/${repo}/releases/latest`;
    const publishedAt = typeof data?.published_at === "string" ? data.published_at : null;

    try {
      const payload: CachedRelease = {
        checkedAt: Date.now(),
        latestVersion,
        url,
        publishedAt,
      };
      localStorage.setItem(CACHE_KEY, JSON.stringify(payload));
    } catch {
      // Ignore storage error
    }

    return {
      latestVersion,
      url,
      publishedAt,
      hasUpdate: isNewerVersion(latestVersion, currentVersion),
    };
  } catch {
    // Silent fail on offline LAN
    return null;
  }
}
