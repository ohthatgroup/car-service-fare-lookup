import type { JobRow } from "./types";

/** A customer's name as typed, tidied: no spaces at the ends or doubled between words. */
export const tidyCustomer = (name: string | null | undefined) => (name ?? "").trim().replace(/\s+/g, " ");

/** The key a customer is matched by, whatever the case or spacing: "david  COHEN" and "David Cohen" are one customer. "" for none. */
export const customerKey = (name: string | null | undefined) => tidyCustomer(name).toLowerCase();

/** Every customer on the driver's rides, once each, as last written, A to Z. */
export function customerNames(jobs: readonly Pick<JobRow, "customer" | "business_date">[]): string[] {
  const latest = new Map<string, { name: string; date: string }>();
  for (const job of jobs) {
    const name = tidyCustomer(job.customer);
    if (!name) continue;
    const key = name.toLowerCase();
    const seen = latest.get(key);
    if (!seen || job.business_date >= seen.date) latest.set(key, { name, date: job.business_date });
  }
  return [...latest.values()].map(entry => entry.name).sort((a, b) => a.localeCompare(b, "en", { sensitivity: "base" }));
}

/**
 * The names that fit what's typed, in any case and from any part: "cohen" finds "David Cohen". Names whose first or
 * any later word starts with it come first, then names that only contain it. The name already typed in full isn't offered.
 */
export function matchingCustomers(names: readonly string[], typed: string, limit = 5): string[] {
  const query = customerKey(typed);
  if (!query) return [];
  const starts: string[] = [];
  const contains: string[] = [];
  for (const name of names) {
    const key = name.toLowerCase();
    if (key === query) continue;
    if (key.startsWith(query) || key.includes(" " + query)) starts.push(name);
    else if (key.includes(query)) contains.push(name);
  }
  return [...starts, ...contains].slice(0, limit);
}

/** What's saved for a typed customer: the existing name's own spelling when it's one already used, else the name as typed, tidied. */
export function savedCustomer(names: readonly string[], typed: string): string | null {
  const name = tidyCustomer(typed);
  if (!name) return null;
  return names.find(existing => existing.toLowerCase() === name.toLowerCase()) ?? name;
}
