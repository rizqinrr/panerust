interface ProgressBarProps {
  percent: number;
  dangerAt?: number;
  warnAt?: number;
  height?: "sm" | "md";
}

export function ProgressBar({
  percent,
  dangerAt = 85,
  warnAt = 70,
  height = "sm",
}: ProgressBarProps) {
  const clamped = Math.min(100, Math.max(0, percent));
  const fillClass =
    clamped >= dangerAt
      ? "bg-[var(--rust-primary)]"
      : clamped >= warnAt
        ? "bg-[#9E6A12]"
        : "bg-[var(--sage-primary)]";

  return (
    <div
      className={`w-full ${height === "md" ? "h-2.5" : "h-2"} bg-[var(--bg-subtle)] border border-[var(--border-subtle)] rounded-[2px] overflow-hidden`}
    >
      <div className={`h-full ${fillClass}`} style={{ width: `${clamped}%` }} />
    </div>
  );
}
