import { CONTACT_WHATSAPP, PRICE_SHEET_PDF, SOURCE_URL } from "../../lib/config";
import { money } from "../../lib/money";
import { Row, Section, Sheet } from "../../ui";
import { SignInCard } from "../account";
import { FORMULA } from "../fares";

/**
 * Where the prices come from: the formula, shown in full, prices every route; the old price sheet is kept here
 * for reference.
 */
export function AboutSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const go = (url: string) => window.open(url, "_blank", "noopener");
  return (
    <Sheet open={open} onClose={onClose} title="About these prices">
      <SignInCard />
      <Section header="Where prices come from">
        <Row label="Every route" detail="Formula" />
        <Row label="Price sheet" detail="PDF" onClick={() => go(PRICE_SHEET_PDF)} />
      </Section>
      <Section header="Formula">
        <Row label="Up to 15 miles" detail={money(FORMULA.city.perMile) + "/mi + " + money(FORMULA.city.perMinute) + "/min"} />
        <Row label="Over 15 miles" detail={money(FORMULA.outOfTown.base) + " + " + money(FORMULA.outOfTown.perMile) + "/mi"} />
        <Row label="Miles and minutes" detail="Google Maps" />
        <Row label="Rounded" detail="To $5" />
      </Section>
      <Section header="Every price">
        <Row label="Tolls" detail="Included" />
        <Row label="Prices" detail="7 AM – 11 PM" />
        <Row label="11 PM – 3 AM" detail="+10% an hour" />
        <Row label="Waiting" detail="$45 an hour after 5 min" />
      </Section>
      <Section header="About this app">
        <Row label="Made by" detail="Shimmy Landau" />
        <Row label="View on GitHub" onClick={() => go(SOURCE_URL)} />
        <Row label="Message Shimmy" onClick={() => go(CONTACT_WHATSAPP)} />
      </Section>
    </Sheet>
  );
}
