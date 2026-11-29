import { money } from "../../lib/money";
import type { OwnRate } from "./ownRate";

export type PricePick = "sheet" | "rate";

/** The sheet price and your rate side by side; the one picked is the one shared and logged. */
export function PricePair({ sheetAmount, own, pick, onPick, onEdit }: {
  sheetAmount: string;
  own: Exclude<OwnRate, { status: "hidden" }>;
  pick: PricePick;
  onPick: (pick: PricePick) => void;
  onEdit: () => void;
}) {
  const ready = own.status === "ready";
  return (
    <section className="-mt-3 mb-6">
      <div role="radiogroup" aria-label="Price to use" className="grid grid-cols-2 gap-3">
        <Tile
          label="Fare sheet"
          amount={sheetAmount}
          detail={ready && own.sheetTakeHome != null ? "Take-home " + money(own.sheetTakeHome) : null}
          checked={pick === "sheet"}
          onClick={() => onPick("sheet")}
        />
        {ready ? (
          <Tile
            label="Your rate"
            amount={money(own.result.fare)}
            detail={"Take-home " + money(own.result.takeHome)}
            checked={pick === "rate"}
            onClick={() => onPick("rate")}
          />
        ) : (
          <button type="button" onClick={onEdit} disabled={own.status === "loading"} className="flex min-h-24 flex-col items-start justify-center rounded-card bg-surface px-4 py-3 text-left">
            <span className="text-footnote font-medium text-label-2">Your rate</span>
            <span className="mt-1 font-semibold text-tint">{own.status === "loading" ? "Loading your costs…" : "Add miles and time"}</span>
          </button>
        )}
      </div>
      {ready ? (
        <p className="mt-2 px-4 text-footnote text-label-2">
          {(own.from.kind === "job" ? "Miles and time from your " + shortDate(own.from.date) + " job" : "Miles and time you entered") + ". Take-home is an estimate. "}
          <button type="button" onClick={onEdit} className="font-medium text-tint">Edit</button>
        </p>
      ) : null}
    </section>
  );
}

function Tile({ label, amount, detail, checked, onClick }: { label: string; amount: string; detail: string | null; checked: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={checked}
      onClick={onClick}
      className="flex min-h-24 flex-col items-start justify-center rounded-card bg-surface px-4 py-3 text-left outline-2 -outline-offset-2 outline-transparent aria-checked:outline-tint"
    >
      <span className="text-footnote font-medium text-label-2">{label}</span>
      <span className="mt-0.5 font-rounded text-title2 font-bold tabular-nums">{amount}</span>
      {detail ? <span className="text-footnote text-label-2 tabular-nums">{detail}</span> : null}
    </button>
  );
}

function shortDate(iso: string): string {
  const [y, m, d] = iso.split("-").map(Number);
  if (!y || !m || !d) return iso;
  return new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", timeZone: "UTC" }).format(new Date(Date.UTC(y, m - 1, d)));
}
