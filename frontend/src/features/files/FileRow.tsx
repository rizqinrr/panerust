import { Download, File, Folder, Pencil, Trash2 } from "lucide-react";
import type { FileEntry } from "../../lib/types";
import { formatBytes, formatTimestamp } from "../../lib/format";
import { Button } from "../../components/ui/Button";

interface FileRowProps {
  entry: FileEntry;
  onOpenDir: (path: string) => void;
  onRename: (entry: FileEntry) => void;
  onDelete: (entry: FileEntry) => void;
}

export function FileRow({ entry, onOpenDir, onRename, onDelete }: FileRowProps) {
  const downloadHref = `/api/files/download?path=${encodeURIComponent(entry.path)}`;

  return (
    <div className="p-3 bg-[var(--bg-surface)] border border-[var(--border-subtle)] rounded-[2px] flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
      <div className="flex items-start sm:items-center gap-2.5 min-w-0 flex-1">
        <div
          className={`w-8 h-8 rounded-[2px] border flex items-center justify-center shrink-0 ${
            entry.is_dir
              ? "bg-[var(--sage-soft)] border-[var(--sage-border)] text-[var(--sage-ink)]"
              : "bg-[var(--bg-subtle)] border-[var(--border-subtle)] text-[var(--ink-secondary)]"
          }`}
        >
          {entry.is_dir ? (
            <Folder size={16} strokeWidth={1.75} aria-hidden="true" />
          ) : (
            <File size={16} strokeWidth={1.75} aria-hidden="true" />
          )}
        </div>

        <div className="min-w-0 flex-1">
          {entry.is_dir ? (
            <button
              type="button"
              onClick={() => onOpenDir(entry.path)}
              className="text-left text-sm font-medium text-[var(--ink-primary)] hover:text-[var(--sage-primary)] hover:underline break-all"
            >
              {entry.name}
            </button>
          ) : (
            <p className="text-sm font-medium text-[var(--ink-primary)] break-all">{entry.name}</p>
          )}
          <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs text-[var(--ink-secondary)] font-mono-num mt-0.5">
            <span>{entry.is_dir ? "Folder" : formatBytes(entry.size_bytes)}</span>
            <span>{formatTimestamp(entry.modified_epoch)}</span>
          </div>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2 shrink-0">
        {!entry.is_dir && (
          <a href={downloadHref} download={entry.name} className="btn btn-secondary btn-sm no-underline">
            <Download size={14} strokeWidth={1.75} aria-hidden="true" />
            <span>Download</span>
          </a>
        )}
        <Button variant="secondary" size="sm" onClick={() => onRename(entry)}>
          <Pencil size={14} strokeWidth={1.75} aria-hidden="true" />
          <span>Rename</span>
        </Button>
        <Button variant="danger" size="sm" onClick={() => onDelete(entry)}>
          <Trash2 size={14} strokeWidth={1.75} aria-hidden="true" />
          <span>Delete</span>
        </Button>
      </div>
    </div>
  );
}
