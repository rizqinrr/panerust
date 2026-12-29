import { X } from "lucide-react";
import { formatBytes } from "../../lib/format";
import { Button } from "../../components/ui/Button";

export interface ActiveUploadState {
  fileName: string;
  index: number;
  totalFiles: number;
  loadedBytes: number;
  totalBytes: number;
  percent: number;
}

interface UploadQueueProps {
  active: ActiveUploadState;
  onCancel: () => void;
}

export function UploadQueue({ active, onCancel }: UploadQueueProps) {
  return (
    <section
      aria-live="polite"
      className="p-3.5 bg-[var(--sage-soft)] border border-[#B7CEBC] rounded-[4px] space-y-2"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0">
          <p className="text-xs font-semibold text-[var(--sage-ink)]">
            Mengunggah berkas {active.index + 1} dari {active.totalFiles} (berurutan)
          </p>
          <p className="text-sm font-mono-num text-[var(--ink-primary)] truncate">
            {active.fileName}
          </p>
        </div>
        <Button variant="danger" size="sm" onClick={onCancel}>
          <X size={14} strokeWidth={1.75} aria-hidden="true" />
          <span>Batal</span>
        </Button>
      </div>

      <div className="w-full h-2.5 bg-[var(--bg-surface)] border border-[#B7CEBC] rounded-[2px] overflow-hidden">
        <div
          className="h-full bg-[var(--sage-primary)]"
          style={{ width: `${Math.min(100, Math.max(0, active.percent))}%` }}
        />
      </div>

      <div className="flex justify-between text-xs font-mono-num text-[var(--sage-ink)]">
        <span>
          {formatBytes(active.loadedBytes)} / {formatBytes(active.totalBytes)}
        </span>
        <span>{active.percent}%</span>
      </div>
    </section>
  );
}
