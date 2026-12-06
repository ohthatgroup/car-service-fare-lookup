import { useState } from "react";
import { Row, SearchField, Section, Sheet } from "../../ui";
import { customerKey, tidyCustomer, type Ledger } from "../ledger";

/** One customer to pick: its key (customerKey, "" for rides with no customer) and its name as last written. */
export type CustomerOption = { key: string; name: string };

/** The customers with rides between two days, A to Z, then rides with no customer when there are any. */
export function customerOptions(ledger: Ledger, start: string, end: string): CustomerOption[] {
  const names = new Map<string, { name: string; date: string }>();
  let none = false;
  for (const job of ledger.jobs) {
    if (job.status !== "completed" || job.business_date < start || job.business_date > end) continue;
    const name = tidyCustomer(job.customer);
    if (!name) {
      none = true;
      continue;
    }
    const seen = names.get(customerKey(name));
    if (!seen || job.business_date >= seen.date) names.set(customerKey(name), { name, date: job.business_date });
  }
  const options = [...names].map(([key, { name }]) => ({ key, name })).sort((a, b) => a.name.localeCompare(b.name, "en", { sensitivity: "base" }));
  return none ? [...options, { key: "", name: "No customer" }] : options;
}

/** What the Customers row reads: All, None, the one name, or how many. */
export function customersLabel(options: readonly CustomerOption[], picked: ReadonlySet<string> | null): string {
  if (!picked) return "All";
  if (!picked.size) return "None";
  if (picked.size === 1) return options.find(option => picked.has(option.key))?.name ?? "1 customer";
  return picked.size + " customers";
}

/** Which customers a report covers: all of them (null), or the ones ticked. */
export function CustomersSheet({ options, picked, onChange, onClose }: {
  options: readonly CustomerOption[]; picked: ReadonlySet<string> | null; onChange: (next: Set<string> | null) => void; onClose: () => void;
}) {
  const [query, setQuery] = useState("");
  const on = (key: string) => !picked || picked.has(key);
  const all = options.every(option => on(option.key));
  const toggle = (key: string) => {
    const next = new Set(picked ?? options.map(option => option.key));
    if (next.has(key)) next.delete(key);
    else next.add(key);
    onChange(options.every(option => next.has(option.key)) ? null : next);
  };
  const typed = query.trim().toLowerCase();
  const shown = typed ? options.filter(option => option.name.toLowerCase().includes(typed)) : options;
  return (
    <Sheet open onClose={onClose} title="Customers" closeLabel="Done">
      {options.length > 6 ? <SearchField value={query} onChange={setQuery} placeholder="Search" label="Search customers" /> : null}
      <Section>
        <Row label={all ? "Unselect all" : "Select all"} tint chevron={false} onClick={() => onChange(all ? new Set() : null)} />
      </Section>
      <Section>
        {shown.length ? shown.map(option => (
          <button key={option.key} type="button" role="checkbox" aria-checked={on(option.key)} onClick={() => toggle(option.key)}
            className="flex min-h-tap w-full items-center gap-3 px-4 text-left active:bg-fill">
            <span className={"min-w-0 flex-1 wrap-anywhere" + (option.key ? "" : " text-label-2")}>{option.name}</span>
            <span aria-hidden="true" className="w-5 text-tint">{on(option.key) ? "✓" : ""}</span>
          </button>
        )) : <Row label={options.length ? "No match" : "No rides"} />}
      </Section>
    </Sheet>
  );
}
