import { supabase } from "../../lib/supabase";
import type { Json } from "../../lib/database.types";
import { Plan, type Mark, type Run } from "./plan";

/** Runs, newest first. A run whose plan can't be read is left out rather than breaking the screen. */
export async function fetchRuns(): Promise<Run[]> {
  const { data, error } = await supabase.from("fl2_delivery_runs").select("id, name, run_date, finished_at, plan")
    .order("run_date", { ascending: false }).order("created_at", { ascending: false });
  if (error) throw new Error(error.message);
  return data.flatMap(row => {
    const plan = Plan.safeParse(row.plan);
    return plan.success ? [{ id: row.id, name: row.name, runDate: row.run_date, finishedAt: row.finished_at, plan: plan.data }] : [];
  });
}

/** A run's marks, without their photos (those load only for the report). */
export async function fetchMarks(runId: string): Promise<Mark[]> {
  const { data, error } = await supabase.from("fl2_delivery_marks").select("package_id, status, reason, note, retry, has_photo, marked_at").eq("run_id", runId);
  if (error) throw new Error(error.message);
  return data.map(row => ({
    packageId: row.package_id,
    status: row.status === "missed" ? "missed" : "delivered",
    reason: row.reason,
    note: row.note,
    retry: row.retry,
    hasPhoto: !!row.has_photo,
    markedAt: row.marked_at,
  }));
}

/** The photos of a run's marks, by package. */
export async function fetchPhotos(runId: string): Promise<Map<number, string>> {
  const { data, error } = await supabase.from("fl2_delivery_marks").select("package_id, photo").eq("run_id", runId).not("photo", "is", null);
  if (error) throw new Error(error.message);
  return new Map(data.flatMap(row => (row.photo ? [[row.package_id, row.photo] as const] : [])));
}

/** Saves a run once: a second save with the same source and key keeps the first. Returns the run's id. */
export async function saveRun(run: { name: string; runDate: string; source: string; sourceKey: string; plan: Plan }): Promise<string> {
  const row = { name: run.name, run_date: run.runDate, source: run.source, source_key: run.sourceKey, plan: run.plan as unknown as Json };
  const { error } = await supabase.from("fl2_delivery_runs").upsert(row, { onConflict: "user_id,source,source_key", ignoreDuplicates: true });
  if (error) throw new Error(error.message);
  const { data, error: readError } = await supabase.from("fl2_delivery_runs").select("id").eq("source", run.source).eq("source_key", run.sourceKey).single();
  if (readError) throw new Error(readError.message);
  return data.id;
}

/** One change made on the phone, waiting to reach the database. Each is safe to send twice. */
export type DeliveryOp =
  | { kind: "mark"; runId: string; mark: Mark; photo?: string | null }
  | { kind: "unmark"; runId: string; packageId: number }
  | { kind: "clear"; runId: string }
  | { kind: "finish"; runId: string; at: string }
  /** The run's stops in a new order. */
  | { kind: "plan"; runId: string; plan: Plan };

export async function sendOp(op: DeliveryOp): Promise<void> {
  const result = op.kind === "mark"
    ? await supabase.from("fl2_delivery_marks").upsert({
      run_id: op.runId,
      package_id: op.mark.packageId,
      status: op.mark.status,
      reason: op.mark.reason ?? null,
      note: op.mark.note ?? null,
      retry: !!op.mark.retry,
      marked_at: op.mark.markedAt,
      // A photo goes only when it changed, so marking again keeps the one already saved.
      ...(op.photo !== undefined ? { photo: op.photo } : {}),
    }, { onConflict: "run_id,package_id" })
    : op.kind === "unmark" ? await supabase.from("fl2_delivery_marks").delete().eq("run_id", op.runId).eq("package_id", op.packageId)
      : op.kind === "clear" ? await supabase.from("fl2_delivery_marks").delete().eq("run_id", op.runId)
        : op.kind === "plan" ? await supabase.from("fl2_delivery_runs").update({ plan: op.plan as unknown as Json }).eq("id", op.runId)
          : await supabase.from("fl2_delivery_runs").update({ finished_at: op.at }).eq("id", op.runId);
  if (result.error) throw new Error(result.error.message);
}

/** The marks as the phone sees them: what the database has, with the changes still waiting laid over in order. */
export function withPending(saved: readonly Mark[], ops: readonly DeliveryOp[], runId: string): Map<number, Mark> {
  const marks = new Map(saved.map(mark => [mark.packageId, mark]));
  for (const op of ops) {
    if (op.runId !== runId) continue;
    if (op.kind === "mark") marks.set(op.mark.packageId, { ...op.mark, hasPhoto: op.photo !== undefined ? !!op.photo : marks.get(op.mark.packageId)?.hasPhoto ?? false });
    else if (op.kind === "unmark") marks.delete(op.packageId);
    else if (op.kind === "clear") marks.clear();
  }
  return marks;
}

/** The run's link for whoever the driver delivers for: made once, then the same link each time. */
export async function runLink(runId: string): Promise<string> {
  const { data, error } = await supabase.from("fl2_delivery_links").select("code").eq("run_id", runId).maybeSingle();
  if (error) throw new Error(error.message);
  let code = data?.code;
  if (!code) {
    code = [...crypto.getRandomValues(new Uint8Array(16))].map(b => b.toString(16).padStart(2, "0")).join("");
    const { error: saveError } = await supabase.from("fl2_delivery_links").insert({ code, run_id: runId });
    if (saveError) throw new Error(saveError.message);
  }
  return location.origin + "/run/" + code;
}

/** Hands the link to the phone's share sheet, or copies it where there's none. Resolves to what happened. */
export async function shareLink(url: string, title: string): Promise<"shared" | "copied" | "cancelled"> {
  if (navigator.share) {
    try {
      await navigator.share({ url, title });
      return "shared";
    } catch (error) {
      if (error instanceof DOMException && error.name === "AbortError") return "cancelled";
    }
  }
  await navigator.clipboard.writeText(url);
  return "copied";
}
