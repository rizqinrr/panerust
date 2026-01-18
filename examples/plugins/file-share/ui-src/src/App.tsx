import { useCallback, useEffect, useRef, useState } from "react";
import {
  Folder,
  FolderCog,
  FolderPlus,
  Home,
  Link2,
  RefreshCw,
  Upload,
  X,
} from "lucide-react";
import type { RootEntry, ShareEntry } from "./types";
import { API_BASE, api } from "./api";
import { ConfirmModal, Modal, StatusBadge } from "./components/UiPrimitives";
import { FilesTab } from "./views/FilesTab";
import { SharesTab } from "./views/SharesTab";
import { RootsTab } from "./views/RootsTab";

type Tab = "files" | "shares" | "roots";

export function App() {
  const [tab, setTab] = useState<Tab>("files");
  const [roots, setRoots] = useState<RootEntry[]>([]);
  const [activeRootId, setActiveRootId] = useState("default");
  const [currentPath, setCurrentPath] = useState("");
  const [reloadTick, setReloadTick] = useState(0);
  const [uploading, setUploading] = useState(false);

  const [shares, setShares] = useState<ShareEntry[]>([]);
  const [daemonOk, setDaemonOk] = useState<boolean | null>(null);
  const [daemonErr, setDaemonErr] = useState<string | null>(null);

  const [mkdirOpen, setMkdirOpen] = useState(false);
  const [mkdirName, setMkdirName] = useState("");

  const [shareModalTarget, setShareModalTarget] = useState<{
    relPath: string;
    name: string;
    isDir: boolean;
  } | null>(null);
  const [shareKind, setShareKind] = useState<"download" | "drop" | "collab">("download");
  const [shareAllowDelete, setShareAllowDelete] = useState(false);
  const [sharePassword, setSharePassword] = useState("");
  const [shareExpiryHours, setShareExpiryHours] = useState<string>("168");
  const [creatingShare, setCreatingShare] = useState(false);

  const [confirmState, setConfirmState] = useState<{
    title: string;
    message: string;
    onConfirm: () => Promise<void>;
  } | null>(null);
  const [confirmBusy, setConfirmBusy] = useState(false);
  const [toast, setToast] = useState<{ text: string; isError?: boolean } | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const notify = useCallback((text: string, isError = false) => {
    setToast({ text, isError });
    window.setTimeout(() => {
      setToast((prev) => (prev?.text === text ? null : prev));
    }, 3200);
  }, []);

  const refreshMeta = useCallback(async () => {
    try {
      const [rootList, shareList] = await Promise.all([
        api<RootEntry[]>("/roots"),
        api<ShareEntry[]>("/shares"),
      ]);
      setRoots(rootList);
      if (rootList.length > 0 && !rootList.some((r) => r.id === activeRootId)) {
        setActiveRootId(rootList[0].id);
        setCurrentPath("");
      }
      setShares(shareList);
      setDaemonOk(true);
      setDaemonErr(null);
    } catch (err) {
      setDaemonOk(false);
      setDaemonErr((err as Error).message || "Unable to reach file-share daemon.");
    }
  }, [activeRootId]);

  useEffect(() => {
    void refreshMeta();
  }, [refreshMeta]);

  const activeRoot = roots.find((r) => r.id === activeRootId) ?? null;
  const readOnly = activeRoot?.read_only ?? false;

  const uploadFiles = useCallback(
    async (files: FileList | null) => {
      if (!files || files.length === 0 || !activeRootId || readOnly) return;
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
        notify(`Uploaded ${files.length} file(s).`);
        setReloadTick((t) => t + 1);
      } catch (err) {
        notify((err as Error).message || "Upload failed.", true);
      } finally {
        setUploading(false);
      }
    },
    [activeRootId, currentPath, readOnly, notify],
  );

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
      notify("Folder created.");
      setReloadTick((t) => t + 1);
    } catch (err) {
      notify((err as Error).message || "Failed to create folder.", true);
    }
  }

  async function handleCreateShare(e: React.FormEvent) {
    e.preventDefault();
    if (!shareModalTarget) return;
    setCreatingShare(true);
    try {
      await api("/shares", {
        method: "POST",
        body: JSON.stringify({
          root_id: activeRootId,
          rel_path: shareModalTarget.relPath,
          kind: shareModalTarget.isDir ? shareKind : "download",
          allow_delete: shareModalTarget.isDir && shareKind !== "download" ? shareAllowDelete : false,
          password: sharePassword.trim() || null,
          expires_in_hours: shareExpiryHours ? Number(shareExpiryHours) : null,
        }),
      });
      setShareModalTarget(null);
      setShareAllowDelete(false);
      setSharePassword("");
      await refreshMeta();
      setTab("shares");
      notify("Public share link created.");
    } catch (err) {
      notify((err as Error).message || "Failed to create share link.", true);
    } finally {
      setCreatingShare(false);
    }
  }

  async function executeConfirm() {
    if (!confirmState) return;
    setConfirmBusy(true);
    try {
      await confirmState.onConfirm();
      setConfirmState(null);
    } catch (err) {
      notify((err as Error).message || "Action failed.", true);
    } finally {
      setConfirmBusy(false);
    }
  }

  return (
    <div className="h-dvh flex flex-col lg:flex-row bg-[var(--bg-surface)] text-[var(--ink-primary)] overflow-hidden">
      {/* Secondary File Browser Sidebar (matching PaneRust FilesView) */}
      <aside className="lg:w-56 lg:shrink-0 border-b lg:border-b-0 lg:border-r border-[var(--border-subtle)] bg-[var(--bg-canvas)]/70 p-3 flex flex-col justify-between gap-4 overflow-y-auto">
        <div className="space-y-4">
          <input
            ref={fileInputRef}
            type="file"
            multiple
            className="hidden"
            onChange={(e) => {
              void uploadFiles(e.target.files);
              e.target.value = "";
            }}
          />

          <div className="grid grid-cols-2 lg:grid-cols-1 gap-2">
            <button
              type="button"
              disabled={uploading || readOnly || daemonOk === false}
              onClick={() => {
                if (tab !== "files") setTab("files");
                fileInputRef.current?.click();
              }}
              className="w-full h-9 px-3 rounded-[2px] border border-[var(--accent-sage-ink)] bg-[var(--accent-sage)] text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 hover:bg-[#2F5039] cursor-pointer disabled:opacity-50"
            >
              <Upload size={14} strokeWidth={1.75} />
              <span>{uploading ? "Uploading..." : "Upload File"}</span>
            </button>
            <button
              type="button"
              disabled={readOnly || daemonOk === false}
              onClick={() => {
                if (tab !== "files") setTab("files");
                setMkdirName("");
                setMkdirOpen(true);
              }}
              className="w-full h-9 px-3 rounded-[2px] border border-[var(--border-strong)] bg-[var(--bg-surface)] text-[var(--ink-primary)] text-xs font-semibold inline-flex items-center justify-center gap-1.5 hover:bg-[var(--bg-subtle)] cursor-pointer disabled:opacity-50"
            >
              <FolderPlus size={14} strokeWidth={1.75} />
              <span>New Folder</span>
            </button>
          </div>

          {/* Storage Roots */}
          <div className="space-y-1">
            <p className="px-2 text-[11px] font-semibold uppercase tracking-wider text-[var(--ink-secondary)] m-0">
              Storage Roots
            </p>
            {roots.map((r, idx) => {
              const active = tab === "files" && activeRootId === r.id;
              return (
                <button
                  key={r.id}
                  type="button"
                  onClick={() => {
                    setTab("files");
                    if (activeRootId !== r.id) {
                      setActiveRootId(r.id);
                      setCurrentPath("");
                    }
                  }}
                  className={`w-full px-2.5 py-1.5 rounded-[2px] flex items-center justify-between gap-2 text-xs font-medium cursor-pointer transition-colors border-0 text-left ${
                    active
                      ? "bg-[var(--accent-sage-soft)] text-[var(--accent-sage-ink)]"
                      : "bg-transparent text-[var(--ink-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--ink-primary)]"
                  }`}
                >
                  <span className="inline-flex items-center gap-2 min-w-0">
                    {idx === 0 ? (
                      <Home size={14} strokeWidth={1.75} className="shrink-0" />
                    ) : (
                      <Folder size={14} strokeWidth={1.75} className="shrink-0" />
                    )}
                    <span className="truncate">{r.label}</span>
                  </span>
                  {r.read_only && (
                    <span className="text-[10px] font-mono-num text-[var(--accent-amber)] shrink-0">
                      RO
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          {/* Sharing & Config */}
          <div className="space-y-1 pt-2 border-t border-[var(--border-subtle)]">
            <p className="px-2 text-[11px] font-semibold uppercase tracking-wider text-[var(--ink-secondary)] m-0">
              Sharing
            </p>
            <button
              type="button"
              onClick={() => setTab("shares")}
              className={`w-full px-2.5 py-1.5 rounded-[2px] flex items-center justify-between gap-2 text-xs font-medium cursor-pointer transition-colors border-0 text-left ${
                tab === "shares"
                  ? "bg-[var(--accent-sage-soft)] text-[var(--accent-sage-ink)]"
                  : "bg-transparent text-[var(--ink-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--ink-primary)]"
              }`}
            >
              <span className="inline-flex items-center gap-2">
                <Link2 size={14} strokeWidth={1.75} />
                <span>Shared Links</span>
              </span>
              <span className="font-mono-num text-[11px] opacity-80">{shares.length}</span>
            </button>
            <button
              type="button"
              onClick={() => setTab("roots")}
              className={`w-full px-2.5 py-1.5 rounded-[2px] flex items-center justify-between gap-2 text-xs font-medium cursor-pointer transition-colors border-0 text-left ${
                tab === "roots"
                  ? "bg-[var(--accent-sage-soft)] text-[var(--accent-sage-ink)]"
                  : "bg-transparent text-[var(--ink-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--ink-primary)]"
              }`}
            >
              <span className="inline-flex items-center gap-2">
                <FolderCog size={14} strokeWidth={1.75} />
                <span>Manage Roots</span>
              </span>
              <span className="font-mono-num text-[11px] opacity-80">{roots.length}</span>
            </button>
          </div>
        </div>

        {/* Footer Daemon Status */}
        <div className="pt-2 border-t border-[var(--border-subtle)]">
          <StatusBadge
            tone={daemonOk === true ? "sage" : daemonOk === false ? "rust" : "neutral"}
            label={
              daemonOk === true
                ? "Daemon Active · :9923"
                : daemonOk === false
                  ? "Daemon Offline"
                  : "Checking daemon..."
            }
          />
        </div>
      </aside>

      {/* Main Content Area */}
      <main className="flex-1 min-w-0 flex flex-col overflow-hidden">
        {daemonOk === false && daemonErr ? (
          <div className="p-6">
            <h2 className="text-sm font-semibold text-[var(--ink-primary)] m-0">
              Connecting to panerust-file-share daemon...
            </h2>
            <p className="text-xs text-[var(--ink-secondary)] mt-1 mb-3">{daemonErr}</p>
            <button
              type="button"
              onClick={() => void refreshMeta()}
              className="inline-flex items-center gap-1.5 h-8 px-3 rounded-[2px] border border-[var(--accent-sage-ink)] bg-[var(--accent-sage)] text-white text-xs font-semibold cursor-pointer"
            >
              <RefreshCw size={13} />
              <span>Retry</span>
            </button>
          </div>
        ) : tab === "shares" ? (
          <SharesTab
            shares={shares}
            onChanged={refreshMeta}
            onConfirmAction={setConfirmState}
            onNotify={notify}
          />
        ) : tab === "roots" ? (
          <RootsTab
            roots={roots}
            onChanged={refreshMeta}
            onConfirmAction={setConfirmState}
            onNotify={notify}
          />
        ) : (
          <FilesTab
            rootId={activeRootId}
            rootLabel={activeRoot?.label ?? activeRootId}
            currentPath={currentPath}
            reloadTick={reloadTick}
            onPathChange={setCurrentPath}
            onDropUpload={(files) => void uploadFiles(files)}
            onShareTarget={(t) => {
              setShareModalTarget(t);
              setShareKind("download");
              setShareAllowDelete(false);
              setSharePassword("");
            }}
            onConfirmAction={setConfirmState}
            onNotify={notify}
          />
        )}
      </main>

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
        open={shareModalTarget !== null}
        title={`Create Share Link: ${shareModalTarget?.name ?? ""}`}
        onClose={() => setShareModalTarget(null)}
        maxWidth="max-w-md"
      >
        {shareModalTarget && (
          <form onSubmit={handleCreateShare} className="space-y-3">
            <div>
              <label className="block text-[11px] font-semibold text-[var(--ink-secondary)] mb-1">
                Share Mode
              </label>
              <select
                value={shareModalTarget.isDir ? shareKind : "download"}
                disabled={!shareModalTarget.isDir}
                onChange={(e) => setShareKind(e.target.value as "download" | "drop" | "collab")}
                className="h-9 w-full px-2.5 rounded-[2px] border border-[var(--border-subtle)] text-xs"
              >
                <option value="download">Download (Read-Only)</option>
                {shareModalTarget.isDir && (
                  <>
                    <option value="drop">Blind Drop (Upload-Only, hides existing files)</option>
                    <option value="collab">Collab (Browse, Download &amp; Upload)</option>
                  </>
                )}
              </select>
            </div>

            {shareModalTarget.isDir && shareKind === "collab" && (
              <label className="flex items-start gap-2 text-xs text-[var(--ink-primary)] cursor-pointer p-2.5 bg-[var(--bg-canvas)] border border-[var(--border-subtle)] rounded-[2px]">
                <input
                  type="checkbox"
                  checked={shareAllowDelete}
                  onChange={(e) => setShareAllowDelete(e.target.checked)}
                  className="mt-0.5 accent-[var(--accent-sage)]"
                />
                <span>
                  <strong className="block">Allow recipients to delete files</strong>
                  <span className="text-[11px] text-[var(--ink-secondary)]">
                    Adds a Delete button on the public share page for this folder.
                  </span>
                </span>
              </label>
            )}

            <div>
              <label className="block text-[11px] font-semibold text-[var(--ink-secondary)] mb-1">
                Password (optional)
              </label>
              <input
                type="password"
                value={sharePassword}
                onChange={(e) => setSharePassword(e.target.value)}
                placeholder="Leave blank for open link"
                className="h-9 w-full px-2.5 rounded-[2px] border border-[var(--border-subtle)] text-xs"
              />
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-[var(--ink-secondary)] mb-1">
                Expiration
              </label>
              <select
                value={shareExpiryHours}
                onChange={(e) => setShareExpiryHours(e.target.value)}
                className="h-9 w-full px-2.5 rounded-[2px] border border-[var(--border-subtle)] text-xs"
              >
                <option value="24">24 hours</option>
                <option value="168">7 days</option>
                <option value="720">30 days</option>
                <option value="">No expiry</option>
              </select>
            </div>

            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setShareModalTarget(null)}
                className="h-8 px-3 rounded-[2px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-xs font-semibold cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={creatingShare}
                className="h-8 px-4 rounded-[2px] border border-[var(--accent-sage-ink)] bg-[var(--accent-sage)] text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
              >
                {creatingShare ? "Creating..." : "Create Link"}
              </button>
            </div>
          </form>
        )}
      </Modal>

      <ConfirmModal
        open={confirmState !== null}
        title={confirmState?.title || ""}
        message={confirmState?.message || ""}
        busy={confirmBusy}
        onCancel={() => setConfirmState(null)}
        onConfirm={executeConfirm}
      />

      {toast && (
        <div
          role="status"
          className={`fixed bottom-4 right-4 z-50 flex items-center gap-2 px-3.5 py-2.5 rounded-[4px] border shadow-md text-xs font-medium ${
            toast.isError
              ? "bg-[var(--accent-rust-soft)] border-[var(--accent-rust-border)] text-[var(--accent-rust)]"
              : "bg-[var(--bg-surface)] border-[var(--accent-sage-border)] text-[var(--accent-sage-ink)]"
          }`}
        >
          <span>{toast.text}</span>
          <button
            type="button"
            aria-label="Dismiss notification"
            onClick={() => setToast(null)}
            className="bg-transparent border-0 p-0.5 text-current opacity-70 hover:opacity-100 cursor-pointer"
          >
            <X size={13} />
          </button>
        </div>
      )}
    </div>
  );
}
