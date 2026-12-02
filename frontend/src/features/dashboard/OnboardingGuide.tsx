import { useState } from "react";
import { BookOpen, CheckCircle2, ChevronDown, ChevronUp, Circle, X } from "lucide-react";
import type { TabId } from "../../lib/router";
import { Button, CopyButton, Panel } from "../../components/ui";

interface OnboardingGuideProps {
  defaultPasswordActive: boolean;
  dockerAvailable: boolean;
  hasApps: boolean;
  onNavigate: (tab: TabId) => void;
}

const DISMISS_KEY = "panerust_onboarding_dismissed_v1";

export function OnboardingGuide({
  defaultPasswordActive,
  dockerAvailable,
  hasApps,
  onNavigate,
}: OnboardingGuideProps) {
  const [dismissed, setDismissed] = useState<boolean>(() => {
    try {
      return localStorage.getItem(DISMISS_KEY) === "1";
    } catch {
      return false;
    }
  });
  const [expanded, setExpanded] = useState<boolean>(defaultPasswordActive || !dockerAvailable);

  if (dismissed) return null;

  const dismiss = () => {
    setDismissed(true);
    try {
      localStorage.setItem(DISMISS_KEY, "1");
    } catch {
      // Ignore storage errors
    }
  };

  const steps = [
    {
      done: !defaultPasswordActive,
      title: "1. Amankan akun admin",
      desc: "Ganti password bawaan (admin) dan tambahkan email pemulihan di menu Pengaturan.",
      action: !defaultPasswordActive ? null : (
        <Button variant="primary" size="sm" onClick={() => onNavigate("settings")}>
          Buka Pengaturan
        </Button>
      ),
      cmd: null,
    },
    {
      done: dockerAvailable,
      title: "2. Siapkan Docker Engine (untuk server kosongan)",
      desc: dockerAvailable
        ? "Docker aktif dan terhubung ke PaneRust."
        : "Docker belum terpasang atau sedang mati. Jalankan perintah ini di terminal SSH untuk memasang Docker:",
      action: dockerAvailable ? (
        <Button variant="secondary" size="sm" onClick={() => onNavigate("docker")}>
          Buka Docker
        </Button>
      ) : null,
      cmd: dockerAvailable ? null : "curl -fsSL https://get.docker.com | sudo sh && sudo usermod -aG docker $USER",
    },
    {
      done: false,
      title: "3. Reverse Proxy & Domain HTTPS (Opsional)",
      desc: "Jika ingin akses PaneRust lewat domain (misal panel.domain.com) dengan SSL otomatis, arahkan Caddy atau Nginx ke port 1111:",
      action: (
        <a
          href="https://rizqinrr.github.io/panerust/docs/#firewall"
          target="_blank"
          rel="noreferrer"
          className="btn btn-secondary btn-sm"
        >
          <BookOpen size={13} aria-hidden="true" />
          <span>Panduan Proxy</span>
        </a>
      ),
      cmd: "panel.domain.com { reverse_proxy 127.0.0.1:1111 }",
    },
    {
      done: hasApps,
      title: "4. Deteksi Aplikasi & Pasang Plugin Opsional",
      desc: "Gunakan Auto-Detect Docker di Pengaturan untuk membuat kartu layanan cepat, atau buka Katalog Plugin untuk ekstensi tambahan.",
      action: (
        <div className="flex flex-wrap gap-2">
          <Button variant="secondary" size="sm" onClick={() => onNavigate("settings")}>
            Auto-Detect Apps
          </Button>
          <Button variant="secondary" size="sm" onClick={() => onNavigate("plugins")}>
            Katalog Plugin
          </Button>
        </div>
      ),
      cmd: null,
    },
  ];

  const completedCount = steps.filter((s) => s.done).length;

  return (
    <Panel
      title="Panduan Setup Server Baru"
      subtitle={`Ringkasan langkah awal untuk VPS atau home server kosongan (${completedCount}/${steps.length} selesai)`}
      actions={
        <div className="flex items-center gap-1.5">
          <Button variant="ghost" size="sm" onClick={() => setExpanded((v) => !v)}>
            {expanded ? <ChevronUp size={15} aria-hidden="true" /> : <ChevronDown size={15} aria-hidden="true" />}
            <span>{expanded ? "Ringkas" : "Buka Panduan"}</span>
          </Button>
          <button
            type="button"
            onClick={dismiss}
            title="Sembunyikan panduan"
            aria-label="Sembunyikan panduan setup"
            className="w-8 h-8 rounded-[4px] inline-flex items-center justify-center text-[var(--ink-secondary)] hover:bg-[var(--bg-subtle)] cursor-pointer"
          >
            <X size={15} aria-hidden="true" />
          </button>
        </div>
      }
    >
      {expanded && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
          {steps.map((step) => (
            <div
              key={step.title}
              className={`p-3.5 rounded-[4px] border space-y-2.5 ${
                step.done
                  ? "bg-[var(--sage-soft)]/50 border-[#B7CEBC]"
                  : "bg-[var(--bg-canvas)] border-[var(--border-subtle)]"
              }`}
            >
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-start gap-2 min-w-0">
                  {step.done ? (
                    <CheckCircle2 size={16} className="text-[var(--sage-primary)] shrink-0 mt-0.5" aria-hidden="true" />
                  ) : (
                    <Circle size={16} className="text-[var(--ink-secondary)] shrink-0 mt-0.5" aria-hidden="true" />
                  )}
                  <div className="min-w-0">
                    <h4 className="text-xs font-semibold text-[var(--ink-primary)]">{step.title}</h4>
                    <p className="text-xs text-[var(--ink-secondary)] mt-0.5 leading-relaxed">
                      {step.desc}
                    </p>
                  </div>
                </div>
              </div>

              {step.cmd && (
                <div className="flex items-center justify-between gap-2 px-2.5 py-1.5 bg-[#182019] text-[#EEF1EB] rounded-[4px] font-mono-num text-xs overflow-x-auto">
                  <code className="whitespace-nowrap">{step.cmd}</code>
                  <CopyButton value={step.cmd} label="Salin perintah" />
                </div>
              )}

              {step.action && <div className="pt-0.5">{step.action}</div>}
            </div>
          ))}
        </div>
      )}
    </Panel>
  );
}
