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
    <Modal open={open} title="Buat Folder Baru" titleId="mkdir-title" size="sm" busy={busy} onClose={onClose}>
      <form onSubmit={handleForm} className="p-4 space-y-4">
        <TextInput
          id="mkdir-name"
          label="Nama Folder"
          autoFocus
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="Contoh: backup-2026"
        />
        {error && <AlertBanner tone="error">{error}</AlertBanner>}
        <div className="flex justify-end gap-2">
          <Button variant="secondary" onClick={onClose} disabled={busy}>
            Batal
          </Button>
          <Button type="submit" variant="primary" disabled={!name.trim() || busy}>
            {busy ? "Membuat..." : "Buat Folder"}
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
    <Modal open={open} title="Ubah Nama" titleId="rename-title" size="sm" busy={busy} onClose={onClose}>
      <form onSubmit={handleForm} className="p-4 space-y-4">
        <TextInput
          id="rename-input"
          label="Nama Baru"
          autoFocus
          value={value}
          onChange={(e) => setValue(e.target.value)}
        />
        {error && <AlertBanner tone="error">{error}</AlertBanner>}
        <div className="flex justify-end gap-2">
          <Button variant="secondary" onClick={onClose} disabled={busy}>
            Batal
          </Button>
          <Button type="submit" variant="primary" disabled={!value.trim() || busy}>
            {busy ? "Menyimpan..." : "Simpan"}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
