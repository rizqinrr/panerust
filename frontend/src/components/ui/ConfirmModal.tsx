import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import { AlertBanner } from "./AlertBanner";
import { Button } from "./Button";
import { Modal } from "./Modal";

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
  children?: ReactNode;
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
  children,
  onConfirm,
  onClose,
}: ConfirmModalProps) {
  const [inputValue, setInputValue] = useState("");

  useEffect(() => {
    if (!open) setInputValue("");
  }, [open]);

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
    <Modal open={open} title={title} titleId="confirm-modal-title" busy={busy} onClose={onClose}>
      <form onSubmit={handleSubmit} className="space-y-4">
        <p className="text-sm text-[var(--ink-primary)] leading-relaxed">{description}</p>

        {requireExactText && (
          <div>
            <label
              htmlFor="confirm-exact-input"
              className="block text-xs font-medium text-[var(--ink-secondary)] mb-1.5"
            >
              Type{" "}
              <span className="font-mono-num font-semibold text-[var(--rust-ink)]">
                {requireExactText}
              </span>{" "}
              to continue:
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
              Re-enter admin password:
            </label>
            <input
              id="confirm-password-input"
              type="password"
              autoFocus
              autoComplete="current-password"
              value={inputValue}
              onChange={(e) => setInputValue(e.target.value)}
              placeholder="Admin password"
              className="w-full px-3 py-2 text-sm bg-[var(--bg-surface)] border border-[var(--border-strong)] rounded-[2px] text-[var(--ink-primary)]"
            />
          </div>
        )}

        {children}

        {error && <AlertBanner tone="error">{error}</AlertBanner>}

        <div className="flex flex-wrap justify-end gap-2 pt-2">
          <Button variant="secondary" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button
            type="submit"
            variant={danger ? "danger" : "primary"}
            loading={busy}
            disabled={!isInputValid || busy}
          >
            {busy ? "Processing..." : confirmLabel}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
