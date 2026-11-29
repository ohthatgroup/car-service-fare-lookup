import { useState } from "react";
import { money, perMile } from "../../lib/money";
import { cleanMoney, cleanNumber, MoneyField, NumberField, Row, Section, Sheet } from "../../ui";
import type { CalcSettings, RentalRow } from "../ledger";
import { calcRates, CALC_DEFAULTS } from "../pricing";

type Field = "monthlyFixed" | "targetHours" | "earningsTarget" | "gasPrice" | "mpg" | "hourlyMiles" | "dailyHours" | "weeklyHours";
const show = (value: number | null | undefined) => (value == null ? "" : String(value));

/** Your costs and plan: what your rate and take-home are worked out from. */
export function RatesSheet({ open, onClose, settings, rental = null, onSave }: {
  open: boolean; onClose: () => void; settings: CalcSettings; rental?: RentalRow | null; onSave: (patch: Partial<Record<Field, number | null>>) => Promise<void>;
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
  const rates = calcRates(draft, rental);
  const done = () => {
    onSave(draft).then(onClose, (error: unknown) => setProblem(error instanceof Error ? error.message : "Couldn’t save."));
  };
  return (
    <Sheet open={open} onClose={onClose} title="Rates" trailing={<button type="button" onClick={done} className="min-h-tap px-2 font-semibold text-tint">Done</button>}>
      {rental ? (
        <Section header="The car">
          <Row label={rental.vehicle_name || "Rental"} detail={money(rates.vehiclePerHr) + " an hour"} />
        </Section>
      ) : (
        <Section header="The car">
          <MoneyField label="Monthly car cost" placeholder={String(CALC_DEFAULTS.monthlyFixed)} {...field("monthlyFixed", cleanMoney)} />
          <NumberField label="Hours a month" unit="hr" placeholder={String(CALC_DEFAULTS.targetHours)} {...field("targetHours")} />
          <Row label="Car per hour" detail={money(rates.vehiclePerHr)} />
        </Section>
      )}
      <Section header="You">
        <MoneyField label="Earnings an hour" placeholder={String(CALC_DEFAULTS.earningsTarget)} {...field("earningsTarget", cleanMoney)} />
        <Row label="Rate per hour" detail={money(rates.passengerPerHr)} />
      </Section>
      <Section header="Gas">
        <MoneyField label="Gas price" placeholder={String(CALC_DEFAULTS.gasPrice)} {...field("gasPrice", cleanMoney)} />
        <NumberField label="Miles a gallon" unit="mpg" placeholder={String(CALC_DEFAULTS.mpg)} {...field("mpg")} />
        <Row label="Gas per mile" detail={perMile(rates.fuelPerMile)} />
      </Section>
      <Section header="Hourly jobs">
        <NumberField label="Miles an hour" unit="mi" placeholder="" {...field("hourlyMiles")} />
        {rates.hourlyFee != null ? <Row label="Hourly rate" detail={money(rates.hourlyFee)} /> : null}
      </Section>
      <Section header="Plan" footer={problem ?? undefined}>
        <NumberField label="Hours a day" unit="hr" placeholder="" {...field("dailyHours")} />
        <NumberField label="Hours a week" unit="hr" placeholder="" {...field("weeklyHours")} />
      </Section>
    </Sheet>
  );
}
