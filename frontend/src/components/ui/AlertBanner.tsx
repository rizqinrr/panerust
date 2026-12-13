import type { ReactNode } from "react";

export type AlertTone = "success" | "error" | "warning";

interface AlertBannerProps {
  tone: AlertTone;
  children: ReactNode;
  className?: string;
}

const TONE_MAP: Record<AlertTone, string> = {
  success: "text-[var(--sage-ink)] bg-[var(--sage-soft)] border-[#B7CEBC]",
  error: "text-[var(--rust-ink)] bg-[var(--rust-soft)] border-[#E6B8A8]",
  warning: "text-[var(--amber-ink)] bg-[var(--amber-soft)] border-[#E4CFA3]",
};

export function AlertBanner({ tone, children, className = "" }: AlertBannerProps) {
  return (
    <p
      role={tone === "error" ? "alert" : "status"}
      className={`p-2.5 text-xs font-medium rounded-[2px] border ${TONE_MAP[tone]} ${className}`.trim()}
    >
      {children}
    </p>
  );
}
