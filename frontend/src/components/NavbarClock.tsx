import { useEffect, useRef, useState } from "react";
import { ChevronDown, Clock } from "lucide-react";

export const TIMEZONE_OPTIONS: { value: string; label: string; short: string }[] = [
  { value: "Asia/Jakarta", label: "Jakarta (WIB, UTC+7)", short: "WIB" },
  { value: "Asia/Makassar", label: "Makassar (WITA, UTC+8)", short: "WITA" },
  { value: "Asia/Jayapura", label: "Jayapura (WIT, UTC+9)", short: "WIT" },
  { value: "Asia/Singapore", label: "Singapore (SGT, UTC+8)", short: "SGT" },
  { value: "Asia/Tokyo", label: "Tokyo (JST, UTC+9)", short: "JST" },
  { value: "UTC", label: "UTC (Universal)", short: "UTC" },
  { value: "Europe/London", label: "London (GMT/BST)", short: "LON" },
  { value: "America/New_York", label: "New York (EST/EDT)", short: "NYC" },
];

interface NavbarClockProps {
  timezone: string;
  onChangeTimezone: (tz: string) => void;
}

function formatDateTime(now: Date, tz: string): { dateStr: string; timeStr: string; tzShort: string } {
  const safeTz = tz || "Asia/Jakarta";
  const matched = TIMEZONE_OPTIONS.find((o) => o.value === safeTz);
  try {
    const dateStr = new Intl.DateTimeFormat("id-ID", {
      timeZone: safeTz,
      weekday: "short",
      day: "2-digit",
      month: "short",
      year: "numeric",
    }).format(now);
    const timeStr = new Intl.DateTimeFormat("id-ID", {
      timeZone: safeTz,
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hour12: false,
    }).format(now);
    return { dateStr, timeStr, tzShort: matched?.short ?? safeTz };
  } catch {
    return {
      dateStr: now.toLocaleDateString("id-ID"),
      timeStr: now.toLocaleTimeString("id-ID", { hour12: false }),
      tzShort: "WIB",
    };
  }
}

export function NavbarClock({ timezone, onChangeTimezone }: NavbarClockProps) {
  const [now, setNow] = useState(() => new Date());
  const [open, setOpen] = useState(false);
  const wrapRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const id = window.setInterval(() => setNow(new Date()), 1000);
    return () => window.clearInterval(id);
  }, []);

  useEffect(() => {
    if (!open) return;
    const onDocClick = (e: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", onDocClick);
    window.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDocClick);
      window.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const { dateStr, timeStr, tzShort } = formatDateTime(now, timezone);

  return (
    <div ref={wrapRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        aria-haspopup="listbox"
        aria-label="Pilih zona waktu"
        className="min-h-[36px] px-2.5 py-1.5 rounded-[2px] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] hover:border-[var(--sage-primary)] hover:bg-[var(--bg-subtle)] flex items-center gap-2 text-xs font-mono-num text-[var(--ink-primary)] transition-colors"
      >
        <Clock size={13} strokeWidth={1.75} className="text-[var(--sage-ink)] shrink-0" aria-hidden="true" />
        <span className="hidden sm:inline text-[var(--ink-secondary)]">{dateStr}</span>
        <span className="font-semibold">{timeStr}</span>
        <span className="text-[var(--sage-ink)] font-medium">{tzShort}</span>
        <ChevronDown size={13} strokeWidth={1.75} className="text-[var(--ink-secondary)] shrink-0" aria-hidden="true" />
      </button>

      {open && (
        <div
          role="listbox"
          aria-label="Daftar zona waktu"
          className="absolute right-0 mt-1.5 w-56 bg-[var(--bg-surface)] border border-[var(--border-strong)] rounded-[4px] shadow-[0_6px_0_rgba(24,32,25,0.16)] py-1 z-50"
        >
          <p className="px-3 py-1.5 text-xs font-semibold text-[var(--ink-secondary)] border-b border-[var(--border-subtle)]">
            Zona Waktu Tampilan
          </p>
          {TIMEZONE_OPTIONS.map((opt) => {
            const active = opt.value === timezone;
            return (
              <button
                key={opt.value}
                type="button"
                role="option"
                aria-selected={active}
                onClick={() => {
                  onChangeTimezone(opt.value);
                  setOpen(false);
                }}
                className={`w-full text-left px-3 py-2 text-xs flex items-center justify-between transition-colors ${
                  active
                    ? "bg-[var(--sage-soft)] text-[var(--sage-ink)] font-semibold"
                    : "text-[var(--ink-primary)] hover:bg-[var(--bg-subtle)]"
                }`}
              >
                <span>{opt.label}</span>
                {active && <span className="font-mono-num">Aktif</span>}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
