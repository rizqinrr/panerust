import { useState } from "react";
import { Check, Copy } from "lucide-react";
import { copyToClipboard } from "../../lib/clipboard";
import { pushToast } from "./Toast";

interface CopyButtonProps {
  value: string;
  label?: string;
  tone?: "dark" | "light";
  showToast?: boolean;
}

export function CopyButton({
  value,
  label = "Copy command",
  tone = "dark",
  showToast = true,
}: CopyButtonProps) {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    const ok = await copyToClipboard(value);
    if (!ok) {
      if (showToast) pushToast("error", "Failed to copy to clipboard.");
      return;
    }
    setCopied(true);
    if (showToast) pushToast("success", "Copied to clipboard.");
    window.setTimeout(() => setCopied(false), 1800);
  };

  const baseStyle =
    tone === "dark"
      ? copied
        ? "bg-[#3D6348] border-[#6EA47E] text-white"
        : "bg-[#243B2B] border-[#3D6348] text-[#EEF1EB] hover:bg-[#31513B]"
      : copied
        ? "bg-[var(--sage-soft)] border-[var(--sage-border)] text-[var(--sage-ink)]"
        : "bg-[var(--bg-surface)] border-[var(--border-subtle)] text-[var(--ink-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--ink-primary)]";

  return (
    <button
      type="button"
      onClick={() => void handleCopy()}
      title={copied ? "Copied!" : label}
      aria-label={copied ? "Copied!" : label}
      className={`w-8 h-8 rounded-[2px] inline-flex items-center justify-center shrink-0 cursor-pointer border transition-all duration-150 active:scale-95 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--sage-primary)] ${baseStyle}`}
    >
      {copied ? (
        <Check size={14} strokeWidth={2.25} aria-hidden="true" />
      ) : (
        <Copy size={14} strokeWidth={1.75} aria-hidden="true" />
      )}
    </button>
  );
}
