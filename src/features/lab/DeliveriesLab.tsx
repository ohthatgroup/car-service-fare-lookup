import { useEffect, useRef, useState, type ReactNode } from "react";
import { Checkmark, ChevronLeft, Ellipsis, Plus, PullDown, Row, Screen, SearchField, Section, Sheet, SwitchRow, WrapInput } from "../../ui";
import { Ledger } from "../ledger";
import { TodayContent, type TodaySearch } from "../today";
// Made-up stops and people; the lab is left out of production builds.
// eslint-disable-next-line no-restricted-imports
import sample from "../../../tests/fixtures/delivery-sample.json";
// eslint-disable-next-line no-restricted-imports
import sampleLedger from "../../../tests/fixtures/ledger.json";

type Person = { id: number; name: string; unit?: string; door?: string; phone: string };
type Stop = { n: number; anchor: string; at: number[]; people: Person[] };
const STOPS = sample.stops as Stop[];
const TOTAL = STOPS.reduce((sum, stop) => sum + stop.people.length, 0);
const noop = () => undefined;

/** Mockups of the Deliveries redesign, one screen at a time: /lab?deliveries=<screen>. */
export default function DeliveriesLab({ screen }: { screen: string }) {
  const body = (() => {
    switch (screen) {
      case "runs": return <Runs />;
      case "stop": return <RunScreen current={5} done={[1, 2, 3, 4, 5, 6]} missed={[6]} />;
      case "stop-done": return <RunScreen current={5} done={[1, 2, 3, 4, 5, 6, 7, 8, 9]} missed={[6]} />;
      case "person": return <RunScreen current={5} done={[1, 2, 3, 4, 5, 6, 7]} missed={[6]} sheet="person" />;
      case "missed": return <RunScreen current={5} done={[1, 2, 3, 4, 5, 6, 7]} missed={[6]} sheet="missed" />;
      case "stops": return <RunScreen current={5} done={[1, 2, 3, 4, 5, 6, 7]} missed={[6]} sheet="stops" />;
      case "complete": return <RunScreen current={null} done={STOPS.flatMap(s => s.people.map(p => p.id))} missed={[6, 11]} />;
      case "import": return <ImportColumns />;
      case "addresses": return <ImportAddresses />;
      case "route": return <ImportRoute />;
      case "today": return <TodayWithRun />;
      default: return <p className="p-4">Unknown screen</p>;
    }
  })();
  return <div data-lab-ready>{body}</div>;
}

/* ---------- The tab: runs ---------- */

function Runs() {
  return (
    <Screen
      title="Deliveries"
      trailing={<button type="button" aria-label="New run" className="glass grid size-tap place-items-center rounded-full text-tint"><Plus className="size-5" /></button>}
    >
      <Section header="Today">
        <Row label="Williamsburg" subtitle={STOPS.length + " stops"} detail={7 + " of " + TOTAL} onClick={noop} />
      </Section>
      <Section header="Earlier">
        <Row label="Brooklyn" subtitle="Dec 8 · 59 stops" detail="90 of 90" onClick={noop} />
        <Row label="Borough Park" subtitle="Dec 1 · 41 stops" detail="62 of 62" onClick={noop} />
      </Section>
    </Screen>
  );
}

/* ---------- The run: map, the stop's card, one main button ---------- */

