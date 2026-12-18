import { Row, Section } from "../../ui";
import { dayLabel } from "./format";
import type { ReportView } from "./reportView";

/** A picked report as the screen shows it: the figures, the car, each ride with its own lines, then the rest. */
export function ReportViewBody({ view }: { view: ReportView }) {
  return (
    <>
      {view.tiles.length ? (
        <section className="mb-7 grid grid-cols-2 gap-3" aria-label="Totals">
          {view.tiles.map(tile => (
            <div key={tile.label} className="rounded-card bg-surface px-4 py-3">
              <p className="text-footnote text-label-2">{tile.label}</p>
              <p className="text-title3 font-semibold tabular-nums wrap-anywhere">{tile.value}</p>
            </div>
          ))}
        </section>
      ) : null}
      {view.car.length ? (
        <Section header="Car">
          {view.car.map((line, index) => <Row key={index} label={line.label} detail={line.detail ?? undefined} />)}
        </Section>
      ) : null}
      {view.days.map((group, index) => (
        <Section key={group.date ?? "rides-" + index} header={group.date ? dayLabel(group.date) : "Rides"}>
          {group.rides.map((ride, at) => (
            <div key={at}>
              <Row label={ride.title} subtitle={ride.facts.join(" · ") || undefined} detail={ride.fare ?? undefined} />
              {ride.lines.map((line, n) => (
                <div key={n} className="flex min-h-tap items-center gap-3 border-t border-separator/60 py-2 pr-4 pl-8 text-subhead text-label-2">
                  <span className="min-w-0 flex-1 wrap-anywhere">{line.label}</span>
                  {line.detail ? <span className="tabular-nums">{line.detail}</span> : null}
                </div>
              ))}
              {ride.notes ? <p className="border-t border-separator/60 py-2 pr-4 pl-8 text-subhead whitespace-pre-wrap text-label-2 wrap-anywhere">{ride.notes}</p> : null}
            </div>
          ))}
        </Section>
      ))}
      {view.sections.map(section => (
        <Section key={section.title} header={section.title}>
          {section.lines.map((line, index) => <Row key={index} label={line.label} detail={line.detail ?? undefined} />)}
        </Section>
      ))}
      {!view.tiles.length && !view.car.length && !view.days.length && !view.sections.length ? <Section><Row label="Nothing to show" /></Section> : null}
    </>
  );
}
