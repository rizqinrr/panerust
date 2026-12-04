import { useEffect, type ReactNode } from "react";
import { X } from "lucide-react";

interface ModalProps {
  open: boolean;
  title: string;
  titleId: string;
  size?: "sm" | "md" | "lg";
  busy?: boolean;
  headerExtra?: ReactNode;
  onClose: () => void;
  children: ReactNode;
}

const SIZE_CLASSES: Record<NonNullable<ModalProps["size"]>, string> = {
  sm: "max-w-sm",
  md: "max-w-lg",
  lg: "max-w-4xl",
};

export function Modal({
  open,
  title,
  titleId,
  size = "md",
  busy = false,
  headerExtra,
  onClose,
  children,
}: ModalProps) {
  useEffect(() => {
    if (!open) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !busy) {
        onClose();
      }
    };
    window.addEventListener("keydown", handleKey);
    return () => window.removeEventListener("keydown", handleKey);
  }, [open, busy, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#182019]/50 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
      onClick={() => !busy && onClose()}
    >
      <div
        className={`w-full ${SIZE_CLASSES[size]} max-h-[88dvh] flex flex-col bg-[var(--bg-surface)] border border-[var(--border-subtle)] rounded-[8px] shadow-[0_20px_50px_-12px_rgba(24,32,25,0.28)] overflow-hidden`}
        onClick={(e) => e.stopPropagation()}
      >
        <header className="flex items-center justify-between gap-3 px-5 py-3.5 border-b border-[var(--border-subtle)] bg-[var(--bg-surface)] shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <h3 id={titleId} className="text-base font-semibold text-[var(--ink-primary)] truncate">
              {title}
            </h3>
            {headerExtra}
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={busy}
            aria-label="Tutup dialog"
            className="w-8 h-8 rounded-[4px] inline-flex items-center justify-center text-[var(--ink-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--ink-primary)] active:translate-y-px cursor-pointer transition-colors disabled:opacity-50"
          >
            <X size={16} aria-hidden="true" />
          </button>
        </header>
        <div className="p-5 overflow-y-auto flex-1">{children}</div>
      </div>
    </div>
  );
}