function RunScreen({ current, done, missed, sheet }: { current: number | null; done: number[]; missed: number[]; sheet?: "person" | "missed" | "stops" }) {
  const stop = (current ? STOPS.find(s => s.n === current) : null) ?? null;
  const complete = (s: Stop) => s.people.every(p => done.includes(p.id));
  return (
    <div className="fixed inset-0 bg-bg">
      <RunMap focus={stop} done={STOPS.filter(complete).map(s => s.n)} />
      <div className="pointer-events-none absolute inset-x-0 top-0 flex items-center justify-between px-4 pt-[calc(env(safe-area-inset-top)+0.75rem)]">
        <button type="button" aria-label="Deliveries" className="glass pointer-events-auto grid size-tap place-items-center rounded-full text-tint"><ChevronLeft className="h-4" /></button>
        <span className="glass pointer-events-auto rounded-full px-4 py-2 text-subhead font-semibold tabular-nums">{done.length} of {TOTAL}</span>
        <button type="button" aria-label="More" className="glass pointer-events-auto grid size-tap place-items-center rounded-full text-tint"><Ellipsis className="size-5" /></button>
      </div>
      <div className="absolute inset-x-0 bottom-0 px-2 pb-[calc(env(safe-area-inset-bottom)+0.5rem)]">
        <div className="glass mx-auto max-w-xl rounded-[1.75rem] px-4 pt-4 pb-3 shadow-[0_8px_32px_rgb(0_0_0/0.18)]">
          {stop ? <StopCard stop={stop} done={done} missed={missed} /> : <Finished done={done} missed={missed} />}
        </div>
      </div>
      {sheet === "person" && stop?.people[1] ? <PersonSheet person={stop.people[1]} /> : null}
      {sheet === "missed" && stop?.people[1] ? <MissedSheet person={stop.people[1]} /> : null}
      {sheet === "stops" ? <StopsSheet done={done} missed={missed} current={current} /> : null}
    </div>
  );
}

function StopCard({ stop, done, missed }: { stop: Stop; done: number[]; missed: number[] }) {
  const left = stop.people.filter(p => !done.includes(p.id)).length;
  return (
    <>
      <div className="mb-1 flex items-baseline justify-between gap-3">
        <h1 className="text-title2 font-bold tracking-tight wrap-anywhere">{stop.anchor}</h1>
        <span className="shrink-0 text-subhead text-label-2 tabular-nums">{stop.n} of {STOPS.length}</span>
      </div>
      <div className="mb-3 divide-y divide-separator/60">
        {stop.people.map(person => <PackageRow key={person.id} person={person} state={missed.includes(person.id) ? "missed" : done.includes(person.id) ? "done" : "open"} />)}
      </div>
      <button type="button" className="glass-tint min-h-[3.25rem] w-full rounded-full text-headline font-semibold">
        {left ? "Directions" : "Next stop"}
      </button>
    </>
  );
}

function PackageRow({ person, state }: { person: Person; state: "open" | "done" | "missed" }) {
  const line = [person.door, person.unit ? "Unit " + person.unit : null].filter(Boolean).join(" · ");
  return (
    <div className="flex min-h-tap items-center gap-3 py-2">
      <button
        type="button"
        aria-label={(state === "done" ? "Delivered: " : "Mark delivered: ") + person.name}
        className={"grid size-[1.875rem] shrink-0 place-items-center rounded-full border-2 " +
          (state === "done" ? "border-green bg-green text-white" : state === "missed" ? "border-orange bg-orange text-white" : "border-label-3")}
      >
        {state === "done" ? <Checkmark className="w-3.5" /> : state === "missed" ? <span className="text-footnote font-bold">!</span> : null}
      </button>
      <span className="min-w-0 flex-1">
        <span className={"block wrap-anywhere " + (state === "open" ? "" : "text-label-2")}>{person.name}</span>
        {line ? <span className="block text-subhead text-label-2 wrap-anywhere">{line}</span> : null}
      </span>
    </div>
  );
}

function Finished({ done, missed }: { done: number[]; missed: number[] }) {
  return (
    <>
      <h1 className="mb-3 text-title2 font-bold tracking-tight">Route complete</h1>
      <div className="mb-4 grid grid-cols-3 gap-2 text-center">
        <Stat value={String(done.length - missed.length)} label="Delivered" />
        <Stat value={String(missed.length)} label="Not delivered" tone="text-orange" />
        <Stat value="2:40" label="Hours" />
      </div>
      <button type="button" className="glass-tint min-h-[3.25rem] w-full rounded-full text-headline font-semibold">Report</button>
    </>
  );
}

