import { useEffect, useState } from "react";
import { Row, Section, Sheet, WrapInput } from "../../ui";
import { lookUpAddresses, reorder, stopsFromRows, type CsvRow, type Found } from "./newRun";
import { useHere } from "./RunMap";
import { saveRun } from "./store";

const today = () => new Date().toLocaleDateString("en-CA", { timeZone: "America/New_York" });

/** A new run from a CSV: each address is found on the map, any not found can be fixed, then the route is made. */
export function NewRunSheet({ rows: initial, fileName, onClose, onMade }: { rows: CsvRow[]; fileName: string; onClose: () => void; onMade: () => void }) {
  const [rows, setRows] = useState(initial);
  const [found, setFound] = useState<Found[] | null>(null);
  const [progress, setProgress] = useState(0);
  const [name, setName] = useState(fileName.replace(/\.[^.]+$/, "").trim() || "Run");
  const [state, setState] = useState<"finding" | "ready" | "making" | "failed">("finding");
  const here = useHere();

  useEffect(() => {
    let gone = false;
    lookUpAddresses(initial.map(row => row.query), null, done => { if (!gone) setProgress(done); }).then(
      list => { if (!gone) { setFound(list); setState("ready"); } },
      () => { if (!gone) setState("failed"); },
    );
    return () => { gone = true; };
  }, [initial]);

  const missing = found ? rows.map((row, i) => ({ row, i })).filter(({ i }) => !found[i]) : [];
  const placed = found ? found.filter(Boolean).length : 0;

  const lookAgain = (i: number, query: string) => {
    setRows(list => list.map((row, k) => (k === i ? { ...row, query } : row)));
    lookUpAddresses([query], here).then(([place]) => {
      if (place) setFound(list => list?.map((value, k) => (k === i ? place : value)) ?? list);
    }, () => undefined);
  };

  const make = async () => {
    if (!found) return;
    setState("making");
    try {
      const stops = stopsFromRows(rows, found);
      const plan = await reorder({ ...(here ? { start: { label: "Start", at: here } } : {}), stops }, new Map(), { here });
      await saveRun({ name: name.trim() || "Run", runDate: today(), source: "csv", sourceKey: crypto.randomUUID(), plan });
      onMade();
    } catch {
      setState("failed");
    }
  };

  const busy = state === "finding" || state === "making";
  return (
    <Sheet open onClose={onClose} title="New run"
      trailing={<button type="button" onClick={() => void make()} disabled={busy || !placed} className="min-h-tap px-1 font-semibold text-tint disabled:text-label-3">Make</button>}>
      <Section>
        <div className="px-4 py-2.5"><WrapInput value={name} onChange={setName} placeholder="Name" aria-label="Name" maxLength={80} className="w-full bg-transparent" /></div>
        <Row label="Stops" detail={state === "finding" ? progress + " of " + rows.length : state === "making" ? "Making route" : placed + " of " + rows.length} />
      </Section>
      {state === "failed" ? <p role="alert" className="px-4 text-subhead text-red">No signal. Try again when it's back.</p> : null}
      {missing.length ? (
        <Section header="Not found">
          {missing.map(({ row, i }) => (
            <div key={i} className="px-4 py-2.5">
              <p className="text-subhead text-label-2 wrap-anywhere">{row.name}</p>
              <MissingAddress value={row.query} onDone={query => lookAgain(i, query)} label={"Address for " + row.name} />
            </div>
          ))}
        </Section>
      ) : null}
    </Sheet>
  );
}

function MissingAddress({ value, onDone, label }: { value: string; onDone: (query: string) => void; label: string }) {
  const [text, setText] = useState(value);
  return <WrapInput value={text} onChange={setText} onDone={() => onDone(text.trim())} onBlur={() => { if (text.trim() !== value) onDone(text.trim()); }}
    aria-label={label} maxLength={200} className="w-full bg-transparent" enterKeyHint="search" />;
}
