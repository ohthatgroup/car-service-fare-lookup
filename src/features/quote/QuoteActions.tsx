import { useState } from "react";
import { LiquidLens, ShareIcon } from "../../ui";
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
      {/* A floating glass bar at the bottom, in thumb reach, over the scrolling page. */}
      <div className="pointer-events-none fixed inset-x-0 bottom-0 z-10 px-4 pb-[calc(env(safe-area-inset-bottom)+0.75rem)]">
        <div className="pointer-events-auto mx-auto max-w-xl">
          {status === "failed" ? (
            <p role="alert" className="glass mb-2 rounded-2xl px-4 py-2.5 text-footnote text-red">The link didn’t save, so it won’t open. Share it again.</p>
          ) : null}
          {/* One glass tray, as iOS 26 groups toolbar buttons; its rim bends the buttons' own edges. */}
          <div className="glass rounded-full p-1.5">
            <LiquidLens radius={999} className="grid grid-cols-2 gap-1.5 rounded-full">
              <button type="button" onClick={() => setAdjusting(true)} className="min-h-12 rounded-full font-semibold text-tint transition-transform active:scale-[0.97]">
                Adjust
              </button>
              <button type="button" onClick={share} className="flex min-h-12 items-center justify-center gap-2 rounded-full bg-tint font-semibold text-white transition-transform active:scale-[0.97]">
                <ShareIcon className="size-5" />
                {status === "copied" ? "Link copied" : "Share"}
              </button>
            </LiquidLens>
          </div>
        </div>
      </div>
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
