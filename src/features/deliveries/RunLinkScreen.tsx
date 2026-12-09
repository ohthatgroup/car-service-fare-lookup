import { useQuery } from "@tanstack/react-query";
import { useMemo } from "react";
import { supabase } from "../../lib/supabase";
import type { Mark, Plan } from "./plan";
import { ReportBody } from "./ReportBody";

type Shared = { name: string; runDate: string; finishedAt: string | null; plan: Plan; marks: Map<number, Mark>; photos: Map<number, string> };

/** Reads the run behind a link as it is now; null when the link is off. */
async function readLink(code: string): Promise<Shared | null> {
  const { data, error } = await supabase.rpc("fl_get_delivery_link", { p_code: code });
  if (error) throw new Error(error.message);
  if (!data || typeof data !== "object" || Array.isArray(data)) return null;
  const raw = data as { name?: string; runDate?: string; finishedAt?: string | null; stops?: Plan["stops"]; marks?: (Mark & { photo?: string | null })[] };
  const stops = (raw.stops ?? []).map(stop => ({ ...stop, at: [0, 0] as [number, number] }));
  const marks = new Map<number, Mark>();
  const photos = new Map<number, string>();
  for (const mark of raw.marks ?? []) {
    marks.set(mark.packageId, { packageId: mark.packageId, status: mark.status, reason: mark.reason, note: mark.note, markedAt: mark.markedAt, hasPhoto: !!mark.photo });
    if (mark.photo) photos.set(mark.packageId, mark.photo);
  }
  return { name: raw.name ?? "Run", runDate: raw.runDate ?? "", finishedAt: raw.finishedAt ?? null, plan: { stops }, marks, photos };
}

/** A run's link: while it's under way, what's coming up and what's done; once finished, the report. Anyone with the link. */
export default function RunLinkScreen({ code }: { code: string }) {
  const query = useQuery({
    queryKey: ["run-link", code],
    queryFn: () => readLink(code),
    // Under way, it reads again every 30 seconds.
    refetchInterval: result => (result.state.data && !result.state.data.finishedAt ? 30_000 : false),
  });
  const run = query.data;
  const title = useMemo(() => (run ? run.name + " · " + new Date(run.runDate + "T12:00:00").toLocaleDateString("en-US", { month: "short", day: "numeric" }) : ""), [run]);
  return (
    <main className="mx-auto w-full max-w-xl px-4 pt-[calc(env(safe-area-inset-top)+1.5rem)] pb-[calc(env(safe-area-inset-bottom)+2rem)]">
      {query.isPending ? null : !run ? (
        <h1 className="text-title2 font-bold">{query.isError ? "No signal" : "This link is off"}</h1>
      ) : (
        <ReportBody plan={run.plan} marks={run.marks} photos={run.photos} title={title} live={!run.finishedAt} />
      )}
    </main>
  );
}
