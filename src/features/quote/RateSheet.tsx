import { useState } from "react";
import { money } from "../../lib/money";
import { DurationField, MoneyField, NumberField, Row, Section, Segmented, Sheet } from "../../ui";
import { useSaveSettings } from "../ledger";
import type { calcRates } from "../pricing";
import type { RateDraft } from "./ownRate";

type Text = Record<"miles" | "minutes" | "wait" | "tolls" | "parking" | "returnMiles" | "returnMinutes" | "returnTolls" | "milesAnHour" | "perHour", string>;
type Pricing = NonNullable<RateDraft["pricing"]>;

const show = (value: number | null | undefined, scale = 1) => (value == null || value === 0 ? "" : String(Math.round(value * scale * 1000) / 1000));
const read = (text: string, scale = 1) => (text === "" ? undefined : (parseFloat(text) || 0) / scale);

/**
 * Miles and time behind the trip's minimum, or job time when it's by the hour. Prefilled from your last job on the
 * route; anything typed here wins. It never changes the quote's price unless `onUse` is pressed.
 */
export function RateSheet({ open, onClose, inputs, endsAtHub, round, rates, onChange, onUse }: {
  open: boolean;
  onClose: () => void;
  inputs: RateDraft;
  endsAtHub: boolean;
  round: boolean;
  rates: ReturnType<typeof calcRates>;
  onChange: (draft: RateDraft) => void;
  /** Quotes what the sheet comes to, such as a job by the hour. */
  onUse?: () => void;
}) {
  const saveSettings = useSaveSettings();
  const initial = (): Text => ({
    miles: show(inputs.miles), minutes: show(inputs.hours, 60), wait: show(inputs.waitHours, 60),
    tolls: show(inputs.tolls), parking: show(inputs.parking),
    returnMiles: show(inputs.returnMiles), returnMinutes: show(inputs.returnHours, 60), returnTolls: show(inputs.returnTolls),
    milesAnHour: show(rates.hourlyMiles),
    // Prefilled from the saved default, editable for this trip only; the default itself never changes.
    perHour: show(inputs.passengerPerHr ?? rates.passengerPerHr),
  });
  const [text, setText] = useState<Text>(initial);
  const [pricing, setPricing] = useState<Pricing>(inputs.pricing ?? "trip");
  const [added, setAdded] = useState<Set<"wait" | "tolls" | "parking">>(new Set());
  const [optionsOpen, setOptionsOpen] = useState(false);
  // A row added in this opening only; an amount of 0 is gone the next time the sheet opens.
  const [wasOpen, setWasOpen] = useState(open);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) setAdded(new Set());
  }
  const field = (key: keyof Text) => ({ value: text[key], onChange: (value: string) => setText(current => ({ ...current, [key]: value })) });
  const hourly = pricing === "hourly";
  const milesAnHour = read(text.milesAnHour);
  const perHour = read(text.perHour) ?? rates.passengerPerHr;
  // The hourly rate is your rate per hour plus gas for the miles you usually drive in an hour.
  const fee = milesAnHour != null ? Math.round((perHour + milesAnHour * rates.fuelPerMile) * 100) / 100 : null;
  // Waiting, tolls and parking still set the rate — they just sit collapsed under Extra charges.
  const waitMinutes = parseFloat(text.wait) || 0;
  const tollsValue = parseFloat(text.tolls) || 0;
  const parkingValue = parseFloat(text.parking) || 0;
  const done = () => {
    if (hourly && milesAnHour != null && milesAnHour !== rates.hourlyMiles) void saveSettings({ hourlyMiles: milesAnHour });
    onChange({
      pricing,
      miles: read(text.miles), hours: read(text.minutes, 60), waitHours: read(text.wait, 60),
      tolls: read(text.tolls), parking: read(text.parking),
      returnMiles: read(text.returnMiles), returnHours: read(text.returnMinutes, 60), returnTolls: read(text.returnTolls),
      passengerPerHr: read(text.perHour),
    });
    onClose();
  };
  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="Minimum"
      trailing={<button type="button" onClick={done} className="min-h-tap px-2 font-semibold text-tint">Done</button>}
    >
      <Section>
        <Segmented label="Pricing" value={pricing} options={[{ value: "trip", label: "By trip" }, { value: "hourly", label: "By the hour" }]} onChange={setPricing} />
      </Section>
      {hourly ? (
        <Section>
          <NumberField label="Miles an hour" unit="mi" {...field("milesAnHour")} />
          <MoneyField label="Price per hour" {...field("perHour")} />
          <Row label="Hourly rate" detail={fee != null ? money(fee) : "—"} />
        </Section>
      ) : null}
      <Section header={round && !hourly ? "Both ways, with the passenger" : "With the passenger"}>
        {hourly ? null : <NumberField label="Miles" unit="mi" {...field("miles")} />}
        {hourly ? null : <MoneyField label="Price per hour" {...field("perHour")} />}
        <DurationField label={hourly ? "Job time" : "Drive time"} {...field("minutes")} />
        <Row label="Extra charges" tint onClick={() => setOptionsOpen(true)} />
        {waitMinutes > 0 || added.has("wait") ? <DurationField label="Waiting" {...field("wait")} /> : null}
        {tollsValue > 0 || added.has("tolls") ? <MoneyField label="Tolls" {...field("tolls")} /> : null}
        {parkingValue > 0 || added.has("parking") ? <MoneyField label="Parking" {...field("parking")} /> : null}
      </Section>
      {endsAtHub ? null : (
        <Section header="Drive back, empty">
          <NumberField label="Miles" unit="mi" {...field("returnMiles")} />
          <DurationField label="Drive time" {...field("returnMinutes")} />
          <MoneyField label="Tolls" {...field("returnTolls")} />
        </Section>
      )}
      {/* Only once there's enough typed for a price. */}
      {onUse && (parseFloat(text.minutes) || 0) > 0 && (hourly ? fee != null : (read(text.miles) ?? 0) > 0) ? (
        <Section><Row label="Use as price" tint onClick={() => { done(); onUse(); }} /></Section>
      ) : null}

      {/* The options to add, as a bottom drawer. The rows live in the sheet, not here. */}
      <Sheet open={optionsOpen} onClose={() => setOptionsOpen(false)} title="Extra charges">
        <Section>
          <Row label="Waiting" subtitle="Hours and minutes" onClick={() => { setAdded(add => new Set(add).add("wait")); setOptionsOpen(false); }} />
          <Row label="Tolls" subtitle="One total for the trip" onClick={() => { setAdded(add => new Set(add).add("tolls")); setOptionsOpen(false); }} />
          <Row label="Parking" subtitle="One total for the trip" onClick={() => { setAdded(add => new Set(add).add("parking")); setOptionsOpen(false); }} />
        </Section>
      </Sheet>
    </Sheet>
  );
}
