import { AlertCircle, CheckCircle2, Loader2, X } from "lucide-react";
import { formatBytes } from "../../lib/format";
import { Button } from "../../components/ui/Button";

export interface ActiveUploadState {
  fileName: string;
  index: number;
  totalFiles: number;
  loadedBytes: number;
  totalBytes: number;
  percent: number;
}

export interface UploadToastNotice {
  kind: "success" | "error";
  text: string;
}

interface UploadQueueProps {
  active: ActiveUploadState | null;
  notice: UploadToastNotice | null;
  onCancel: () => void;
  onDismissNotice: () => void;
}

export function UploadQueue({
  active,
  notice,
  onCancel,
  onDismissNotice,
}: UploadQueueProps) {
  if (!active && !notice) return null;

  return (
    <aside
      aria-live="polite"
      className="fixed bottom-20 right-4 md:bottom-5 md:right-5 z-40 w-[min(360px,calc(100vw-2rem))] space-y-2"
    >
      {active && (
        <div className="p-4 bg-[var(--bg-surface)] border border-[var(--sage-border)] rounded-[4px] shadow-[0_12px_32px_-8px_rgba(24,32,25,0.25)] space-y-2.5">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-start gap-2.5 min-w-0">
              <Loader2
                size={16}
                strokeWidth={2}
                className="text-[var(--sage-primary)] animate-spin shrink-0 mt-0.5"
                aria-hidden="true"
              />
              <div className="min-w-0">
                <p className="text-xs font-semibold text-[var(--sage-ink)]">
                  Uploading {active.index + 1} of {active.totalFiles} files
                </p>
                <p className="text-xs font-mono-num text-[var(--ink-primary)] truncate mt-0.5">
                  {active.fileName}
                </p>
              </div>
            </div>
            <Button variant="danger" size="sm" onClick={onCancel}>
              <X size={13} strokeWidth={1.75} aria-hidden="true" />
              <span>Cancel</span>
            </Button>
          </div>

          <div className="w-full h-2 bg-[var(--bg-subtle)] border border-[var(--border-subtle)] rounded-[2px] overflow-hidden">
            <div
              className="h-full bg-[var(--sage-primary)] transition-[width] duration-150"
              style={{ width: `${Math.min(100, Math.max(0, active.percent))}%` }}
            />
          </div>

          <div className="flex justify-between text-xs font-mono-num text-[var(--ink-secondary)]">
            <span>
              {formatBytes(active.loadedBytes)} / {formatBytes(active.totalBytes)}
            </span>
            <span className="font-semibold text-[var(--sage-ink)]">{active.percent}%</span>
          </div>
        </div>
      )}

      {!active && notice && (
        <div
          role="status"
          className={`p-3.5 rounded-[4px] border shadow-[0_12px_32px_-8px_rgba(24,32,25,0.22)] flex items-start justify-between gap-3 ${
            notice.kind === "success"
              ? "bg-[var(--sage-soft)] border-[var(--sage-border)] text-[var(--sage-ink)]"
              : "bg-[var(--rust-soft)] border-[var(--rust-border)] text-[var(--rust-ink)]"
          }`}
        >
          <div className="flex items-start gap-2.5 text-xs leading-relaxed">
            {notice.kind === "success" ? (
              <CheckCircle2 size={16} className="shrink-0 mt-0.5" aria-hidden="true" />
            ) : (
              <AlertCircle size={16} className="shrink-0 mt-0.5" aria-hidden="true" />
            )}
            <span className="font-medium">{notice.text}</span>
          </div>
          <button
            type="button"
            onClick={onDismissNotice}
            aria-label="Dismiss notification"
            className="w-7 h-7 rounded-[2px] inline-flex items-center justify-center hover:bg-black/5 cursor-pointer shrink-0"
          >
            <X size={14} aria-hidden="true" />
          </button>
        </div>
      )}
    </aside>
  );
}
