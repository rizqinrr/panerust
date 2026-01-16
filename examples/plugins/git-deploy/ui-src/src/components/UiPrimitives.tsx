import { useState } from "react";
import { Check, Copy, Loader2, X } from "lucide-react";
import { copyToClipboard } from "../api";

export function StatusDot({ status }: { status: string }) {
  const s = (status || "").toLowerCase();
  const color =
    s === "running" || s === "active" || s === "success"
      ? "bg-[#3d6348]"
      : s === "failed" || s === "error"
        ? "bg-[#a8431e]"
        : s === "deploying" || s === "building"
          ? "bg-[#b07d14] animate-pulse"
          : "bg-[#8d968e]";
  return <span className={`inline-block w-2 h-2 rounded-full shrink-0 ${color}`} />;
}

export function StatusBadge({ status, label }: { status: string; label?: string }) {
  const s = (status || "").toLowerCase();
  const cls =
    s === "running" || s === "active" || s === "success"
      ? "bg-[var(--accent-sage-soft)] text-[var(--accent-sage-ink)] border-[var(--accent-sage-border)]"
      : s === "failed" || s === "error"
        ? "bg-[var(--accent-rust-soft)] text-[var(--accent-rust)] border-[var(--accent-rust-border)]"
        : s === "deploying" || s === "building"
          ? "bg-[var(--accent-amber-soft)] text-[var(--accent-amber)] border-[var(--accent-amber-border)]"
          : "bg-[var(--bg-subtle)] text-[var(--ink-secondary)] border-[var(--border-subtle)]";
  return (
    <span
      className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-[2px] border text-[11px] font-mono-num font-semibold ${cls}`}
    >
      {label ?? status}
    </span>
  );
}

export function CopyButton({ text, title = "Copy" }: { text: string; title?: string }) {
  const [copied, setCopied] = useState(false);

  async function handleCopy() {
    const ok = await copyToClipboard(text);
    if (ok) {
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    }
  }

  return (
    <button
      type="button"
      onClick={handleCopy}
      title={copied ? "Copied" : title}
      aria-label={copied ? "Copied" : title}
      className={`inline-flex items-center justify-center w-8 h-8 rounded-[2px] border transition-colors cursor-pointer shrink-0 active:translate-y-px ${
        copied
          ? "bg-[var(--accent-sage-soft)] border-[var(--accent-sage-border)] text-[var(--accent-sage-ink)]"
          : "bg-[var(--bg-surface)] border-[var(--border-subtle)] text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] hover:bg-[var(--bg-subtle)]"
      }`}
    >
      {copied ? <Check size={14} strokeWidth={2.2} /> : <Copy size={14} strokeWidth={1.75} />}
    </button>
  );
}

export function Modal({
  open,
  title,
  onClose,
  maxWidth = "max-w-lg",
  children,
}: {
  open: boolean;
  title: string;
  onClose: () => void;
  maxWidth?: string;
  children: React.ReactNode;
}) {
  if (!open) return null;
  return (
    <div
      className="fixed inset-0 z-50 bg-[#182019]/45 flex items-center justify-center p-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
    >
      <div
        className={`w-full ${maxWidth} bg-[var(--bg-surface)] border border-[var(--border-subtle)] rounded-[4px] shadow-lg overflow-hidden`}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-2 px-4 py-3 border-b border-[var(--border-subtle)]">
          <h2 className="text-sm font-semibold text-[var(--ink-primary)] m-0">{title}</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close dialog"
            className="inline-flex items-center justify-center w-7 h-7 rounded-[2px] text-[var(--ink-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--ink-primary)] cursor-pointer"
          >
            <X size={15} />
          </button>
        </div>
        <div className="p-4 max-h-[75vh] overflow-y-auto">{children}</div>
      </div>
    </div>
  );
}

export function ConfirmModal({
  open,
  title,
  message,
  confirmLabel = "Confirm",
  danger = true,
  busy = false,
  onCancel,
  onConfirm,
}: {
  open: boolean;
  title: string;
  message: string;
  confirmLabel?: string;
  danger?: boolean;
  busy?: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  return (
    <Modal open={open} title={title} onClose={onCancel} maxWidth="max-w-md">
      <p className="text-[13px] text-[var(--ink-secondary)] leading-relaxed">{message}</p>
      <div className="flex items-center justify-end gap-2 mt-5">
        <button
          type="button"
          onClick={onCancel}
          disabled={busy}
          className="h-8 px-3 rounded-[2px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--ink-primary)] text-xs font-semibold hover:bg-[var(--bg-subtle)] cursor-pointer disabled:opacity-50"
        >
          Cancel
        </button>
        <button
          type="button"
          onClick={onConfirm}
          disabled={busy}
          className={`inline-flex items-center gap-1.5 h-8 px-3.5 rounded-[2px] border text-xs font-semibold cursor-pointer disabled:opacity-50 transition-colors ${
            danger
              ? "bg-[var(--accent-rust)] border-[#6F280F] text-white hover:bg-[#8C3515]"
              : "bg-[var(--accent-sage)] border-[var(--accent-sage-ink)] text-white hover:bg-[#2F5039]"
          }`}
        >
          {busy && <Loader2 size={13} className="animate-spin" />}
          <span>{busy ? "Processing..." : confirmLabel}</span>
        </button>
      </div>
    </Modal>
  );
}
