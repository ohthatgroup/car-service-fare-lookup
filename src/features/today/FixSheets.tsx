import { money } from "../../lib/money";
import { Row, Section, Sheet } from "../../ui";
import type { Ledger } from "../ledger";
import { dayLabel } from "./format";
import { route } from "./JobSheet";
import type { Open } from "./layers";

/** The jobs behind a flag, newest first; each opens the job to fix it. */
export function FixJobsSheet({ title, ids, ledger, onClose, onOpen }: { title: string; ids: string[]; ledger: Ledger; onClose: () => void; onOpen: Open }) {
  const jobs = ledger.jobs.filter(job => ids.includes(job.id)).sort((a, b) => b.business_date.localeCompare(a.business_date));
  return (
    <Sheet open onClose={onClose} title={title} closeLabel="Close">
      <Section>
        {jobs.map(job => (
          <Row key={job.id} label={route(job)} subtitle={dayLabel(job.business_date)} detail={job.fare != null ? money(job.fare) : undefined}
            onClick={() => onOpen({ kind: "job", id: job.id })} />
        ))}
      </Section>
    </Sheet>
  );
}

/** The days behind a flag, newest first; each opens that day's drives or gas. */
export function FixDaysSheet({ title, open, days, onClose, onOpen }: {
  title: string; open: "fuel" | "drives"; days: { date: string; detail: string }[]; onClose: () => void; onOpen: Open;
}) {
  return (
    <Sheet open onClose={onClose} title={title} closeLabel="Close">
      <Section>
        {days.map(day => (
          <Row key={day.date} label={dayLabel(day.date)} detail={day.detail}
            onClick={() => onOpen(open === "fuel" ? { kind: "dayCost", cost: "fuel", date: day.date } : { kind: "drives", date: day.date })} />
        ))}
      </Section>
    </Sheet>
  );
}
