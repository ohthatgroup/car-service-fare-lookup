import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useMemo, useSyncExternalStore } from "react";
import { SUPABASE_ANON_KEY, SUPABASE_URL } from "../../lib/config";
import { supabase } from "../../lib/supabase";
import { useAccount } from "../account";
import { marksFromProgress, oldPhoto, planFromPage } from "./legacy";
import { flushQueue, push, readQueue } from "./outbox";
import { packagesOf, type Mark, type Run } from "./plan";
import { fetchMarks, fetchRuns, saveRun, sendOp, withPending, type DeliveryOp } from "./store";

const listeners = new Set<() => void>();
let snapshot = "";
const notify = () => {
  snapshot = localStorage.getItem("fl2-delivery-outbox") ?? "";
  for (const listener of listeners) listener();
};
if (typeof window !== "undefined") snapshot = localStorage.getItem("fl2-delivery-outbox") ?? "";

let sending: Promise<number> | null = null;
function sendWaiting(userId: string, onSent: () => void) {
  sending ??= flushQueue(localStorage, userId, sendOp).finally(() => {
    sending = null;
    notify();
    onSent();
  });
  return sending;
}

/**
 * Brings the first run, built outside the app, in: its stops once, and the marks this phone kept for it, once per
 * phone. Throws when something couldn't be read, so it's tried again on the next open.
 */
async function importOldRuns(userId: string): Promise<boolean> {
  const { data: { session } } = await supabase.auth.getSession();
  if (!session || session.user.id !== userId || typeof DecompressionStream === "undefined") return false;
  const url = new URL("/rest/v1/owner_delivery_runs", SUPABASE_URL);
  url.searchParams.set("select", "slug,frame_gzip_base64");
  const response = await fetch(url, { headers: { apikey: SUPABASE_ANON_KEY, Authorization: "Bearer " + session.access_token }, cache: "no-store" });
  if (!response.ok) throw new Error("Couldn't read the old run");
  const rows = await response.json() as { slug?: unknown; frame_gzip_base64?: unknown }[];
  const { data: saved, error } = await supabase.from("fl2_delivery_runs").select("id, source_key").eq("source", "legacy");
  if (error) throw new Error(error.message);
  let changed = false;
  for (const row of rows) {
    if (typeof row.slug !== "string" || typeof row.frame_gzip_base64 !== "string") continue;
    const slug = row.slug;
    const date = /\d{4}-\d{2}-\d{2}$/.exec(slug)?.[0];
    if (!date) continue;
    const bytes = Uint8Array.from(atob(row.frame_gzip_base64), ch => ch.charCodeAt(0));
    const html = await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream("gzip"))).text();
    const plan = planFromPage(html);
    let runId = saved.find(run => run.source_key === slug)?.id;
    if (!runId) {
      runId = await saveRun({ name: "Brooklyn", runDate: date, source: "legacy", sourceKey: slug, plan });
      changed = true;
    }
    const flag = "fl2-legacy-marks:" + slug;
    if (localStorage.getItem(flag)) continue;
    const ids = new Set(packagesOf(plan).map(item => item.id));
    const old = marksFromProgress(localStorage.getItem("brooklyn-run." + date + ".v1"), ids, date + "T12:00:00.000Z");
    // A mark already saved from another phone wins unless the old page's is newer.
    const kept = new Map((await fetchMarks(runId)).map(mark => [mark.packageId, Date.parse(mark.markedAt)]));
    for (const { mark, photoKey } of old) {
      const there = kept.get(mark.packageId);
      if (there !== undefined && there >= Date.parse(mark.markedAt)) continue;
      const photo = photoKey ? await oldPhoto(photoKey) : null;
      push(localStorage, { id: crypto.randomUUID(), userId, tries: 0, op: { kind: "mark", runId, mark, ...(photo ? { photo } : {}) } });
    }
    localStorage.setItem(flag, new Date().toISOString());
    if (old.length) notify();
  }
  return changed;
}

export type Deliveries = {
  status: "loading" | "ready" | "error";
  runs: Run[];
  /** The run under way's saved marks: "ready" once they're on the phone, so nothing is marked over unseen. */
  marksStatus: "loading" | "ready" | "error";
  /** Changes still waiting to go, laid over any run's saved marks so a finished run's report is right too. */
  pending: DeliveryOp[];
  active: Run | null;
  marks: ReadonlyMap<number, Mark>;
  waiting: number;
  failed: string | null;
  add(op: DeliveryOp): void;
  retry(): void;
};

/**
 * The driver's delivery runs and the marks of the one under way. Marks show at once and are kept on the phone until
 * the database has them, so a run carries on with no signal; they go out when signal is back or the app opens again.
 */
