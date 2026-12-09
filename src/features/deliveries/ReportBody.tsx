import { useState } from "react";
import { PhoneIcon, Section, Sheet } from "../../ui";
import { inRetryRound, openAt, tally, type Marks, type Plan } from "./plan";
import { dayOf, reportLines, runTime, timeOf, type ReportLine } from "./report";

/**
 * What a run came to: one line of progress with a bar, when it ran, then everyone, not delivered first, grouped by day
 * when the run spans more than one. Shared by the app's report and the run's link.
 */
export function ReportBody({ plan, marks, photos, title, calls = false, live = false }: {
  plan: Plan; marks: Marks; photos: ReadonlyMap<number, string>; title: string; calls?: boolean;
  /** The run is under way: the stops still to do come first, in the order they'll be driven. */
  live?: boolean;
}) {
  const [shown, setShown] = useState<{ src: string; name: string } | null>(null);
  const counts = tally(plan, marks);
  const lines = reportLines(plan, marks);
  const groups = [["Not delivered", lines.filter(line => line.mark?.status === "missed")], ...(live ? [] : [["Not marked", lines.filter(line => !line.mark)]] as const),
    ["Delivered", lines.filter(line => line.mark?.status === "delivered")]] as const;
  const retry = inRetryRound(plan, marks);
  const ahead = live ? plan.stops.filter(stop => openAt(stop, marks, retry).length) : [];
  const manyDays = new Set(lines.flatMap(line => (line.mark ? [dayOf(line.mark.markedAt)] : []))).size > 1;
  const share = (n: number) => (counts.total ? (n / counts.total) * 100 + "%" : "0");
  const span = counts.firstAt && counts.lastAt ? timeOf(counts.firstAt) + " – " + timeOf(counts.lastAt) : null;
  return (
    <>
      <h1 className="mb-1 text-large-title font-bold tracking-tight wrap-anywhere">{title}</h1>
      <div className="mb-7">
        <p className="text-title2 font-bold tabular-nums">{counts.delivered} of {counts.total} delivered</p>
        <div className="my-2.5 flex h-2 overflow-hidden rounded-full bg-fill" role="img" aria-label={counts.delivered + " delivered, " + counts.missed + " not delivered, " + (counts.total - counts.marked) + " not marked"}>
          <div className="bg-green" style={{ width: share(counts.delivered) }} />
          <div className="bg-orange" style={{ width: share(counts.missed) }} />
        </div>
        <p className="text-subhead text-label-2 tabular-nums">
          {[counts.missed ? <span key="m" className="text-orange">{counts.missed} not delivered</span> : null, span, counts.firstAt ? runTime(plan, marks) : null]
            .filter(Boolean).flatMap((part, i) => (i ? [" · ", part] : [part]))}
        </p>
      </div>
      {ahead.length ? (
        <Section header={"Coming up · " + ahead.length}>
          {ahead.map((stop, k) => (
            <div key={stop.n} className="flex min-h-tap items-center gap-3 py-2 pr-4 pl-4">
              <div className="min-w-0 flex-1">
                <div className="font-medium wrap-anywhere">{stop.label}</div>
                <div className="text-subhead text-label-2 wrap-anywhere">{openAt(stop, marks, retry).map(item => item.name).join(", ")}</div>
              </div>
              {k === 0 ? <span className="shrink-0 rounded-full bg-tint px-2.5 py-1 text-footnote font-semibold text-white">Next</span> : null}
            </div>
          ))}
        </Section>
      ) : null}
      {groups.flatMap(([heading, rows]) => {
        const byDay = new Map<string, ReportLine[]>();
        for (const line of [...rows].sort((a, b) => (a.mark?.markedAt ?? "").localeCompare(b.mark?.markedAt ?? ""))) {
          const key = manyDays && line.mark ? dayOf(line.mark.markedAt) : "";
          byDay.set(key, [...(byDay.get(key) ?? []), line]);
        }
        return [...byDay].map(([dayLabel, list]) => (
          <Section key={heading + dayLabel} header={(dayLabel ? heading + " · " + dayLabel : heading) + " · " + list.length}>
            {list.map(line => <PersonRow key={line.id} line={line} photo={photos.get(line.id)} call={calls} onPhoto={src => setShown({ src, name: line.name })} />)}
          </Section>
        ));
      })}
      <Sheet open={!!shown} onClose={() => setShown(null)} title={shown?.name ?? ""} closeLabel="Close">
        {shown ? <img src={shown.src} alt={"Photo for " + shown.name} className="w-full rounded-card" /> : null}
      </Sheet>
    </>
  );
}

/** A person: their name, their address under it, the reason when not delivered, then the photo, the time and a call. */
function PersonRow({ line, photo, call, onPhoto }: { line: ReportLine; photo: string | undefined; call: boolean; onPhoto: (src: string) => void }) {
  const mark = line.mark;
  const why = mark?.status === "missed" ? [mark.reason, mark.note].filter(Boolean).join(" · ") : "";
  return (
    <div className="flex min-h-tap items-center gap-3 py-2 pr-2 pl-4">
      <div className="min-w-0 flex-1">
        <div className="font-medium wrap-anywhere">{line.name}</div>
        <div className="text-subhead text-label-2 wrap-anywhere">{line.address}</div>
        {why ? <div className="text-subhead text-orange wrap-anywhere">{why}</div> : null}
      </div>
      {photo ? (
        <button type="button" onClick={() => onPhoto(photo)} aria-label={"Photo for " + line.name} className="size-11 shrink-0 overflow-hidden rounded-lg">
          <img src={photo} alt="" className="size-full object-cover" />
        </button>
      ) : null}
      {mark ? <span className="shrink-0 text-subhead text-label-2 tabular-nums">{timeOf(mark.markedAt)}</span> : null}
      {call ? (line.phone ? (
        <a href={"tel:" + line.phone} aria-label={"Call " + line.name} className="grid size-tap shrink-0 place-items-center rounded-full bg-tint/12 text-tint">
          <PhoneIcon className="size-4.5" />
        </a>
      ) : <span className="size-tap shrink-0" aria-hidden="true" />) : null}
    </div>
  );
}
