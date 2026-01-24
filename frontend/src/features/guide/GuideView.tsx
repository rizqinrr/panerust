import { useEffect, useState } from "react";
import { BookOpen, CheckCircle2, Circle, ShieldAlert, Terminal } from "lucide-react";
import { apiRequest } from "../../lib/api";
import type { TabId } from "../../lib/router";
import type { AppsConfig, AppsUsageResponse, PluginsListResponse, PublicSettings } from "../../lib/types";
import { Button, CopyButton, Panel } from "../../components/ui";

interface GuideViewProps {
  defaultPasswordActive: boolean;
  onNavigate: (tab: TabId) => void;
}

export function GuideView({ defaultPasswordActive, onNavigate }: GuideViewProps) {
  const [dockerAvailable, setDockerAvailable] = useState(false);
  const [hasApps, setHasApps] = useState(false);
  const [hasPublicUrl, setHasPublicUrl] = useState(false);
  const [pluginsCount, setPluginsCount] = useState(0);

  useEffect(() => {
    void Promise.all([
      apiRequest<AppsUsageResponse>("/api/system/apps/usage").catch(() => null),
      apiRequest<AppsConfig>("/api/system/apps").catch(() => null),
      apiRequest<PublicSettings>("/api/settings").catch(() => null),
      apiRequest<PluginsListResponse>("/api/plugins").catch(() => null),
    ]).then(([usage, apps, settings, plugins]) => {
      setDockerAvailable(Boolean(usage?.docker_available));
      setHasApps((apps?.apps.length ?? 0) > 0);
      setHasPublicUrl(Boolean(settings?.public_url?.trim()));
      setPluginsCount(plugins?.plugins.length ?? 0);
    });
  }, []);

  const steps = [
    {
      done: !defaultPasswordActive,
      title: "1. Secure Admin Account",
      desc: "Replace the default admin password and optionally add a recovery email in Settings.",
      cmd: null,
      action: (
        <Button variant={defaultPasswordActive ? "primary" : "secondary"} size="sm" onClick={() => onNavigate("settings")}>
          Open Settings
        </Button>
      ),
    },
    {
      done: hasPublicUrl,
      title: "2. Set Public URL",
      desc: "Set your VPS IP or domain (e.g. https://panel.example.com) so Docker shortcuts and share links generate accurate URLs.",
      cmd: null,
      action: (
        <Button variant="secondary" size="sm" onClick={() => onNavigate("settings")}>
          Configure Public URL
        </Button>
      ),
    },
    {
      done: dockerAvailable,
      title: "3. Docker Engine",
      desc: dockerAvailable
        ? "Docker is active and connected to PaneRust."
        : "Install Docker Engine and grant your service user access:",
      cmd: dockerAvailable
        ? null
        : "curl -fsSL https://get.docker.com | sudo sh && sudo usermod -aG docker $USER",
      action: dockerAvailable ? (
        <Button variant="secondary" size="sm" onClick={() => onNavigate("docker")}>
          Open Docker
        </Button>
      ) : null,
    },
    {
      done: pluginsCount > 0 || hasApps,
      title: "4. Install Plugins & Discover Apps",
      desc: "Install App Templates for 1-click runtimes/databases, Git Auto-Deploy for repos, or File Share for public links.",
      cmd: null,
      action: (
        <div className="flex flex-wrap gap-2">
          <Button variant="secondary" size="sm" onClick={() => onNavigate("plugins")}>
            Open Plugins ({pluginsCount})
          </Button>
          <Button variant="secondary" size="sm" onClick={() => onNavigate("settings")}>
            Auto-Detect Apps
          </Button>
        </div>
      ),
    },
  ];

  const completedCount = steps.filter((s) => s.done).length;
  const quickCommands = [
    {
      label: "Allow Panel Port in UFW Firewall",
      cmd: "sudo ufw allow 1111/tcp && sudo ufw reload",
    },
    {
      label: "Caddy Reverse Proxy (Auto HTTPS)",
      cmd: "panel.example.com { reverse_proxy 127.0.0.1:1111 }",
    },
    {
      label: "Check PaneRust Service Logs",
      cmd: "sudo journalctl -u panerust -n 100 --no-pager",
    },
    {
      label: "Safe Binary Upgrade (Preserves Config & Plugins)",
      cmd: "sudo /opt/panerust/update.sh",
    },
  ];

  return (
    <div className="space-y-4">
      <Panel
        title="New Server Setup Guide"
        subtitle={`Initial setup progress: ${completedCount}/${steps.length} steps completed`}
        actions={
          <a
            href="https://rizqinrr.github.io/panerust/docs/"
            target="_blank"
            rel="noreferrer"
            className="btn btn-secondary btn-sm"
          >
            <BookOpen size={14} aria-hidden="true" />
            <span>Full Documentation</span>
          </a>
        }
      >
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
          {steps.map((step) => (
            <div
              key={step.title}
              className={`p-4 rounded-[4px] border space-y-3 ${
                step.done
                  ? "bg-[var(--sage-soft)]/50 border-[var(--sage-border)]"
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
                  <CopyButton value={step.cmd} label="Copy command" />
                </div>
              )}

              {step.action && <div>{step.action}</div>}
            </div>
          ))}
        </div>
      </Panel>

      <Panel
        title="Copy-Ready Server Commands"
        subtitle="Common SSH commands for firewall, reverse proxy, diagnostics, and upgrades"
      >
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
          {quickCommands.map((item) => (
            <div
              key={item.label}
              className="p-3 rounded-[4px] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] space-y-2"
            >
              <div className="flex items-center gap-1.5 text-xs font-semibold text-[var(--ink-primary)]">
                <Terminal size={13} className="text-[var(--sage-primary)] shrink-0" aria-hidden="true" />
                <span>{item.label}</span>
              </div>
              <div className="flex items-center justify-between gap-2 px-3 py-2 bg-[#182019] text-[#EEF1EB] rounded-[4px] font-mono-num text-xs overflow-x-auto">
                <code className="whitespace-nowrap">{item.cmd}</code>
                <CopyButton value={item.cmd} label={`Copy: ${item.label}`} />
              </div>
            </div>
          ))}
        </div>

        <div className="mt-3 p-3 rounded-[4px] border border-[var(--amber-border)] bg-[var(--amber-soft)] flex items-start gap-2 text-xs text-[var(--amber-ink)]">
          <ShieldAlert size={15} className="shrink-0 mt-0.5" aria-hidden="true" />
          <span>
            Forgot your admin password? Reset it via SSH with{" "}
            <code className="font-mono-num">/opt/panerust/panerust hash-password</code> and
            update <code className="font-mono-num">/opt/panerust/settings.json</code>.
          </span>
        </div>
      </Panel>
    </div>
  );
}
