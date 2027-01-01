import { BOROUGH_PARK_SHEET_PDF, CONTACT_WHATSAPP, SOURCE_URL } from "../../lib/config";
import { money } from "../../lib/money";
import { Row, Section, Sheet } from "../../ui";
import { SignInCard } from "../account";
import { formulaOf } from "../fares";
import { lateNightHours, usePricing } from "../pricing";

/** An hour of the day as a clock reads it: 0 is 12 AM, 13 is 1 PM. */
const hourLabel = (hour: number) => {
  const h = ((hour % 24) + 24) % 24;
  return (h % 12 || 12) + (h < 12 ? " AM" : " PM");
};

/**
 * Where the prices come from: the formula, shown in full, prices every route; Borough Park's price sheet is
 * kept here for reference.
 */
export function AboutSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const go = (url: string) => window.open(url, "_blank", "noopener");
  const pricing = usePricing();
  const FORMULA = formulaOf(pricing);
  const night = lateNightHours(pricing).filter(entry => entry.percent > 0);
  const percents = night.map(entry => entry.percent);
  const lastNight = night.at(-1);
  return (
    <Sheet open={open} onClose={onClose} title="About these prices">
      <SignInCard />
      <Section header="Where prices come from">
        <Row label="Every route" detail="Formula" />
        <Row label="Price sheet" detail="PDF" onClick={() => go(BOROUGH_PARK_SHEET_PDF)} />
      </Section>
      <Section header="Formula">
        <Row label={"Up to " + FORMULA.cityMiles + " miles"} detail={money(FORMULA.city.perMile) + "/mi + " + money(FORMULA.city.perMinute) + "/min"} />
        <Row label={"Over " + FORMULA.cityMiles + " miles"} detail={money(FORMULA.outOfTown.base) + " + " + money(FORMULA.outOfTown.perMile) + "/mi"} />
        <Row label="Miles and minutes" detail="Google Maps" />
        <Row label="Rounded" detail={"To " + money(pricing.roundTo)} />
        <Row label="Round trip" detail={"× " + pricing.roundTrip} />
      </Section>
      <Section header="Every price">
        <Row label="Tolls" detail="Included" />
        {night.length && lastNight ? (
          <Row label={night[0]?.label + " – " + hourLabel(lastNight.hour + 1)}
            detail={"+" + Math.min(...percents) + (Math.max(...percents) > Math.min(...percents) ? "% to +" + Math.max(...percents) : "") + "%"} />
        ) : null}
        {pricing.waitPerHour ? <Row label="Waiting" detail={money(pricing.waitPerHour) + " an hour"} /> : null}
        {pricing.stopPrice ? <Row label="Extra stop" detail={money(pricing.stopPrice)} /> : null}
      </Section>
      <Section header="About this app">
        <Row label="Made by" detail="Shimmy Landau" />
        <Row label="View on GitHub" onClick={() => go(SOURCE_URL)} />
        <Row label="Message Shimmy" onClick={() => go(pricing.contactLink ?? CONTACT_WHATSAPP)} />
      </Section>
    </Sheet>
  );
}
