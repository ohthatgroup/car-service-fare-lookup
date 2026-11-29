import { CONTACT_WHATSAPP, PRICE_SHEET_PDF, SOURCE_URL } from "../../lib/config";
import { Row, Section, Sheet } from "../../ui";
import { useState } from "react";
import { AccountSection } from "../account";
import { useProposals, VotesSheet } from "../community";

export function AboutSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const go = (url: string) => window.open(url, "_blank", "noopener");
  const [votes, setVotes] = useState(false);
  const proposals = useProposals();
  const count = proposals.data?.length ?? 0;
  return (
    <Sheet open={open} onClose={onClose} title="About these prices">
      <Section header="2026 sheets">
        <Row label="Tolls" detail="Included" />
        <Row label="Prices" detail="7 AM – 11 PM" />
        <Row label="11 PM – 3 AM" detail="+10% an hour" />
        <Row label="Waiting" detail="$45 an hour after 5 min" />
      </Section>
      <Section header="Links">
        <Row label="Price sheets PDF" detail="May 2023" onClick={() => go(PRICE_SHEET_PDF)} />
      </Section>
      <Section header="Community">
        <Row label="Open votes" detail={count ? String(count) : undefined} onClick={() => setVotes(true)} />
      </Section>
      <VotesSheet open={votes} onClose={() => setVotes(false)} />
      <AccountSection />
      <Section header="About this app">
        <Row label="Made by" detail="Shimmy Landau" />
        <Row label="View on GitHub" onClick={() => go(SOURCE_URL)} />
        <Row label="Message Shimmy" onClick={() => go(CONTACT_WHATSAPP)} />
      </Section>
    </Sheet>
  );
}
