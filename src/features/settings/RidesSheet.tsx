import { useState } from "react";
import { Close, cleanNumber, NumberField, Row, Section, Sheet, SwitchRow, WrapInput } from "../../ui";
import { REASONS } from "../deliveries";
import type { CalcSettings } from "../ledger";
import { AlertsRow } from "./AlertsRow";

type Patch = Partial<Pick<CalcSettings, "leaveBufferMinutes" | "alertLeadMinutes" | "curbMinutes" | "failureReasons" | "retryAtEnd">>;

/** Minutes from landing to the curb when unset, as the alert sender counts them (CURB_MINUTES in ride-alerts). */
const CURB_DEFAULT = 20;

const minutes = (value: number | undefined) => (value ? value + " min" : "None");

/** Rides and runs: head-out alerts and their timing, landing to curb for flights, and what Not delivered offers on a run. */
export function RidesSheet({ open, onClose, settings, onSave }: {
  open: boolean; onClose: () => void; settings: CalcSettings; onSave: (patch: Patch) => Promise<void>;
}) {
  const [alertsProblem, setAlertsProblem] = useState<string | null>(null);
  const [sheet, setSheet] = useState<"timing" | "curb" | "reasons" | null>(null);
  const reasons = settings.failureReasons?.length ? settings.failureReasons : [...REASONS];
  return (
    <>
      <Sheet open={open} onClose={onClose} title="Rides and runs" closeLabel="Back">
        <Section header="Rides" footer={alertsProblem ? <span role="alert" className="text-red">{alertsProblem}</span> : undefined}>
          <AlertsRow onProblem={setAlertsProblem} />
          <Row label="Alert early" detail={minutes(settings.alertLeadMinutes)} onClick={() => setSheet("timing")} />
          <Row label="Leave early" detail={minutes(settings.leaveBufferMinutes)} onClick={() => setSheet("timing")} />
        </Section>
        <Section header="Flights">
          <Row label="Landing to curb" detail={(settings.curbMinutes ?? CURB_DEFAULT) + " min"} onClick={() => setSheet("curb")} />
        </Section>
        <Section header="Not delivered">
          <Row label="Reasons" detail={reasons.length} onClick={() => setSheet("reasons")} />
          <SwitchRow label="Try again at the end" checked={settings.retryAtEnd ?? true} onChange={retryAtEnd => void onSave({ retryAtEnd })} />
        </Section>
      </Sheet>
      {sheet === "timing" ? <TimingSheet settings={settings} onClose={() => setSheet(null)} onSave={patch => onSave(patch).then(() => setSheet(null))} /> : null}
      {sheet === "curb" ? <CurbSheet settings={settings} onClose={() => setSheet(null)} onSave={patch => onSave(patch).then(() => setSheet(null))} /> : null}
      {sheet === "reasons" ? <ReasonsSheet reasons={reasons} onClose={() => setSheet(null)} onSave={failureReasons => onSave({ failureReasons }).then(() => setSheet(null))} /> : null}
    </>
  );
}

function TimingSheet({ settings, onClose, onSave }: { settings: CalcSettings; onClose: () => void; onSave: (patch: Patch) => Promise<void> }) {
  const [lead, setLead] = useState(settings.alertLeadMinutes ? String(settings.alertLeadMinutes) : "");
  const [buffer, setBuffer] = useState(settings.leaveBufferMinutes ? String(settings.leaveBufferMinutes) : "");
  const [problem, setProblem] = useState<string | null>(null);
  const whole = (value: string, max: number) => Math.min(max, Math.round(parseFloat(value) || 0));
  const done = () => onSave({ alertLeadMinutes: whole(lead, 60), leaveBufferMinutes: whole(buffer, 120) })
    .catch((error: unknown) => setProblem(error instanceof Error ? error.message : "Couldn’t save."));
  return (
    <Sheet open onClose={onClose} title="Ride timing" trailing={<button type="button" onClick={() => void done()} className="min-h-tap px-2 font-semibold text-tint">Done</button>}>
      <Section footer={problem ?? undefined}>
        <NumberField label="Alert early" unit="min" placeholder="0" value={lead} onChange={value => setLead(cleanNumber(value))} />
        <NumberField label="Leave early" unit="min" placeholder="0" value={buffer} onChange={value => setBuffer(cleanNumber(value))} />
      </Section>
    </Sheet>
  );
}

function CurbSheet({ settings, onClose, onSave }: { settings: CalcSettings; onClose: () => void; onSave: (patch: Patch) => Promise<void> }) {
  const [curb, setCurb] = useState(settings.curbMinutes === undefined ? "" : String(settings.curbMinutes));
  const [problem, setProblem] = useState<string | null>(null);
  const done = () => onSave({ curbMinutes: curb.trim() ? Math.min(120, Math.round(parseFloat(curb) || 0)) : CURB_DEFAULT })
    .catch((error: unknown) => setProblem(error instanceof Error ? error.message : "Couldn’t save."));
  return (
    <Sheet open onClose={onClose} title="Flights" trailing={<button type="button" onClick={() => void done()} className="min-h-tap px-2 font-semibold text-tint">Done</button>}>
      <Section footer={problem ?? undefined}>
        <NumberField label="Landing to curb" unit="min" placeholder={String(CURB_DEFAULT)} value={curb} onChange={value => setCurb(cleanNumber(value))} />
      </Section>
    </Sheet>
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
