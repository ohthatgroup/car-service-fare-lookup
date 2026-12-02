import { useNavigate } from "@tanstack/react-router";
import { CONTACT_WHATSAPP, PRICE_SHEET_PDF, SOURCE_URL } from "../../lib/config";
import { money } from "../../lib/money";
import { Row, Section, Sheet } from "../../ui";
import { useState } from "react";
import { SignInCard } from "../account";
import { useProposals, VotesSheet } from "../community";
import { FORMULA } from "../fares";

/**
 * Where the prices come from: the price sheets, and the formula fitted to them that prices the routes they
 * don't list, shown in full.
 */
export function AboutSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const navigate = useNavigate();
  const go = (url: string) => window.open(url, "_blank", "noopener");
  const [votes, setVotes] = useState(false);
  const proposals = useProposals();
  const count = proposals.data?.length ?? 0;
  return (
    <Sheet open={open} onClose={onClose} title="About these prices">
      <Section>
        <Row label="Help Center" onClick={() => void navigate({ to: "/help" })} />
      </Section>
      <SignInCard />
      <Section header="Where prices come from">
        <Row label="Price sheets" detail="PDF" onClick={() => go(PRICE_SHEET_PDF)} />
        <Row label="Other routes" detail="Formula" />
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
      <Section header="Community">
        <Row label="Open votes" detail={count ? String(count) : undefined} onClick={() => setVotes(true)} />
      </Section>
      <VotesSheet open={votes} onClose={() => setVotes(false)} />
      <Section header="About this app">
        <Row label="Made by" detail="Shimmy Landau" />
        <Row label="View on GitHub" onClick={() => go(SOURCE_URL)} />
        <Row label="Message Shimmy" onClick={() => go(CONTACT_WHATSAPP)} />
      </Section>
    </Sheet>
  );
}
