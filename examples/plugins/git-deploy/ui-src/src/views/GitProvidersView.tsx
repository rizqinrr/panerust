import { useMemo, useState } from "react";
import { ChevronDown, ExternalLink, Github, KeyRound, Trash2 } from "lucide-react";
import type { GitProvider } from "../types";
import { api } from "../api";
import { StatusBadge } from "../components/UiPrimitives";

interface GitProvidersViewProps {
  providers: GitProvider[];
  onChanged: () => Promise<void>;
  onDeleteProvider: (provider: GitProvider) => void;
  onNotify: (msg: string, isError?: boolean) => void;
}

export function GitProvidersView({
  providers,
  onChanged,
  onDeleteProvider,
  onNotify,
}: GitProvidersViewProps) {
  const [orgName, setOrgName] = useState("");
  const [showPat, setShowPat] = useState(false);
  const [patLabel, setPatLabel] = useState("");
  const [patToken, setPatToken] = useState("");
  const [savingPat, setSavingPat] = useState(false);

  const manifestJson = useMemo(() => {
    const origin = window.location.origin;
    const callbackUrl = `${origin}/api/plugins/git-deploy/proxy/github/callback`;
    const today = new Date().toISOString().slice(0, 10);
    const rand = Math.random().toString(36).slice(2, 7);
    return JSON.stringify({
      name: `PaneRust-${today}-${rand}`,
      url: origin,
      hook_attributes: {
        url: `${origin}/api/plugins/git-deploy/proxy/github/webhook`,
        active: false,
      },
      redirect_url: callbackUrl,
      callback_urls: [callbackUrl],
      public: false,
      request_oauth_on_install: true,
      default_permissions: {
        contents: "read",
        metadata: "read",
      },
      default_events: ["push"],
    });
  }, []);

  const formAction = orgName.trim()
    ? `https://github.com/organizations/${encodeURIComponent(orgName.trim())}/settings/apps/new`
    : "https://github.com/settings/apps/new";

  async function handleSavePat(e: React.FormEvent) {
    e.preventDefault();
    setSavingPat(true);
    try {
      await api("/providers", {
        method: "POST",
        body: JSON.stringify({ label: patLabel.trim(), token: patToken.trim() }),
      });
      setPatLabel("");
      setPatToken("");
      setShowPat(false);
      await onChanged();
      onNotify("GitHub account (PAT) connected.");
    } catch (err) {
      onNotify((err as Error).message || "Failed to save PAT.", true);
    } finally {
      setSavingPat(false);
    }
  }

  return (
    <div className="space-y-3">
      <section className="bg-[var(--bg-surface)] border border-[var(--border-subtle)] rounded-[4px] p-4">
        <h1 className="text-[15px] font-semibold text-[var(--ink-primary)] m-0">Git Providers</h1>
        <p className="text-xs text-[var(--ink-secondary)] mt-1 m-0">
          Connect your GitHub account in 1 click using your active browser session, or use a Personal Access Token (PAT).
        </p>

        <div className="mt-4 p-4 rounded-[4px] border border-[var(--accent-sage-border)] bg-[var(--accent-sage-soft)]/70">
          <div className="flex items-center gap-2 mb-1.5">
            <Github size={16} className="text-[var(--accent-sage-ink)]" />
            <h2 className="text-[13.5px] font-semibold text-[var(--accent-sage-ink)] m-0">
              Connect GitHub (1-Click)
            </h2>
          </div>

          <ol className="text-xs text-[var(--ink-secondary)] space-y-1 pl-4 my-2.5 list-decimal">
            <li>Click <strong>Connect GitHub</strong> below (make sure you are signed into GitHub in this browser).</li>
            <li>Approve creating a private GitHub App on your account, then choose which repositories to grant access to.</li>
            <li>Your browser will redirect back to PaneRust and your repositories will appear in the Service selector.</li>
          </ol>

          <form
            target="_top"
            method="POST"
            action={formAction}
            className="flex flex-wrap items-center gap-2 mt-3"
          >
            <input type="hidden" name="manifest" value={manifestJson} />
            <input
              type="text"
              value={orgName}
              onChange={(e) => setOrgName(e.target.value)}
              placeholder="Optional: organization name (leave blank for personal account)"
              className="h-8 flex-1 min-w-[220px] max-w-sm px-2.5 rounded-[2px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-xs text-[var(--ink-primary)] focus:outline-none focus:border-[var(--accent-sage)]"
            />
            <button
              type="submit"
              className="inline-flex items-center gap-1.5 h-8 px-3.5 rounded-[2px] border border-[var(--accent-sage-ink)] bg-[var(--accent-sage)] text-white text-xs font-semibold hover:bg-[#2F5039] active:translate-y-px cursor-pointer transition-colors"
            >
              <span>Connect GitHub</span>
              <ExternalLink size={13} />
            </button>
          </form>
        </div>

        <div className="mt-3 border-t border-[var(--border-subtle)] pt-3">
          <button
            type="button"
            onClick={() => setShowPat((v) => !v)}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] bg-transparent border-0 p-0 cursor-pointer"
          >
            <KeyRound size={13} />
            <span>Or connect via Personal Access Token (PAT)</span>
            <ChevronDown
              size={14}
              className={`transition-transform ${showPat ? "rotate-180" : ""}`}
            />
          </button>

          {showPat && (
            <form
              onSubmit={handleSavePat}
              className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 mt-3 items-end"
            >
              <div>
                <label className="block text-[11px] font-semibold text-[var(--ink-secondary)] mb-1">
                  Account Label
                </label>
                <input
                  required
                  value={patLabel}
                  onChange={(e) => setPatLabel(e.target.value)}
                  placeholder="Personal / Work GitHub"
                  className="h-8 w-full px-2.5 rounded-[2px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-xs"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-[var(--ink-secondary)] mb-1">
                  GitHub Personal Access Token
                </label>
                <input
                  required
                  type="password"
                  value={patToken}
                  onChange={(e) => setPatToken(e.target.value)}
                  placeholder="github_pat_..."
                  className="h-8 w-full px-2.5 rounded-[2px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-xs font-mono-num"
                />
              </div>
              <div>
                <button
                  type="submit"
                  disabled={savingPat}
                  className="h-8 px-3.5 rounded-[2px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--ink-primary)] text-xs font-semibold hover:bg-[var(--bg-subtle)] cursor-pointer disabled:opacity-50"
                >
                  {savingPat ? "Saving..." : "Save PAT"}
                </button>
              </div>
            </form>
          )}
        </div>
      </section>

      <section className="bg-[var(--bg-surface)] border border-[var(--border-subtle)] rounded-[4px] p-4">
        <h2 className="text-[13.5px] font-semibold text-[var(--ink-primary)] m-0 mb-2.5">
          Connected Accounts ({providers.length})
        </h2>

        {providers.length === 0 ? (
          <p className="text-xs text-[var(--ink-secondary)] m-0">
            No GitHub accounts connected yet. Use the <strong>Connect GitHub</strong> button above.
          </p>
        ) : (
          <div className="space-y-2">
            {providers.map((p) => (
              <div
                key={p.id}
                className="flex flex-wrap items-center justify-between gap-2 px-3 py-2.5 rounded-[4px] border border-[var(--border-subtle)] bg-[var(--bg-canvas)]/50"
              >
                <div className="flex flex-wrap items-center gap-2">
                  <Github size={15} className="text-[var(--ink-primary)] shrink-0" />
                  <strong className="text-xs text-[var(--ink-primary)]">{p.label}</strong>
                  <StatusBadge status="active" label={`@${p.account_login}`} />
                  <StatusBadge status="idle" label={p.token_preview} />
                </div>

                <div className="flex items-center gap-2">
                  {p.kind === "github-app" && p.installation_id === 0 && (
                    <a
                      target="_top"
                      href={`https://github.com/apps/${encodeURIComponent(p.app_slug)}/installations/new?state=${encodeURIComponent(p.id)}`}
                      className="inline-flex items-center gap-1 h-7 px-2.5 rounded-[2px] border border-[var(--accent-sage-ink)] bg-[var(--accent-sage)] text-white text-[11.5px] font-semibold no-underline hover:bg-[#2F5039]"
                    >
                      <span>Install Repos</span>
                      <ExternalLink size={12} />
                    </a>
                  )}
                  {p.kind === "github-app" && p.installation_id > 0 && (
                    <a
                      target="_blank"
                      rel="noreferrer"
                      href={`https://github.com/settings/installations/${p.installation_id}`}
                      title="Manage repository access on GitHub (All repositories or select specific repos)"
                      className="inline-flex items-center gap-1 h-7 px-2.5 rounded-[2px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--ink-primary)] text-[11.5px] font-semibold no-underline hover:bg-[var(--bg-subtle)]"
                    >
                      <span>Manage Repos</span>
                      <ExternalLink size={12} />
                    </a>
                  )}
                  <button
                    type="button"
                    title={`Disconnect ${p.label}`}
                    aria-label={`Disconnect ${p.label}`}
                    onClick={() => onDeleteProvider(p)}
                    className="inline-flex items-center justify-center w-7 h-7 rounded-[2px] text-[var(--ink-secondary)] hover:text-[var(--accent-rust)] hover:bg-[var(--accent-rust-soft)] cursor-pointer transition-colors"
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
