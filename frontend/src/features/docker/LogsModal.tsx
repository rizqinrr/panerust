import { useEffect, useRef, useState } from "react";
import { Pause, Play, Trash2, X } from "lucide-react";
import type { ContainerInfo } from "../../lib/types";
import { Button } from "../../components/ui/Button";
import { StatusBadge } from "../../components/ui/StatusBadge";

interface LogsModalProps {
  container: ContainerInfo | null;
  onClose: () => void;
}

const MAX_LINES = 600;

export function LogsModal({ container, onClose }: LogsModalProps) {
  const [lines, setLines] = useState<string[]>([]);
  const [paused, setPaused] = useState(false);
  const [connected, setConnected] = useState(false);
  const [streamError, setStreamError] = useState<string | null>(null);
  const preRef = useRef<HTMLPreElement | null>(null);
  const pausedRef = useRef(false);

  pausedRef.current = paused;

  useEffect(() => {
    if (!container) return;

    const handleKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", handleKey);

    setLines([]);
    setPaused(false);
    setStreamError(null);
    setConnected(false);

    const es = new EventSource(
      `/api/docker/containers/${encodeURIComponent(container.id)}/logs?tail=200`,
      { withCredentials: true },
    );

    es.onopen = () => {
      setConnected(true);
      setStreamError(null);
    };

    es.onmessage = (evt) => {
      setLines((prev) => {
        const next = [...prev, evt.data];
        return next.length > MAX_LINES ? next.slice(next.length - MAX_LINES) : next;
      });
    };

    es.onerror = () => {
      setConnected(false);
      setStreamError(
        "Log stream disconnected or the 2-stream concurrency limit was reached. Close and reopen if needed.",
      );
      es.close();
    };

    return () => {
      window.removeEventListener("keydown", handleKey);
      es.close();
    };
  }, [container, onClose]);

  useEffect(() => {
    if (!pausedRef.current && preRef.current) {
      preRef.current.scrollTop = preRef.current.scrollHeight;
    }
  }, [lines]);

  if (!container) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-4 bg-[#182019]/60"
      role="dialog"
      aria-modal="true"
      aria-labelledby="logs-modal-title"
      onClick={onClose}
    >
      <div
        className="w-full max-w-4xl h-[85dvh] flex flex-col bg-[var(--bg-surface)] border border-[var(--border-strong)] rounded-[4px] shadow-[0_6px_0_rgba(24,32,25,0.25)] overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <header className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 border-b border-[var(--border-subtle)] bg-[var(--bg-subtle)]">
          <div className="flex items-center gap-2 min-w-0">
            <h3
              id="logs-modal-title"
              className="text-sm font-semibold text-[var(--ink-primary)] font-mono-num truncate"
            >
              Logs: {container.name}
            </h3>
            <StatusBadge tone={connected ? "sage" : "rust"}>
              {connected ? "Connected (SSE)" : "Disconnected"}
            </StatusBadge>
          </div>

          <div className="flex items-center gap-2">
            <Button variant="secondary" size="sm" onClick={() => setPaused((p) => !p)}>
              {paused ? (
                <>
                  <Play size={14} strokeWidth={1.75} aria-hidden="true" />
                  <span>Resume Scroll</span>
                </>
              ) : (
                <>
                  <Pause size={14} strokeWidth={1.75} aria-hidden="true" />
                  <span>Pause Scroll</span>
                </>
              )}
            </Button>
            <Button variant="secondary" size="sm" onClick={() => setLines([])}>
              <Trash2 size={14} strokeWidth={1.75} aria-hidden="true" />
              <span>Clear</span>
            </Button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close live logs"
              className="btn btn-ghost btn-sm !min-h-[36px] !px-2"
            >
              <X size={16} aria-hidden="true" />
            </button>
          </div>
        </header>

        {streamError && (
          <p
            role="alert"
            className="px-4 py-2 text-xs font-medium text-[var(--rust-ink)] bg-[var(--rust-soft)] border-b border-[var(--rust-border)]"
          >
            {streamError}
          </p>
        )}

        <pre
          ref={preRef}
          className="flex-1 m-0 p-3 sm:p-4 overflow-auto bg-[#182019] text-[#EEF1EB] font-mono-num text-xs leading-relaxed whitespace-pre-wrap break-words"
        >
          {lines.length === 0
            ? "Waiting for container log output..."
            : lines.join("\n")}
        </pre>
      </div>
    </div>
  );
}