function Stat({ value, label, tone = "" }: { value: string; label: string; tone?: string }) {
  return (
    <div className="rounded-2xl bg-fill px-2 py-2.5">
      <div className={"text-title2 font-bold tabular-nums " + tone}>{value}</div>
      <div className="text-footnote text-label-2">{label}</div>
    </div>
  );
}

/* ---------- Sheets over the run ---------- */

function PersonSheet({ person }: { person: Person }) {
  return (
    <Sheet open onClose={noop} title={person.name} closeLabel="Close">
      <Section>
        {person.door ? <Row label="Building" detail={person.door} /> : null}
        {person.unit ? <Row label="Unit" detail={person.unit} /> : null}
        <Row label="Call" detail={person.phone.replace(/^\+1(\d{3})(\d{3})(\d{4})$/, "($1) $2-$3")} tint onClick={noop} />
      </Section>
      <Section>
        <Row label="Not delivered" danger onClick={noop} />
      </Section>
    </Sheet>
  );
}

const REASONS = ["No answer", "Wrong address", "Refused", "Building locked", "Other"];

function MissedSheet({ person }: { person: Person }) {
  const [reason, setReason] = useState("No answer");
  const [note, setNote] = useState("Left with the neighbor in 2A.");
  return (
    <Sheet open onClose={noop} title="Not delivered" trailing={<button type="button" className="font-semibold text-tint">Save</button>}>
      <p className="mb-3 px-4 text-center text-subhead text-label-2">{person.name}</p>
      <Section>
        {REASONS.map(item => (
          <button key={item} type="button" onClick={() => setReason(item)} className="flex min-h-tap w-full items-center px-4 py-2.5 text-left active:bg-fill">
            <span className="flex-1">{item}</span>
            {item === reason ? <Checkmark className="w-4 text-tint" /> : null}
          </button>
        ))}
      </Section>
      <Section>
        <div className="px-4 py-2.5"><WrapInput value={note} onChange={setNote} placeholder="Note" aria-label="Note" className="w-full bg-transparent" /></div>
        <Row label="Add photo" tint onClick={noop} />
      </Section>
      <Section>
        <SwitchRow label="Try again at the end" checked onChange={noop} />
      </Section>
    </Sheet>
  );
}

function StopsSheet({ done, missed, current }: { done: number[]; missed: number[]; current: number | null }) {
  const [show, setShow] = useState<"left" | "all" | "done">("all");
  const [query, setQuery] = useState("");
  return (
    <Sheet
      open
      onClose={noop}
      title="Stops"
      closeLabel="Close"
      headerExtra={<SearchField value={query} onChange={setQuery} placeholder="Name or address" label="Find a stop" />}
    >
      <div className="mb-1.5 flex justify-center">
        <PullDown label="Show" title={show === "all" ? "All stops" : show === "left" ? "Left to do" : "Done"} value={show} onChange={setShow}
          options={[{ value: "all", label: "All stops" }, { value: "left", label: "Left to do" }, { value: "done", label: "Done" }]} />
      </div>
      <Section>
        {STOPS.map(stop => {
          const marked = stop.people.filter(p => done.includes(p.id)).length;
          const failed = stop.people.filter(p => missed.includes(p.id)).length;
          const status = marked === stop.people.length
            ? (failed ? <span className="text-orange">{failed} not delivered</span> : <Checkmark className="inline w-4 text-green" />)
            : marked + " of " + stop.people.length;
          return (
            <Row key={stop.n} onClick={noop}
              label={<span className="flex gap-3"><span className="w-5 text-right text-label-2 tabular-nums">{stop.n}</span><span className={stop.n === current ? "font-semibold" : ""}>{stop.anchor}</span></span>}
              detail={status} />
          );
        })}
      </Section>
    </Sheet>
  );
}

/* ---------- New run from a CSV ---------- */

