import type { ReactNode } from "react";

export type BadgeTone = "sage" | "rust" | "amber" | "neutral";

interface StatusBadgeProps {
  tone: BadgeTone;
  children: ReactNode;
  className?: string;
}

const TONE_CLASSES: Record<BadgeTone, string> = {
  sage: "bg-[var(--sage-soft)] text-[var(--sage-ink)] border-[#B7CEBC]",
  rust: "bg-[var(--rust-soft)] text-[var(--rust-ink)] border-[#E6B8A8]",
  amber: "bg-[var(--amber-soft)] text-[var(--amber-ink)] border-[#E4CFA3]",
  neutral: "bg-[var(--bg-subtle)] text-[var(--ink-secondary)] border-[var(--border-subtle)]",
};

export function StatusBadge({ tone, children, className = "" }: StatusBadgeProps) {
  return (
    <span
      className={`inline-flex items-center gap-1 px-2 py-0.5 text-xs font-medium rounded-[2px] border ${TONE_CLASSES[tone]} ${className}`.trim()}
    >
      {children}
    </span>
  );
}
