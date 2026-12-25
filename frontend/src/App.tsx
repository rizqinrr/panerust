import { Panel } from "./components/ui/Panel";
import { StatusBadge } from "./components/ui/StatusBadge";
import { Button } from "./components/ui/Button";

export default function App() {
  return (
    <div className="min-h-dvh bg-[var(--bg-canvas)] text-[var(--ink-primary)] p-4">
      <div className="max-w-3xl mx-auto space-y-4">
        <Panel
          title="PaneRust"
          subtitle="Fondasi UI siap untuk implementasi Fase 1"
          actions={<StatusBadge tone="sage">Phase 0 Ready</StatusBadge>}
        >
          <div className="flex flex-wrap gap-3">
            <Button variant="primary">Primary Sage</Button>
            <Button variant="secondary">Secondary</Button>
            <Button variant="danger">Danger Rust</Button>
          </div>
        </Panel>
      </div>
    </div>
  );
}
