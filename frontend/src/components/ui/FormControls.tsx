import type { InputHTMLAttributes, ReactNode, SelectHTMLAttributes } from "react";
import { Search } from "lucide-react";

const INPUT_BASE =
  "w-full px-3 py-2 text-sm bg-[var(--bg-surface)] border border-[var(--border-strong)] rounded-[2px] text-[var(--ink-primary)]";

interface TextInputProps extends InputHTMLAttributes<HTMLInputElement> {
  label?: string;
  mono?: boolean;
}

export function TextInput({
  id,
  label,
  mono = false,
  className = "",
  ...rest
}: TextInputProps) {
  return (
    <div>
      {label && (
        <label
          htmlFor={id}
          className="block text-xs font-medium text-[var(--ink-secondary)] mb-1.5"
        >
          {label}
        </label>
      )}
      <input
        id={id}
        className={`${INPUT_BASE} ${mono ? "font-mono-num" : ""} ${className}`.trim()}
        {...rest}
      />
    </div>
  );
}

interface SearchInputProps extends InputHTMLAttributes<HTMLInputElement> {
  srLabel: string;
}

export function SearchInput({ id, srLabel, className = "", ...rest }: SearchInputProps) {
  return (
    <div className="relative">
      <label htmlFor={id} className="sr-only">
        {srLabel}
      </label>
      <Search
        size={15}
        strokeWidth={1.75}
        className="absolute left-3 top-1/2 -translate-y-1/2 text-[var(--ink-secondary)] pointer-events-none"
        aria-hidden="true"
      />
      <input
        id={id}
        type="search"
        className={`${INPUT_BASE} pl-9 py-2.5 ${className}`.trim()}
        {...rest}
      />
    </div>
  );
}

interface SelectFieldProps extends SelectHTMLAttributes<HTMLSelectElement> {
  label: string;
  children: ReactNode;
}

export function SelectField({ id, label, className = "", children, ...rest }: SelectFieldProps) {
  return (
    <div>
      <label
        htmlFor={id}
        className="block text-xs font-medium text-[var(--ink-secondary)] mb-1.5"
      >
        {label}
      </label>
      <select id={id} className={`${INPUT_BASE} py-2.5 ${className}`.trim()} {...rest}>
        {children}
      </select>
    </div>
  );
}

interface ToggleChipProps {
  active: boolean;
  tone?: "sage" | "rust";
  onClick: () => void;
  children: ReactNode;
}

export function ToggleChip({ active, tone = "sage", onClick, children }: ToggleChipProps) {
  const activeStyle =
    tone === "rust"
      ? "bg-[var(--rust-soft)] text-[var(--rust-ink)] border-[var(--rust-border)] font-medium"
      : "bg-[var(--sage-soft)] text-[var(--sage-ink)] border-[var(--sage-border)] font-medium";
  const idleHover =
    tone === "rust" ? "hover:border-[var(--rust-primary)]" : "hover:border-[var(--sage-primary)]";

  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={onClick}
      className={`px-2.5 py-1.5 text-xs font-mono-num rounded-[2px] border transition-colors ${
        active
          ? activeStyle
          : `bg-[var(--bg-surface)] text-[var(--ink-secondary)] border-[var(--border-subtle)] ${idleHover}`
      }`}
    >
      {children}
    </button>
  );
}
