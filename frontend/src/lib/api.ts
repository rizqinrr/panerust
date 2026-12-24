export class ApiError extends Error {
  status: number;
  code: string;
  retryAfterSecs?: number;

  constructor(status: number, code: string, message: string, retryAfterSecs?: number) {
    super(message);
    this.status = status;
    this.code = code;
    this.retryAfterSecs = retryAfterSecs;
  }
}

let onUnauthorized: (() => void) | null = null;

export function setUnauthorizedHandler(handler: () => void) {
  onUnauthorized = handler;
}

export async function apiRequest<T>(path: string, init?: RequestInit): Promise<T> {
  const headers = new Headers(init?.headers);
  if (init?.body && typeof init.body === "string" && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }

  const res = await fetch(path, {
    ...init,
    headers,
    credentials: "same-origin",
  });

  if (res.status === 401 && path !== "/api/auth/login" && path !== "/api/auth/me") {
    onUnauthorized?.();
  }

  if (!res.ok) {
    let code = "HTTP_ERROR";
    let message = `Permintaan gagal (${res.status})`;
    try {
      const data = await res.json();
      if (typeof data?.error === "string") message = data.error;
      if (typeof data?.code === "string") code = data.code;
    } catch {
      // Non-JSON response body
    }
    const retryHeader = res.headers.get("Retry-After");
    const retryAfterSecs = retryHeader ? Number.parseInt(retryHeader, 10) : undefined;
    throw new ApiError(res.status, code, message, Number.isFinite(retryAfterSecs) ? retryAfterSecs : undefined);
  }

  if (res.status === 204) {
    return undefined as T;
  }
  return (await res.json()) as T;
}

export interface UploadProgress {
  loaded: number;
  total: number;
  percent: number;
}

export function uploadFileSequential(
  targetDir: string,
  file: File,
  overwrite: boolean,
  onProgress: (progress: UploadProgress) => void,
  signal?: AbortSignal,
): Promise<void> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    const params = new URLSearchParams({ path: targetDir });
    if (overwrite) params.set("overwrite", "true");

    xhr.open("POST", `/api/files/upload?${params.toString()}`);
    xhr.withCredentials = true;

    xhr.upload.onprogress = (evt) => {
      if (evt.lengthComputable) {
        const percent = evt.total > 0 ? Math.round((evt.loaded / evt.total) * 100) : 0;
        onProgress({ loaded: evt.loaded, total: evt.total, percent });
      }
    };

    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) {
        onProgress({ loaded: file.size, total: file.size, percent: 100 });
        resolve();
        return;
      }
      if (xhr.status === 401) {
        onUnauthorized?.();
      }
      let code = "UPLOAD_ERROR";
      let message = `Upload gagal (${xhr.status})`;
      try {
        const parsed = JSON.parse(xhr.responseText);
        if (typeof parsed?.error === "string") message = parsed.error;
        if (typeof parsed?.code === "string") code = parsed.code;
      } catch {
        // Ignore parse error
      }
      reject(new ApiError(xhr.status, code, message));
    };

    xhr.onerror = () => reject(new ApiError(0, "NETWORK_ERROR", "Koneksi terputus saat mengunggah file."));
    xhr.onabort = () => reject(new ApiError(0, "ABORTED", "Upload dibatalkan."));

    if (signal) {
      if (signal.aborted) {
        xhr.abort();
        return;
      }
      signal.addEventListener("abort", () => xhr.abort(), { once: true });
    }

    const form = new FormData();
    form.append("file", file, file.name);
    xhr.send(form);
  });
}
