import { useEffect, useState } from "react";
import { AlertCircle, CheckCircle2, Info, X } from "lucide-react";

export type ToastKind = "success" | "error" | "info";

export interface ToastItem {
  id: number;
  kind: ToastKind;
  text: string;
}

type ToastListener = (item: ToastItem) => void;

const listeners = new Set<ToastListener>();
let nextToastId = 1;

export function pushToast(kind: ToastKind, text: string) {
  const item: ToastItem = { id: nextToastId++, kind, text };
  listeners.forEach((fn) => fn(item));
}

export function ToastViewport() {
  const [items, setItems] = useState<ToastItem[]>([]);

  useEffect(() => {
    const onToast: ToastListener = (item) => {
      setItems((prev) => [...prev.slice(-3), item]);
      const duration = item.kind === "error" ? 6000 : 3200;
      window.setTimeout(() => {
        setItems((prev) => prev.filter((t) => t.id !== item.id));
      }, duration);
    };
    listeners.add(onToast);
    return () => {
      listeners.delete(onToast);
    };
  }, []);

  if (items.length === 0) return null;

  return (
    <aside
      aria-live="polite"
      className="fixed bottom-20 right-4 md:bottom-5 md:right-5 z-50 w-[min(360px,calc(100vw-2rem))] space-y-2 pointer-events-none"
    >
      {items.map((item) => {
        const toneClass =
          item.kind === "success"
            ? "bg-[var(--sage-soft)] border-[var(--sage-border)] text-[var(--sage-ink)]"
            : item.kind === "error"
              ? "bg-[var(--rust-soft)] border-[var(--rust-border)] text-[var(--rust-ink)]"
              : "bg-[var(--bg-surface)] border-[var(--border-subtle)] text-[var(--ink-primary)]";

        return (
          <div
            key={item.id}
            role="status"
            className={`pointer-events-auto p-3.5 rounded-[4px] border shadow-[0_12px_32px_-8px_rgba(24,32,25,0.22)] flex items-start justify-between gap-3 ${toneClass}`}
          >
            <div className="flex items-start gap-2.5 text-xs leading-relaxed">
              {item.kind === "success" ? (
                <CheckCircle2 size={15} className="shrink-0 mt-0.5" aria-hidden="true" />
              ) : item.kind === "error" ? (
                <AlertCircle size={15} className="shrink-0 mt-0.5" aria-hidden="true" />
              ) : (
                <Info size={15} className="shrink-0 mt-0.5" aria-hidden="true" />
              )}
              <span className="font-medium">{item.text}</span>
            </div>
            <button
              type="button"
              onClick={() => setItems((prev) => prev.filter((t) => t.id !== item.id))}
              aria-label="Dismiss notification"
              className="w-6 h-6 rounded-[2px] inline-flex items-center justify-center hover:bg-black/5 cursor-pointer shrink-0"
            >
              <X size={13} aria-hidden="true" />
            </button>
          </div>
        );
      })}
    </aside>
  );
}
