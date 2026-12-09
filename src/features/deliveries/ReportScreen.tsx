import { useQuery } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { ChevronLeft, MoreMenu, PhoneIcon, Row, Section, Sheet } from "../../ui";
import { tally, type Marks, type Run } from "./plan";
import { dayOf, reportCsv, reportLines, runTime, timeOf, type ReportLine } from "./report";
import { fetchPhotos } from "./store";

/** Hands a file to the phone's share sheet (Save to Files, Mail, Print), or downloads it where there's none. */
async function deliver(file: File) {
  if (navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file] });
      return;
    } catch (error) {
      if (error instanceof DOMException && error.name === "AbortError") return;
    }
  }
  const url = URL.createObjectURL(file);
  const link = document.createElement("a");
  link.href = url;
  link.download = file.name;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

/** A run's report: the counts and every package. At the end of a run it offers Finish, or Restart from the first stop. */
export function ReportScreen({ run, marks, onBack, onFinish, onRestart, ready = true }: {
  run: Run; marks: Marks; onBack: () => void; onFinish?: () => void; onRestart?: () => void; ready?: boolean;
}) {
  const [confirm, setConfirm] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const counts = tally(run.plan, marks);
  // Drop-off photos load with the report, when it has any, again whenever a photo mark changes. They stay out of the
  // phone's saved copy (too big), come as pairs (which survive the cache where a Map wouldn't), and show only for
  // marks that still have one.
  const photoMarks = [...marks.values()].filter(mark => mark.hasPhoto).map(mark => mark.packageId + "@" + mark.markedAt).sort().join(",");
  const photoPairs = useQuery({ queryKey: ["delivery-photos", run.id, photoMarks], queryFn: async () => [...(await fetchPhotos(run.id))], enabled: !!photoMarks }).data;
  const photos = useMemo(() => new Map(Array.isArray(photoPairs) && photoMarks ? photoPairs.filter(([id]) => marks.get(id)?.hasPhoto) : []), [photoPairs, photoMarks, marks]);
  const lines = reportLines(run.plan, marks);
  const title = run.name + " · " + new Date(run.runDate + "T12:00:00").toLocaleDateString("en-US", { month: "short", day: "numeric" });
  const fileName = title.replace(/[^A-Za-z0-9 ]+/g, " ").replace(/\s+/g, " ").trim();
  const groups = [["Not delivered", lines.filter(line => line.mark?.status === "missed")], ["Not marked", lines.filter(line => !line.mark)], ["Delivered", lines.filter(line => line.mark?.status === "delivered")]] as const;
  const manyDays = new Set(lines.flatMap(line => (line.mark ? [dayOf(line.mark.markedAt)] : []))).size > 1;
  const shareCsv = () => void deliver(new File([reportCsv(run.plan, marks)], fileName + ".csv", { type: "text/csv" }));
  const sharePdf = () => {
    setProblem(null);
    import("./reportPdf").then(({ reportPdf }) => reportPdf(title, run.plan, marks, photos))
      .then(bytes => deliver(new File([bytes as BlobPart], fileName + ".pdf", { type: "application/pdf" })))
      .catch((error: unknown) => setProblem(error instanceof Error ? error.message : "The PDF didn't make."));
  };
  const ending = !!onFinish;
  return (
    <div className="fixed inset-0 z-30 overflow-y-auto bg-bg">
      <main className="mx-auto w-full max-w-xl px-4 pt-[calc(env(safe-area-inset-top)+0.75rem)] pb-[calc(env(safe-area-inset-bottom)+7rem)]">
        <header className="mb-3 flex items-center justify-between gap-3">
          <button type="button" onClick={onBack} aria-label="Back" className="glass grid size-tap place-items-center rounded-full text-tint"><ChevronLeft className="h-4" /></button>
          {ready ? <div className="glass rounded-full"><MoreMenu below items={[{ label: "Share PDF", onSelect: sharePdf }, { label: "Share CSV", onSelect: shareCsv }]} /></div> : null}
        </header>
        <h1 className="mb-4 text-large-title font-bold tracking-tight wrap-anywhere">{title}</h1>
        <div className="mb-7 grid grid-cols-3 gap-2 text-center">
          <Stat value={String(counts.delivered)} label="Delivered" />
          <Stat value={String(counts.missed)} label="Not delivered" tone={counts.missed ? "text-orange" : ""} />
          <Stat value={runTime(run.plan, marks)} label="Time" />
        </div>
        {problem ? <p role="alert" className="mb-4 px-4 text-subhead text-red">{problem}</p> : null}
        {groups.flatMap(([heading, rows]) => {
          // A run over more than one day is grouped by day, in the order the marks were made.
          const byDay = new Map<string, typeof rows[number][]>();
          for (const line of [...rows].sort((a, b) => (a.mark?.markedAt ?? "").localeCompare(b.mark?.markedAt ?? ""))) {
            const key = manyDays && line.mark ? dayOf(line.mark.markedAt) : "";
            byDay.set(key, [...(byDay.get(key) ?? []), line]);
          }
          return [...byDay].map(([dayLabel, list]) => (
            <Section key={heading + dayLabel} header={dayLabel ? heading + " · " + dayLabel : heading}>
              {list.map(line => <PersonRow key={line.id} line={line} photo={photos.get(line.id)} />)}
            </Section>
          ));
        })}
      </main>
      {ending ? (
        <div className="fixed inset-x-0 bottom-0 px-4 pb-[calc(env(safe-area-inset-bottom)+0.75rem)] pt-3">
          <div className="mx-auto flex max-w-xl gap-2">
            <button type="button" onClick={() => setConfirm(true)} className="min-h-[3.25rem] flex-1 rounded-full bg-surface text-headline font-semibold text-tint shadow-[0_4px_16px_rgb(0_0_0/0.12)]">Restart</button>
            <button type="button" onClick={onFinish} className="glass-tint min-h-[3.25rem] flex-[1.4] rounded-full text-headline font-semibold">Finish</button>
          </div>
        </div>
      ) : null}
      <Sheet open={confirm} onClose={() => setConfirm(false)} title="Restart this run?">
        <Section>
          <Row label={"Clear " + counts.marked + " marks"} danger onClick={() => { setConfirm(false); onRestart?.(); }} />
        </Section>
      </Sheet>
    </div>
  );
}

