import { CONTACT_WHATSAPP, PRICE_SHEET_PDF, SOURCE_URL } from "../../lib/config";
import { Row, Section, Sheet } from "../../ui";
import { AccountSection } from "../account";

export function AboutSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const go = (url: string) => window.open(url, "_blank", "noopener");
  return (
    <Sheet open={open} onClose={onClose} title="About these prices">
      <Section footer="Trip options such as round trip, mini van and airport pickup show only when that route's sheet offers them.">
        <p className="px-4 py-3 text-subhead leading-relaxed">
          Prices are from the 2026 sheets. Tolls are included. Prices apply 7:00 AM to 11:00 PM; 11:00 PM to 3:00 AM adds 10% per hour.
          Waiting is $45 an hour after the first 5 minutes free.
        </p>
      </Section>
      <Section header="Links" footer="The PDF is out of date. If you have the updated one, message Shimmy.">
        <Row label="Price sheets PDF" subtitle="May 2023, out of date" onClick={() => go(PRICE_SHEET_PDF)} />
      </Section>
      <AccountSection />
      <Section header="About this app" footer="Built free for the community by Shimmy Landau, using LLMs and a bit of creativity.">
        <Row label="View on GitHub" subtitle="This project is open source" onClick={() => go(SOURCE_URL)} />
        <Row label="Message Shimmy" onClick={() => go(CONTACT_WHATSAPP)} />
      </Section>
    </Sheet>
  );
}
