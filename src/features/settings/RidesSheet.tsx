import { useState } from "react";
import { Close, Row, Section, Sheet, SwitchRow, WrapInput } from "../../ui";
import { REASONS } from "../deliveries";
import type { CalcSettings } from "../ledger";

type Patch = Partial<Pick<CalcSettings, "failureReasons" | "retryAtEnd">>;

/** Rides and runs: what Not delivered offers on a run. */
export function RidesSheet({ open, onClose, settings, onSave }: {
  open: boolean; onClose: () => void; settings: CalcSettings; onSave: (patch: Patch) => Promise<void>;
}) {
  const [editing, setEditing] = useState(false);
  const reasons = settings.failureReasons?.length ? settings.failureReasons : [...REASONS];
  return (
    <>
      <Sheet open={open} onClose={onClose} title="Rides and runs" closeLabel="Back">
        <Section header="Not delivered">
          <Row label="Reasons" detail={reasons.length} onClick={() => setEditing(true)} />
          <SwitchRow label="Try again at the end" checked={settings.retryAtEnd ?? true} onChange={retryAtEnd => void onSave({ retryAtEnd })} />
        </Section>
      </Sheet>
      {editing ? <ReasonsSheet reasons={reasons} onClose={() => setEditing(false)} onSave={failureReasons => onSave({ failureReasons }).then(() => setEditing(false))} /> : null}
    </>
  );
}

function ReasonsSheet({ reasons, onClose, onSave }: { reasons: string[]; onClose: () => void; onSave: (reasons: string[]) => Promise<void> }) {
  const [rows, setRows] = useState(reasons);
  const [problem, setProblem] = useState<string | null>(null);
  const done = () => {
    const kept = [...new Set(rows.map(row => row.trim().slice(0, 60)).filter(Boolean))].slice(0, 10);
    if (!kept.length) return setProblem("Keep at least one reason.");
    onSave(kept).catch((error: unknown) => setProblem(error instanceof Error ? error.message : "Couldn’t save."));
  };
  return (
    <Sheet open onClose={onClose} title="Reasons" trailing={<button type="button" onClick={done} className="min-h-tap px-2 font-semibold text-tint">Done</button>}>
      <Section footer={problem ?? undefined}>
        {rows.map((row, index) => (
          <div key={index} className="flex min-h-tap items-center gap-2 py-2 pl-4 pr-1">
            <WrapInput aria-label={"Reason " + (index + 1)} placeholder="Reason" value={row} maxLength={60}
              onChange={value => setRows(current => current.map((old, i) => (i === index ? value : old)))} className="min-w-0 flex-1" />
            <button type="button" aria-label={"Remove reason " + (index + 1)} onClick={() => setRows(current => current.filter((_, i) => i !== index))}
              className="grid size-tap place-items-center text-label-3">
              <Close className="size-4" />
            </button>
          </div>
        ))}
        {rows.length < 10 ? <Row label="Add reason" tint onClick={() => setRows(current => [...current, ""])} /> : null}
      </Section>
    </Sheet>
  );
}
