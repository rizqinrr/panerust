import { useState } from "react";
import { FolderGit2, Plus, Trash2 } from "lucide-react";
import type { RootEntry } from "../types";
import { api } from "../api";
import { StatusBadge } from "../components/UiPrimitives";

interface RootsTabProps {
  roots: RootEntry[];
  onChanged: () => Promise<void>;
  onConfirmAction: (opts: {
    title: string;
    message: string;
    onConfirm: () => Promise<void>;
  }) => void;
  onNotify: (msg: string, isError?: boolean) => void;
}

export function RootsTab({
  roots,
  onChanged,
  onConfirmAction,
  onNotify,
}: RootsTabProps) {
  const [id, setId] = useState("");
  const [label, setLabel] = useState("");
  const [hostPath, setHostPath] = useState("");
  const [readOnly, setReadOnly] = useState(false);
  const [busy, setBusy] = useState(false);

  async function handleAdd(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      await api("/roots", {
        method: "POST",
        body: JSON.stringify({
          id: id.trim(),
          label: label.trim(),
          host_path: hostPath.trim(),
          read_only: readOnly,
        }),
      });
      setId("");
      setLabel("");
      setHostPath("");
      setReadOnly(false);
      await onChanged();
      onNotify("Root directory added.");
    } catch (err) {
      onNotify((err as Error).message || "Failed to add root directory.", true);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-3">
      <section className="bg-[var(--bg-surface)] border border-[var(--border-subtle)] rounded-[4px] p-4">
        <h2 className="text-[14px] font-semibold text-[var(--ink-primary)] m-0">
          Add Storage Root
        </h2>
        <p className="text-xs text-[var(--ink-secondary)] mt-0.5 mb-3">
          Expose an existing host directory (or create a new one) inside File Share.
        </p>

        <form onSubmit={handleAdd} className="grid grid-cols-1 sm:grid-cols-4 gap-2.5 items-end">
          <div>
            <label className="block text-[11px] font-semibold text-[var(--ink-secondary)] mb-1">
              ID (slug)
            </label>
            <input
              required
              value={id}
              onChange={(e) => setId(e.target.value)}
              placeholder="shared"
              className="h-8 w-full px-2.5 rounded-[2px] border border-[var(--border-subtle)] text-xs font-mono-num"
            />
          </div>
          <div>
            <label className="block text-[11px] font-semibold text-[var(--ink-secondary)] mb-1">
              Display Label
            </label>
            <input
              required
              value={label}
              onChange={(e) => setLabel(e.target.value)}
              placeholder="Team Shared Drive"
              className="h-8 w-full px-2.5 rounded-[2px] border border-[var(--border-subtle)] text-xs"
            />
          </div>
          <div>
            <label className="block text-[11px] font-semibold text-[var(--ink-secondary)] mb-1">
              Host Directory Path
            </label>
            <input
              required
              value={hostPath}
              onChange={(e) => setHostPath(e.target.value)}
              placeholder="/opt/panerust/shared"
              className="h-8 w-full px-2.5 rounded-[2px] border border-[var(--border-subtle)] text-xs font-mono-num"
            />
          </div>
          <div className="flex items-center gap-2">
            <label className="inline-flex items-center gap-1.5 text-xs text-[var(--ink-primary)] cursor-pointer">
              <input
                type="checkbox"
                checked={readOnly}
                onChange={(e) => setReadOnly(e.target.checked)}
                className="accent-[var(--accent-sage)]"
              />
              <span>Read-Only</span>
            </label>
            <button
              type="submit"
              disabled={busy}
              className="ml-auto inline-flex items-center gap-1 h-8 px-3 rounded-[2px] border border-[var(--accent-sage-ink)] bg-[var(--accent-sage)] text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
            >
              <Plus size={13} />
              <span>{busy ? "Adding..." : "Add Root"}</span>
            </button>
          </div>
        </form>
      </section>

      <section className="bg-[var(--bg-surface)] border border-[var(--border-subtle)] rounded-[4px] p-4">
        <h2 className="text-[14px] font-semibold text-[var(--ink-primary)] m-0 mb-2.5">
          Configured Roots ({roots.length})
        </h2>
        <div className="space-y-2">
          {roots.map((r) => (
            <div
              key={r.id}
              className="px-3 py-2.5 bg-[var(--bg-canvas)]/60 border border-[var(--border-subtle)] rounded-[4px] flex flex-wrap items-center justify-between gap-2"
            >
              <div className="flex items-center gap-2 min-w-0">
                <FolderGit2 size={15} className="text-[var(--accent-sage)] shrink-0" />
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <strong className="text-xs text-[var(--ink-primary)]">{r.label}</strong>
                    <StatusBadge tone="neutral" label={r.id} />
                    {r.read_only && <StatusBadge tone="amber" label="Read-Only" />}
                  </div>
                  <p className="text-[11px] font-mono-num text-[var(--ink-secondary)] m-0 truncate">
                    {r.host_path}
                  </p>
                </div>
              </div>

              {roots.length > 1 && (
                <button
                  type="button"
                  onClick={() =>
                    onConfirmAction({
                      title: "Remove Root",
                      message: `Unregister root "${r.label}" from File Share? Files on disk will NOT be deleted, but active shares on this root will be revoked.`,
                      onConfirm: async () => {
                        await api(`/roots/${encodeURIComponent(r.id)}`, { method: "DELETE" });
                        await onChanged();
                        onNotify(`Root "${r.label}" removed.`);
                      },
                    })
                  }
                  title="Remove root"
                  aria-label={`Remove ${r.label}`}
                  className="inline-flex items-center justify-center w-8 h-8 rounded-[2px] border border-[var(--accent-rust-border)] bg-[var(--accent-rust-soft)] text-[var(--accent-rust)] cursor-pointer"
                >
                  <Trash2 size={13} />
                </button>
              )}
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
