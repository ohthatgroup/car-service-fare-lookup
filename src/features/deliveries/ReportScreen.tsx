import { useQuery } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { Glass, ChevronLeft, MoreMenu, Row, Section, Sheet } from "../../ui";
import { useLedger } from "../ledger";
import { tally, type Marks, type Run } from "./plan";
import { reportCsv } from "./report";
import { ReportBody } from "./ReportBody";
import { fetchPhotos, runLink, shareLink } from "./store";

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
  const businessName = useLedger().data?.settings.businessName?.trim() || undefined;
  const [confirm, setConfirm] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const counts = tally(run.plan, marks);
  // Drop-off photos load with the report, when it has any, again whenever a photo mark changes. They stay out of the
  // phone's saved copy (too big), come as pairs (which survive the cache where a Map wouldn't), and show only for
  // marks that still have one.
  const photoMarks = [...marks.values()].filter(mark => mark.hasPhoto).map(mark => mark.packageId + "@" + mark.markedAt).sort().join(",");
  const photoPairs = useQuery({ queryKey: ["delivery-photos", run.id, photoMarks], queryFn: async () => [...(await fetchPhotos(run.id))], enabled: !!photoMarks }).data;
  const photos = useMemo(() => new Map(Array.isArray(photoPairs) && photoMarks ? photoPairs.filter(([id]) => marks.get(id)?.hasPhoto) : []), [photoPairs, photoMarks, marks]);
  const title = run.name + " · " + new Date(run.runDate + "T12:00:00").toLocaleDateString("en-US", { month: "short", day: "numeric" });
  const fileName = title.replace(/[^A-Za-z0-9 ]+/g, " ").replace(/\s+/g, " ").trim();
  const shareCsv = () => void deliver(new File([reportCsv(run.plan, marks)], fileName + ".csv", { type: "text/csv" }));
  const sharePdf = () => {
    setProblem(null);
    import("./reportPdf").then(({ reportPdf }) => reportPdf(title, run.plan, marks, photos, businessName))
      .then(bytes => deliver(new File([bytes as BlobPart], fileName + ".pdf", { type: "application/pdf" })))
      .catch((error: unknown) => setProblem(error instanceof Error ? error.message : "The PDF didn't make."));
  };
  const shareRunLink = () => {
    setProblem(null);
    runLink(run.id).then(url => shareLink(url, title)).then(result => { if (result === "copied") setCopied(true); }, () => setProblem("No signal"));
  };
  const ending = !!onFinish;
  return (
    <div className="fixed inset-0 z-30 overflow-y-auto bg-bg">
      <main className="mx-auto w-full max-w-xl px-4 pt-[calc(env(safe-area-inset-top)+0.75rem)] pb-[calc(env(safe-area-inset-bottom)+7rem)]">
        <header className="mb-3 flex items-center justify-between gap-3">
          <button type="button" onClick={onBack} aria-label="Back" data-glass-host="" className="glass grid size-tap place-items-center rounded-full text-tint"><Glass /><ChevronLeft className="h-4" /></button>
          {ready ? <div data-glass-host="" className="glass rounded-full"><Glass still /><MoreMenu below items={[{ label: "Share link", onSelect: shareRunLink }, { label: "Share PDF", onSelect: sharePdf }, { label: "Share CSV", onSelect: shareCsv }]} /></div> : null}
        </header>
        <ReportBody plan={run.plan} marks={marks} photos={photos} title={title} calls />
        {problem ? <p role="alert" className="mt-4 px-4 text-subhead text-red">{problem}</p> : null}
        {copied ? <p role="status" className="mt-4 px-4 text-subhead text-label-2">Link copied</p> : null}
      </main>
      {ending ? (
        <div className="fixed inset-x-0 bottom-0 px-4 pb-[calc(env(safe-area-inset-bottom)+0.75rem)] pt-3">
          <div className="mx-auto flex max-w-xl gap-2">
            <button type="button" onClick={() => setConfirm(true)} data-glass-host="" className="glass min-h-[3.25rem] flex-1 rounded-full text-headline font-semibold text-tint"><Glass />Restart</button>
            <button type="button" onClick={onFinish} data-glass-host="" className="glass-tint min-h-[3.25rem] flex-[1.4] rounded-full text-headline font-semibold"><Glass tinted />Finish</button>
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
