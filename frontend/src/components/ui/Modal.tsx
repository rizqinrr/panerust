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
  md: "max-w-md",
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
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-[#182019]/55"
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
      onClick={() => !busy && onClose()}
    >
      <div
        className={`w-full ${SIZE_CLASSES[size]} bg-[var(--bg-surface)] border border-[var(--border-strong)] rounded-[4px] shadow-[0_6px_0_rgba(24,32,25,0.22)] overflow-hidden`}
        onClick={(e) => e.stopPropagation()}
      >
        <header className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 border-b border-[var(--border-subtle)] bg-[var(--bg-subtle)]">
          <div className="flex items-center gap-2 min-w-0">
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
            className="btn btn-ghost btn-sm !min-h-[36px] !px-2"
          >
            <X size={16} aria-hidden="true" />
          </button>
        </header>
        {children}
      </div>
    </div>
  );
}
