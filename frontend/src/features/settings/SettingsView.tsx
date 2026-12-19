import { useCallback, useEffect, useState, type FormEvent } from "react";
import { Check, Copy, ExternalLink, Plus, RefreshCw, Save, ScanSearch, ShieldCheck, Trash2 } from "lucide-react";
import { apiRequest, ApiError } from "../../lib/api";
import { checkGithubUpdate, type UpdateReleaseInfo } from "../../lib/updates";
import type { AppLink, AppsConfig, DiscoveredDockerConfig, PublicSettings } from "../../lib/types";
import { Button } from "../../components/ui/Button";
import { ConfirmModal } from "../../components/ui/ConfirmModal";
import { Panel } from "../../components/ui/Panel";
import { StateView } from "../../components/ui/StateView";
import { StatusBadge } from "../../components/ui/StatusBadge";
import { TIMEZONE_OPTIONS } from "../../components/NavbarClock";
import { PowerPanel } from "../dashboard/PowerPanel";

interface SettingsViewProps {
  onSettingsSynced: (next: PublicSettings) => void;
  updateInfo: UpdateReleaseInfo | null;
  onUpdateChecked: (info: UpdateReleaseInfo | null) => void;
}

export function SettingsView({
  onSettingsSynced,
  updateInfo,
  onUpdateChecked,
}: SettingsViewProps) {
  const [settings, setSettings] = useState<PublicSettings | null>(null);
  const [appsCfg, setAppsCfg] = useState<AppsConfig>({ apps: [], protected_containers: [] });
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  // Account form state
  const [username, setUsername] = useState("");
  const [email, setEmail] = useState("");
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmNewPassword, setConfirmNewPassword] = useState("");
  const [accountConfirmOpen, setAccountConfirmOpen] = useState(false);
  const [accountBusy, setAccountBusy] = useState(false);
  const [accountMsg, setAccountMsg] = useState<{ kind: "ok" | "err"; text: string } | null>(null);

  // Preferences & updates state
  const [prefBusy, setPrefBusy] = useState(false);
  const [prefMsg, setPrefMsg] = useState<string | null>(null);
  const [checkingUpdate, setCheckingUpdate] = useState(false);
  const [copiedCmd, setCopiedCmd] = useState(false);

  // Apps config editor + Docker auto-discovery state
  const [protectedText, setProtectedText] = useState("");
  const [appsConfirmOpen, setAppsConfirmOpen] = useState(false);
  const [appsBusy, setAppsBusy] = useState(false);
  const [appsMsg, setAppsMsg] = useState<{ kind: "ok" | "err"; text: string } | null>(null);
  const [discovered, setDiscovered] = useState<DiscoveredDockerConfig | null>(null);
  const [discoverBusy, setDiscoverBusy] = useState(false);

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [s, a, disc] = await Promise.all([
        apiRequest<PublicSettings>("/api/settings"),
        apiRequest<AppsConfig>("/api/system/apps"),
        apiRequest<DiscoveredDockerConfig>("/api/docker/discover").catch(() => null),
      ]);
      setSettings(s);
      setUsername(s.username);
      setEmail(s.email);
      setAppsCfg(a);
      setProtectedText(a.protected_containers.join(", "));
      setDiscovered(disc);
      setLoadError(null);
    } catch (err) {
      setLoadError(err instanceof ApiError ? err.message : "Gagal memuat pengaturan.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const handleAccountSubmit = (e: FormEvent) => {
    e.preventDefault();
    setAccountMsg(null);
    if (!username.trim() || username.trim().length < 2) {
      setAccountMsg({ kind: "err", text: "Username minimal 2 karakter." });
      return;
    }
    if (!currentPassword) {
      setAccountMsg({ kind: "err", text: "Masukkan password saat ini untuk verifikasi." });
      return;
    }
    if (newPassword && newPassword.length < 6) {
      setAccountMsg({ kind: "err", text: "Password baru minimal 6 karakter." });
      return;
    }
    if (newPassword && newPassword !== confirmNewPassword) {
      setAccountMsg({ kind: "err", text: "Konfirmasi password baru tidak cocok." });
      return;
    }
    setAccountConfirmOpen(true);
  };

  const executeAccountSave = async () => {
    setAccountBusy(true);
    setAccountMsg(null);
    try {
      const updated = await apiRequest<PublicSettings>("/api/settings/account", {
        method: "PATCH",
        body: JSON.stringify({
          current_password: currentPassword,
          username: username.trim(),
          email: email.trim(),
          new_password: newPassword.trim() ? newPassword : null,
        }),
      });
      setSettings(updated);
      onSettingsSynced(updated);
      setCurrentPassword("");
      setNewPassword("");
      setConfirmNewPassword("");
      setAccountConfirmOpen(false);
      setAccountMsg({
        kind: "ok",
        text: "Profil dan kredensial admin berhasil disimpan ke settings.json.",
      });
    } catch (err) {
      setAccountConfirmOpen(false);
      setAccountMsg({
        kind: "err",
        text: err instanceof ApiError ? err.message : "Gagal menyimpan perubahan akun.",
      });
    } finally {
      setAccountBusy(false);
    }
  };

  const handlePreferenceChange = async (patch: { timezone?: string; check_updates?: boolean }) => {
    setPrefBusy(true);
    setPrefMsg(null);
    try {
      const updated = await apiRequest<PublicSettings>("/api/settings/preferences", {
        method: "PATCH",
        body: JSON.stringify(patch),
      });
      setSettings(updated);
      onSettingsSynced(updated);
      setPrefMsg("Preferensi berhasil disimpan.");
    } catch (err) {
      setPrefMsg(err instanceof ApiError ? err.message : "Gagal menyimpan preferensi.");
    } finally {
      setPrefBusy(false);
    }
  };

  const handleManualUpdateCheck = async () => {
    if (!settings) return;
    setCheckingUpdate(true);
    const info = await checkGithubUpdate(settings.repo, settings.version, true);
    onUpdateChecked(info);
    setCheckingUpdate(false);
  };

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

  const removeAppRow = (idx: number) => {
    setAppsCfg((prev) => ({
      ...prev,
      apps: prev.apps.filter((_, i) => i !== idx),
    }));
  };

  const parsedProtectedList = protectedText
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);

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
    setAppsMsg(null);
    try {
      const res = await apiRequest<DiscoveredDockerConfig>("/api/docker/discover");
      setDiscovered(res);
      if (res.suggested_apps.length === 0) {
        setAppsMsg({
          kind: "err",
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
      setAppsMsg({
        kind: "ok",
        text: `Berhasil mendeteksi ${res.containers.length} container (${res.suggested_apps.length} layanan, ${res.suggested_protected.length} protected). Review lalu klik Simpan apps.json.`,
      });
    } catch (err) {
      setAppsMsg({
        kind: "err",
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
    setAppsBusy(true);
    setAppsMsg(null);
    const payload: AppsConfig = {
      apps: appsCfg.apps.map((a) => ({
        name: a.name.trim(),
        description: a.description.trim(),
        url: a.url.trim(),
        tag: a.tag.trim(),
        containers: a.containers ?? [],
      })),
      protected_containers: protectedText
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean),
    };
    try {
      const saved = await apiRequest<AppsConfig>("/api/system/apps", {
        method: "PUT",
        body: JSON.stringify(payload),
      });
      setAppsCfg(saved);
      setProtectedText(saved.protected_containers.join(", "));
      setAppsConfirmOpen(false);
      setAppsMsg({ kind: "ok", text: "Konfigurasi apps.json berhasil diperbarui tanpa restart." });
    } catch (err) {
      setAppsConfirmOpen(false);
      setAppsMsg({
        kind: "err",
        text: err instanceof ApiError ? err.message : "Gagal menyimpan apps.json.",
      });
    } finally {
      setAppsBusy(false);
    }
  };

  const copyUpdateCmd = async () => {
    try {
      await navigator.clipboard.writeText("sudo /opt/panerust/update.sh");
      setCopiedCmd(true);
      window.setTimeout(() => setCopiedCmd(false), 1800);
    } catch {
      // Ignore clipboard failure
    }
  };

  if (loading && !settings) {
    return (
      <StateView
        kind="loading"
        title="Memuat pengaturan sistem..."
        description="Membaca profil akun, preferensi waktu, dan daftar aplikasi."
      />
    );
  }

  if (loadError && !settings) {
    return (
      <StateView
        kind="error"
        title="Gagal memuat halaman pengaturan"
        description={loadError}
        actionLabel="Coba Lagi"
        onAction={() => void loadAll()}
      />
    );
  }

  return (
    <div className="space-y-5">
      {/* 1. Account & Credentials */}
      <Panel
        title="Akun & Kredensial Admin"
        subtitle="Tersimpan aman di settings.json (0600), terpisah dari binary sehingga aman saat update"
      >
        <form onSubmit={handleAccountSubmit} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label
                htmlFor="set-username"
                className="block text-xs font-medium text-[var(--ink-secondary)] mb-1.5"
              >
                Username Admin
              </label>
              <input
                id="set-username"
                type="text"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-[var(--bg-surface)] border border-[var(--border-strong)] rounded-[2px] text-[var(--ink-primary)]"
              />
            </div>

            <div>
              <label
                htmlFor="set-email"
                className="block text-xs font-medium text-[var(--ink-secondary)] mb-1.5"
              >
                Email Admin (opsional, bisa dipakai login)
              </label>
              <input
                id="set-email"
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="admin@email.com"
                className="w-full px-3 py-2 text-sm bg-[var(--bg-surface)] border border-[var(--border-strong)] rounded-[2px] text-[var(--ink-primary)]"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-2 border-t border-[var(--border-subtle)]">
            <div>
              <label
                htmlFor="set-cur-pass"
                className="block text-xs font-medium text-[var(--ink-secondary)] mb-1.5"
              >
                Password Saat Ini (wajib)
              </label>
              <input
                id="set-cur-pass"
                type="password"
                autoComplete="current-password"
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                placeholder="Verifikasi password lama"
                className="w-full px-3 py-2 text-sm bg-[var(--bg-surface)] border border-[var(--border-strong)] rounded-[2px] text-[var(--ink-primary)]"
              />
            </div>

            <div>
              <label
                htmlFor="set-new-pass"
                className="block text-xs font-medium text-[var(--ink-secondary)] mb-1.5"
              >
                Password Baru (kosongkan jika tetap)
              </label>
              <input
                id="set-new-pass"
                type="password"
                autoComplete="new-password"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                placeholder="Minimal 6 karakter"
                className="w-full px-3 py-2 text-sm bg-[var(--bg-surface)] border border-[var(--border-strong)] rounded-[2px] text-[var(--ink-primary)]"
              />
            </div>

            <div>
              <label
                htmlFor="set-confirm-pass"
                className="block text-xs font-medium text-[var(--ink-secondary)] mb-1.5"
              >
                Ulangi Password Baru
              </label>
              <input
                id="set-confirm-pass"
                type="password"
                autoComplete="new-password"
                value={confirmNewPassword}
                onChange={(e) => setConfirmNewPassword(e.target.value)}
                placeholder="Ketik ulang password baru"
                className="w-full px-3 py-2 text-sm bg-[var(--bg-surface)] border border-[var(--border-strong)] rounded-[2px] text-[var(--ink-primary)]"
              />
            </div>
          </div>

          {accountMsg && (
            <p
              role={accountMsg.kind === "err" ? "alert" : "status"}
              className={`p-2.5 text-xs font-medium rounded-[2px] border ${
                accountMsg.kind === "err"
                  ? "text-[var(--rust-ink)] bg-[var(--rust-soft)] border-[#E6B8A8]"
                  : "text-[var(--sage-ink)] bg-[var(--sage-soft)] border-[#B7CEBC]"
              }`}
            >
              {accountMsg.text}
            </p>
          )}

          <div className="flex justify-end">
            <Button type="submit" variant="primary" size="sm" disabled={accountBusy}>
              <Save size={14} strokeWidth={1.75} aria-hidden="true" />
              <span>Simpan Perubahan Akun</span>
            </Button>
          </div>
        </form>
      </Panel>

      {/* 2. Timezone & Update Checker */}
      {settings && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 items-start">
          <Panel
            title="Zona Waktu & Preferensi"
            subtitle="Sinkron untuk tampilan jam di navbar desktop maupun HP"
          >
            <div className="space-y-4">
              <div>
                <label
                  htmlFor="set-timezone"
                  className="block text-xs font-medium text-[var(--ink-secondary)] mb-1.5"
                >
                  Zona Waktu Default
                </label>
                <select
                  id="set-timezone"
                  value={settings.timezone}
                  disabled={prefBusy}
                  onChange={(e) => void handlePreferenceChange({ timezone: e.target.value })}
                  className="w-full px-3 py-2.5 text-sm bg-[var(--bg-surface)] border border-[var(--border-strong)] rounded-[2px] text-[var(--ink-primary)]"
                >
                  {TIMEZONE_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>

              <label
                htmlFor="set-check-updates"
                className="flex items-start gap-3 p-3 bg-[var(--bg-canvas)] border border-[var(--border-subtle)] rounded-[2px]"
              >
                <input
                  id="set-check-updates"
                  type="checkbox"
                  checked={settings.check_updates}
                  disabled={prefBusy}
                  onChange={(e) =>
                    void handlePreferenceChange({ check_updates: e.target.checked })
                  }
                  className="mt-0.5 w-4 h-4 accent-[var(--sage-primary)]"
                />
                <span className="text-xs text-[var(--ink-primary)] leading-relaxed">
                  <strong>Cek rilis baru otomatis (via browser)</strong>
                  <span className="block text-[var(--ink-secondary)] mt-0.5">
                    Cek GitHub Releases tiap 12 jam di browser tanpa membebani RAM server. Matikan
                    jika ingin mode offline penuh.
                  </span>
                </span>
              </label>

              {prefMsg && (
                <p role="status" className="text-xs font-medium text-[var(--sage-ink)]">
                  {prefMsg}
                </p>
              )}
            </div>
          </Panel>

          <Panel
            title="Versi & Pembaruan PaneRust"
            subtitle={`Repositori: ${settings.repo}`}
            actions={<StatusBadge tone="sage">v{settings.version}</StatusBadge>}
          >
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs text-[var(--ink-secondary)]">
                  {updateInfo?.hasUpdate ? (
                    <span className="text-[var(--sage-ink)] font-semibold">
                      Versi baru v{updateInfo.latestVersion} tersedia!
                    </span>
                  ) : updateInfo ? (
                    <span>Kamu sudah memakai versi terbaru (v{settings.version}).</span>
                  ) : (
                    <span>Belum ada rilis publik terdeteksi atau jaringan offline.</span>
                  )}
                </p>
                <Button
                  variant="secondary"
                  size="sm"
                  disabled={checkingUpdate}
                  onClick={() => void handleManualUpdateCheck()}
                >
                  <RefreshCw size={14} strokeWidth={1.75} aria-hidden="true" />
                  <span>{checkingUpdate ? "Mengecek..." : "Cek Update"}</span>
                </Button>
              </div>

              {updateInfo?.hasUpdate && (
                <div className="p-3 bg-[var(--sage-soft)] border border-[#B7CEBC] rounded-[2px] space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-[var(--sage-ink)]">
                      Update aman tanpa menimpa .env, settings.json, & apps.json:
                    </span>
                    <a
                      href={updateInfo.url}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 text-xs font-medium text-[var(--sage-ink)] underline"
                    >
                      <span>Release Notes</span>
                      <ExternalLink size={12} aria-hidden="true" />
                    </a>
                  </div>
                  <div className="flex items-center justify-between gap-2 px-2.5 py-2 bg-[#182019] text-[#EEF1EB] rounded-[2px] font-mono-num text-xs">
                    <code>sudo /opt/panerust/update.sh</code>
                    <button
                      type="button"
                      onClick={() => void copyUpdateCmd()}
                      className="inline-flex items-center gap-1 px-2 py-1 rounded-[2px] bg-[#2F5039] text-white text-xs"
                    >
                      {copiedCmd ? <Check size={12} aria-hidden="true" /> : <Copy size={12} aria-hidden="true" />}
                      <span>{copiedCmd ? "Disalin" : "Salin"}</span>
                    </button>
                  </div>
                </div>
              )}
            </div>
          </Panel>
        </div>
      )}

      {/* 3. Dynamic apps.json Editor with Docker Auto-Detect */}
      <Panel
        title="Kelola Kartu Layanan (apps.json)"
        subtitle="Auto-deteksi dari Docker atau atur manual pintasan aplikasi, container stats, dan protected_containers"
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
              <span>Tambah Manual</span>
            </Button>
          </div>
        }
      >
        <div className="space-y-4">
          {appsCfg.apps.length === 0 ? (
            <p className="text-xs text-[var(--ink-secondary)]">
              Belum ada layanan. Klik "Tambah Layanan" untuk menambahkan pintasan baru.
            </p>
          ) : (
            <div className="space-y-3">
              {appsCfg.apps.map((app, idx) => (
                <div
                  key={idx}
                  className="p-3 bg-[var(--bg-canvas)] border border-[var(--border-subtle)] rounded-[2px] space-y-3"
                >
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                    <div>
                      <label className="block text-xs text-[var(--ink-secondary)] mb-1">Nama</label>
                      <input
                        type="text"
                        value={app.name}
                        onChange={(e) => updateAppField(idx, "name", e.target.value)}
                        placeholder="Immich"
                        className="w-full px-2.5 py-1.5 text-sm bg-[var(--bg-surface)] border border-[var(--border-strong)] rounded-[2px]"
                      />
                    </div>
                    <div>
                      <label className="block text-xs text-[var(--ink-secondary)] mb-1">URL</label>
                      <input
                        type="url"
                        value={app.url}
                        onChange={(e) => updateAppField(idx, "url", e.target.value)}
                        placeholder="http://192.168.10.10:2283"
                        className="w-full px-2.5 py-1.5 text-sm font-mono-num bg-[var(--bg-surface)] border border-[var(--border-strong)] rounded-[2px]"
                      />
                    </div>
                    <div>
                      <label className="block text-xs text-[var(--ink-secondary)] mb-1">Tag</label>
                      <input
                        type="text"
                        value={app.tag}
                        onChange={(e) => updateAppField(idx, "tag", e.target.value)}
                        placeholder="Media"
                        className="w-full px-2.5 py-1.5 text-sm bg-[var(--bg-surface)] border border-[var(--border-strong)] rounded-[2px]"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 items-end">
                    <div>
                      <label className="block text-xs text-[var(--ink-secondary)] mb-1">
                        Deskripsi Singkat
                      </label>
                      <input
                        type="text"
                        value={app.description}
                        onChange={(e) => updateAppField(idx, "description", e.target.value)}
                        placeholder="Photo & video backup"
                        className="w-full px-2.5 py-1.5 text-sm bg-[var(--bg-surface)] border border-[var(--border-strong)] rounded-[2px]"
                      />
                    </div>
                    <div className="flex gap-2 items-end">
                      <div className="flex-1">
                        <label className="block text-xs text-[var(--ink-secondary)] mb-1">
                          Container terkait (pisahkan koma)
                        </label>
                        <input
                          type="text"
                          value={(app.containers ?? []).join(", ")}
                          onChange={(e) => updateAppField(idx, "containers", e.target.value)}
                          placeholder="immich_server, immich_postgres"
                          className="w-full px-2.5 py-1.5 text-sm font-mono-num bg-[var(--bg-surface)] border border-[var(--border-strong)] rounded-[2px]"
                        />
                      </div>
                      <Button
                        variant="danger"
                        size="sm"
                        aria-label={`Hapus layanan ${app.name || idx + 1}`}
                        onClick={() => removeAppRow(idx)}
                      >
                        <Trash2 size={14} strokeWidth={1.75} aria-hidden="true" />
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
                            <button
                              key={c.id}
                              type="button"
                              onClick={() => toggleAppContainer(idx, c.name)}
                              className={`px-2 py-1 text-xs font-mono-num rounded-[2px] border transition-colors ${
                                linked
                                  ? "bg-[var(--sage-soft)] text-[var(--sage-ink)] border-[#B7CEBC] font-medium"
                                  : "bg-[var(--bg-surface)] text-[var(--ink-secondary)] border-[var(--border-subtle)] hover:border-[var(--sage-primary)]"
                              }`}
                            >
                              {linked ? "✓ " : "+ "}
                              {c.name}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}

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
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => toggleProtectedContainer(c.name)}
                      className={`px-2.5 py-1.5 text-xs font-mono-num rounded-[2px] border transition-colors ${
                        isProtected
                          ? "bg-[var(--rust-soft)] text-[var(--rust-ink)] border-[#E6B8A8] font-medium"
                          : "bg-[var(--bg-surface)] text-[var(--ink-secondary)] border-[var(--border-subtle)] hover:border-[var(--rust-primary)]"
                      }`}
                    >
                      {isProtected ? "Protected: " : "+ "}
                      {c.name}
                    </button>
                  );
                })}
              </div>
            )}

            <input
              id="set-protected"
              type="text"
              value={protectedText}
              onChange={(e) => setProtectedText(e.target.value)}
              placeholder="immich_postgres, immich_server, immich_redis (atau pilih dari Docker di atas)"
              className="w-full px-3 py-2 text-sm font-mono-num bg-[var(--bg-surface)] border border-[var(--border-strong)] rounded-[2px]"
            />
          </div>

          {appsMsg && (
            <p
              role={appsMsg.kind === "err" ? "alert" : "status"}
              className={`p-2.5 text-xs font-medium rounded-[2px] border ${
                appsMsg.kind === "err"
                  ? "text-[var(--rust-ink)] bg-[var(--rust-soft)] border-[#E6B8A8]"
                  : "text-[var(--sage-ink)] bg-[var(--sage-soft)] border-[#B7CEBC]"
              }`}
            >
              {appsMsg.text}
            </p>
          )}

          <div className="flex justify-end">
            <Button
              variant="primary"
              size="sm"
              disabled={appsBusy}
              onClick={() => setAppsConfirmOpen(true)}
            >
              <Save size={14} strokeWidth={1.75} aria-hidden="true" />
              <span>Simpan apps.json</span>
            </Button>
          </div>
        </div>
      </Panel>

      {/* 4. Danger Zone: Server Power Control (moved cleanly out of Dashboard) */}
      <PowerPanel />

      <ConfirmModal
        open={accountConfirmOpen}
        title="Simpan perubahan akun admin?"
        description={
          newPassword
            ? "Username/email dan password admin akan diperbarui di settings.json. Sesi kamu tetap aktif."
            : "Username/email admin akan diperbarui di settings.json."
        }
        confirmLabel="Ya, Simpan Akun"
        busy={accountBusy}
        onConfirm={() => void executeAccountSave()}
        onClose={() => setAccountConfirmOpen(false)}
      />

      <ConfirmModal
        open={appsConfirmOpen}
        title="Simpan konfigurasi apps.json?"
        description="Daftar kartu aplikasi di Dashboard dan proteksi container di tab Docker akan langsung diperbarui."
        confirmLabel="Ya, Simpan apps.json"
        busy={appsBusy}
        onConfirm={() => void executeAppsSave()}
        onClose={() => setAppsConfirmOpen(false)}
      />
    </div>
  );
}
