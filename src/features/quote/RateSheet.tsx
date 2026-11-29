import { useState } from "react";
import { money } from "../../lib/money";
import { MoneyField, NumberField, Row, Section, Segmented, Sheet } from "../../ui";
import { useSaveSettings } from "../ledger";
import type { calcRates } from "../pricing";
import type { RateDraft } from "./ownRate";

type Text = Record<"miles" | "minutes" | "wait" | "tolls" | "parking" | "returnMiles" | "returnMinutes" | "returnTolls" | "milesAnHour", string>;
type Pricing = NonNullable<RateDraft["pricing"]>;

const show = (value: number | null | undefined, scale = 1) => (value == null || value === 0 ? "" : String(Math.round(value * scale * 1000) / 1000));
const read = (text: string, scale = 1) => (text === "" ? undefined : (parseFloat(text) || 0) / scale);

/**
 * Miles and time for your rate, or job time when it's by the hour. Prefilled from your last job on the route;
 * anything typed here wins.
 */
export function RateSheet({ open, onClose, inputs, endsAtHub, round, rates, onChange }: {
  open: boolean;
  onClose: () => void;
  inputs: RateDraft;
  endsAtHub: boolean;
  round: boolean;
  rates: ReturnType<typeof calcRates>;
  onChange: (draft: RateDraft) => void;
}) {
  const saveSettings = useSaveSettings();
  const initial = (): Text => ({
    miles: show(inputs.miles), minutes: show(inputs.hours, 60), wait: show(inputs.waitHours, 60),
    tolls: show(inputs.tolls), parking: show(inputs.parking),
    returnMiles: show(inputs.returnMiles), returnMinutes: show(inputs.returnHours, 60), returnTolls: show(inputs.returnTolls),
    milesAnHour: show(rates.hourlyMiles),
  });
  const [text, setText] = useState<Text>(initial);
  const [pricing, setPricing] = useState<Pricing>(inputs.pricing ?? "trip");
  const field = (key: keyof Text) => ({ value: text[key], onChange: (value: string) => setText(current => ({ ...current, [key]: value })) });
  const hourly = pricing === "hourly";
  const milesAnHour = read(text.milesAnHour);
  // The hourly rate is your rate per hour plus gas for the miles you usually drive in an hour.
  const fee = milesAnHour != null ? Math.round((rates.passengerPerHr + milesAnHour * rates.fuelPerMile) * 100) / 100 : null;
  const done = () => {
    if (hourly && milesAnHour != null && milesAnHour !== rates.hourlyMiles) void saveSettings({ hourlyMiles: milesAnHour });
    onChange({
      pricing,
      miles: read(text.miles), hours: read(text.minutes, 60), waitHours: read(text.wait, 60),
      tolls: read(text.tolls), parking: read(text.parking),
      returnMiles: read(text.returnMiles), returnHours: read(text.returnMinutes, 60), returnTolls: read(text.returnTolls),
    });
    onClose();
  };
  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="Your rate"
      trailing={<button type="button" onClick={done} className="min-h-tap px-2 font-semibold text-tint">Done</button>}
    >
      <Segmented label="Pricing" value={pricing} options={[{ value: "trip", label: "By trip" }, { value: "hourly", label: "By the hour" }]} onChange={setPricing} />
      {hourly ? (
        <Section>
          <NumberField label="Miles an hour" unit="mi" {...field("milesAnHour")} />
          <Row label="Hourly rate" detail={fee != null ? money(fee) : "—"} />
        </Section>
      ) : null}
      <Section header={round && !hourly ? "Both ways, with the passenger" : "With the passenger"}>
        {hourly ? null : <NumberField label="Miles" unit="mi" {...field("miles")} />}
        <NumberField label={hourly ? "Job time" : "Drive time"} unit="min" {...field("minutes")} />
        <NumberField label="Waiting" unit="min" {...field("wait")} />
        <MoneyField label="Tolls" {...field("tolls")} />
        <MoneyField label="Parking" {...field("parking")} />
      </Section>
      {endsAtHub ? null : (
        <Section header="Drive back, empty">
          <NumberField label="Miles" unit="mi" {...field("returnMiles")} />
          <NumberField label="Drive time" unit="min" {...field("returnMinutes")} />
          <MoneyField label="Tolls" {...field("returnTolls")} />
        </Section>
      )}
    </Sheet>
  );
}
