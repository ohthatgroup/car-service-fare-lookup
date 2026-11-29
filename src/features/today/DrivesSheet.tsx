import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useId, useState } from "react";
import { supabase } from "../../lib/supabase";
import { Row, Section, Sheet } from "../../ui";
import type { Ledger } from "../ledger";
import { DRIVE_KINDS, matchDrives, nyDayRange, tripFuelCost, type AximoteTrip, type DriveKind, type Proposal } from "./drives";
import { hoursLabel } from "./format";
import { jobDrives } from "./totals";

async function fetchTrips(date: string): Promise<AximoteTrip[]> {
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  if (!token) throw new Error("Sign in again to get drives.");
  const response = await fetch("/api/aximote?" + new URLSearchParams(nyDayRange(date)).toString(), { headers: { Authorization: "Bearer " + token }, cache: "no-store" });
  if (!response.ok) {
    const body = (await response.json().catch(() => null)) as { error?: string } | null;
    throw new Error(body?.error ?? (response.status === 403 ? "Drives are only for the owner's account." : "Aximote didn’t answer. Try again."));
  }
  return ((await response.json()) as { trips: AximoteTrip[] }).trips;
}

type Choice = { jobId: string | null; kind: DriveKind | null };

/**
 * The day's drives from Aximote, matched to the day's jobs. The driver confirms or changes each match and
 * saves; the drives fill in each job's working time.
 */
