import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useId, useState, type ReactNode } from "react";
import { Row, Section, Segmented, Sheet, SwitchRow } from "../../ui";
import { useSaveSettings, type Ledger } from "../ledger";
import { CustomersSheet, customerOptions, customersLabel } from "./CustomersSheet";
import { buildReport, customersLedger, customersRange, limitReport, pickedRange, rangeDates, viewRange } from "./report";
import { reportCsv, reportName } from "./reportCsv";
import { shareReport } from "./reportShare";
import { DEFAULT_SHOWS, SHOW_LABELS, SHOWS, showsFor, showsLabel, withShows, type Shows } from "./reportShows";
import type { TodayView } from "./TodayScreen";
import { useWorkWeek } from "./zmanim";

type Format = "pdf" | "csv" | "link";
const FORMATS: { value: Format; label: string }[] = [{ value: "pdf", label: "PDF" }, { value: "csv", label: "CSV" }, { value: "link", label: "Link" }];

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

/** A report of what Today shows: the day or period on screen, or other dates, as a PDF laid out like Today, a CSV, or a link to a copy. */
export function ReportSheet({ view, date, ledger, today, onClose }: { view: TodayView; date: string; ledger: Ledger; today: string; onClose: () => void }) {
  const week = useWorkWeek(date);
  const shown = viewRange(view, date, ledger, view === "week" ? week.period : null);
  const dates = rangeDates(shown, ledger, today);
  const [start, setStart] = useState(dates.start);
  const [end, setEnd] = useState(dates.end);
  const [format, setFormat] = useState<Format>(ledger.settings.reportFormat ?? "pdf");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  // All customers, or the ones picked.
  const [picked, setPicked] = useState<Set<string> | null>(null);
  const [choosing, setChoosing] = useState(false);
  const client = useQueryClient();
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
  const options = customerOptions(ledger, start || dates.start, end || dates.end);
  // A customer picked who has no rides in the days now chosen isn't part of the report.
  const chosen = picked ? new Set([...picked].filter(key => options.some(option => option.key === key))) : null;
  const ready = valid && (!chosen || chosen.size > 0);
  // One customer's report opens on what it showed last time; any other starts from the default and isn't kept.
  const only = chosen?.size === 1 ? ([...chosen][0] ?? null) : null;
  const [loose, setLoose] = useState<Shows>(DEFAULT_SHOWS);
  const [showing, setShowing] = useState(false);
  const save = useSaveSettings();
  const hidden = ledger.settings.reportHidden;
  const shows = only != null ? showsFor(hidden, only) : loose;
  const setShows = (next: Shows) => {
    if (only == null) return setLoose(next);
    save({ reportHidden: withShows(hidden, only, next) }).catch((error: unknown) => setProblem(error instanceof Error ? error.message : "Couldn’t save."));
  };

  const run = async () => {
    setProblem(null);
    const range = start === dates.start && end === dates.end ? shown : pickedRange(start, end, ledger);
    const report = limitReport(chosen ? buildReport(customersRange(range), customersLedger(ledger, chosen), today) : buildReport(range, ledger, today), shows);
    if (chosen) report.title = (report.title + " · " + customersLabel(options, chosen)).slice(0, 120);
    if (format === "link") {
      // The share sheet opens straight from the tap, so nothing waits before it.
      try {
        const result = await shareReport(report, window.location.origin, range.kind === "rental" && chosen ? [...chosen] : null);
        void client.invalidateQueries({ queryKey: ["report-links"] });
        if (result === "shared") onClose();
        else if (result === "copied") setProblem("Link copied");
      } catch (error) {
        setProblem(error instanceof Error && error.message ? error.message : "The link didn’t save. Try again.");
      }
      return;
    }
    const name = reportName(start, end);
    let file: File;
    if (format === "csv") {
      file = new File([reportCsv(report)], name + ".csv", { type: "text/csv" });
    } else {
      setBusy(true);
      const loaded = pdf.data ?? (await pdf.refetch()).data;
      setBusy(false);
      if (!loaded) return setProblem("No signal. Try again.");
      file = new File([loaded.draw(report, loaded.fonts, new Date(), ledger.settings.businessName?.trim() || undefined) as BlobPart], name + ".pdf", { type: "application/pdf" });
    }
    if (await deliver(file)) onClose();
  };

  const trailing: ReactNode = (
    <button type="button" disabled={!ready || busy} onClick={() => void run()} className="min-h-tap px-2 font-semibold text-tint disabled:text-label-3">{format === "link" ? "Share" : "Export"}</button>
  );
  return (
    <Sheet open onClose={onClose} title="Report" trailing={trailing}>
      <Section>
        <DateRow label="From" value={start} max={end || latest} onChange={setStart} />
        <DateRow label="To" value={end} min={start} max={latest} onChange={setEnd} />
        <Row label="Customers" detail={customersLabel(options, chosen)} onClick={() => setChoosing(true)} />
        <Row label="Shows" detail={showsLabel(shows)} onClick={() => setShowing(true)} />
      </Section>
      <Section footer={problem ?? undefined}>
        <Segmented label="Format" value={format} options={FORMATS} onChange={setFormat} />
      </Section>
      {choosing ? <CustomersSheet options={options} picked={chosen} onChange={setPicked} onClose={() => setChoosing(false)} /> : null}
      {showing ? <ShowsSheet shows={shows} onChange={setShows} onClose={() => setShowing(false)} /> : null}
    </Sheet>
  );
}

/** What the report shows, a switch for each part. */
function ShowsSheet({ shows, onChange, onClose }: { shows: Shows; onChange: (next: Shows) => void; onClose: () => void }) {
  return (
    <Sheet open onClose={onClose} title="Shows" closeLabel="Back">
      <Section>
        {SHOWS.map(show => <SwitchRow key={show} label={SHOW_LABELS[show]} checked={shows[show]} onChange={on => onChange({ ...shows, [show]: on })} />)}
      </Section>
    </Sheet>
  );
}
