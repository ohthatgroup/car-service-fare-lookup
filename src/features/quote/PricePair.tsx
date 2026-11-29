import { money } from "../../lib/money";
import type { OwnRate } from "./ownRate";

export type PricePick = "sheet" | "rate";

/**
 * Inside the price card: the sheet price and your rate side by side, each with its take-home. The one picked
 * is the one shared and logged.
 */
export function PricePair({ sheetAmount, rateAmount, rateTakeHome, own, pick, onPick, onEdit }: {
  sheetAmount: string;
  /** Your rate as quoted, with a price you set, waiting and charges; your rate alone when absent. */
  rateAmount?: string;
  rateTakeHome?: number;
  own: Exclude<OwnRate, { status: "hidden" }>;
  pick: PricePick;
  onPick: (pick: PricePick) => void;
  onEdit: () => void;
}) {
  const ready = own.status === "ready";
  return (
    <div role="radiogroup" aria-label="Price to use" className="mt-2 grid grid-cols-2 divide-x divide-separator/60">
      <Option
        label="Fare sheet"
        amount={sheetAmount}
        detail={ready && own.sheetTakeHome != null ? "Take-home ≈ " + money(own.sheetTakeHome) : null}
        checked={pick === "sheet"}
        onClick={() => onPick("sheet")}
      />
      {ready ? (
        <Option
          label="Your rate"
          amount={rateAmount ?? money(own.result.fare)}
          detail={"Take-home ≈ " + money(rateTakeHome ?? own.result.takeHome)}
          checked={pick === "rate"}
          onClick={() => onPick("rate")}
        />
      ) : (
        <button type="button" onClick={onEdit} disabled={own.status === "loading"} className="flex min-h-24 flex-col items-start justify-center pl-4 text-left">
          <span className="text-footnote font-medium text-label-2">Your rate</span>
          <span className="mt-1 font-semibold text-tint">{own.status === "loading" ? "Loading…" : "Add miles and time"}</span>
        </button>
      )}
    </div>
  );
}

function Option({ label, amount, detail, checked, onClick }: { label: string; amount: string; detail: string | null; checked: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={checked}
      onClick={onClick}
      className="group flex min-h-24 flex-col items-start justify-center text-left first:pr-4 last:pl-4"
    >
      <span className="flex items-center gap-1.5 text-footnote font-medium text-label-2 group-aria-checked:text-tint">
        <span aria-hidden="true" className="grid size-4 place-items-center rounded-full border border-label-3 group-aria-checked:border-tint group-aria-checked:bg-tint">
          <span className="size-1.5 rounded-full bg-white opacity-0 group-aria-checked:opacity-100" />
        </span>
        {label}
      </span>
      <span className="mt-1 font-rounded text-[2.5rem] leading-none font-bold tracking-tight tabular-nums text-label-2 group-aria-checked:text-label" aria-live="polite">{amount}</span>
      {detail ? <span className="mt-1 text-footnote text-label-2 tabular-nums">{detail}</span> : null}
    </button>
  );
}
