import { useQuery } from "@tanstack/react-query";
import { useId, useState, type ReactNode } from "react";
import { Section, Segmented, Sheet } from "../../ui";
import type { Ledger } from "../ledger";
import { buildReport, pickedRange, rangeDates, viewRange } from "./report";
import { reportCsv, reportName } from "./reportCsv";
import type { TodayView } from "./TodayScreen";
import { useWorkWeek } from "./zmanim";

type Format = "pdf" | "csv";
const FORMATS: { value: Format; label: string }[] = [{ value: "pdf", label: "PDF" }, { value: "csv", label: "CSV" }];

/** Hands the file to the phone's share sheet (Save to Files, Mail, Print), or downloads it where there's none. */
async function deliver(file: File): Promise<boolean> {
  if (navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file] });
      return true;
    } catch (error) {
      if (error instanceof DOMException && error.name === "AbortError") return false;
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
  return true;
}

function DateRow({ label, value, min, max, onChange }: { label: string; value: string; min?: string; max?: string; onChange: (value: string) => void }) {
  const id = useId();
  return (
    <div className="flex min-h-tap items-center gap-3 px-4">
      <label htmlFor={id} className="flex-1">{label}</label>
      <input id={id} type="date" value={value} min={min} max={max} onChange={event => onChange(event.target.value)}
        className="bg-transparent text-right tabular-nums text-tint outline-none" />
    </div>
  );
}

/** A report of what Today shows: the day or period on screen, or other dates, as a PDF laid out like Today or a CSV. */
export function ReportSheet({ view, date, ledger, today, onClose }: { view: TodayView; date: string; ledger: Ledger; today: string; onClose: () => void }) {
  const week = useWorkWeek(date);
  const shown = viewRange(view, date, ledger, view === "week" ? week.period : null);
  const dates = rangeDates(shown, ledger, today);
  const [start, setStart] = useState(dates.start);
  const [end, setEnd] = useState(dates.end);
  const [format, setFormat] = useState<Format>("pdf");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  // The PDF's code and fonts load as the sheet opens, so the file is made the moment Export is tapped.
  const pdf = useQuery({
    queryKey: ["report-pdf"],
    queryFn: async () => {
      const module = await import("./reportPdf");
      return { draw: module.drawReport, fonts: await module.loadFonts() };
    },
    staleTime: Infinity,
    gcTime: Infinity,
    retry: 1,
  });
  // A week or rental period still under way runs past today; its days ahead add nothing.
  const latest = dates.end > today ? dates.end : today;
  const valid = !!start && !!end && start <= end;

  const run = async () => {
    setProblem(null);
    const range = start === dates.start && end === dates.end ? shown : pickedRange(start, end, ledger);
    const report = buildReport(range, ledger, today);
    const name = reportName(start, end);
    let file: File;
    if (format === "csv") {
      file = new File([reportCsv(report)], name + ".csv", { type: "text/csv" });
    } else {
      setBusy(true);
      const ready = pdf.data ?? (await pdf.refetch()).data;
      setBusy(false);
      if (!ready) return setProblem("No signal. Try again.");
      file = new File([ready.draw(report, ready.fonts) as BlobPart], name + ".pdf", { type: "application/pdf" });
    }
    if (await deliver(file)) onClose();
  };

  const trailing: ReactNode = (
    <button type="button" disabled={!valid || busy} onClick={() => void run()} className="min-h-tap px-2 font-semibold text-tint disabled:text-label-3">Export</button>
  );
  return (
    <Sheet open onClose={onClose} title="Report" trailing={trailing}>
      <Section>
        <DateRow label="From" value={start} max={end || latest} onChange={setStart} />
        <DateRow label="To" value={end} min={start} max={latest} onChange={setEnd} />
      </Section>
      <Section footer={problem ?? undefined}>
        <Segmented label="Format" value={format} options={FORMATS} onChange={setFormat} />
      </Section>
    </Sheet>
  );
}
