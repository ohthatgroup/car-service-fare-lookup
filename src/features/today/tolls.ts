import type { ExpenseRow } from "../ledger";

/**
 * Plain names for the tolls on E-ZPass statements. Notes name a crossing either in words ("Bronx-Whitestone Bridge")
 * or by the statement's agency and plaza code ("MTAB&T BWB"). Only the note's first line is read: later lines can
 * mention another crossing.
 */
const TOLLS: [RegExp, string][] = [
  [/Whitestone|\bBWB\b/i, "Bronx-Whitestone"],
  [/Throgs|\bTNB\b/i, "Throgs Neck"],
  [/\bRFK\b|Triborough|\bRKB\b/i, "RFK"],
  [/Verrazz?ano|\bVNB\b/i, "Verrazzano"],
  [/Carey|Battery Tunnel|\bHCT\b/i, "Hugh Carey Tunnel"],
  [/Queens.Midtown|\bQMT\b/i, "Queens-Midtown Tunnel"],
  [/Marine Parkway|\bMPB\b/i, "Marine Parkway"],
  [/Cross Bay|\bCBB\b/i, "Cross Bay"],
  [/Henry Hudson|\bHHB\b/i, "Henry Hudson"],
  [/George Washington|\bGWB\b|\bGWU\b|\bGWL\b/i, "George Washington"],
  [/Holland|PANYNJ HT\b/i, "Holland Tunnel"],
  [/Lincoln Tunnel|PANYNJ LT\b/i, "Lincoln Tunnel"],
  [/Outerbridge|\bOBX\b/i, "Outerbridge"],
  [/Goethals|\bGBX\b/i, "Goethals"],
  [/Bayonne|\bBBX\b/i, "Bayonne"],
  [/Cuomo|Tappan Zee|\bMCB\b/i, "Cuomo Bridge"],
  [/NYSTA YK\b|Yonkers/i, "Thruway Yonkers"],
  [/\bNYSTA\b|Thruway/i, "Thruway"],
  [/\bCBDTP\b|\bCRZ\b|Congestion/i, "Congestion zone"],
  [/\bNJTP\b|NJ Turnpike|New Jersey Turnpike/i, "NJ Turnpike"],
  [/\bGSP\b|Garden State/i, "Garden State Pkwy"],
];

export const OTHER_TOLL = "Other";

export function tollName(notes: string | null): string {
  const line = (notes ?? "").split("\n")[0] ?? "";
  return TOLLS.find(([pattern]) => pattern.test(line))?.[1] ?? OTHER_TOLL;
}

/** The tolls actually paid: rows with an amount, not the zero placeholders of a day with none. */
export function paidTolls(expenses: readonly ExpenseRow[]): ExpenseRow[] {
  return expenses.filter(row => row.category === "toll" && row.amount > 0);
}

export type TollGroup = { key: string; title: string; total: number; rows: ExpenseRow[] };

/** Tolls by day, newest first, or by toll, the costliest first. Crossings in a group are newest first. */
export function groupTolls(rows: readonly ExpenseRow[], by: "day" | "toll", dayTitle: (date: string) => string): TollGroup[] {
  const groups = new Map<string, ExpenseRow[]>();
  const sorted = [...rows].sort((a, b) => b.business_date.localeCompare(a.business_date));
  for (const row of sorted) {
    const key = by === "day" ? row.business_date : tollName(row.notes);
    groups.set(key, [...(groups.get(key) ?? []), row]);
  }
  const list = [...groups].map(([key, list]) => ({
    key, title: by === "day" ? dayTitle(key) : key, rows: list,
    total: Math.round(list.reduce((sum, row) => sum + row.amount, 0) * 100) / 100,
  }));
  if (by === "toll") list.sort((a, b) => (a.key === OTHER_TOLL ? 1 : 0) - (b.key === OTHER_TOLL ? 1 : 0) || b.total - a.total);
  return list;
}
