import { useEffect, useState, type FormEvent } from "react";
import { AlertBanner, Button, Modal, TextInput } from "../../components/ui";

interface MkdirModalProps {
  open: boolean;
  busy: boolean;
  error: string | null;
  onSubmit: (name: string) => void;
  onClose: () => void;
}

export function MkdirModal({ open, busy, error, onSubmit, onClose }: MkdirModalProps) {
  const [name, setName] = useState("");

  useEffect(() => {
    if (!open) setName("");
  }, [open]);

  const handleForm = (e: FormEvent) => {
    e.preventDefault();
    if (!name.trim() || busy) return;
    onSubmit(name.trim());
  };

  return (
    <Modal open={open} title="New Folder" titleId="mkdir-title" size="sm" busy={busy} onClose={onClose}>
      <form onSubmit={handleForm} className="space-y-4">
        <TextInput
          id="mkdir-name"
          label="Folder Name"
          autoFocus
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="e.g. backups-2026"
        />
        {error && <AlertBanner tone="error">{error}</AlertBanner>}
        <div className="flex justify-end gap-2">
          <Button variant="secondary" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button type="submit" variant="primary" disabled={!name.trim() || busy}>
            {busy ? "Creating..." : "Create Folder"}
          </Button>
        </div>
      </form>
    </Modal>
  );
}

interface RenameModalProps {
  open: boolean;
  initialName: string;
  busy: boolean;
  error: string | null;
  onSubmit: (newName: string) => void;
  onClose: () => void;
}

export function RenameModal({
  open,
  initialName,
  busy,
  error,
  onSubmit,
  onClose,
}: RenameModalProps) {
  const [value, setValue] = useState(initialName);

  useEffect(() => {
    if (open) setValue(initialName);
  }, [open, initialName]);

  const handleForm = (e: FormEvent) => {
    e.preventDefault();
    if (!value.trim() || busy) return;
    onSubmit(value.trim());
  };

  return (
    <Modal open={open} title="Rename" titleId="rename-title" size="sm" busy={busy} onClose={onClose}>
      <form onSubmit={handleForm} className="space-y-4">
        <TextInput
          id="rename-input"
          label="New Name"
          autoFocus
          value={value}
          onChange={(e) => setValue(e.target.value)}
        />
        {error && <AlertBanner tone="error">{error}</AlertBanner>}
        <div className="flex justify-end gap-2">
          <Button variant="secondary" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button type="submit" variant="primary" disabled={!value.trim() || busy}>
            {busy ? "Saving..." : "Save"}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
