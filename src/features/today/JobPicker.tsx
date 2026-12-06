import { useState } from "react";
import { money } from "../../lib/money";
import { Checkmark, Row, SearchField, Section, Sheet } from "../../ui";
import type { Ledger } from "../ledger";
import { clockLabel, dayLabel } from "./format";
import { dayChoices, searchChoices, shortRoute, type JobChoice } from "./jobChoices";
import { route } from "./JobSheet";

/**
 * One ride to choose: its places by name over its time, fare and customer. The picked ride shows its full route.
 * A ride from another day says which day.
 */
export function JobChoiceRow({ choice, day, picked, disabled, onPick }: {
  choice: JobChoice; day: string; picked: boolean; disabled?: boolean; onPick: () => void;
}) {
  const { job, at } = choice;
  const facts = [job.business_date !== day ? dayLabel(job.business_date) : null, at ? clockLabel(at) : null,
    job.fare != null ? money(job.fare) : null, job.customer].filter(Boolean).join(" · ");
  return (
    <button type="button" aria-pressed={picked} disabled={disabled} onClick={onPick}
      className="flex min-h-tap w-full items-center gap-3 px-4 py-2.5 text-left active:bg-fill disabled:text-label-3">
      <span className="min-w-0 flex-1">
        <span className="block wrap-anywhere">{picked ? route(job) : shortRoute(job)}</span>
        {facts ? <span className="block text-subhead text-label-2 tabular-nums wrap-anywhere">{facts}</span> : null}
      </span>
      {picked ? <Checkmark className="w-4 shrink-0 text-tint" /> : null}
    </button>
  );
}

/**
 * The ride a drive was for. The drive's own day is listed first, the ride nearest the drive's start on top, so the
 * list stays short however many rides there are; the search finds any other by place, customer or date.
 */
export function JobPickerSheet({ ledger, day, at, value, onPick, onClose }: {
  ledger: Ledger; day: string; at: string | null; value: string | null; onPick: (jobId: string | null) => void; onClose: () => void;
}) {
  const [query, setQuery] = useState("");
  const found = query.trim() ? searchChoices(ledger, query, day) : null;
  const choices = found ?? dayChoices(ledger, day, at, value);
  return (
    <Sheet open onClose={onClose} title="Job" closeLabel="Close"
      headerExtra={<SearchField value={query} onChange={setQuery} placeholder="Place, customer or date" label="Search rides" />}>
      <Section header={found ? undefined : dayLabel(day)}>
        {choices.map(choice => (
          <JobChoiceRow key={choice.job.id} choice={choice} day={day} picked={choice.job.id === value} onPick={() => onPick(choice.job.id)} />
        ))}
        {found && !found.length ? <Row label="No rides" /> : null}
        {found ? null : (
          <button type="button" aria-pressed={value === null} onClick={() => onPick(null)}
            className="flex min-h-tap w-full items-center gap-3 px-4 py-2.5 text-left active:bg-fill">
            <span className="flex-1">No job</span>
            {value === null ? <Checkmark className="w-4 shrink-0 text-tint" /> : null}
          </button>
        )}
      </Section>
    </Sheet>
  );
}
