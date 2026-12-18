import { useQuery } from "@tanstack/react-query";
import { useLedger } from "../ledger";
import type { Period } from "./totals";
import { workWeekDates } from "./totals";

/**
 * The work week opens at Saturday nightfall and closes at Friday candle lighting, for the zip set in
 * Settings > Day (Crown Heights, 11233, unless set), from Hebcal, as the old app did. Without signal the week
 * falls back to Saturday-Friday dates.
 */
export async function fetchWorkWeek(start: string, end: string, zip = "11233"): Promise<{ opens: number; closes: number }> {
  const base = new URL("https://www.hebcal.com/hebcal");
  base.search = new URLSearchParams({ v: "1", cfg: "json", c: "on", geo: "zip", zip, b: "18", start, end }).toString();
  const nightfall = new URL(base);
  nightfall.searchParams.set("M", "on");
  base.searchParams.set("m", "42");
  const results = await Promise.all([nightfall, base].map(async url => {
    const response = await fetch(url, { signal: AbortSignal.timeout(12000) });
    if (!response.ok) throw new Error("Shabbos times unavailable");
    return ((await response.json()) as { items?: { category: string; date: string }[] }).items ?? [];
  }));
  const times = (category: string, date: string) => results.flat()
    .filter(item => item.category === category && item.date.startsWith(date + "T"))
    .map(item => Date.parse(item.date)).filter(Number.isFinite);
  const opens = Math.min(...times("havdalah", start));
  const closes = Math.max(...times("candles", end));
  if (!Number.isFinite(opens) || !Number.isFinite(closes)) throw new Error("Incomplete Shabbos times");
  return { opens, closes };
}

export function useWorkWeek(date: string): { period: Period; byDates: boolean } {
  const { start, end } = workWeekDates(date);
  const zip = useLedger().data?.settings.shabbosZip ?? "11233";
  const zmanim = useQuery({
    queryKey: ["zmanim", start, zip],
    queryFn: () => fetchWorkWeek(start, end, zip),
    staleTime: Infinity,
    gcTime: 30 * 24 * 60 * 60 * 1000,
    retry: 1,
  });
  return zmanim.data
    ? { period: { start, end, opens: zmanim.data.opens, closes: zmanim.data.closes }, byDates: false }
    : { period: { start, end }, byDates: true };
}
