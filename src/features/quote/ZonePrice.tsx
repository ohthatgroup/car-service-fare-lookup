import { Section } from "../../ui";
import type { ZoneGrid } from "../fares";
import { plainPrice } from "../../lib/money";
import { useLedger } from "../ledger";
import { quoteAmount, zoneQuote } from "../pricing";
import type { Adjustments } from "./adjust";
import { PriceHero } from "./PriceHero";
import { QuoteActions } from "./QuoteActions";

/** The Flatbush zone grid: pick the street and the cross street. Native selects give the iOS wheel. */
export function ZonePrice({ grid, label, row, col, onChange, adjust, onAdjust }: {
  grid: ZoneGrid; label: string; row: string | undefined; col: string | undefined;
  onChange: (change: { gr?: string; gc?: string }) => void;
  adjust: Adjustments; onAdjust: (value: Adjustments) => void;
}) {
  const r = row && grid.rows.includes(row) ? row : grid.rows[0];
  const c = col && grid.cols.includes(col) ? col : grid.cols[0];
  const printed = r && c ? grid.price(r, c) : undefined;
  const quote = printed ? zoneQuote(printed, adjust.customPrice, adjust.extras) : null;
  const amount = quote ? quoteAmount(quote) : "—";
  const lines = quote ? quote.lines.filter(line => line.label !== "List price") : [];
  const owner = useLedger().userId != null;
  return (
    <>
      <PriceHero amount={amount} caption={label} lines={lines} />
      {quote ? (
        <QuoteActions
          fare={{ from: grid.base, to: label + " · " + r + " × " + c, amount, lines: adjust.shareBreakdown ? lines : [], basis: quote.lines.some(line => line.label === "List price") ? { source: "custom" } : { source: "zone", price: plainPrice(printed ?? "") } }}
          trip="zone"
          listPrice={printed ? plainPrice(printed) : null}
          listLabel="Zone fare"
          hasBreakdown={lines.length > 1}
          adjust={adjust}
          onAdjust={onAdjust}
          logFare={owner ? quote.total : undefined}
        />
      ) : null}
      <Section header="Where in the zone">
        <ZoneSelect label="Street or avenue" value={r} options={grid.rows} onChange={value => onChange({ gr: value })} />
        <ZoneSelect label="Cross street" value={c} options={grid.cols} onChange={value => onChange({ gc: value })} />
      </Section>
    </>
  );
}

function ZoneSelect({ label, value, options, onChange }: { label: string; value: string | undefined; options: string[]; onChange: (value: string) => void }) {
  return (
    <label className="flex min-h-tap items-center gap-3 px-4">
      <span className="flex-1">{label}</span>
      <select value={value} onChange={event => onChange(event.target.value)} className="max-w-[55%] appearance-none bg-transparent text-right text-label-2 outline-none">
        {options.map(option => <option key={option}>{option}</option>)}
      </select>
    </label>
  );
}
