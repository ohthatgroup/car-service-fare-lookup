import { useState, type ReactNode } from "react";
import { cleanNumber, NumberField, Row, Section, Segmented, Sheet, SwitchRow, WrapInput, WrapSelect } from "../../ui";
import type { CalcSettings } from "../ledger";
import { PERIOD_LABELS } from "./DashboardSheet";

type Patch = Partial<Pick<CalcSettings, "dayStartsAt" | "nightStartsAt" | "shabbosZip" | "reportFormat" | "paidAtRide" | "dailyHours" | "weeklyHours">>;

const clock = (hour: number) => (hour % 12 || 12) + (hour < 12 ? " AM" : " PM");
const hours = (from: number, to: number) => Array.from({ length: to - from + 1 }, (_, i) => ({ value: String(from + i), label: clock(from + i) }));

/** A row with a pop-up of choices on its right, as Settings shows one. */
function SelectRow({ label, value, options, onChange }: { label: ReactNode; value: string; options: { value: string; label: string }[]; onChange: (value: string) => void }) {
  return (
    <div className="flex min-h-tap items-center gap-3 px-4">
      <span className="flex-1">{label}</span>
      <WrapSelect label={typeof label === "string" ? label : undefined} value={value} options={options} onChange={onChange} className="max-w-[55%] text-right text-label-2" />
    </div>
  );
}

/** Day: when the work day starts and night begins, the Dashboard's period and hours plan, Shabbos times, reports and new jobs. */
export function DaySheet({ open, onClose, settings, onPeriod, onSave }: {
  open: boolean; onClose: () => void; settings: CalcSettings; onPeriod: () => void; onSave: (patch: Patch) => Promise<void>;
}) {
  const [editing, setEditing] = useState<"plan" | "zip" | null>(null);
  const plan = [settings.dailyHours ? settings.dailyHours + " hr a day" : null, settings.weeklyHours ? settings.weeklyHours + " hr a week" : null].filter(Boolean).join(" · ");
  return (
    <>
      <Sheet open={open} onClose={onClose} title="Day" closeLabel="Back">
        <Section>
          <SelectRow label="Day starts" value={String(settings.dayStartsAt ?? 4)} options={hours(0, 8)} onChange={value => void onSave({ dayStartsAt: Number(value) })} />
          <SelectRow label="Night starts" value={String(settings.nightStartsAt ?? 20)} options={hours(16, 23)} onChange={value => void onSave({ nightStartsAt: Number(value) })} />
          <Row label="Shabbos zip" detail={settings.shabbosZip ?? "11233"} onClick={() => setEditing("zip")} />
        </Section>
        <Section header="Dashboard">
          <Row label="Default period" detail={PERIOD_LABELS[settings.dashboardPeriod ?? "day"]} onClick={onPeriod} />
          <Row label="Hours plan" detail={plan || "Not set"} onClick={() => setEditing("plan")} />
        </Section>
        <Section header="Reports">
          <Segmented label="Report opens as" value={settings.reportFormat ?? "screen"}
            options={[{ value: "screen", label: "On screen" }, { value: "pdf", label: "PDF" }, { value: "csv", label: "CSV" }, { value: "link", label: "Link" }]} onChange={reportFormat => void onSave({ reportFormat })} />
        </Section>
        <Section header="New jobs">
          <SwitchRow label="Paid at the ride" checked={settings.paidAtRide ?? true} onChange={paidAtRide => void onSave({ paidAtRide })} />
        </Section>
      </Sheet>
      {editing === "plan" ? <PlanSheet settings={settings} onClose={() => setEditing(null)} onSave={patch => onSave(patch).then(() => setEditing(null))} /> : null}
      {editing === "zip" ? <ZipSheet value={settings.shabbosZip ?? "11233"} onClose={() => setEditing(null)} onSave={shabbosZip => onSave({ shabbosZip }).then(() => setEditing(null))} /> : null}
    </>
  );
}

function PlanSheet({ settings, onClose, onSave }: { settings: CalcSettings; onClose: () => void; onSave: (patch: Patch) => Promise<void> }) {
  const [day, setDay] = useState(settings.dailyHours == null ? "" : String(settings.dailyHours));
  const [week, setWeek] = useState(settings.weeklyHours == null ? "" : String(settings.weeklyHours));
  const read = (value: string) => (value === "" ? null : parseFloat(value));
  return (
    <Sheet open onClose={onClose} title="Hours plan"
      trailing={<button type="button" onClick={() => void onSave({ dailyHours: read(day), weeklyHours: read(week) })} className="min-h-tap px-2 font-semibold text-tint">Done</button>}>
      <Section>
        <NumberField label="Hours a day" unit="hr" placeholder="" value={day} onChange={value => setDay(cleanNumber(value))} />
        <NumberField label="Hours a week" unit="hr" placeholder="" value={week} onChange={value => setWeek(cleanNumber(value))} />
      </Section>
    </Sheet>
  );
}

function ZipSheet({ value, onClose, onSave }: { value: string; onClose: () => void; onSave: (zip: string) => Promise<void> }) {
  const [zip, setZip] = useState(value);
  const [problem, setProblem] = useState<string | null>(null);
  const done = () => (/^\d{5}$/.test(zip) ? void onSave(zip) : setProblem("Five digits."));
  return (
    <Sheet open onClose={onClose} title="Shabbos zip" trailing={<button type="button" onClick={done} className="min-h-tap px-2 font-semibold text-tint">Done</button>}>
      <Section footer={problem ?? undefined}>
        <div className="flex min-h-tap items-center px-4 py-2">
          <WrapInput aria-label="Shabbos zip" value={zip} maxLength={5} inputMode="numeric" onChange={next => setZip(next.replace(/\D/g, ""))} className="w-full" />
        </div>
      </Section>
    </Sheet>
  );
}
