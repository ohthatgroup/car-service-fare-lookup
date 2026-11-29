import { useState } from "react";
import { money } from "../../lib/money";
import { MoneyField, NumberField, Section, Sheet } from "../../ui";
import type { calcRates } from "../pricing";
import type { RateDraft } from "./ownRate";

type Text = Record<"miles" | "minutes" | "wait" | "tolls" | "parking" | "returnMiles" | "returnMinutes" | "returnTolls", string>;

const show = (value: number | undefined, scale = 1) => (value == null || value === 0 ? "" : String(Math.round(value * scale * 1000) / 1000));
const read = (text: string, scale = 1) => (text === "" ? undefined : (parseFloat(text) || 0) / scale);

/** Miles and time for your rate. Prefilled from your last job on the route; anything typed here wins. */
export function RateSheet({ open, onClose, inputs, endsAtHub, round, rates, onChange }: {
  open: boolean;
  onClose: () => void;
  inputs: RateDraft;
  endsAtHub: boolean;
  round: boolean;
  rates: ReturnType<typeof calcRates>;
  onChange: (draft: RateDraft) => void;
}) {
  const initial = (): Text => ({
    miles: show(inputs.miles), minutes: show(inputs.hours, 60), wait: show(inputs.waitHours, 60),
    tolls: show(inputs.tolls), parking: show(inputs.parking),
    returnMiles: show(inputs.returnMiles), returnMinutes: show(inputs.returnHours, 60), returnTolls: show(inputs.returnTolls),
  });
  const [text, setText] = useState<Text>(initial);
  const field = (key: keyof Text) => ({ value: text[key], onChange: (value: string) => setText(current => ({ ...current, [key]: value })) });
  const done = () => {
    onChange({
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
      <Section
        header={round ? "Both ways, with the passenger" : "With the passenger"}
        footer={"Your costs: " + money(rates.passengerPerHr) + " an hour for your time and car, fuel " + money(rates.fuelPerMile) + " a mile."}
      >
        <NumberField label="Miles" unit="mi" {...field("miles")} />
        <NumberField label="Drive time" unit="min" {...field("minutes")} />
        <NumberField label="Waiting" unit="min" {...field("wait")} />
        <MoneyField label="Tolls" {...field("tolls")} />
        <MoneyField label="Parking" {...field("parking")} />
      </Section>
      {endsAtHub ? null : (
        <Section header="Drive back, empty" footer="The trip ends outside your zones, so the drive back is charged at your car cost and fuel.">
          <NumberField label="Miles" unit="mi" {...field("returnMiles")} />
          <NumberField label="Drive time" unit="min" {...field("returnMinutes")} />
          <MoneyField label="Tolls" {...field("returnTolls")} />
        </Section>
      )}
    </Sheet>
  );
}
