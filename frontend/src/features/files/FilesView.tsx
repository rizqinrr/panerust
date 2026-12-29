import { useCallback, useEffect, useMemo, useRef, useState, type ChangeEvent, type FormEvent } from "react";
import { ChevronRight, FolderPlus, HardDrive, Home, RefreshCw, Search, Upload, X } from "lucide-react";
import { apiRequest, ApiError, uploadFileSequential } from "../../lib/api";
import { formatBytes } from "../../lib/format";
import type { FileEntry, FileListResponse } from "../../lib/types";
import { Button } from "../../components/ui/Button";
import { ConfirmModal } from "../../components/ui/ConfirmModal";
import { StateView } from "../../components/ui/StateView";
import { StatusBadge } from "../../components/ui/StatusBadge";
import { FileRow } from "./FileRow";
import { UploadQueue, type ActiveUploadState } from "./UploadQueue";

export function FilesView() {
  const [currentPath, setCurrentPath] = useState("");
  const [data, setData] = useState<FileListResponse | null>(null);
  const [query, setQuery] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [bannerError, setBannerError] = useState<string | null>(null);

  // Modals & forms
  const [mkdirOpen, setMkdirOpen] = useState(false);
  const [mkdirName, setMkdirName] = useState("");
  const [renameTarget, setRenameTarget] = useState<FileEntry | null>(null);
  const [renameValue, setRenameValue] = useState("");
  const [deleteTarget, setDeleteTarget] = useState<FileEntry | null>(null);
  const [modalBusy, setModalBusy] = useState(false);
  const [modalError, setModalError] = useState<string | null>(null);

  // Sequential upload queue
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const [activeUpload, setActiveUpload] = useState<ActiveUploadState | null>(null);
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
      setError(null);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Gagal memuat daftar file backup.");
    } finally {
      if (isInitial) setLoading(false);
    }
  }, []);

  useEffect(() => {
    void fetchList("", true);
  }, [fetchList]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !modalBusy) {
        setMkdirOpen(false);
        setRenameTarget(null);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [modalBusy]);

  const navigateTo = (dirPath: string) => {
    setQuery("");
    setBannerError(null);
    void fetchList(dirPath, true);
  };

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
        setBannerError(err instanceof ApiError ? err.message : "Upload gagal.");
        await fetchList(currentPath, false);
        return;
      }
    }

    setActiveUpload(null);
    abortRef.current = null;
    await fetchList(currentPath, false);
  };

  const handleFilePick = (e: ChangeEvent<HTMLInputElement>) => {
    const picked = e.target.files ? Array.from(e.target.files) : [];
    e.target.value = "";
    if (picked.length === 0) return;
    void runUploadBatch(picked, 0, picked.length, false);
  };

  const handleCreateDir = async (e: FormEvent) => {
    e.preventDefault();
    if (!mkdirName.trim() || modalBusy) return;
    setModalBusy(true);
    setModalError(null);
    try {
      await apiRequest("/api/files/mkdir", {
        method: "POST",
        body: JSON.stringify({ path: currentPath, name: mkdirName.trim() }),
      });
      setMkdirOpen(false);
      setMkdirName("");
      await fetchList(currentPath, false);
    } catch (err) {
      setModalError(err instanceof ApiError ? err.message : "Gagal membuat folder.");
    } finally {
      setModalBusy(false);
    }
  };

  const handleRenameSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!renameTarget || !renameValue.trim() || modalBusy) return;
    setModalBusy(true);
    setModalError(null);
    try {
      await apiRequest("/api/files/rename", {
        method: "PATCH",
        body: JSON.stringify({ path: renameTarget.path, new_name: renameValue.trim() }),
      });
      setRenameTarget(null);
      await fetchList(currentPath, false);
    } catch (err) {
      setModalError(err instanceof ApiError ? err.message : "Gagal mengubah nama.");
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
      setDeleteTarget(null);
      await fetchList(currentPath, false);
    } catch (err) {
      setModalError(err instanceof ApiError ? err.message : "Gagal menghapus item.");
    } finally {
      setModalBusy(false);
    }
  };

  const lowDisk = data ? data.free_bytes < 500 * 1024 * 1024 : false;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2.5 flex-wrap">
          <h1 className="text-lg font-semibold text-[var(--ink-primary)]">Backup File Manager</h1>
          {data && (
            <StatusBadge tone={lowDisk ? "rust" : "sage"}>
              <HardDrive size={13} strokeWidth={1.75} aria-hidden="true" />
              <span className="font-mono-num">Sisa {formatBytes(data.free_bytes)}</span>
            </StatusBadge>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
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
            disabled={activeUpload !== null || lowDisk}
            onClick={() => fileInputRef.current?.click()}
          >
            <Upload size={14} strokeWidth={1.75} aria-hidden="true" />
            <span>Upload File</span>
          </Button>
          <Button
            variant="secondary"
            size="sm"
            onClick={() => {
              setMkdirName("");
              setModalError(null);
              setMkdirOpen(true);
            }}
          >
            <FolderPlus size={14} strokeWidth={1.75} aria-hidden="true" />
            <span>Folder Baru</span>
          </Button>
          <Button variant="secondary" size="sm" onClick={() => void fetchList(currentPath, false)}>
            <RefreshCw size={14} strokeWidth={1.75} aria-hidden="true" />
            <span>Muat Ulang</span>
          </Button>
        </div>
      </div>

      {/* Breadcrumb bar */}
      <nav
        aria-label="Lokasi folder"
        className="flex items-center flex-wrap gap-1 px-3 py-2 bg-[var(--bg-surface)] border border-[var(--border-subtle)] rounded-[2px] text-xs font-mono-num"
      >
        <button
          type="button"
          onClick={() => navigateTo("")}
          className="inline-flex items-center gap-1 px-1.5 py-1 rounded-[2px] text-[var(--sage-ink)] hover:bg-[var(--sage-soft)]"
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
              className="px-1.5 py-1 rounded-[2px] text-[var(--ink-primary)] hover:bg-[var(--bg-subtle)]"
            >
              {crumb.label}
            </button>
          </span>
        ))}
      </nav>

      {/* Search filter in active folder */}
      <div className="relative">
        <label htmlFor="files-search" className="sr-only">
          Cari nama file di folder aktif
        </label>
        <Search
          size={15}
          strokeWidth={1.75}
          className="absolute left-3 top-1/2 -translate-y-1/2 text-[var(--ink-secondary)] pointer-events-none"
          aria-hidden="true"
        />
        <input
          id="files-search"
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Cari nama file atau folder di direktori ini..."
          className="w-full pl-9 pr-3 py-2.5 text-sm bg-[var(--bg-surface)] border border-[var(--border-strong)] rounded-[2px] text-[var(--ink-primary)]"
        />
      </div>

      {activeUpload && (
        <UploadQueue
          active={activeUpload}
          onCancel={() => {
            abortRef.current?.abort();
          }}
        />
      )}

      {bannerError && (
        <p
          role="alert"
          className="p-2.5 text-xs font-medium text-[var(--rust-ink)] bg-[var(--rust-soft)] border border-[#E6B8A8] rounded-[2px]"
        >
          {bannerError}
        </p>
      )}

      {loading && !data ? (
        <StateView
          kind="loading"
          title="Memuat isi direktori backup..."
          description="Membaca file dan sisa kapasitas partisi."
        />
      ) : error && !data ? (
        <StateView
          kind="error"
          title="Gagal memuat direktori backup"
          description={error}
          actionLabel="Coba Lagi"
          onAction={() => void fetchList(currentPath, true)}
        />
      ) : filteredEntries.length === 0 ? (
        <StateView
          kind="empty"
          title={query ? "Tidak ada berkas yang cocok" : "Folder backup ini masih kosong"}
          description={
            query
              ? `Tidak ditemukan file atau folder dengan kata kunci "${query}".`
              : "Unggah file backup atau buat folder baru untuk mulai menyimpan berkas."
          }
          actionLabel={query ? "Reset Pencarian" : "Upload File"}
          onAction={
            query ? () => setQuery("") : () => fileInputRef.current?.click()
          }
        />
      ) : (
        <div className="space-y-2">
          {filteredEntries.map((entry) => (
            <FileRow
              key={entry.path}
              entry={entry}
              onOpenDir={navigateTo}
              onRename={(item) => {
                setRenameTarget(item);
                setRenameValue(item.name);
                setModalError(null);
              }}
              onDelete={(item) => {
                setDeleteTarget(item);
                setModalError(null);
              }}
            />
          ))}
        </div>
      )}

      {/* Mkdir Modal */}
      {mkdirOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#182019]/50"
          role="dialog"
          aria-modal="true"
          aria-labelledby="mkdir-title"
          onClick={() => !modalBusy && setMkdirOpen(false)}
        >
          <div
            className="w-full max-w-sm bg-[var(--bg-surface)] border border-[var(--border-strong)] rounded-[4px] shadow-[0_6px_0_rgba(24,32,25,0.2)]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between px-4 py-3 border-b border-[var(--border-subtle)] bg-[var(--bg-subtle)]">
              <h3 id="mkdir-title" className="text-base font-semibold text-[var(--ink-primary)]">
                Buat Folder Baru
              </h3>
              <button
                type="button"
                onClick={() => setMkdirOpen(false)}
                disabled={modalBusy}
                aria-label="Tutup dialog"
                className="btn btn-ghost btn-sm !min-h-[36px] !px-2"
              >
                <X size={16} aria-hidden="true" />
              </button>
            </div>
            <form onSubmit={handleCreateDir} className="p-4 space-y-4">
              <div>
                <label
                  htmlFor="mkdir-name"
                  className="block text-xs font-medium text-[var(--ink-secondary)] mb-1.5"
                >
                  Nama Folder
                </label>
                <input
                  id="mkdir-name"
                  type="text"
                  autoFocus
                  value={mkdirName}
                  onChange={(e) => setMkdirName(e.target.value)}
                  placeholder="Contoh: backup-2026"
                  className="w-full px-3 py-2 text-sm bg-[var(--bg-surface)] border border-[var(--border-strong)] rounded-[2px] text-[var(--ink-primary)]"
                />
              </div>
              {modalError && (
                <p className="p-2.5 text-xs font-medium text-[var(--rust-ink)] bg-[var(--rust-soft)] border border-[#E6B8A8] rounded-[2px]">
                  {modalError}
                </p>
              )}
              <div className="flex justify-end gap-2">
                <Button variant="secondary" onClick={() => setMkdirOpen(false)} disabled={modalBusy}>
                  Batal
                </Button>
                <Button type="submit" variant="primary" disabled={!mkdirName.trim() || modalBusy}>
                  {modalBusy ? "Membuat..." : "Buat Folder"}
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Rename Modal */}
      {renameTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#182019]/50"
          role="dialog"
          aria-modal="true"
          aria-labelledby="rename-title"
          onClick={() => !modalBusy && setRenameTarget(null)}
        >
          <div
            className="w-full max-w-sm bg-[var(--bg-surface)] border border-[var(--border-strong)] rounded-[4px] shadow-[0_6px_0_rgba(24,32,25,0.2)]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between px-4 py-3 border-b border-[var(--border-subtle)] bg-[var(--bg-subtle)]">
              <h3 id="rename-title" className="text-base font-semibold text-[var(--ink-primary)]">
                Ubah Nama
              </h3>
              <button
                type="button"
                onClick={() => setRenameTarget(null)}
                disabled={modalBusy}
                aria-label="Tutup dialog"
                className="btn btn-ghost btn-sm !min-h-[36px] !px-2"
              >
                <X size={16} aria-hidden="true" />
              </button>
            </div>
            <form onSubmit={handleRenameSubmit} className="p-4 space-y-4">
              <div>
                <label
                  htmlFor="rename-input"
                  className="block text-xs font-medium text-[var(--ink-secondary)] mb-1.5"
                >
                  Nama Baru
                </label>
                <input
                  id="rename-input"
                  type="text"
                  autoFocus
                  value={renameValue}
                  onChange={(e) => setRenameValue(e.target.value)}
                  className="w-full px-3 py-2 text-sm bg-[var(--bg-surface)] border border-[var(--border-strong)] rounded-[2px] text-[var(--ink-primary)]"
                />
              </div>
              {modalError && (
                <p className="p-2.5 text-xs font-medium text-[var(--rust-ink)] bg-[var(--rust-soft)] border border-[#E6B8A8] rounded-[2px]">
                  {modalError}
                </p>
              )}
              <div className="flex justify-end gap-2">
                <Button variant="secondary" onClick={() => setRenameTarget(null)} disabled={modalBusy}>
                  Batal
                </Button>
                <Button type="submit" variant="primary" disabled={!renameValue.trim() || modalBusy}>
                  {modalBusy ? "Menyimpan..." : "Simpan"}
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Delete Confirmation */}
      <ConfirmModal
        open={deleteTarget !== null}
        title={`Hapus ${deleteTarget?.is_dir ? "folder" : "file"} ini?`}
        description={`"${deleteTarget?.name ?? ""}" akan dihapus permanen dari penyimpanan backup.${
          deleteTarget?.is_dir ? " Seluruh isi di dalam folder juga akan ikut terhapus." : ""
        }`}
        confirmLabel="Ya, Hapus Permanen"
        danger
        busy={modalBusy}
        error={modalError}
        onConfirm={() => void handleDeleteConfirm()}
        onClose={() => {
          setDeleteTarget(null);
          setModalError(null);
        }}
      />

      {/* Overwrite Confirmation */}
      <ConfirmModal
        open={overwriteConflict !== null}
        title="File dengan nama sama sudah ada"
        description={`File "${overwriteConflict?.file.name ?? ""}" sudah ada di folder ini. Timpa file lama dengan versi baru?`}
        confirmLabel="Timpa File"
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
