import { useCallback, useEffect, useState } from "react";
import { Folder, FolderCog, Link2, RefreshCw, Share2, X } from "lucide-react";
import type { RootEntry, ShareEntry } from "./types";
import { api } from "./api";
import { ConfirmModal, Modal, StatusBadge } from "./components/UiPrimitives";
import { FilesTab } from "./views/FilesTab";
import { SharesTab } from "./views/SharesTab";
import { RootsTab } from "./views/RootsTab";

type Tab = "files" | "shares" | "roots";

export function App() {
  const [tab, setTab] = useState<Tab>("files");
  const [roots, setRoots] = useState<RootEntry[]>([]);
  const [activeRootId, setActiveRootId] = useState("default");
  const [shares, setShares] = useState<ShareEntry[]>([]);
  const [daemonOk, setDaemonOk] = useState<boolean | null>(null);
  const [daemonErr, setDaemonErr] = useState<string | null>(null);

  const [shareModalTarget, setShareModalTarget] = useState<{
    relPath: string;
    name: string;
    isDir: boolean;
  } | null>(null);
  const [shareKind, setShareKind] = useState<"download" | "drop" | "collab">("download");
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

  useEffect(() => {
    if (window.parent === window) return;
    const postHeight = () => {
      const h = document.documentElement.scrollHeight;
      window.parent.postMessage({ type: "panerust:resize", height: h }, window.location.origin);
    };
    postHeight();
    const ro = new ResizeObserver(postHeight);
    ro.observe(document.body);
    return () => ro.disconnect();
  }, []);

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
          password: sharePassword.trim() || null,
          expires_in_hours: shareExpiryHours ? Number(shareExpiryHours) : null,
        }),
      });
      setShareModalTarget(null);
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
    <div className="min-h-screen bg-[var(--bg-canvas)] text-[var(--ink-primary)] p-3 sm:p-4">
      <header className="bg-[var(--bg-surface)] border border-[var(--border-subtle)] rounded-[4px] px-3.5 py-2.5 mb-3 flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-2">
            <Share2 size={16} className="text-[var(--accent-sage)]" />
            <strong className="text-[13.5px] font-semibold">File Share</strong>
          </div>

          <nav className="flex items-center gap-1" aria-label="File Share navigation">
            {(
              [
                ["files", "Files", Folder],
                ["shares", `Shares (${shares.length})`, Link2],
                ["roots", `Roots (${roots.length})`, FolderCog],
              ] as const
            ).map(([key, label, Icon]) => (
              <button
                key={key}
                type="button"
                onClick={() => setTab(key)}
                className={`inline-flex items-center gap-1.5 h-8 px-2.5 rounded-[2px] text-xs font-semibold border cursor-pointer transition-colors ${
                  tab === key
                    ? "bg-[var(--accent-sage-soft)] border-[var(--accent-sage-border)] text-[var(--accent-sage-ink)]"
                    : "bg-transparent border-transparent text-[var(--ink-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--ink-primary)]"
                }`}
              >
                <Icon size={13} />
                <span>{label}</span>
              </button>
            ))}
          </nav>
        </div>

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
      </header>

      <main>
        {daemonOk === false && daemonErr ? (
          <div className="bg-[var(--bg-surface)] border border-[var(--border-subtle)] rounded-[4px] p-5">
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
            roots={roots}
            activeRootId={activeRootId}
            onChangeRoot={setActiveRootId}
            onShareTarget={(t) => {
              setShareModalTarget(t);
              setShareKind("download");
              setSharePassword("");
            }}
            onConfirmAction={setConfirmState}
            onNotify={notify}
          />
        )}
      </main>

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
