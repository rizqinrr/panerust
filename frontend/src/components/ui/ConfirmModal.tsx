import { useEffect, useState, type FormEvent } from "react";
import { X } from "lucide-react";
import { Button } from "./Button";

interface ConfirmModalProps {
  open: boolean;
  title: string;
  description: string;
  confirmLabel: string;
  danger?: boolean;
  /** Require typing an exact string (e.g. protected container name) before confirming. */
  requireExactText?: string;
  /** Require entering admin password before confirming (e.g. reboot / poweroff). */
  requirePassword?: boolean;
  busy?: boolean;
  error?: string | null;
  onConfirm: (input?: string) => void;
  onClose: () => void;
}

export function ConfirmModal({
  open,
  title,
  description,
  confirmLabel,
  danger = false,
  requireExactText,
  requirePassword = false,
  busy = false,
  error = null,
  onConfirm,
  onClose,
}: ConfirmModalProps) {
  const [inputValue, setInputValue] = useState("");

  useEffect(() => {
    if (!open) {
      setInputValue("");
      return;
    }
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !busy) {
        onClose();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [open, busy, onClose]);

  if (!open) return null;

  const isInputValid = requireExactText
    ? inputValue.trim() === requireExactText
    : requirePassword
      ? inputValue.length > 0
      : true;

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!isInputValid || busy) return;
    onConfirm(requirePassword || requireExactText ? inputValue : undefined);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#182019]/50"
      role="dialog"
      aria-modal="true"
      aria-labelledby="confirm-modal-title"
      onClick={() => !busy && onClose()}
    >
      <div
        className="w-full max-w-md bg-[var(--bg-surface)] border border-[var(--border-strong)] rounded-[4px] shadow-[0_6px_0_rgba(24,32,25,0.2)]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-4 py-3 border-b border-[var(--border-subtle)] bg-[var(--bg-subtle)]">
          <h3 id="confirm-modal-title" className="text-base font-semibold text-[var(--ink-primary)]">
            {title}
          </h3>
          <button
            type="button"
            onClick={onClose}
            disabled={busy}
            aria-label="Tutup dialog"
            className="btn btn-ghost btn-sm !min-h-[36px] !px-2"
          >
            <X size={16} aria-hidden="true" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-4 space-y-4">
          <p className="text-sm text-[var(--ink-primary)] leading-relaxed">{description}</p>

          {requireExactText && (
            <div>
              <label
                htmlFor="confirm-exact-input"
                className="block text-xs font-medium text-[var(--ink-secondary)] mb-1.5"
              >
                Ketik <span className="font-mono-num font-semibold text-[var(--rust-ink)]">{requireExactText}</span> untuk melanjutkan:
              </label>
              <input
                id="confirm-exact-input"
                type="text"
                autoFocus
                value={inputValue}
                onChange={(e) => setInputValue(e.target.value)}
                placeholder={requireExactText}
                className="w-full px-3 py-2 text-sm font-mono-num bg-[var(--bg-surface)] border border-[var(--border-strong)] rounded-[2px] text-[var(--ink-primary)]"
              />
            </div>
          )}

          {requirePassword && (
            <div>
              <label
                htmlFor="confirm-password-input"
                className="block text-xs font-medium text-[var(--ink-secondary)] mb-1.5"
              >
                Masukkan ulang password admin:
              </label>
              <input
                id="confirm-password-input"
                type="password"
                autoFocus
                autoComplete="current-password"
                value={inputValue}
                onChange={(e) => setInputValue(e.target.value)}
                placeholder="Password admin"
                className="w-full px-3 py-2 text-sm bg-[var(--bg-surface)] border border-[var(--border-strong)] rounded-[2px] text-[var(--ink-primary)]"
              />
            </div>
          )}

          {error && (
            <p className="p-2.5 text-xs font-medium text-[var(--rust-ink)] bg-[var(--rust-soft)] border border-[#E6B8A8] rounded-[2px]">
              {error}
            </p>
          )}

          <div className="flex flex-wrap justify-end gap-2 pt-2">
            <Button variant="secondary" onClick={onClose} disabled={busy}>
              Batal
            </Button>
            <Button
              type="submit"
              variant={danger ? "danger" : "primary"}
              disabled={!isInputValid || busy}
            >
              {busy ? "Memproses..." : confirmLabel}
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
}