function Stat({ value, label, tone = "" }: { value: string; label: string; tone?: string }) {
  return (
    <div className="rounded-card bg-surface px-2 py-3">
      <div className={"text-title2 font-bold tabular-nums " + tone}>{value}</div>
      <div className="text-footnote text-label-2">{label}</div>
    </div>
  );
}

/** A person: their name, their address under it, what went wrong if it did, the time, and a call. */
function PersonRow({ line, photo }: { line: ReportLine; photo: string | undefined }) {
  const mark = line.mark;
  const why = mark?.status === "missed" ? [mark.reason, mark.note].filter(Boolean).join(" · ") : "";
  return (
    <div>
      <div className="flex min-h-tap items-center gap-3 py-2 pr-2 pl-4">
        <div className="min-w-0 flex-1">
          <div className="wrap-anywhere">{line.name}</div>
          <div className="text-subhead text-label-2 wrap-anywhere">{line.address}</div>
          {why ? <div className="text-subhead text-orange wrap-anywhere">{why}</div> : null}
        </div>
        {mark ? <span className="shrink-0 text-subhead text-label-2 tabular-nums">{timeOf(mark.markedAt)}</span> : null}
        {line.phone ? (
          <a href={"tel:" + line.phone} aria-label={"Call " + line.name} className="grid size-tap shrink-0 place-items-center rounded-full bg-tint/12 text-tint">
            <PhoneIcon className="size-4.5" />
          </a>
        ) : <span className="size-tap shrink-0" aria-hidden="true" />}
      </div>
      {photo ? <img src={photo} alt={"Drop-off photo for " + line.name} className="mx-4 mb-3 max-h-48 rounded-xl" /> : null}
    </div>
  );
}
