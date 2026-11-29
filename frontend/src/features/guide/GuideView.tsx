import { useEffect, useState } from "react";
import { BookOpen, CheckCircle2, Circle } from "lucide-react";
import { apiRequest } from "../../lib/api";
import type { TabId } from "../../lib/router";
import type { AppsConfig, AppsUsageResponse } from "../../lib/types";
import { Button, CopyButton, Panel } from "../../components/ui";

interface GuideViewProps {
  defaultPasswordActive: boolean;
  onNavigate: (tab: TabId) => void;
}

export function GuideView({ defaultPasswordActive, onNavigate }: GuideViewProps) {
  const [dockerAvailable, setDockerAvailable] = useState(false);
  const [hasApps, setHasApps] = useState(false);

  useEffect(() => {
    void Promise.all([
      apiRequest<AppsUsageResponse>("/api/system/apps/usage").catch(() => null),
      apiRequest<AppsConfig>("/api/system/apps").catch(() => null),
    ]).then(([usage, apps]) => {
      setDockerAvailable(Boolean(usage?.docker_available));
      setHasApps((apps?.apps.length ?? 0) > 0);
    });
  }, []);

  const steps = [
    {
      done: !defaultPasswordActive,
      title: "1. Amankan Akun Admin",
      desc: "Ganti password bawaan (admin) dan tambahkan email pemulihan di menu Settings agar akses panel aman.",
      cmd: null,
      action: (
        <Button variant={defaultPasswordActive ? "primary" : "secondary"} size="sm" onClick={() => onNavigate("settings")}>
          Buka Settings
        </Button>
      ),
    },
    {
      done: dockerAvailable,
      title: "2. Instal Docker Engine (untuk Server Kosongan)",
      desc: dockerAvailable
        ? "Docker sudah aktif dan terhubung ke PaneRust."
        : "Jika VPS atau home server kamu masih kosong, jalankan perintah ini lewat SSH untuk memasang Docker:",
      cmd: dockerAvailable
        ? null
        : "curl -fsSL https://get.docker.com | sudo sh && sudo usermod -aG docker $USER",
      action: dockerAvailable ? (
        <Button variant="secondary" size="sm" onClick={() => onNavigate("docker")}>
          Buka Docker
        </Button>
      ) : null,
    },
    {
      done: false,
      title: "3. Reverse Proxy & Domain HTTPS (Caddy / Nginx)",
      desc: "Untuk mengakses PaneRust via domain dengan SSL Let's Encrypt otomatis, arahkan reverse proxy ke port 1111:",
      cmd: "panel.domain.com { reverse_proxy 127.0.0.1:1111 }",
      action: (
        <a
          href="https://rizqinrr.github.io/panerust/docs/#firewall"
          target="_blank"
          rel="noreferrer"
          className="btn btn-secondary btn-sm"
        >
          <BookOpen size={14} aria-hidden="true" />
          <span>Baca Dokumentasi Proxy</span>
        </a>
      ),
    },
    {
      done: hasApps,
      title: "4. Deteksi Layanan & Katalog Plugin",
      desc: "Gunakan Auto-Detect Docker di Settings untuk menambahkan kartu layanan cepat, atau pasang ekstensi opsional di menu Plugins.",
      cmd: null,
      action: (
        <div className="flex flex-wrap gap-2">
          <Button variant="secondary" size="sm" onClick={() => onNavigate("settings")}>
            Auto-Detect Apps
          </Button>
          <Button variant="secondary" size="sm" onClick={() => onNavigate("plugins")}>
            Buka Plugins
          </Button>
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-4">
      <Panel
        title="Panduan Setup Server Baru"
        subtitle="Urutan langkah yang disarankan untuk VPS atau home server yang baru dipasang PaneRust"
      >
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {steps.map((step) => (
            <div
              key={step.title}
              className={`p-4 rounded-[6px] border space-y-3 ${
                step.done
                  ? "bg-[var(--sage-soft)]/50 border-[#B7CEBC]"
                  : "bg-[var(--bg-canvas)] border-[var(--border-subtle)]"
              }`}
            >
              <div className="flex items-start gap-2.5">
                {step.done ? (
                  <CheckCircle2 size={17} className="text-[var(--sage-primary)] shrink-0 mt-0.5" aria-hidden="true" />
                ) : (
                  <Circle size={17} className="text-[var(--ink-secondary)] shrink-0 mt-0.5" aria-hidden="true" />
                )}
                <div className="min-w-0">
                  <h3 className="text-sm font-semibold text-[var(--ink-primary)]">{step.title}</h3>
                  <p className="text-xs text-[var(--ink-secondary)] mt-1 leading-relaxed">
                    {step.desc}
                  </p>
                </div>
              </div>

              {step.cmd && (
                <div className="flex items-center justify-between gap-2 px-3 py-2 bg-[#182019] text-[#EEF1EB] rounded-[4px] font-mono-num text-xs overflow-x-auto">
                  <code className="whitespace-nowrap">{step.cmd}</code>
                  <CopyButton value={step.cmd} label="Salin perintah" />
                </div>
              )}

              {step.action && <div>{step.action}</div>}
            </div>
          ))}
        </div>
      </Panel>
    </div>
  );
}