function ImportShell({ title, action, children }: { title: string; action: string; children: ReactNode }) {
  return (
    <Sheet open onClose={noop} title={title} fullscreen trailing={<button type="button" className="font-semibold text-tint">{action}</button>}>
      {children}
    </Sheet>
  );
}

function ImportColumns() {
  return (
    <ImportShell title="New run" action="Next">
      <Section>
        <Row label="dec-15-deliveries.csv" detail="92 rows" />
      </Section>
      <Section header="Columns">
        <Row label="Name" detail="Recipient" onClick={noop} />
        <Row label="Address" detail="Street address" onClick={noop} />
        <Row label="Unit" detail="Apt" onClick={noop} />
        <Row label="Zip" detail="Zip code" onClick={noop} />
        <Row label="Phone" detail="Phone 1" onClick={noop} />
        <Row label="Note" detail="None" onClick={noop} />
      </Section>
    </ImportShell>
  );
}

function ImportAddresses() {
  return (
    <ImportShell title="Addresses" action="Next">
      <Section header="2 to fix">
        <Row label="1052 Bedfrod Ave" subtitle="Not found" onClick={noop} />
        <Row label="83 Kosciusko St" subtitle="2 matches" onClick={noop} />
      </Section>
      <Section>
        <Row label="Found" detail="87" onClick={noop} />
        <Row label="Same address twice" detail="3" onClick={noop} />
      </Section>
    </ImportShell>
  );
}

function ImportRoute() {
  return (
    <ImportShell title="Route" action="Start">
      <div data-map-card className="relative mb-7 h-64 overflow-hidden rounded-card">
        <RunMap focus={null} done={[]} overview />
      </div>
      <Section>
        <Row label="Start" detail="Home" onClick={noop} />
        <Row label="Stops" detail={String(STOPS.length)} onClick={noop} />
        <Row label="Packages" detail={String(TOTAL)} />
        <Row label="Driving" detail={sample.minutes + " min · " + sample.miles + " mi"} />
      </Section>
      <Section header="Job">
        <Row label="Customer" detail="Fresh Market" onClick={noop} />
        <Row label="Pay" detail="$120" onClick={noop} />
      </Section>
    </ImportShell>
  );
}

/* ---------- Today, with the run as a job ---------- */

const TODAY_LEDGER = Ledger.parse({
  settings: { dailyHours: 8, weeklyHours: 45 },
  rentals: sampleLedger.rentals,
  jobs: [
    ...sampleLedger.jobs,
    { id: "run1", business_date: "2026-11-24", pickup: "Williamsburg", destination: "Deliveries · 14 packages", customer: "Fresh Market", status: "completed", review_state: "confirmed",
      fare: 120, working_minutes: 160, waiting_minutes: null, driving_minutes: null, rental_id: "r1", rental_hourly_snapshot: 15.63, started_at: "2026-11-24T19:10:00Z", drive_ids: ["d3"] },
  ],
  drives: sampleLedger.segments, expenses: sampleLedger.expenses, purchases: sampleLedger.purchases, allocations: sampleLedger.allocations, payments: sampleLedger.payments,
});

function TodayWithRun() {
  const [search, setSearch] = useState<TodaySearch>({ d: "2026-11-24" });
  return <TodayContent search={search} onSearch={setSearch} today="2026-11-28" ledger={TODAY_LEDGER} />;
}

/* ---------- The map (drawn from the sample's streets; the real screen would use the app's street map) ---------- */

const MAP = sample.map as { bounds: number[]; pins: number[][]; streets: string; legs: string[]; labels: [string, number, number, number][] };

