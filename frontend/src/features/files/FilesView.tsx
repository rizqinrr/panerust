import { useCallback, useEffect, useMemo, useRef, useState, type ChangeEvent } from "react";
import {
  ArrowUp,
  ChevronRight,
  Download,
  File,
  Folder,
  FolderPlus,
  HardDrive,
  Home,
  Pencil,
  RefreshCw,
  Trash2,
  Upload,
} from "lucide-react";
import { apiRequest, ApiError, uploadFileSequential } from "../../lib/api";
import { formatBytes, formatTimestamp } from "../../lib/format";
import type { FileEntry, FileListResponse } from "../../lib/types";
import {
  AlertBanner,
  Button,
  ConfirmModal,
  ProgressBar,
  pushToast,
  SearchInput,
  StateView,
} from "../../components/ui";
import { MkdirModal, RenameModal } from "./FileModals";
import { UploadQueue, type ActiveUploadState, type UploadToastNotice } from "./UploadQueue";

export function FilesView() {
  const [currentPath, setCurrentPath] = useState("");
  const [data, setData] = useState<FileListResponse | null>(null);
  const [rootDirs, setRootDirs] = useState<FileEntry[]>([]);
  const [query, setQuery] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [bannerError, setBannerError] = useState<string | null>(null);

  const [mkdirOpen, setMkdirOpen] = useState(false);
  const [renameTarget, setRenameTarget] = useState<FileEntry | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<FileEntry | null>(null);
  const [modalBusy, setModalBusy] = useState(false);
  const [modalError, setModalError] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const [activeUpload, setActiveUpload] = useState<ActiveUploadState | null>(null);
  const [uploadNotice, setUploadNotice] = useState<UploadToastNotice | null>(null);
  const [overwriteConflict, setOverwriteConflict] = useState<{
    file: File;
    remaining: File[];
    index: number;
    total: number;
  } | null>(null);

  const fetchList = useCallback(async (dirPath: string, isInitial = false) => {
    if (isInitial) setLoading(true);
    try {
      const res = await apiRequest<FileListResponse>(
        `/api/files/list?path=${encodeURIComponent(dirPath)}`,
      );
      setData(res);
      setCurrentPath(res.path);
      if (res.path === "") {
        setRootDirs(res.entries.filter((e) => e.is_dir));
      }
      setError(null);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to load directory listing.");
    } finally {
      if (isInitial) setLoading(false);
    }
  }, []);

  useEffect(() => {
    void fetchList("", true);
  }, [fetchList]);

  useEffect(() => {
    if (!uploadNotice || uploadNotice.kind !== "success") return;
    const timer = window.setTimeout(() => setUploadNotice(null), 4000);
    return () => window.clearTimeout(timer);
  }, [uploadNotice]);

  const navigateTo = (dirPath: string) => {
    setQuery("");
    setBannerError(null);
    void fetchList(dirPath, true);
  };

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

  const filteredEntries = useMemo(() => {
    const entries = data?.entries ?? [];
    const q = query.trim().toLowerCase();
    if (!q) return entries;
    return entries.filter((e) => e.name.toLowerCase().includes(q));
  }, [data, query]);

  const runUploadBatch = async (
    files: File[],
    startIndex: number,
    totalCount: number,
    overwriteFirst = false,
  ) => {
    setBannerError(null);
    setUploadNotice(null);
    for (let i = 0; i < files.length; i++) {
      const file = files[i];
      const overallIndex = startIndex + i;
      const controller = new AbortController();
      abortRef.current = controller;

      setActiveUpload({
        fileName: file.name,
        index: overallIndex,
        totalFiles: totalCount,
        loadedBytes: 0,
        totalBytes: file.size,
        percent: 0,
      });

      try {
        await uploadFileSequential(
          currentPath,
          file,
          i === 0 ? overwriteFirst : false,
          (progress) => {
            setActiveUpload({
              fileName: file.name,
              index: overallIndex,
              totalFiles: totalCount,
              loadedBytes: progress.loaded,
              totalBytes: progress.total,
              percent: progress.percent,
            });
          },
          controller.signal,
        );
      } catch (err) {
        setActiveUpload(null);
        abortRef.current = null;
        if (err instanceof ApiError && err.status === 409) {
          setOverwriteConflict({
            file,
            remaining: files.slice(i + 1),
            index: overallIndex,
            total: totalCount,
          });
          await fetchList(currentPath, false);
          return;
        }
        const errMsg = err instanceof ApiError ? err.message : "Upload failed.";
        setBannerError(errMsg);
        setUploadNotice({ kind: "error", text: errMsg });
        await fetchList(currentPath, false);
        return;
      }
    }

    setActiveUpload(null);
    abortRef.current = null;
    setUploadNotice({
      kind: "success",
      text:
        totalCount === 1
          ? `File "${files[0]?.name ?? "file"}" uploaded.`
          : `${totalCount} files uploaded.`,
    });
    await fetchList(currentPath, false);
  };

  const handleFilePick = (e: ChangeEvent<HTMLInputElement>) => {
    const picked = e.target.files ? Array.from(e.target.files) : [];
    e.target.value = "";
    if (picked.length === 0) return;
    void runUploadBatch(picked, 0, picked.length, false);
  };

  const handleCreateDir = async (folderName: string) => {
    setModalBusy(true);
    setModalError(null);
    try {
      await apiRequest("/api/files/mkdir", {
        method: "POST",
        body: JSON.stringify({ path: currentPath, name: folderName }),
      });
      setMkdirOpen(false);
      pushToast("success", `Folder "${folderName}" created.`);
      await fetchList(currentPath, false);
    } catch (err) {
      setModalError(err instanceof ApiError ? err.message : "Failed to create folder.");
    } finally {
      setModalBusy(false);
    }
  };

  const handleRenameSubmit = async (newName: string) => {
    if (!renameTarget) return;
    setModalBusy(true);
    setModalError(null);
    try {
      await apiRequest("/api/files/rename", {
        method: "PATCH",
        body: JSON.stringify({ path: renameTarget.path, new_name: newName }),
      });
      setRenameTarget(null);
      pushToast("success", `Renamed to "${newName}".`);
      await fetchList(currentPath, false);
    } catch (err) {
      setModalError(err instanceof ApiError ? err.message : "Failed to rename item.");
    } finally {
      setModalBusy(false);
    }
  };

  const handleDeleteConfirm = async () => {
    if (!deleteTarget || modalBusy) return;
    setModalBusy(true);
    setModalError(null);
    try {
      await apiRequest(`/api/files?path=${encodeURIComponent(deleteTarget.path)}`, {
        method: "DELETE",
      });
      const deletedName = deleteTarget.name;
      setDeleteTarget(null);
      pushToast("success", `"${deletedName}" deleted.`);
      await fetchList(currentPath, false);
    } catch (err) {
      setModalError(err instanceof ApiError ? err.message : "Failed to delete item.");
    } finally {
      setModalBusy(false);
    }
  };

  const lowDisk = data ? data.free_bytes < 500 * 1024 * 1024 : false;
  const usedBytes = data ? Math.max(0, data.total_bytes - data.free_bytes) : 0;
  const usedPercent =
    data && data.total_bytes > 0 ? Math.round((usedBytes / data.total_bytes) * 1000) / 10 : 0;

  return (
    <div className="bg-[var(--bg-surface)] border border-[var(--border-subtle)] rounded-[4px] overflow-hidden flex flex-col lg:flex-row min-h-[calc(100dvh-7.5rem)]">
      {/* Secondary File Browser Sidebar */}
      <aside className="lg:w-56 lg:shrink-0 border-b lg:border-b-0 lg:border-r border-[var(--border-subtle)] bg-[var(--bg-canvas)]/70 p-3 flex flex-col justify-between gap-4">
        <div className="space-y-3">
          <div className="grid grid-cols-2 lg:grid-cols-1 gap-2">
            <input
              ref={fileInputRef}
              type="file"
              multiple
              className="hidden"
              onChange={handleFilePick}
            />
            <Button
              variant="primary"
              size="sm"
              className="w-full"
              disabled={activeUpload !== null || lowDisk}
              onClick={() => fileInputRef.current?.click()}
            >
              <Upload size={14} strokeWidth={1.75} aria-hidden="true" />
              <span>Upload File</span>
            </Button>
            <Button
              variant="secondary"
              size="sm"
              className="w-full"
              onClick={() => {
                setModalError(null);
                setMkdirOpen(true);
              }}
            >
              <FolderPlus size={14} strokeWidth={1.75} aria-hidden="true" />
              <span>New Folder</span>
            </Button>
          </div>

          <div className="space-y-1">
            <p className="px-2 text-[11px] font-semibold uppercase tracking-wider text-[var(--ink-secondary)]">
              Directories
            </p>
            <button
              type="button"
              onClick={() => navigateTo("")}
              className={`w-full px-2.5 py-1.5 rounded-[4px] flex items-center gap-2 text-xs font-medium cursor-pointer transition-colors ${
                currentPath === ""
                  ? "bg-[var(--sage-soft)] text-[var(--sage-ink)]"
                  : "text-[var(--ink-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--ink-primary)]"
              }`}
            >
              <Home size={14} strokeWidth={1.75} aria-hidden="true" />
              <span>My Files (root)</span>
            </button>

            {rootDirs.map((dir) => {
              const active = currentPath === dir.path || currentPath.startsWith(`${dir.path}/`);
              return (
                <button
                  key={dir.path}
                  type="button"
                  onClick={() => navigateTo(dir.path)}
                  className={`w-full px-2.5 py-1.5 rounded-[4px] flex items-center gap-2 text-xs font-medium cursor-pointer transition-colors ${
                    active
                      ? "bg-[var(--sage-soft)] text-[var(--sage-ink)]"
                      : "text-[var(--ink-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--ink-primary)]"
                  }`}
                >
                  <Folder size={14} strokeWidth={1.75} className="shrink-0" aria-hidden="true" />
                  <span className="truncate">{dir.name}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Disk Quota Summary */}
        {data && (
          <div className="p-2.5 bg-[var(--bg-surface)] border border-[var(--border-subtle)] rounded-[4px] space-y-1.5 text-xs">
            <div className="flex items-center justify-between text-[var(--ink-secondary)]">
              <span className="inline-flex items-center gap-1.5 font-medium">
                <HardDrive size={13} strokeWidth={1.75} aria-hidden="true" />
                <span>Storage</span>
              </span>
              <span className="font-mono-num">{usedPercent}%</span>
            </div>
            <ProgressBar percent={usedPercent} dangerAt={85} />
            <p className="font-mono-num text-[11px] text-[var(--ink-secondary)]">
              {formatBytes(data.free_bytes)} free / {formatBytes(data.total_bytes)}
            </p>
          </div>
        )}
      </aside>

      {/* Main File Browser Area */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Toolbar: Breadcrumbs + Search + Refresh */}
        <div className="px-4 py-2.5 border-b border-[var(--border-subtle)] flex flex-wrap items-center justify-between gap-2 bg-[var(--bg-surface)]">
          <nav aria-label="Folder path" className="flex items-center flex-wrap gap-1 text-xs font-mono-num">
            {parentPath !== null && (
              <button
                type="button"
                onClick={() => navigateTo(parentPath)}
                title="Up one directory"
                aria-label="Up one directory"
                className="w-7 h-7 rounded-[2px] inline-flex items-center justify-center text-[var(--ink-secondary)] hover:bg-[var(--bg-subtle)] cursor-pointer mr-1"
              >
                <ArrowUp size={14} aria-hidden="true" />
              </button>
            )}
            <button
              type="button"
              onClick={() => navigateTo("")}
              className="inline-flex items-center gap-1 px-2 py-1 rounded-[2px] text-[var(--sage-ink)] hover:bg-[var(--sage-soft)] cursor-pointer"
            >
              <Home size={13} strokeWidth={1.75} aria-hidden="true" />
              <span>root</span>
            </button>
            {breadcrumbs.map((crumb) => (
              <span key={crumb.path} className="inline-flex items-center gap-1">
                <ChevronRight size={13} className="text-[var(--ink-secondary)]" aria-hidden="true" />
                <button
                  type="button"
                  onClick={() => navigateTo(crumb.path)}
                  className="px-2 py-1 rounded-[2px] text-[var(--ink-primary)] hover:bg-[var(--bg-subtle)] cursor-pointer"
                >
                  {crumb.label}
                </button>
              </span>
            ))}
          </nav>

          <div className="flex items-center gap-2 w-full sm:w-auto">
            <div className="flex-1 sm:w-56">
              <SearchInput
                id="files-search"
                srLabel="Search files in current folder"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search files..."
              />
            </div>
            <button
              type="button"
              onClick={() => void fetchList(currentPath, false)}
              title="Refresh folder"
              aria-label="Refresh folder"
              className="w-9 h-9 rounded-[2px] inline-flex items-center justify-center border border-[var(--border-subtle)] text-[var(--ink-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--ink-primary)] active:scale-95 transition-all cursor-pointer shrink-0"
            >
              <RefreshCw size={14} strokeWidth={1.75} aria-hidden="true" />
            </button>
          </div>
        </div>

        {bannerError && (
          <div className="px-4 pt-3">
            <AlertBanner tone="error">{bannerError}</AlertBanner>
          </div>
        )}

        <div className="flex-1 overflow-x-auto">
          {loading && !data ? (
            <div className="p-6">
              <StateView
                kind="loading"
                title="Loading directory..."
                description="Reading files and partition capacity."
              />
            </div>
          ) : error && !data ? (
            <div className="p-6">
              <StateView
                kind="error"
                title="Failed to load directory"
                description={error}
                actionLabel="Try Again"
                onAction={() => void fetchList(currentPath, true)}
              />
            </div>
          ) : filteredEntries.length === 0 ? (
            <div className="p-6">
              <StateView
                kind="empty"
                title={query ? "No matching files" : "This folder is empty"}
                description={
                  query
                    ? `No files or folders matched "${query}".`
                    : "Upload files or create a new folder from the sidebar."
                }
                actionLabel={query ? "Clear Search" : "Upload File"}
                onAction={query ? () => setQuery("") : () => fileInputRef.current?.click()}
              />
            </div>
          ) : (
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-[var(--bg-subtle)]/70 text-[var(--ink-secondary)] border-b border-[var(--border-subtle)]">
                  <th className="py-2.5 px-4 font-semibold">Name</th>
                  <th className="py-2.5 px-3 font-semibold w-28">Size</th>
                  <th className="py-2.5 px-3 font-semibold w-44 hidden sm:table-cell">Modified</th>
                  <th className="py-2.5 px-4 font-semibold text-right w-32">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-subtle)]">
                {filteredEntries.map((entry) => (
                  <tr
                    key={entry.path}
                    className="hover:bg-[var(--bg-canvas)] transition-colors group"
                  >
                    <td className="py-2 px-4">
                      {entry.is_dir ? (
                        <button
                          type="button"
                          onClick={() => navigateTo(entry.path)}
                          className="inline-flex items-center gap-2.5 font-medium text-[var(--ink-primary)] hover:text-[var(--sage-ink)] cursor-pointer text-left"
                        >
                          <Folder
                            size={16}
                            strokeWidth={1.75}
                            className="text-[var(--sage-primary)] shrink-0"
                            aria-hidden="true"
                          />
                          <span className="truncate max-w-[340px]">{entry.name}</span>
                        </button>
                      ) : (
                        <span className="inline-flex items-center gap-2.5 text-[var(--ink-primary)]">
                          <File
                            size={15}
                            strokeWidth={1.75}
                            className="text-[var(--ink-secondary)] shrink-0"
                            aria-hidden="true"
                          />
                          <span className="font-mono-num truncate max-w-[340px]">
                            {entry.name}
                          </span>
                        </span>
                      )}
                    </td>
                    <td className="py-2 px-3 font-mono-num text-[var(--ink-secondary)] whitespace-nowrap">
                      {entry.is_dir ? "-" : formatBytes(entry.size_bytes)}
                    </td>
                    <td className="py-2 px-3 font-mono-num text-[var(--ink-secondary)] whitespace-nowrap hidden sm:table-cell">
                      {formatTimestamp(entry.modified_epoch)}
                    </td>
                    <td className="py-2 px-4">
                      <div className="flex items-center justify-end gap-1">
                        {!entry.is_dir && (
                          <a
                            href={`/api/files/download?path=${encodeURIComponent(entry.path)}`}
                            download={entry.name}
                            title="Download file"
                            aria-label={`Download ${entry.name}`}
                            className="w-8 h-8 rounded-[2px] inline-flex items-center justify-center text-[var(--ink-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--sage-ink)] transition-colors"
                          >
                            <Download size={14} aria-hidden="true" />
                          </a>
                        )}
                        <button
                          type="button"
                          onClick={() => {
                            setRenameTarget(entry);
                            setModalError(null);
                          }}
                          title="Rename"
                          aria-label={`Rename ${entry.name}`}
                          className="w-8 h-8 rounded-[2px] inline-flex items-center justify-center text-[var(--ink-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--ink-primary)] cursor-pointer transition-colors"
                        >
                          <Pencil size={14} aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setDeleteTarget(entry);
                            setModalError(null);
                          }}
                          title="Delete"
                          aria-label={`Delete ${entry.name}`}
                          className="w-8 h-8 rounded-[2px] inline-flex items-center justify-center text-[var(--ink-secondary)] hover:bg-[var(--rust-soft)] hover:text-[var(--rust-ink)] cursor-pointer transition-colors"
                        >
                          <Trash2 size={14} aria-hidden="true" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>

      <UploadQueue
        active={activeUpload}
        notice={uploadNotice}
        onCancel={() => abortRef.current?.abort()}
        onDismissNotice={() => setUploadNotice(null)}
      />

      <MkdirModal
        open={mkdirOpen}
        busy={modalBusy}
        error={modalError}
        onSubmit={(name) => void handleCreateDir(name)}
        onClose={() => setMkdirOpen(false)}
      />

      <RenameModal
        open={renameTarget !== null}
        initialName={renameTarget?.name ?? ""}
        busy={modalBusy}
        error={modalError}
        onSubmit={(name) => void handleRenameSubmit(name)}
        onClose={() => setRenameTarget(null)}
      />

      <ConfirmModal
        open={deleteTarget !== null}
        title={`Delete this ${deleteTarget?.is_dir ? "folder" : "file"}?`}
        description={`"${deleteTarget?.name ?? ""}" will be permanently removed from storage.${
          deleteTarget?.is_dir ? " All contents inside this folder will also be deleted." : ""
        }`}
        confirmLabel="Delete Permanently"
        danger
        busy={modalBusy}
        error={modalError}
        onConfirm={() => void handleDeleteConfirm()}
        onClose={() => {
          setDeleteTarget(null);
          setModalError(null);
        }}
      />

      <ConfirmModal
        open={overwriteConflict !== null}
        title="File already exists"
        description={`"${overwriteConflict?.file.name ?? ""}" already exists in this folder. Replace it with the new upload?`}
        confirmLabel="Overwrite File"
        danger
        onConfirm={() => {
          if (!overwriteConflict) return;
          const { file, remaining, index, total } = overwriteConflict;
          setOverwriteConflict(null);
          void runUploadBatch([file, ...remaining], index, total, true);
        }}
        onClose={() => {
          if (!overwriteConflict) return;
          const { remaining, index, total } = overwriteConflict;
          setOverwriteConflict(null);
          if (remaining.length > 0) {
            void runUploadBatch(remaining, index + 1, total, false);
          }
        }}
      />
    </div>
  );
}
