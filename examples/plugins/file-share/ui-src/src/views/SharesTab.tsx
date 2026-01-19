import { useState } from "react";
import { Activity, Code2, ExternalLink, Lock, RefreshCw, Trash2 } from "lucide-react";
import type { ShareEntry, ShareEventEntry } from "../types";
import { PUBLIC_BASE, api } from "../api";
import { CopyButton, Modal, StatusBadge } from "../components/UiPrimitives";

interface SharesTabProps {
  shares: ShareEntry[];
  onChanged: () => Promise<void>;
  onConfirmAction: (opts: {
    title: string;
    message: string;
    onConfirm: () => Promise<void>;
  }) => void;
  onNotify: (msg: string, isError?: boolean) => void;
}

export function SharesTab({
  shares,
  onChanged,
  onConfirmAction,
  onNotify,
}: SharesTabProps) {
  const [snippetTarget, setSnippetTarget] = useState<ShareEntry | null>(null);
  const [activityTarget, setActivityTarget] = useState<ShareEntry | null>(null);
  const [events, setEvents] = useState<ShareEventEntry[]>([]);
  const [loadingEvents, setLoadingEvents] = useState(false);
  const origin = window.location.origin;

  async function openActivity(share: ShareEntry) {
    setActivityTarget(share);
    setLoadingEvents(true);
    try {
      const list = await api<ShareEventEntry[]>(`/shares/${encodeURIComponent(share.token)}/events`);
      setEvents(list);
    } catch (err) {
      setEvents([]);
      onNotify((err as Error).message || "Failed to load share activity.", true);
    } finally {
      setLoadingEvents(false);
    }
  }

  return (
    <div className="flex-1 min-h-0 flex flex-col">
      <div className="px-4 py-3 border-b border-[var(--border-subtle)] shrink-0">
        <h2 className="text-sm font-semibold text-[var(--ink-primary)] m-0">
          Shared Links ({shares.length})
        </h2>
        <p className="text-xs text-[var(--ink-secondary)] mt-0.5 m-0">
          Public Download, Blind Drop, and Collab links accessible without a PaneRust admin login.
        </p>
      </div>

      <div className="flex-1 overflow-auto p-4">
        {shares.length === 0 ? (
          <p className="text-xs text-[var(--ink-secondary)] m-0">
            No active share links. Click the Share icon on any file or folder in a storage root.
          </p>
        ) : (
          <div className="space-y-2">
            {shares.map((s) => {
              const viewUrl = `${origin}/s/${s.token}`;
              const tone =
                s.kind === "download" ? "sage" : s.kind === "drop" ? "amber" : "neutral";
              return (
                <div
                  key={s.token}
                  className="p-3 bg-[var(--bg-canvas)]/60 border border-[var(--border-subtle)] rounded-[4px] flex flex-wrap items-center justify-between gap-2.5"
                >
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <strong className="text-xs font-semibold text-[var(--ink-primary)]">
                        {s.name}
                      </strong>
                      <StatusBadge tone={tone} label={s.kind.toUpperCase()} />
                      {s.allow_delete && <StatusBadge tone="rust" label="Allow Delete" />}
                      {s.has_password && (
                        <span className="inline-flex items-center gap-1 text-[11px] text-[var(--ink-secondary)]">
                          <Lock size={11} />
                          <span>Password</span>
                        </span>
                      )}
                    </div>
                    <p className="text-[11px] font-mono-num text-[var(--ink-secondary)] m-0 truncate">
                      {s.root_id}:/{s.rel_path} · {s.view_count} views · {s.download_count} downloads · {s.upload_count} uploads
                      {s.expires_at ? ` · expires ${s.expires_at.slice(0, 10)}` : " · no expiry"}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                    <CopyButton text={viewUrl} title="Copy public share URL" />
                    <a
                      href={viewUrl}
                      target="_blank"
                      rel="noreferrer"
                      title="Open public share page"
                      className="inline-flex items-center gap-1 h-8 px-2.5 rounded-[2px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-xs font-semibold text-[var(--ink-primary)] no-underline hover:bg-[var(--bg-subtle)]"
                    >
                      <span>Open</span>
                      <ExternalLink size={12} />
                    </a>
                    <button
                      type="button"
                      onClick={() => void openActivity(s)}
                      className="inline-flex items-center gap-1 h-8 px-2.5 rounded-[2px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-xs font-semibold text-[var(--ink-primary)] hover:bg-[var(--bg-subtle)] cursor-pointer"
                    >
                      <Activity size={13} />
                      <span>Activity</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setSnippetTarget(s)}
                      className="inline-flex items-center gap-1 h-8 px-2.5 rounded-[2px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-xs font-semibold text-[var(--ink-primary)] hover:bg-[var(--bg-subtle)] cursor-pointer"
                    >
                      <Code2 size={13} />
                      <span>API Snippet</span>
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        onConfirmAction({
                          title: "Revoke Share Link",
                          message: `Revoke share link for "${s.name}"? Anyone with this URL will immediately lose access.`,
                          onConfirm: async () => {
                            await api(`/shares/${encodeURIComponent(s.token)}`, {
                              method: "DELETE",
                            });
                            await onChanged();
                            onNotify("Share link revoked.");
                          },
                        })
                      }
                      title="Revoke"
                      aria-label={`Revoke ${s.name}`}
                      className="inline-flex items-center justify-center w-8 h-8 rounded-[2px] border border-[var(--accent-rust-border)] bg-[var(--accent-rust-soft)] text-[var(--accent-rust)] hover:bg-[#f7dfd7] cursor-pointer"
                    >
                      <Trash2 size={13} />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      <Modal
        open={snippetTarget !== null}
        title={`API Snippets: ${snippetTarget?.name ?? ""}`}
        onClose={() => setSnippetTarget(null)}
        maxWidth="max-w-2xl"
      >
        {snippetTarget && (
          <div className="space-y-3 text-xs">
            <p className="text-[var(--ink-secondary)] m-0">
              Use these commands to upload or download programmatically via this share token:
            </p>

            {snippetTarget.kind !== "download" && (
              <div className="space-y-1">
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-[var(--ink-primary)]">Upload (cURL)</span>
                  <CopyButton
                    text={`curl -X POST "${origin}${PUBLIC_BASE}/shares/${snippetTarget.token}/upload" -F "file=@./myfile.pdf"`}
                  />
                </div>
                <pre className="bg-[#161b17] text-[#e5ebe6] p-2.5 rounded-[4px] font-mono-num text-[11px] overflow-x-auto m-0">
                  {`curl -X POST "${origin}${PUBLIC_BASE}/shares/${snippetTarget.token}/upload" \\\n  -F "file=@./myfile.pdf"`}
                </pre>
              </div>
            )}

            {snippetTarget.kind !== "drop" && (() => {
              const dlCmd = `curl -LOJ "${origin}${PUBLIC_BASE}/shares/${snippetTarget.token}/download${snippetTarget.is_dir ? "?path=file.txt" : ""}"`;
              return (
                <div className="space-y-1">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-[var(--ink-primary)]">Download (cURL)</span>
                    <CopyButton text={dlCmd} />
                  </div>
                  <pre className="bg-[#161b17] text-[#e5ebe6] p-2.5 rounded-[4px] font-mono-num text-[11px] overflow-x-auto m-0">
                    {dlCmd}
                  </pre>
                </div>
              );
            })()}
          </div>
        )}
      </Modal>

      <Modal
        open={activityTarget !== null}
        title={`Visitor Activity: ${activityTarget?.name ?? ""}`}
        onClose={() => setActivityTarget(null)}
        maxWidth="max-w-3xl"
      >
        {activityTarget && (
          <div className="space-y-3 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-[var(--border-subtle)]">
              <div className="flex flex-wrap items-center gap-2">
                <StatusBadge tone="neutral" label={`${activityTarget.view_count} views`} />
                <StatusBadge tone="sage" label={`${activityTarget.download_count} downloads`} />
                <StatusBadge tone="amber" label={`${activityTarget.upload_count} uploads`} />
              </div>
              <button
                type="button"
                onClick={() => void openActivity(activityTarget)}
                className="inline-flex items-center gap-1 h-7 px-2.5 rounded-[2px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-xs font-semibold cursor-pointer hover:bg-[var(--bg-subtle)]"
              >
                <RefreshCw size={12} className={loadingEvents ? "animate-spin" : ""} />
                <span>Refresh</span>
              </button>
            </div>

            {loadingEvents ? (
              <p className="text-[var(--ink-secondary)]">Loading visitor logs...</p>
            ) : events.length === 0 ? (
              <p className="text-[var(--ink-secondary)]">No visitor events recorded yet.</p>
            ) : (
              <div className="overflow-x-auto border border-[var(--border-subtle)] rounded-[2px]">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="bg-[var(--bg-subtle)] text-[var(--ink-secondary)] border-b border-[var(--border-subtle)]">
                      <th className="py-2 px-2.5 font-semibold">Time</th>
                      <th className="py-2 px-2.5 font-semibold">Action</th>
                      <th className="py-2 px-2.5 font-semibold">IP Address</th>
                      <th className="py-2 px-2.5 font-semibold">Device / OS</th>
                      <th className="py-2 px-2.5 font-semibold">File</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--border-subtle)]">
                    {events.map((ev) => {
                      const actTone =
                        ev.action === "download"
                          ? "sage"
                          : ev.action === "upload"
                            ? "amber"
                            : ev.action === "delete" || ev.action === "unlock_failed"
                              ? "rust"
                              : "neutral";
                      return (
                        <tr key={ev.id} className="hover:bg-[var(--bg-canvas)]">
                          <td className="py-2 px-2.5 font-mono-num text-[var(--ink-secondary)] whitespace-nowrap">
                            {ev.created_at.replace("T", " ").slice(0, 19)}Z
                          </td>
                          <td className="py-2 px-2.5">
                            <StatusBadge tone={actTone} label={ev.action} />
                          </td>
                          <td className="py-2 px-2.5 font-mono-num text-[var(--ink-primary)] whitespace-nowrap">
                            {ev.client_ip || "-"}
                          </td>
                          <td
                            className="py-2 px-2.5 text-[var(--ink-primary)]"
                            title={`${ev.user_agent}${ev.accept_language ? ` | Lang: ${ev.accept_language}` : ""}`}
                          >
                            <div>{ev.device_summary || "-"}</div>
                            {ev.accept_language && (
                              <div className="text-[10px] font-mono-num text-[var(--ink-secondary)]">
                                {ev.accept_language}
                              </div>
                            )}
                          </td>
                          <td className="py-2 px-2.5 font-mono-num text-[var(--ink-secondary)] max-w-[200px] truncate">
                            {ev.file_path || "-"}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}
      </Modal>
    </div>
  );
}
