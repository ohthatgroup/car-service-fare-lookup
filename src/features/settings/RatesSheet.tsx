import { useState } from "react";
import { money } from "../../lib/money";
import { cleanMoney, cleanNumber, MoneyField, NumberField, Section, Sheet } from "../../ui";
import type { CalcSettings } from "../ledger";
import { calcRates, CALC_DEFAULTS } from "../pricing";

type Field = "monthlyFixed" | "targetHours" | "earningsTarget" | "gasPrice" | "mpg" | "hourlyMiles" | "dailyHours" | "weeklyHours";
const show = (value: number | null | undefined) => (value == null ? "" : String(value));

/** Your costs and plan: what your rate and take-home are worked out from. */
export function RatesSheet({ open, onClose, settings, onSave }: {
  open: boolean; onClose: () => void; settings: CalcSettings; onSave: (patch: Partial<Record<Field, number | null>>) => Promise<void>;
}) {
  const [text, setText] = useState<Record<Field, string>>(() => ({
    monthlyFixed: show(settings.monthlyFixed), targetHours: show(settings.targetHours), earningsTarget: show(settings.earningsTarget),
    gasPrice: show(settings.gasPrice), mpg: show(settings.mpg), hourlyMiles: show(settings.hourlyMiles),
    dailyHours: show(settings.dailyHours), weeklyHours: show(settings.weeklyHours),
  }));
  const [problem, setProblem] = useState<string | null>(null);
  const field = (key: Field, clean: (value: string) => string = cleanNumber) => ({
    value: text[key], onChange: (value: string) => setText(current => ({ ...current, [key]: clean(value) })),
  });
  const read = (key: Field) => (text[key] === "" ? null : parseFloat(text[key]));
  const draft = Object.fromEntries((Object.keys(text) as Field[]).map(key => [key, read(key)])) as Record<Field, number | null>;
  const rates = calcRates(draft);
  const done = () => {
    onSave(draft).then(onClose, (error: unknown) => setProblem(error instanceof Error ? error.message : "Couldn’t save."));
  };
  return (
    <Sheet open={open} onClose={onClose} title="Rates" trailing={<button type="button" onClick={done} className="min-h-tap px-2 font-semibold text-tint">Done</button>}>
      <Section header="The car" footer={"Without a rental period, the car costs " + money(rates.vehiclePerHr) + " an hour of work."}>
        <MoneyField label="Monthly car cost" placeholder={String(CALC_DEFAULTS.monthlyFixed)} {...field("monthlyFixed", cleanMoney)} />
        <NumberField label="Hours a month" unit="hr" placeholder={String(CALC_DEFAULTS.targetHours)} {...field("targetHours")} />
      </Section>
      <Section header="You" footer={"Your rate charges " + money(rates.passengerPerHr) + " an hour with a passenger."}>
        <MoneyField label="Earnings an hour" placeholder={String(CALC_DEFAULTS.earningsTarget)} {...field("earningsTarget", cleanMoney)} />
      </Section>
      <Section header="Gas" footer={"Fuel costs " + money(rates.fuelPerMile) + " a mile" + (rates.hourlyFee != null ? "; hourly jobs " + money(rates.hourlyFee) + " an hour." : ".")}>
        <MoneyField label="Gas price" placeholder={String(CALC_DEFAULTS.gasPrice)} {...field("gasPrice", cleanMoney)} />
        <NumberField label="Miles a gallon" unit="mpg" placeholder={String(CALC_DEFAULTS.mpg)} {...field("mpg")} />
        <NumberField label="Miles an hour, hourly jobs" unit="mi" placeholder="" {...field("hourlyMiles")} />
      </Section>
      <Section header="Plan" footer={problem ?? "Today shows your hours against these."}>
        <NumberField label="Hours a day" unit="hr" placeholder="" {...field("dailyHours")} />
        <NumberField label="Hours a week" unit="hr" placeholder="" {...field("weeklyHours")} />
      </Section>
    </Sheet>
  );
}
