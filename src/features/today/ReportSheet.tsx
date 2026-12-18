import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useId, useState, type ReactNode } from "react";
import { Row, Section, Segmented, Sheet, SwitchRow } from "../../ui";
import { useSaveSettings, type Ledger } from "../ledger";
import { CustomersSheet, customerOptions, customersLabel } from "./CustomersSheet";
import { pickedRange, rangeDates, viewRange } from "./report";
import { reportName } from "./reportCsv";
import { shareView } from "./reportShare";
import { CUSTOMER_PICKS, GROUP_LABELS, GROUPS, groupOn, ITEM_LABELS, ITEMS, itemsLabel, picksFor, picksKey, picksLabel, toggleGroup, toggleItem, type Group, type Picks } from "./reportPicks";
import { buildView, viewCsv } from "./reportView";
import { ReportViewBody } from "./ReportViewBody";
import type { TodayView } from "./TodayScreen";
import { useWorkWeek } from "./zmanim";

type Format = "screen" | "pdf" | "csv" | "link";
const FORMATS: { value: Format; label: string }[] = [{ value: "screen", label: "On screen" }, { value: "pdf", label: "PDF" }, { value: "csv", label: "CSV" }, { value: "link", label: "Link" }];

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
  const [format, setFormat] = useState<Format>(ledger.settings.reportFormat ?? "screen");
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
      const [fonts, draw] = await Promise.all([import("./reportPdf").then(module => module.loadFonts()), import("./reportViewPdf").then(module => module.drawView)]);
      return { draw, fonts };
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
  // One customer's report, or all customers', opens on what it showed last time; several customers start from a customer's and aren't kept.
  const key = picksKey(chosen);
  const [loose, setLoose] = useState<Picks>(CUSTOMER_PICKS);
  const [showing, setShowing] = useState(false);
  const [onScreen, setOnScreen] = useState<ReturnType<typeof buildView> | null>(null);
  const save = useSaveSettings();
  const kept = ledger.settings.reportPicks;
  const picks = key != null ? picksFor(kept, key) : loose;
  const setPicks = (next: Picks) => {
    if (key == null) return setLoose(next);
    save({ reportPicks: { ...(kept ?? {}), [key]: next } }).catch((error: unknown) => setProblem(error instanceof Error ? error.message : "Couldn’t save."));
  };

  const run = async () => {
    setProblem(null);
    const range = start === dates.start && end === dates.end ? shown : pickedRange(start, end, ledger);
    const report = buildView(range, ledger, today, picks, chosen, chosen ? customersLabel(options, chosen) : null);
    if (format === "screen") return setOnScreen(report);
    if (format === "link") {
      // The share sheet opens straight from the tap, so nothing waits before it.
      try {
        const result = await shareView(report, window.location.origin, range.kind === "rental" && chosen ? [...chosen] : null);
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
      file = new File([viewCsv(report)], name + ".csv", { type: "text/csv" });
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
    <button type="button" disabled={!ready || busy} onClick={() => void run()} className="min-h-tap px-2 font-semibold text-tint disabled:text-label-3">{format === "link" ? "Share" : format === "screen" ? "Show" : "Export"}</button>
  );
  return (
    <Sheet open onClose={onClose} title="Report" trailing={trailing}>
      <Section>
        <DateRow label="From" value={start} max={end || latest} onChange={setStart} />
        <DateRow label="To" value={end} min={start} max={latest} onChange={setEnd} />
        <Row label="Customers" detail={customersLabel(options, chosen)} onClick={() => setChoosing(true)} />
        <Row label="Shows" detail={picksLabel(picks)} onClick={() => setShowing(true)} />
      </Section>
      <Section footer={problem ?? undefined}>
        <Segmented label="Format" value={format} options={FORMATS} onChange={setFormat} />
      </Section>
      {choosing ? <CustomersSheet options={options} picked={chosen} onChange={setPicked} onClose={() => setChoosing(false)} /> : null}
      {showing ? <ShowsSheet picks={picks} onChange={setPicks} onClose={() => setShowing(false)} /> : null}
      {onScreen ? (
        <Sheet open onClose={() => setOnScreen(null)} title={onScreen.title} closeLabel="Done">
          <ReportViewBody view={onScreen} />
        </Sheet>
      ) : null}
    </Sheet>
  );
}

/** What the report shows: a switch for each group, and once it's on, a row to its own items. */
function ShowsSheet({ picks, onChange, onClose }: { picks: Picks; onChange: (next: Picks) => void; onClose: () => void }) {
  const [open, setOpen] = useState<Group | null>(null);
  return (
    <>
      <Sheet open onClose={onClose} title="Shows" closeLabel="Back">
        <Section>
          {GROUPS.flatMap(group => [
            <SwitchRow key={group} label={GROUP_LABELS[group]} checked={groupOn(picks, group)} onChange={on => onChange(toggleGroup(picks, group, on))} />,
            ...(groupOn(picks, group) ? [<Row key={group + "-items"} label={<span className="pl-4 text-label-2">{GROUP_LABELS[group]}</span>} detail={itemsLabel(picks, group)} onClick={() => setOpen(group)} />] : []),
          ])}
        </Section>
      </Sheet>
      {open ? (
        <Sheet open onClose={() => setOpen(null)} title={GROUP_LABELS[open]} closeLabel="Back">
          <Section>
            {ITEMS[open].map(item => <SwitchRow key={item} label={ITEM_LABELS[item]} checked={picks.items.includes(item)} onChange={on => onChange(toggleItem(picks, item, on))} />)}
          </Section>
        </Sheet>
      ) : null}
    </>
  );
}
