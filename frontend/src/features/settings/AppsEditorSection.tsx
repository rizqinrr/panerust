import { useState } from "react";
import { Plus, Save, ScanSearch, ShieldCheck, Trash2 } from "lucide-react";
import { apiRequest, ApiError } from "../../lib/api";
import type { AppLink, AppsConfig, DiscoveredDockerConfig } from "../../lib/types";
import { AlertBanner, Button, ConfirmModal, Panel, TextInput, ToggleChip } from "../../components/ui";

interface AppsEditorSectionProps {
  initialApps: AppsConfig;
  initialDiscovered: DiscoveredDockerConfig | null;
}

export function AppsEditorSection({
  initialApps,
  initialDiscovered,
}: AppsEditorSectionProps) {
  const [appsCfg, setAppsCfg] = useState<AppsConfig>(initialApps);
  const [protectedText, setProtectedText] = useState(initialApps.protected_containers.join(", "));
  const [discovered, setDiscovered] = useState<DiscoveredDockerConfig | null>(initialDiscovered);
  const [discoverBusy, setDiscoverBusy] = useState(false);
  const [saveConfirmOpen, setSaveConfirmOpen] = useState(false);
  const [removeTarget, setRemoveTarget] = useState<{ idx: number; name: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ kind: "success" | "error"; text: string } | null>(null);

  const parsedProtectedList = protectedText
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);

  const updateAppField = (idx: number, field: keyof AppLink, val: string) => {
    setAppsCfg((prev) => {
      const nextApps = [...prev.apps];
      const item = { ...nextApps[idx] };
      if (field === "containers") {
        item.containers = val
          .split(",")
          .map((s) => s.trim())
          .filter(Boolean);
      } else {
        item[field] = val;
      }
      nextApps[idx] = item;
      return { ...prev, apps: nextApps };
    });
  };

  const addAppRow = () => {
    setAppsCfg((prev) => ({
      ...prev,
      apps: [
        ...prev.apps,
        { name: "", description: "", url: "http://192.168.10.10:", tag: "", containers: [] },
      ],
    }));
  };

  const confirmRemoveAppRow = () => {
    if (!removeTarget) return;
    setAppsCfg((prev) => ({
      ...prev,
      apps: prev.apps.filter((_, i) => i !== removeTarget.idx),
    }));
    setRemoveTarget(null);
    setMsg({
      kind: "success",
      text: "Kartu pintasan dihapus dari editor. Klik 'Simpan apps.json' untuk menerapkan.",
    });
  };

  const toggleProtectedContainer = (name: string) => {
    const exists = parsedProtectedList.includes(name);
    const next = exists
      ? parsedProtectedList.filter((item) => item !== name)
      : [...parsedProtectedList, name];
    setProtectedText(next.join(", "));
  };

  const toggleAppContainer = (idx: number, containerName: string) => {
    setAppsCfg((prev) => {
      const nextApps = [...prev.apps];
      const item = { ...nextApps[idx] };
      const current = item.containers ?? [];
      item.containers = current.includes(containerName)
        ? current.filter((c) => c !== containerName)
        : [...current, containerName];
      nextApps[idx] = item;
      return { ...prev, apps: nextApps };
    });
  };

  const handleAutoDetectDocker = async () => {
    setDiscoverBusy(true);
    setMsg(null);
    try {
      const res = await apiRequest<DiscoveredDockerConfig>("/api/docker/discover");
      setDiscovered(res);
      if (res.suggested_apps.length === 0) {
        setMsg({
          kind: "error",
          text: "Tidak ada container Docker yang terdeteksi pada host ini.",
        });
        return;
      }
      setAppsCfg((prev) => {
        const existingNames = new Set(prev.apps.map((a) => a.name.toLowerCase()));
        const additions = res.suggested_apps.filter(
          (s) => !existingNames.has(s.name.toLowerCase()),
        );
        return { ...prev, apps: [...prev.apps, ...additions] };
      });
      const mergedProtected = Array.from(
        new Set([...parsedProtectedList, ...res.suggested_protected]),
      );
      setProtectedText(mergedProtected.join(", "));
      setMsg({
        kind: "success",
        text: `Terdeteksi ${res.containers.length} container (${res.suggested_apps.length} layanan, ${res.suggested_protected.length} protected). Review lalu klik Simpan apps.json.`,
      });
    } catch (err) {
      setMsg({
        kind: "error",
        text:
          err instanceof ApiError
            ? err.message
            : "Docker daemon tidak aktif, auto-deteksi belum tersedia.",
      });
    } finally {
      setDiscoverBusy(false);
    }
  };

  const executeAppsSave = async () => {
    setBusy(true);
    setMsg(null);
    const payload: AppsConfig = {
      apps: appsCfg.apps.map((a) => ({
        name: a.name.trim(),
        description: a.description.trim(),
        url: a.url.trim(),
        tag: a.tag.trim(),
        containers: a.containers ?? [],
      })),
      protected_containers: parsedProtectedList,
    };
    try {
      const saved = await apiRequest<AppsConfig>("/api/system/apps", {
        method: "PUT",
        body: JSON.stringify(payload),
      });
      setAppsCfg(saved);
      setProtectedText(saved.protected_containers.join(", "));
      setSaveConfirmOpen(false);
      setMsg({
        kind: "success",
        text: "Konfigurasi apps.json berhasil diperbarui tanpa restart.",
      });
    } catch (err) {
      setSaveConfirmOpen(false);
      setMsg({
        kind: "error",
        text: err instanceof ApiError ? err.message : "Gagal menyimpan apps.json.",
      });
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <Panel
        title="Kelola Kartu Layanan (apps.json)"
        subtitle="Hanya mengatur pintasan & mapping stats di Dashboard (tidak pernah menghapus container Docker asli)"
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Button
              variant="secondary"
              size="sm"
              disabled={discoverBusy}
              onClick={() => void handleAutoDetectDocker()}
            >
              <ScanSearch size={14} strokeWidth={1.75} aria-hidden="true" />
              <span>{discoverBusy ? "Mendeteksi..." : "Auto-Deteksi Docker"}</span>
            </Button>
            <Button variant="secondary" size="sm" onClick={addAppRow}>
              <Plus size={14} strokeWidth={1.75} aria-hidden="true" />
              <span>Tambah Kartu</span>
            </Button>
          </div>
        }
      >
        <div className="space-y-4">
          {appsCfg.apps.length === 0 ? (
            <p className="text-xs text-[var(--ink-secondary)]">
              Belum ada kartu pintasan. Klik "Auto-Deteksi Docker" atau "Tambah Kartu".
            </p>
          ) : (
            <div className="space-y-3">
              {appsCfg.apps.map((app, idx) => (
                <div
                  key={idx}
                  className="p-3 bg-[var(--bg-canvas)] border border-[var(--border-subtle)] rounded-[2px] space-y-3"
                >
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                    <TextInput
                      label="Nama"
                      value={app.name}
                      onChange={(e) => updateAppField(idx, "name", e.target.value)}
                      placeholder="Immich"
                    />
                    <TextInput
                      type="url"
                      mono
                      label="URL"
                      value={app.url}
                      onChange={(e) => updateAppField(idx, "url", e.target.value)}
                      placeholder="http://192.168.10.10:2283"
                    />
                    <TextInput
                      label="Tag"
                      value={app.tag}
                      onChange={(e) => updateAppField(idx, "tag", e.target.value)}
                      placeholder="Media"
                    />
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 items-end">
                    <TextInput
                      label="Deskripsi Singkat"
                      value={app.description}
                      onChange={(e) => updateAppField(idx, "description", e.target.value)}
                      placeholder="Photo & video backup"
                    />
                    <div className="flex gap-2 items-end">
                      <div className="flex-1">
                        <TextInput
                          mono
                          label="Container terkait (pisahkan koma)"
                          value={(app.containers ?? []).join(", ")}
                          onChange={(e) => updateAppField(idx, "containers", e.target.value)}
                          placeholder="immich_server, immich_postgres"
                        />
                      </div>
                      <Button
                        variant="danger"
                        size="sm"
                        onClick={() =>
                          setRemoveTarget({ idx, name: app.name.trim() || `Kartu #${idx + 1}` })
                        }
                      >
                        <Trash2 size={14} strokeWidth={1.75} aria-hidden="true" />
                        <span>Hapus Kartu</span>
                      </Button>
                    </div>
                  </div>

                  {discovered && discovered.containers.length > 0 && (
                    <div className="pt-2 border-t border-[var(--border-subtle)] space-y-1.5">
                      <span className="block text-xs text-[var(--ink-secondary)]">
                        Klik untuk hubungkan container dari Docker:
                      </span>
                      <div className="flex flex-wrap gap-1.5">
                        {discovered.containers.map((c) => {
                          const linked = (app.containers ?? []).includes(c.name);
                          return (
                            <ToggleChip
                              key={c.id}
                              active={linked}
                              tone="sage"
                              onClick={() => toggleAppContainer(idx, c.name)}
                            >
                              {linked ? "✓ " : "+ "}
                              {c.name}
                            </ToggleChip>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}

          {/* Protected Containers */}
          <div className="space-y-2.5 pt-2 border-t border-[var(--border-subtle)]">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label
                htmlFor="set-protected"
                className="block text-xs font-medium text-[var(--ink-secondary)]"
              >
                Protected Containers (wajib ketik nama saat Stop/Restart)
              </label>
              {discovered && discovered.suggested_protected.length > 0 && (
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => {
                    const merged = Array.from(
                      new Set([...parsedProtectedList, ...discovered.suggested_protected]),
                    );
                    setProtectedText(merged.join(", "));
                  }}
                >
                  <ShieldCheck size={14} strokeWidth={1.75} aria-hidden="true" />
                  <span>Auto-Tandai Database/Kritis</span>
                </Button>
              )}
            </div>

            {discovered && discovered.containers.length > 0 && (
              <div className="flex flex-wrap gap-2 p-3 bg-[var(--bg-canvas)] border border-[var(--border-subtle)] rounded-[2px]">
                {discovered.containers.map((c) => {
                  const isProtected = parsedProtectedList.includes(c.name);
                  return (
                    <ToggleChip
                      key={c.id}
                      active={isProtected}
                      tone="rust"
                      onClick={() => toggleProtectedContainer(c.name)}
                    >
                      {isProtected ? "Protected: " : "+ "}
                      {c.name}
                    </ToggleChip>
                  );
                })}
              </div>
            )}

            <TextInput
              id="set-protected"
              mono
              value={protectedText}
              onChange={(e) => setProtectedText(e.target.value)}
              placeholder="immich_postgres, immich_server, immich_redis (atau pilih dari Docker di atas)"
            />
          </div>

          {msg && <AlertBanner tone={msg.kind}>{msg.text}</AlertBanner>}

          <div className="flex justify-end">
            <Button
              variant="primary"
              size="sm"
              disabled={busy}
              onClick={() => setSaveConfirmOpen(true)}
            >
              <Save size={14} strokeWidth={1.75} aria-hidden="true" />
              <span>Simpan apps.json</span>
            </Button>
          </div>
        </div>
      </Panel>

      <ConfirmModal
        open={removeTarget !== null}
        title={`Hapus kartu pintasan "${removeTarget?.name ?? ""}"?`}
        description="Tindakan ini hanya menghapus kartu pintasan dari editor Dashboard. Container Docker dan data aplikasi aslinya TIDAK akan terhapus. Perubahan baru permanen setelah kamu klik Simpan apps.json."
        confirmLabel="Ya, Hapus Kartu"
        danger
        onConfirm={confirmRemoveAppRow}
        onClose={() => setRemoveTarget(null)}
      />

      <ConfirmModal
        open={saveConfirmOpen}
        title="Simpan konfigurasi apps.json?"
        description="Daftar kartu aplikasi di Dashboard dan proteksi container di tab Docker akan langsung diperbarui."
        confirmLabel="Ya, Simpan apps.json"
        busy={busy}
        onConfirm={() => void executeAppsSave()}
        onClose={() => setSaveConfirmOpen(false)}
      />
    </>
  );
}