function RunMap({ focus, done, overview }: { focus: Stop | null; done: number[]; overview?: boolean }) {
  const box = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState<[number, number]>([393, 659]);
  useEffect(() => {
    const element = box.current;
    if (element) setSize([element.clientWidth || 393, element.clientHeight || 659]);
  }, []);
  const [w, h] = size;
  let view: [number, number, number, number];
  if (focus && !overview) {
    const [x = 0, y = 0] = MAP.pins[focus.n] ?? [];
    const vw = 150, vh = vw * h / w;
    view = [x - vw / 2, y - vh * 0.3, vw, vh];
  } else {
    const xs = MAP.pins.map(p => p[0] ?? 0), ys = MAP.pins.map(p => p[1] ?? 0);
    const pad = 24;
    let x0 = Math.min(...xs) - pad, x1 = Math.max(...xs) + pad, y0 = Math.min(...ys) - pad, y1 = Math.max(...ys) + pad;
    // The card covers the bottom of a full-screen map, so leave room for it.
    if (!overview) y1 += (y1 - y0) * 0.9;
    const scale = Math.max((x1 - x0) / w, (y1 - y0) / h);
    const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
    x0 = cx - scale * w / 2; y0 = cy - scale * h / 2; x1 = scale * w; y1 = scale * h;
    view = [x0, y0, x1, y1];
  }
  const unit = view[2] / w;
  const U = (px: number) => px * unit;
  return (
    <div ref={box} data-map data-ready="true" className="absolute inset-0 overflow-hidden bg-[#f6f4ef]">
      <svg viewBox={view.join(" ")} preserveAspectRatio="xMidYMid slice" className="size-full" aria-hidden="true">
        <path d={MAP.streets} fill="none" stroke="#dcd9d2" strokeWidth={U(9)} strokeLinecap="round" strokeLinejoin="round" />
        <path d={MAP.streets} fill="none" stroke="#ffffff" strokeWidth={U(7)} strokeLinecap="round" strokeLinejoin="round" />
        {MAP.labels.map(([name, x, y, angle]) => (
          <text key={name + x + y} x={x} y={y + U(3)} textAnchor="middle" fontSize={U(10)} fill="#8a8780" transform={`rotate(${angle} ${x} ${y})`}
            stroke="#ffffff" strokeWidth={U(2.5)} paintOrder="stroke" fontWeight={500}>{name}</text>
        ))}
        {MAP.legs.map((d, i) => done.includes(i + 1) ? null : (
          <g key={i}>
            <path d={d} fill="none" stroke="#ffffff" strokeWidth={U(9)} strokeLinecap="round" strokeLinejoin="round" />
            <path d={d} fill="none" stroke="#007aff" strokeWidth={U(5)} strokeLinecap="round" strokeLinejoin="round" opacity={focus && i + 1 !== focus.n ? 0.35 : 0.9} />
          </g>
        ))}
        {(() => { const [x = 0, y = 0] = MAP.pins[0] ?? []; return <rect x={x - U(7)} y={y - U(7)} width={U(14)} height={U(14)} rx={U(3)} fill="#34c759" stroke="#fff" strokeWidth={U(2.5)} />; })()}
        {STOPS.map(stop => {
          const [x = 0, y = 0] = MAP.pins[stop.n] ?? [];
          const finished = done.includes(stop.n), chosen = focus?.n === stop.n;
          const r = U(chosen ? 17 : finished ? 10 : 13);
          return (
            <g key={stop.n}>
              <circle cx={x} cy={y} r={r} fill={chosen ? "#007aff" : finished ? "#8e8e93" : "#1c1c1e"} stroke="#fff" strokeWidth={U(2.5)} />
              <text x={x} y={y + U(chosen ? 5.5 : 4.5)} textAnchor="middle" fontSize={U(chosen ? 15 : finished ? 11 : 13)} fontWeight={700} fill="#fff">{finished && !chosen ? "✓" : stop.n}</text>
            </g>
          );
        })}
        {focus && !overview ? (() => {
          const [x = 0, y = 0] = MAP.pins[focus.n - 1] ?? [];
          return <g><circle cx={x} cy={y} r={U(22)} fill="#007aff" opacity={0.15} /><circle cx={x} cy={y} r={U(8)} fill="#007aff" stroke="#fff" strokeWidth={U(3)} /></g>;
        })() : null}
      </svg>
    </div>
  );
}
