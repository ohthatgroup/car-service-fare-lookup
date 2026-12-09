import { useState } from "react";
import { Row, Section, Sheet } from "../../ui";
import { runLinkFor, useRunLinks, useTurnOffRunLink } from "../deliveries";
import { reportLinkFor, useReportLinks, useTurnOffReportLink } from "../today";

type Link = { code: string; title: string; created_at: string; kind: "report" | "run" };

const clock = new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
const sharedAt = (at: string) => (Number.isNaN(Date.parse(at)) ? undefined : clock.format(new Date(at)));

/** The reports and delivery runs the driver has shared by link, newest first. Each link works until it's turned off here. */
export function ReportLinksSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const reports = useReportLinks();
  const runs = useRunLinks();
  const [picked, setPicked] = useState<Link | null>(null);
  const links: Link[] = [...(reports.data ?? []).map(link => ({ ...link, kind: "report" as const })), ...(runs.data ?? []).map(link => ({ ...link, kind: "run" as const }))]
    .sort((a, b) => b.created_at.localeCompare(a.created_at));
  const error = reports.error ?? runs.error;
  return (
    <Sheet open={open} onClose={onClose} title="Report links" closeLabel="Done">
      <Section>
        {links.length ? links.map(link => (
          <Row key={link.code} label={link.title} subtitle={[link.kind === "run" ? "Run" : null, sharedAt(link.created_at)].filter(Boolean).join(" · ")} onClick={() => setPicked(link)} />
        )) : <Row label={error ? error.message : reports.isPending || runs.isPending ? "Loading…" : "No report links"} />}
      </Section>
      {picked ? <LinkSheet key={picked.code} link={picked} onClose={() => setPicked(null)} /> : null}
    </Sheet>
  );
}

function LinkSheet({ link, onClose }: { link: Link; onClose: () => void }) {
  const turnOffReport = useTurnOffReportLink();
  const turnOffRun = useTurnOffRunLink();
  const turnOff = link.kind === "run" ? turnOffRun : turnOffReport;
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const url = link.kind === "run" ? runLinkFor(window.location.origin, link.code) : reportLinkFor(window.location.origin, link.code);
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
