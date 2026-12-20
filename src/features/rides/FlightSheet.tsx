import { useId, useState } from "react";
import { Row, Section, Sheet } from "../../ui";
// eslint-disable-next-line no-restricted-imports -- one set of flight number rules, shared with the ride-alerts function
import { normalFlight } from "../../../supabase/functions/ride-alerts/flight";

export type FlightDraft = { flight: string; date: string; time: string };

/** The flight to meet: its number, and the day and time it's due out, which start its tracking. */
export function FlightSheet({ draft, onDone, onClose }: { draft: FlightDraft; onDone: (draft: FlightDraft | null) => void; onClose: () => void }) {
  const [flight, setFlight] = useState(draft.flight);
  const [date, setDate] = useState(draft.date);
  const [time, setTime] = useState(draft.time);
  const [problem, setProblem] = useState<string | null>(null);
  const numberId = useId();
  const dateId = useId();
  const timeId = useId();
  const done = () => {
    if (!flight.trim()) return onDone(null);
    const number = normalFlight(flight);
    if (!number) return setProblem("Enter a flight like DL 402.");
    onDone({ flight: number, date, time });
  };
  return (
    <Sheet open onClose={onClose} title="Flight"
      trailing={<button type="button" onClick={done} className="min-h-tap px-2 font-semibold text-tint">Done</button>}>
      <Section footer={problem ?? undefined}>
        <div className="flex min-h-tap items-center gap-3 px-4">
          <label htmlFor={numberId} className="flex-1">Number</label>
          <input id={numberId} type="text" autoComplete="off" autoCapitalize="characters" spellCheck={false} enterKeyHint="done" maxLength={10}
            placeholder="DL 402" value={flight} onChange={event => setFlight(event.target.value)}
            className="w-32 bg-transparent text-right tabular-nums outline-none placeholder:text-label-3" />
        </div>
        <div className="flex min-h-tap items-center gap-3 px-4">
          <label htmlFor={dateId} className="flex-1">Date</label>
          <input id={dateId} type="date" value={date} onChange={event => setDate(event.target.value)} className="bg-transparent text-right tabular-nums text-tint outline-none" />
        </div>
        <div className="flex min-h-tap items-center gap-3 px-4">
          <label htmlFor={timeId} className="flex-1">Departs</label>
          <input id={timeId} type="time" value={time} onChange={event => setTime(event.target.value)} className="bg-transparent text-right tabular-nums text-tint outline-none" />
        </div>
      </Section>
      {draft.flight ? <Section><Row label="Remove flight" danger onClick={() => onDone(null)} /></Section> : null}
    </Sheet>
  );
}
