import { useState } from "react";
import { Row, Section, Sheet } from "../../ui";
import { reportLinkFor, useReportLinks, useTurnOffReportLink, type ReportLink } from "../today";

const clock = new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
const sharedAt = (at: string) => (Number.isNaN(Date.parse(at)) ? undefined : clock.format(new Date(at)));

/** The reports the driver has shared by link, newest first. Each link works until it's turned off here. */
export function ReportLinksSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const links = useReportLinks();
  const [picked, setPicked] = useState<ReportLink | null>(null);
  return (
    <Sheet open={open} onClose={onClose} title="Report links" closeLabel="Done">
      <Section>
        {links.data?.length ? links.data.map(link => (
          <Row key={link.code} label={link.title} subtitle={sharedAt(link.created_at)} onClick={() => setPicked(link)} />
        )) : <Row label={links.isError ? links.error.message : links.isPending ? "Loading…" : "No report links"} />}
      </Section>
      {picked ? <LinkSheet key={picked.code} link={picked} onClose={() => setPicked(null)} /> : null}
    </Sheet>
  );
}

function LinkSheet({ link, onClose }: { link: ReportLink; onClose: () => void }) {
  const turnOff = useTurnOffReportLink();
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const url = reportLinkFor(window.location.origin, link.code);
  const off = async () => {
    setBusy(true);
    setNote(null);
    try {
      await turnOff(link.code);
      onClose();
    } catch (error) {
      setNote(error instanceof Error ? error.message : "The link didn’t turn off. Try again.");
      setBusy(false);
    }
  };
  return (
    <Sheet open onClose={onClose} title={link.title} closeLabel="Done">
      <Section footer={note ?? undefined}>
        <Row label="Copy link" tint onClick={() => void navigator.clipboard.writeText(url).then(() => setNote("Link copied"), () => setNote(url))} />
      </Section>
      <Section>
        <Row label={busy ? "Turning off…" : "Turn off link"} danger onClick={busy ? undefined : () => void off()} />
      </Section>
    </Sheet>
  );
}
