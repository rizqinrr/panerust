import { useCallback, useEffect, useRef, useState } from "react";
import {
  ChevronRight,
  Download,
  File,
  Folder,
  FolderPlus,
  Home,
  Pencil,
  RefreshCw,
  Share2,
  Trash2,
  Upload,
} from "lucide-react";
import type { BrowseResponse, FileEntry, RootEntry } from "../types";
import { API_BASE, api, formatBytes, formatDate } from "../api";
import { Modal, StatusBadge } from "../components/UiPrimitives";

interface FilesTabProps {
  roots: RootEntry[];
  activeRootId: string;
  onChangeRoot: (id: string) => void;
  onShareTarget: (entry: { relPath: string; name: string; isDir: boolean }) => void;
  onConfirmAction: (opts: {
    title: string;
    message: string;
    onConfirm: () => Promise<void>;
  }) => void;
  onNotify: (msg: string, isError?: boolean) => void;
}

export function FilesTab({
  roots,
  activeRootId,
  onChangeRoot,
  onShareTarget,
  onConfirmAction,
  onNotify,
}: FilesTabProps) {
  const [data, setData] = useState<BrowseResponse | null>(null);
  const [currentPath, setCurrentPath] = useState("");
  const [loading, setLoading] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [dragOver, setDragOver] = useState(false);

  const [mkdirOpen, setMkdirOpen] = useState(false);
  const [mkdirName, setMkdirName] = useState("");
  const [renameTarget, setRenameTarget] = useState<FileEntry | null>(null);
  const [renameVal, setRenameVal] = useState("");

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const fetchDir = useCallback(
    async (relPath: string) => {
      if (!activeRootId) return;
      setLoading(true);
      try {
        const res = await api<BrowseResponse>(
          `/files?root=${encodeURIComponent(activeRootId)}&path=${encodeURIComponent(relPath)}`,
        );
        setData(res);
        setCurrentPath(res.path);
      } catch (err) {
        onNotify((err as Error).message || "Failed to load directory.", true);
      } finally {
        setLoading(false);
      }
    },
    [activeRootId, onNotify],
  );

  useEffect(() => {
    void fetchDir("");
  }, [fetchDir]);

  async function handleUpload(files: FileList | null) {
    if (!files || files.length === 0 || !activeRootId) return;
    setUploading(true);
    try {
      const form = new FormData();
      for (const f of Array.from(files)) {
        form.append("file", f, f.name);
      }
      const res = await fetch(
        `${API_BASE}/files/upload?root=${encodeURIComponent(activeRootId)}&path=${encodeURIComponent(currentPath)}`,
        { method: "POST", body: form, credentials: "same-origin" },
      );
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error((json as { error?: string }).error || `Upload failed (${res.status})`);
      }
      onNotify(`Uploaded ${files.length} file(s).`);
      await fetchDir(currentPath);
    } catch (err) {
      onNotify((err as Error).message || "Upload failed.", true);
    } finally {
      setUploading(false);
    }
  }

  async function handleMkdir(e: React.FormEvent) {
    e.preventDefault();
    if (!mkdirName.trim()) return;
    try {
      await api("/files/mkdir", {
        method: "POST",
        body: JSON.stringify({
          root: activeRootId,
          path: currentPath,
          name: mkdirName.trim(),
        }),
      });
      setMkdirOpen(false);
      setMkdirName("");
      onNotify("Folder created.");
      await fetchDir(currentPath);
    } catch (err) {
      onNotify((err as Error).message || "Failed to create folder.", true);
    }
  }

  async function handleRename(e: React.FormEvent) {
    e.preventDefault();
    if (!renameTarget || !renameVal.trim()) return;
    try {
      await api("/files/move", {
        method: "PATCH",
        body: JSON.stringify({
          root: activeRootId,
          from: renameTarget.path,
          to_name: renameVal.trim(),
        }),
      });
      setRenameTarget(null);
      onNotify("Renamed successfully.");
      await fetchDir(currentPath);
    } catch (err) {
      onNotify((err as Error).message || "Failed to rename.", true);
    }
  }

  const breadcrumbs = currentPath
    .split("/")
    .filter(Boolean)
    .map((label, idx, arr) => ({
      label,
      path: arr.slice(0, idx + 1).join("/"),
    }));

  const readOnly = data?.read_only ?? false;

  return (
    <div className="space-y-3">
      {/* Toolbar */}
      <section className="bg-[var(--bg-surface)] border border-[var(--border-subtle)] rounded-[4px] p-3.5 flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="Select storage root"
            value={activeRootId}
            onChange={(e) => onChangeRoot(e.target.value)}
            className="h-8 px-2.5 rounded-[2px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-xs font-medium text-[var(--ink-primary)]"
          >
            {roots.map((r) => (
              <option key={r.id} value={r.id}>
                {r.label} ({r.host_path})
              </option>
            ))}
          </select>
          {readOnly && <StatusBadge tone="amber" label="Read-Only" />}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <input
            ref={fileInputRef}
            type="file"
            multiple
            className="hidden"
            onChange={(e) => {
              void handleUpload(e.target.files);
              e.target.value = "";
            }}
          />
          {!readOnly && (
            <>
              <button
                type="button"
                disabled={uploading}
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 h-8 px-3 rounded-[2px] border border-[var(--accent-sage-ink)] bg-[var(--accent-sage)] text-white text-xs font-semibold hover:bg-[#2F5039] cursor-pointer disabled:opacity-50"
              >
                <Upload size={13} />
                <span>{uploading ? "Uploading..." : "Upload"}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setMkdirName("");
                  setMkdirOpen(true);
                }}
                className="inline-flex items-center gap-1.5 h-8 px-3 rounded-[2px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--ink-primary)] text-xs font-semibold hover:bg-[var(--bg-subtle)] cursor-pointer"
              >
                <FolderPlus size={13} />
                <span>New Folder</span>
              </button>
            </>
          )}
          <button
            type="button"
            onClick={() =>
              onShareTarget({
                relPath: currentPath,
                name: currentPath ? currentPath.split("/").pop() || activeRootId : activeRootId,
                isDir: true,
              })
            }
            className="inline-flex items-center gap-1.5 h-8 px-3 rounded-[2px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--accent-sage-ink)] text-xs font-semibold hover:bg-[var(--accent-sage-soft)] cursor-pointer"
          >
            <Share2 size={13} />
            <span>Share This Folder</span>
          </button>
          <button
            type="button"
            onClick={() => void fetchDir(currentPath)}
            title="Refresh"
            aria-label="Refresh folder"
            className="inline-flex items-center justify-center w-8 h-8 rounded-[2px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] cursor-pointer"
          >
            <RefreshCw size={13} className={loading ? "animate-spin" : ""} />
          </button>
        </div>
      </section>

      {/* Breadcrumbs + Dropzone Table */}
      <section
        onDragOver={(e) => {
          if (readOnly) return;
          e.preventDefault();
          setDragOver(true);
        }}
        onDragLeave={() => setDragOver(false)}
        onDrop={(e) => {
          if (readOnly) return;
          e.preventDefault();
          setDragOver(false);
          void handleUpload(e.dataTransfer.files);
        }}
        className={`bg-[var(--bg-surface)] border rounded-[4px] overflow-hidden transition-colors ${
          dragOver ? "border-[var(--accent-sage)] bg-[var(--accent-sage-soft)]/30" : "border-[var(--border-subtle)]"
        }`}
      >
        <div className="px-3.5 py-2 border-b border-[var(--border-subtle)] bg-[var(--bg-canvas)]/60 flex items-center flex-wrap gap-1 text-xs font-mono-num">
          <button
            type="button"
            onClick={() => void fetchDir("")}
            className="inline-flex items-center gap-1 px-2 py-1 rounded-[2px] text-[var(--accent-sage-ink)] hover:bg-[var(--accent-sage-soft)] cursor-pointer bg-transparent border-0"
          >
            <Home size={13} />
            <span>root</span>
          </button>
          {breadcrumbs.map((b) => (
            <span key={b.path} className="inline-flex items-center gap-1">
              <ChevronRight size={13} className="text-[var(--ink-secondary)]" />
              <button
                type="button"
                onClick={() => void fetchDir(b.path)}
                className="px-2 py-1 rounded-[2px] text-[var(--ink-primary)] hover:bg-[var(--bg-subtle)] cursor-pointer bg-transparent border-0"
              >
                {b.label}
              </button>
            </span>
          ))}
        </div>

        {loading && !data ? (
          <div className="p-6 text-center text-xs text-[var(--ink-secondary)]">Loading files...</div>
        ) : !data || data.entries.length === 0 ? (
          <div className="p-8 text-center text-xs text-[var(--ink-secondary)]">
            {readOnly
              ? "This folder is empty."
              : "This folder is empty. Drag and drop files here or click Upload."}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-[var(--bg-subtle)]/70 text-[var(--ink-secondary)] border-b border-[var(--border-subtle)]">
                  <th className="py-2 px-3.5 font-semibold">Name</th>
                  <th className="py-2 px-3 font-semibold w-28">Size</th>
                  <th className="py-2 px-3 font-semibold w-36 hidden sm:table-cell">Modified</th>
                  <th className="py-2 px-3.5 font-semibold text-right w-40">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-subtle)]">
                {data.entries.map((entry) => (
                  <tr key={entry.path} className="hover:bg-[var(--bg-canvas)] transition-colors">
                    <td className="py-2 px-3.5">
                      {entry.is_dir ? (
                        <button
                          type="button"
                          onClick={() => void fetchDir(entry.path)}
                          className="inline-flex items-center gap-2 font-medium text-[var(--ink-primary)] hover:text-[var(--accent-sage-ink)] cursor-pointer bg-transparent border-0 p-0 text-left"
                        >
                          <Folder size={15} className="text-[var(--accent-sage)] shrink-0" />
                          <span className="truncate max-w-[320px]">{entry.name}</span>
                        </button>
                      ) : (
                        <span className="inline-flex items-center gap-2 text-[var(--ink-primary)]">
                          <File size={14} className="text-[var(--ink-secondary)] shrink-0" />
                          <span className="font-mono-num truncate max-w-[320px]">{entry.name}</span>
                        </span>
                      )}
                    </td>
                    <td className="py-2 px-3 font-mono-num text-[var(--ink-secondary)]">
                      {entry.is_dir ? "-" : formatBytes(entry.size_bytes)}
                    </td>
                    <td className="py-2 px-3 font-mono-num text-[var(--ink-secondary)] hidden sm:table-cell">
                      {formatDate(entry.modified_epoch)}
                    </td>
                    <td className="py-2 px-3.5">
                      <div className="flex items-center justify-end gap-1">
                        {!entry.is_dir && (
                          <a
                            href={`${API_BASE}/files/download?root=${encodeURIComponent(activeRootId)}&path=${encodeURIComponent(entry.path)}`}
                            download={entry.name}
                            title="Download"
                            aria-label={`Download ${entry.name}`}
                            className="w-7 h-7 rounded-[2px] inline-flex items-center justify-center text-[var(--ink-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--accent-sage-ink)]"
                          >
                            <Download size={13} />
                          </a>
                        )}
                        <button
                          type="button"
                          onClick={() =>
                            onShareTarget({
                              relPath: entry.path,
                              name: entry.name,
                              isDir: entry.is_dir,
                            })
                          }
                          title="Create share link"
                          aria-label={`Share ${entry.name}`}
                          className="w-7 h-7 rounded-[2px] inline-flex items-center justify-center text-[var(--ink-secondary)] hover:bg-[var(--accent-sage-soft)] hover:text-[var(--accent-sage-ink)] cursor-pointer bg-transparent border-0"
                        >
                          <Share2 size={13} />
                        </button>
                        {!readOnly && (
                          <>
                            <button
                              type="button"
                              onClick={() => {
                                setRenameTarget(entry);
                                setRenameVal(entry.name);
                              }}
                              title="Rename"
                              aria-label={`Rename ${entry.name}`}
                              className="w-7 h-7 rounded-[2px] inline-flex items-center justify-center text-[var(--ink-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--ink-primary)] cursor-pointer bg-transparent border-0"
                            >
                              <Pencil size={13} />
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                onConfirmAction({
                                  title: `Delete ${entry.is_dir ? "Folder" : "File"}`,
                                  message: `Permanently delete "${entry.name}"?`,
                                  onConfirm: async () => {
                                    await api(
                                      `/files?root=${encodeURIComponent(activeRootId)}&path=${encodeURIComponent(entry.path)}`,
                                      { method: "DELETE" },
                                    );
                                    onNotify(`"${entry.name}" deleted.`);
                                    await fetchDir(currentPath);
                                  },
                                })
                              }
                              title="Delete"
                              aria-label={`Delete ${entry.name}`}
                              className="w-7 h-7 rounded-[2px] inline-flex items-center justify-center text-[var(--ink-secondary)] hover:bg-[var(--accent-rust-soft)] hover:text-[var(--accent-rust)] cursor-pointer bg-transparent border-0"
                            >
                              <Trash2 size={13} />
                            </button>
                          </>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <Modal open={mkdirOpen} title="New Folder" onClose={() => setMkdirOpen(false)} maxWidth="max-w-sm">
        <form onSubmit={handleMkdir} className="space-y-3">
          <input
            required
            autoFocus
            value={mkdirName}
            onChange={(e) => setMkdirName(e.target.value)}
            placeholder="Folder name"
            className="h-9 w-full px-2.5 rounded-[2px] border border-[var(--border-subtle)] text-xs"
          />
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setMkdirOpen(false)}
              className="h-8 px-3 rounded-[2px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-xs font-semibold cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="h-8 px-3.5 rounded-[2px] border border-[var(--accent-sage-ink)] bg-[var(--accent-sage)] text-white text-xs font-semibold cursor-pointer"
            >
              Create
            </button>
          </div>
        </form>
      </Modal>

      <Modal
        open={renameTarget !== null}
        title="Rename"
        onClose={() => setRenameTarget(null)}
        maxWidth="max-w-sm"
      >
        <form onSubmit={handleRename} className="space-y-3">
          <input
            required
            autoFocus
            value={renameVal}
            onChange={(e) => setRenameVal(e.target.value)}
            className="h-9 w-full px-2.5 rounded-[2px] border border-[var(--border-subtle)] text-xs"
          />
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setRenameTarget(null)}
              className="h-8 px-3 rounded-[2px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-xs font-semibold cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="h-8 px-3.5 rounded-[2px] border border-[var(--accent-sage-ink)] bg-[var(--accent-sage)] text-white text-xs font-semibold cursor-pointer"
            >
              Save
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
