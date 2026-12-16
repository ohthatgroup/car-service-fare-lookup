import { Row, WrapSelect } from "../../ui";
import { LATE_NIGHT_HOURS } from "../pricing";
import type { Adjustments } from "./adjust";

const OPTIONS = [
  { value: "", label: "Off" },
  ...LATE_NIGHT_HOURS.map(entry => ({ value: String(entry.hour), label: entry.label + " · +" + entry.percent + "%" })),
];

/** The pickup hour for the sheet's night rule, as a choice on the quote. */
export function LateNightRow({ adjust, onAdjust }: { adjust: Adjustments; onAdjust: (value: Adjustments) => void }) {
  const hour = adjust.extras.lateNight;
  return (
    <Row
      label="Late night"
      detail={
        <WrapSelect label="Late night" value={hour == null ? "" : String(hour)} options={OPTIONS}
          className={hour == null ? "" : "text-tint"}
          onChange={value => onAdjust({ ...adjust, extras: { ...adjust.extras, lateNight: value === "" ? null : Number(value) } })} />
      }
    />
  );
}