export function DrivesSheet({ open, onClose, date, ledger, userId }: { open: boolean; onClose: () => void; date: string; ledger: Ledger; userId: string }) {
  const queryClient = useQueryClient();
  const trips = useQuery({ queryKey: ["aximote", date], queryFn: () => fetchTrips(date), enabled: open, staleTime: 60_000, retry: false });
  const jobs = ledger.jobs.filter(job => job.business_date === date && job.status === "completed");
  const proposals = trips.data ? matchDrives(trips.data, jobs, ledger.drives) : [];
  const [choices, setChoices] = useState<Record<string, Choice>>({});
  const [saving, setSaving] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const choice = (p: Proposal): Choice => choices[p.trip.source_key] ?? { jobId: p.jobId, kind: p.kind };
  const time = new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", hour: "numeric", minute: "2-digit" });
  const toSave = proposals.filter(p => !p.recorded && (choice(p).kind === "personal" || (choice(p).jobId && choice(p).kind)));

  const save = async () => {
    setSaving(true);
    setProblem(null);
    try {
      const rows = toSave.map(p => {
        const c = choice(p);
        const t = p.trip;
        return {
          user_id: userId, business_date: date, source: "aximote", source_key: t.source_key, started_at: t.started_at, ended_at: t.ended_at,
          distance_mi: t.distance_mi, duration_minutes: t.duration_minutes, origin: t.origin, destination: t.destination,
          category: c.kind ?? "unclassified", job_id: c.kind === "personal" ? null : c.jobId,
          fuel_gallons: t.fuel_gallons, reported_fuel_cost: tripFuelCost(t, ledger.settings.gasPrice),
          fuel_rate_gal_per_100_mi: t.fuel_gallons != null && t.distance_mi ? Math.round((t.fuel_gallons / t.distance_mi) * 100 * 10_000) / 10_000 : null,
        };
      });
      const { error } = await supabase.from("fl2_segments").upsert(rows, { onConflict: "user_id,source,source_key", ignoreDuplicates: true });
      if (error) throw new Error(error.message);
      const keys = rows.map(row => row.source_key);
      const saved = await supabase.from("fl2_segments").select("id,source_key,job_id,duration_minutes,category").eq("user_id", userId).in("source_key", keys);
      if (saved.error) throw new Error(saved.error.message);
      // Each job with new drives: its drives become its working time (plus any waiting already recorded).
      for (const job of jobs) {
        const added = (saved.data ?? []).filter(row => row.job_id === job.id && row.category !== "personal");
        if (!added.length || job.fare == null) continue;
        const existing = jobDrives(job, ledger.drives);
        const ids = [...new Set([...existing.map(drive => drive.id), ...added.map(row => row.id)])];
        const driving = [...existing.map(drive => drive.duration_minutes ?? 0), ...added.map(row => Number(row.duration_minutes ?? 0))].reduce((a, b) => a + b, 0);
        const { error: actualsError } = await supabase.rpc("fl2_save_actuals", {
          p_job: job.id, p_fare: job.fare, p_driving: Math.round(driving * 1000) / 1000, p_waiting: job.waiting_minutes ?? 0, p_drives: ids,
          p_paid_on: null as unknown as string, p_rate: job.rental_hourly_snapshot as number, p_rental: job.rental_id as string, p_expected_status: job.status,
        });
        if (actualsError) throw new Error(actualsError.message);
      }
      await queryClient.invalidateQueries({ queryKey: ["ledger"] });
      await queryClient.invalidateQueries({ queryKey: ["aximote", date] });
      setChoices({});
      onClose();
    } catch (error) {
      setProblem(error instanceof Error ? error.message : "Saving didn’t work. Try again.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="Drives"
      trailing={toSave.length ? <button type="button" disabled={saving} onClick={() => void save()} className="min-h-tap px-2 font-semibold text-tint disabled:text-label-3">Save</button> : undefined}
    >
      {trips.isLoading ? <p className="px-4 py-6 text-center text-label-2">Getting drives from Aximote…</p> : null}
      {trips.isError ? <p role="alert" className="px-4 py-6 text-center text-label-2">{trips.error.message}</p> : null}
      {trips.data && !proposals.length ? <p className="px-4 py-6 text-center text-label-2">No drives on Aximote for this day.</p> : null}
      {proposals.length ? (
        <Section footer={problem ?? "Matched by when each job was logged: drives that ended before it belong to it. Change any that are wrong."}>
          {proposals.map(p => (
            <TripRow key={p.trip.source_key} proposal={p} choice={choice(p)} jobs={jobs} time={time.format(new Date(p.trip.started_at))}
              onChange={c => setChoices(current => ({ ...current, [p.trip.source_key]: c }))} />
          ))}
        </Section>
      ) : null}
    </Sheet>
  );
}

function TripRow({ proposal, choice, jobs, time, onChange }: {
  proposal: Proposal; choice: Choice; jobs: Ledger["jobs"]; time: string; onChange: (choice: Choice) => void;
}) {
  const { trip, recorded } = proposal;
  const jobId = useId();
  const kindId = useId();
  const facts = [time, trip.distance_mi != null ? Math.round(trip.distance_mi * 10) / 10 + " mi" : null, trip.duration_minutes != null ? hoursLabel(trip.duration_minutes / 60) : null,
    [trip.origin, trip.destination].filter(Boolean).join(" → ") || null].filter(Boolean).join(" · ");
  if (recorded) return <Row label={facts} detail="Saved" />;
  return (
    <div className="px-4 py-2.5">
      <p className="text-subhead">{facts}</p>
      <div className="mt-1.5 flex gap-2">
        <label htmlFor={jobId} className="sr-only">Job</label>
        <select id={jobId} value={choice.kind === "personal" ? "" : (choice.jobId ?? "")} disabled={choice.kind === "personal"}
          onChange={event => onChange({ jobId: event.target.value || null, kind: choice.kind ?? "passenger" })}
          className="min-h-9 flex-1 rounded-lg bg-fill px-2 text-subhead text-tint disabled:text-label-3">
          <option value="">No job</option>
          {jobs.map(job => <option key={job.id} value={job.id}>{[job.pickup, job.destination].filter(Boolean).join(" → ") || "Job"}</option>)}
        </select>
        <label htmlFor={kindId} className="sr-only">Kind of drive</label>
        <select id={kindId} value={choice.kind ?? ""} onChange={event => onChange({ jobId: choice.jobId, kind: (event.target.value || null) as DriveKind | null })}
          className="min-h-9 flex-1 rounded-lg bg-fill px-2 text-subhead text-tint">
          <option value="">Not sure</option>
          {Object.entries(DRIVE_KINDS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </select>
      </div>
    </div>
  );
}
