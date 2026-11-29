import { useState } from "react";
import { ShareIcon } from "../../ui";
import type { TripType } from "../pricing";
import { shareFare, type PublicFare } from "../share";
import type { Adjustments } from "./adjust";
import { AdjustSheet } from "./AdjustSheet";

type Props = {
  fare: PublicFare;
  trip: TripType | "zone";
  listPrice: number | null;
  hasBreakdown: boolean;
  adjust: Adjustments;
  onAdjust: (value: Adjustments) => void;
};

/** Share the price in one tap, or adjust it first. */
export function QuoteActions({ fare, trip, listPrice, hasBreakdown, adjust, onAdjust }: Props) {
  const [adjusting, setAdjusting] = useState(false);
  const [status, setStatus] = useState<"idle" | "copied" | "failed">("idle");
  const share = () => {
    setStatus("idle");
    shareFare(fare).then(
      result => {
        if (result === "copied") {
          setStatus("copied");
          setTimeout(() => setStatus(current => (current === "copied" ? "idle" : current)), 1600);
        }
      },
      () => setStatus("failed"),
    );
  };
  return (
    <>
      <div className="-mt-3 mb-6 grid grid-cols-2 gap-3">
        <button type="button" onClick={share} className="flex min-h-12 items-center justify-center gap-2 rounded-xl bg-tint font-semibold text-white active:opacity-70">
          <ShareIcon className="size-5" />
          {status === "copied" ? "Link copied" : "Share"}
        </button>
        <button type="button" onClick={() => setAdjusting(true)} className="min-h-12 rounded-xl bg-tint/15 font-semibold text-tint active:opacity-70">
          Adjust
        </button>
      </div>
      {status === "failed" ? (
        <p role="alert" className="-mt-3 mb-6 px-4 text-footnote text-red">The link didn’t save, so it won’t open. Share it again.</p>
      ) : null}
      <AdjustSheet
        open={adjusting}
        onClose={() => setAdjusting(false)}
        trip={trip}
        listPrice={listPrice}
        total={fare.amount}
        hasBreakdown={hasBreakdown}
        value={adjust}
        onChange={onAdjust}
      />
    </>
  );
}
