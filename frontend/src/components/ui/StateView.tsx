import { AlertTriangle, Inbox, Loader2 } from "lucide-react";
import { Button } from "./Button";

interface StateViewProps {
  kind: "loading" | "empty" | "error";
  title: string;
  description?: string;
  actionLabel?: string;
  onAction?: () => void;
}

export function StateView({ kind, title, description, actionLabel, onAction }: StateViewProps) {
  const isError = kind === "error";
  return (
    <div
      className={`p-6 rounded-[4px] border text-center flex flex-col items-center justify-center gap-2 ${
        isError
          ? "bg-[var(--rust-soft)] border-[var(--rust-border)] text-[var(--rust-ink)]"
          : "bg-[var(--bg-subtle)] border-[var(--border-subtle)] text-[var(--ink-secondary)]"
      }`}
      role={isError ? "alert" : "status"}
    >
      {kind === "loading" && (
        <Loader2 size={20} className="animate-spin text-[var(--sage-primary)]" aria-hidden="true" />
      )}
      {kind === "empty" && <Inbox size={20} className="text-[var(--ink-secondary)]" aria-hidden="true" />}
      {kind === "error" && <AlertTriangle size={20} className="text-[var(--rust-ink)]" aria-hidden="true" />}

      <p className={`text-sm font-medium ${isError ? "text-[var(--rust-ink)]" : "text-[var(--ink-primary)]"}`}>
        {title}
      </p>
      {description && <p className="text-xs max-w-md">{description}</p>}
      {actionLabel && onAction && (
        <div className="mt-2">
          <Button variant={isError ? "danger" : "secondary"} size="sm" onClick={onAction}>
            {actionLabel}
          </Button>
        </div>
      )}
    </div>
  );
}
