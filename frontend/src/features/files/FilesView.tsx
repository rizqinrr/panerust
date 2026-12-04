import { useCallback, useEffect, useMemo, useRef, useState, type ChangeEvent } from "react";
import { ChevronRight, FolderPlus, HardDrive, Home, RefreshCw, Upload } from "lucide-react";
import { apiRequest, ApiError, uploadFileSequential } from "../../lib/api";
import { formatBytes } from "../../lib/format";
import type { FileEntry, FileListResponse } from "../../lib/types";
import { AlertBanner, Button, ConfirmModal, SearchInput, StateView, StatusBadge } from "../../components/ui";
import { MkdirModal, RenameModal } from "./FileModals";
import { FileRow } from "./FileRow";
import { UploadQueue, type ActiveUploadState, type UploadToastNotice } from "./UploadQueue";

export function FilesView() {
  const [currentPath, setCurrentPath] = useState("");
  const [data, setData] = useState<FileListResponse | null>(null);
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
    if (!uploadNotice || uploadNotice.kind !== "success") return;
    const timer = window.setTimeout(() => setUploadNotice(null), 4000);
    return () => window.clearTimeout(timer);
  }, [uploadNotice]);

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
        const errMsg = err instanceof ApiError ? err.message : "Upload gagal.";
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
          ? `Berkas "${files[0]?.name ?? "file"}" selesai diunggah.`
          : `${totalCount} berkas selesai diunggah.`,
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
      await fetchList(currentPath, false);
    } catch (err) {
      setModalError(err instanceof ApiError ? err.message : "Gagal membuat folder.");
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
          <h2 className="text-sm font-semibold text-[var(--ink-secondary)]">Direktori Backup</h2>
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

      <SearchInput
        id="files-search"
        srLabel="Cari nama file di folder aktif"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        placeholder="Cari nama file atau folder di direktori ini..."
      />

      <UploadQueue
        active={activeUpload}
        notice={uploadNotice}
        onCancel={() => abortRef.current?.abort()}
        onDismissNotice={() => setUploadNotice(null)}
      />

      {bannerError && <AlertBanner tone="error">{bannerError}</AlertBanner>}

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
          onAction={query ? () => setQuery("") : () => fileInputRef.current?.click()}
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