export function useDeliveries(): Deliveries {
  const account = useAccount();
  const userId = account.status === "signedIn" ? account.userId : null;
  const queryClient = useQueryClient();
  const runsQuery = useQuery({ queryKey: ["deliveries", userId, "runs"], queryFn: fetchRuns, enabled: !!userId });
  const raw = useSyncExternalStore(
    listener => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => snapshot,
  );
  const waiting = useMemo(() => (raw && userId ? readQueue(localStorage).filter(entry => entry.userId === userId) : []), [raw, userId]);
  // A Finish still waiting to go keeps its run finished, even when the database is read again before it lands.
  const runs = useMemo(() => {
    const finishing = new Map(waiting.flatMap(entry => (entry.op.kind === "finish" ? [[entry.op.runId, entry.op.at] as const] : [])));
    // A new order still waiting to go is the order shown.
    const plans = new Map(waiting.flatMap(entry => (entry.op.kind === "plan" ? [[entry.op.runId, entry.op.plan] as const] : [])));
    return (runsQuery.data ?? []).map(run => {
      const plan = plans.get(run.id) ?? run.plan;
      return !run.finishedAt && finishing.has(run.id) ? { ...run, plan, finishedAt: finishing.get(run.id) ?? null } : { ...run, plan };
    });
  }, [runsQuery.data, waiting]);
  const active = runs.find(run => !run.finishedAt) ?? null;
  const marksQuery = useQuery({ queryKey: ["deliveries", userId, "marks", active?.id], queryFn: () => fetchMarks(active?.id ?? ""), enabled: !!userId && !!active });
  const marks = useMemo(() => (active ? withPending(marksQuery.data ?? [], waiting.map(entry => entry.op), active.id) : new Map<number, Mark>()), [active, marksQuery.data, waiting]);

  const refresh = () => void queryClient.invalidateQueries({ queryKey: ["deliveries", userId] });
  useEffect(() => {
    if (!userId) return;
    const sendNow = () => void sendWaiting(userId, () => void queryClient.invalidateQueries({ queryKey: ["deliveries", userId] }));
    sendNow();
    window.addEventListener("online", sendNow);
    // A send that failed with signal (a slow or busy server) is tried again on its own while anything waits.
    const again = waiting.length ? window.setInterval(() => { if (navigator.onLine) sendNow(); }, 15000) : undefined;
    return () => {
      window.removeEventListener("online", sendNow);
      window.clearInterval(again);
    };
  }, [userId, queryClient, waiting.length]);

  // The first run, from before deliveries were part of the app, is brought in once.
  const loaded = runsQuery.isSuccess;
  const owner = account.status === "signedIn" && account.owner;
  useEffect(() => {
    if (!userId || !loaded || !owner || localStorage.getItem("fl2-legacy-runs-checked")) return;
    let gone = false;
    importOldRuns(userId).then(changed => {
      localStorage.setItem("fl2-legacy-runs-checked", new Date().toISOString());
      if (!gone && changed) void queryClient.invalidateQueries({ queryKey: ["deliveries", userId] });
    }, () => undefined);
    return () => { gone = true; };
  }, [userId, loaded, owner, queryClient]);

  return {
    status: runsQuery.isError && !runsQuery.data ? "error" : runsQuery.data ? "ready" : "loading",
    runs,
    marksStatus: !active || marksQuery.data ? "ready" : marksQuery.isError ? "error" : "loading",
    active,
    marks,
    waiting: waiting.length,
    pending: waiting.map(entry => entry.op),
    failed: waiting.find(entry => entry.lastError)?.lastError ?? null,
    add(op) {
      if (!userId) return;
      push(localStorage, { id: crypto.randomUUID(), userId, op, tries: 0 });
      // The saved copy changes at once too, so nothing flickers back between sending and reading again.
      if (op.kind === "plan") {
        queryClient.setQueryData<Run[]>(["deliveries", userId, "runs"], list => list?.map(run => (run.id === op.runId ? { ...run, plan: op.plan } : run)));
      } else if (op.kind !== "finish") {
        queryClient.setQueryData<Mark[]>(["deliveries", userId, "marks", op.runId], list => (list ? [...withPending(list, [op], op.runId).values()] : list));
      }
      notify();
      if (op.kind === "finish") {
        // The finished run leaves the screen at once, before the database answers.
        queryClient.setQueryData<Run[]>(["deliveries", userId, "runs"], list => list?.map(run => (run.id === op.runId ? { ...run, finishedAt: op.at } : run)));
      }
    },
    retry() {
      if (userId) void sendWaiting(userId, refresh);
      refresh();
    },
  };
}
