import { useCallback, useEffect, useMemo, useState } from "react";
import {
  ArrowUp,
  ChevronRight,
  Download,
  File,
  Folder,
  Home,
  Pencil,
  RefreshCw,
  Search,
  Share2,
  Trash2,
} from "lucide-react";
import type { BrowseResponse, FileEntry } from "../types";
import { API_BASE, api, formatBytes, formatDate } from "../api";
import { Modal } from "../components/UiPrimitives";

interface FilesTabProps {
  rootId: string;
  rootLabel: string;
  currentPath: string;
  reloadTick: number;
  onPathChange: (nextPath: string) => void;
  onDropUpload: (files: FileList | null) => void;
  onShareTarget: (entry: { relPath: string; name: string; isDir: boolean }) => void;
  onConfirmAction: (opts: {
    title: string;
    message: string;
    onConfirm: () => Promise<void>;
  }) => void;
  onNotify: (msg: string, isError?: boolean) => void;
}

export function FilesTab({
  rootId,
  rootLabel,
  currentPath,
  reloadTick,
  onPathChange,
  onDropUpload,
  onShareTarget,
  onConfirmAction,
  onNotify,
}: FilesTabProps) {
  const [data, setData] = useState<BrowseResponse | null>(null);
  const [query, setQuery] = useState("");
  const [loading, setLoading] = useState(true);
  const [dragOver, setDragOver] = useState(false);

  const [renameTarget, setRenameTarget] = useState<FileEntry | null>(null);
  const [renameVal, setRenameVal] = useState("");

  const fetchDir = useCallback(
    async (relPath: string) => {
      if (!rootId) return;
      setLoading(true);
      try {
        const res = await api<BrowseResponse>(
          `/files?root=${encodeURIComponent(rootId)}&path=${encodeURIComponent(relPath)}`,
        );
        setData(res);
      } catch (err) {
        onNotify((err as Error).message || "Failed to load directory.", true);
      } finally {
        setLoading(false);
      }
    },
    [rootId, onNotify],
  );

  useEffect(() => {
    void fetchDir(currentPath);
  }, [fetchDir, currentPath, reloadTick]);

  async function handleRename(e: React.FormEvent) {
    e.preventDefault();
    if (!renameTarget || !renameVal.trim()) return;
    try {
      await api("/files/move", {
        method: "PATCH",
        body: JSON.stringify({
          root: rootId,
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

  const parentPath = useMemo(() => {
    if (!currentPath) return null;
    const parts = currentPath.split("/").filter(Boolean);
    parts.pop();
    return parts.join("/");
  }, [currentPath]);

  const breadcrumbs = useMemo(() => {
    if (!currentPath) return [];
    const parts = currentPath.split("/").filter(Boolean);
    return parts.map((label, idx) => ({
      label,
      path: parts.slice(0, idx + 1).join("/"),
    }));
  }, [currentPath]);

  const filtered = useMemo(() => {
    const entries = data?.entries ?? [];
    const q = query.trim().toLowerCase();
    if (!q) return entries;
    return entries.filter((e) => e.name.toLowerCase().includes(q));
  }, [data, query]);

  const readOnly = data?.read_only ?? false;

  return (
    <div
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
        onDropUpload(e.dataTransfer.files);
      }}
      className={`flex-1 min-h-0 flex flex-col transition-colors ${
        dragOver ? "bg-[var(--accent-sage-soft)]/30" : ""
      }`}
    >
      {/* Top Toolbar: Breadcrumbs + Search + Share Folder + Refresh */}
      <div className="px-4 py-2.5 border-b border-[var(--border-subtle)] flex flex-wrap items-center justify-between gap-2 bg-[var(--bg-surface)] shrink-0">
        <nav aria-label="Folder path" className="flex items-center flex-wrap gap-1 text-xs font-mono-num">
          {parentPath !== null && (
            <button
              type="button"
              onClick={() => {
                setQuery("");
                onPathChange(parentPath);
              }}
              title="Up one directory"
              aria-label="Up one directory"
              className="w-7 h-7 rounded-[2px] inline-flex items-center justify-center text-[var(--ink-secondary)] hover:bg-[var(--bg-subtle)] cursor-pointer bg-transparent border-0 mr-0.5"
            >
              <ArrowUp size={14} />
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              setQuery("");
              onPathChange("");
            }}
            className="inline-flex items-center gap-1 px-2 py-1 rounded-[2px] text-[var(--accent-sage-ink)] hover:bg-[var(--accent-sage-soft)] cursor-pointer bg-transparent border-0"
          >
            <Home size={13} strokeWidth={1.75} />
            <span>{rootLabel}</span>
          </button>
          {breadcrumbs.map((crumb) => (
            <span key={crumb.path} className="inline-flex items-center gap-1">
              <ChevronRight size={13} className="text-[var(--ink-secondary)]" />
              <button
                type="button"
                onClick={() => {
                  setQuery("");
                  onPathChange(crumb.path);
                }}
                className="px-2 py-1 rounded-[2px] text-[var(--ink-primary)] hover:bg-[var(--bg-subtle)] cursor-pointer bg-transparent border-0"
              >
                {crumb.label}
              </button>
            </span>
          ))}
        </nav>

        <div className="flex items-center gap-2 w-full sm:w-auto">
          <div className="relative flex-1 sm:w-48">
            <Search
              size={13}
              className="absolute left-2.5 top-1/2 -translate-y-1/2 text-[var(--ink-secondary)] pointer-events-none"
            />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search files..."
              className="h-8 w-full pl-8 pr-2.5 rounded-[2px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-xs text-[var(--ink-primary)]"
            />
          </div>
          <button
            type="button"
            onClick={() =>
              onShareTarget({
                relPath: currentPath,
                name: currentPath ? currentPath.split("/").pop() || rootLabel : rootLabel,
                isDir: true,
              })
            }
            className="inline-flex items-center gap-1.5 h-8 px-2.5 rounded-[2px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--accent-sage-ink)] text-xs font-semibold hover:bg-[var(--accent-sage-soft)] cursor-pointer shrink-0"
          >
            <Share2 size={13} />
            <span>Share Folder</span>
          </button>
          <button
            type="button"
            onClick={() => void fetchDir(currentPath)}
            title="Refresh folder"
            aria-label="Refresh folder"
            className="w-8 h-8 rounded-[2px] inline-flex items-center justify-center border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--ink-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--ink-primary)] cursor-pointer shrink-0"
          >
            <RefreshCw size={13} className={loading ? "animate-spin" : ""} />
          </button>
        </div>
      </div>

      {/* Scrollable Table Body */}
      <div className="flex-1 overflow-auto">
        {loading ? (
          <div className="divide-y divide-[var(--border-subtle)]" role="status" aria-label="Loading files">
            {Array.from({ length: 6 }).map((_, i) => (
              <div key={i} className="px-4 py-2.5 flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5 flex-1 min-w-0">
                  <span className="block h-4 w-4 rounded-[2px] skeleton-shimmer shrink-0" />
                  <span className="block h-3.5 w-44 max-w-full rounded-[2px] skeleton-shimmer" />
                </div>
                <span className="block h-3.5 w-16 rounded-[2px] skeleton-shimmer shrink-0" />
                <span className="hidden sm:block h-3.5 w-28 rounded-[2px] skeleton-shimmer shrink-0" />
                <div className="flex items-center gap-1.5 shrink-0">
                  <span className="block h-7 w-7 rounded-[2px] skeleton-shimmer" />
                  <span className="block h-7 w-7 rounded-[2px] skeleton-shimmer" />
                </div>
              </div>
            ))}
          </div>
        ) : filtered.length === 0 ? (
          <div className="p-10 text-center text-xs text-[var(--ink-secondary)]">
            {query
              ? `No files or folders matched "${query}".`
              : readOnly
                ? "This folder is empty."
                : "This folder is empty. Drag and drop files here or click Upload File on the left."}
          </div>
        ) : (
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-[var(--bg-subtle)]/70 text-[var(--ink-secondary)] border-b border-[var(--border-subtle)] sticky top-0">
                <th className="py-2.5 px-4 font-semibold">Name</th>
                <th className="py-2.5 px-3 font-semibold w-28">Size</th>
                <th className="py-2.5 px-3 font-semibold w-40 hidden sm:table-cell">Modified</th>
                <th className="py-2.5 px-4 font-semibold text-right w-36">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border-subtle)]">
              {filtered.map((entry) => (
                <tr key={entry.path} className="hover:bg-[var(--bg-canvas)] transition-colors">
                  <td className="py-2 px-4">
                    {entry.is_dir ? (
                      <button
                        type="button"
                        onClick={() => {
                          setQuery("");
                          onPathChange(entry.path);
                        }}
                        className="inline-flex items-center gap-2.5 font-medium text-[var(--ink-primary)] hover:text-[var(--accent-sage-ink)] cursor-pointer bg-transparent border-0 p-0 text-left"
                      >
                        <Folder
                          size={16}
                          strokeWidth={1.75}
                          className="text-[var(--accent-sage)] shrink-0"
                        />
                        <span className="truncate max-w-[340px]">{entry.name}</span>
                      </button>
                    ) : (
                      <span className="inline-flex items-center gap-2.5 text-[var(--ink-primary)]">
                        <File
                          size={15}
                          strokeWidth={1.75}
                          className="text-[var(--ink-secondary)] shrink-0"
                        />
                        <span className="font-mono-num truncate max-w-[340px]">{entry.name}</span>
                      </span>
                    )}
                  </td>
                  <td className="py-2 px-3 font-mono-num text-[var(--ink-secondary)] whitespace-nowrap">
                    {entry.is_dir ? "-" : formatBytes(entry.size_bytes)}
                  </td>
                  <td className="py-2 px-3 font-mono-num text-[var(--ink-secondary)] whitespace-nowrap hidden sm:table-cell">
                    {formatDate(entry.modified_epoch)}
                  </td>
                  <td className="py-2 px-4">
                    <div className="flex items-center justify-end gap-1">
                      {!entry.is_dir && (
                        <a
                          href={`${API_BASE}/files/download?root=${encodeURIComponent(rootId)}&path=${encodeURIComponent(entry.path)}`}
                          download={entry.name}
                          title="Download file"
                          aria-label={`Download ${entry.name}`}
                          className="w-8 h-8 rounded-[2px] inline-flex items-center justify-center text-[var(--ink-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--accent-sage-ink)]"
                        >
                          <Download size={14} />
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
                        className="w-8 h-8 rounded-[2px] inline-flex items-center justify-center text-[var(--ink-secondary)] hover:bg-[var(--accent-sage-soft)] hover:text-[var(--accent-sage-ink)] cursor-pointer bg-transparent border-0"
                      >
                        <Share2 size={14} />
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
                            className="w-8 h-8 rounded-[2px] inline-flex items-center justify-center text-[var(--ink-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--ink-primary)] cursor-pointer bg-transparent border-0"
                          >
                            <Pencil size={14} />
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              onConfirmAction({
                                title: `Delete ${entry.is_dir ? "Folder" : "File"}`,
                                message: `Permanently delete "${entry.name}"?`,
                                onConfirm: async () => {
                                  await api(
                                    `/files?root=${encodeURIComponent(rootId)}&path=${encodeURIComponent(entry.path)}`,
                                    { method: "DELETE" },
                                  );
                                  onNotify(`"${entry.name}" deleted.`);
                                  await fetchDir(currentPath);
                                },
                              })
                            }
                            title="Delete"
                            aria-label={`Delete ${entry.name}`}
                            className="w-8 h-8 rounded-[2px] inline-flex items-center justify-center text-[var(--ink-secondary)] hover:bg-[var(--accent-rust-soft)] hover:text-[var(--accent-rust)] cursor-pointer bg-transparent border-0"
                          >
                            <Trash2 size={14} />
                          </button>
                        </>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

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
