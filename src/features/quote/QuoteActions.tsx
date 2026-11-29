import { useState } from "react";
import { ShareIcon } from "../../ui";
import type { TripType } from "../pricing";
import { shareFare, type PublicFare } from "../share";
import type { Adjustments } from "./adjust";
import { AdjustSheet } from "./AdjustSheet";
import { LogJobSheet, type Logged } from "./LogJobSheet";
import { useLedger, useOutbox } from "../ledger";

type Props = {
  fare: PublicFare;
  trip: TripType | "zone";
  listPrice: number | null;
  hasBreakdown: boolean;
  adjust: Adjustments;
  onAdjust: (value: Adjustments) => void;
  /** For the owner: the price to log as a job, or null if it isn't one dollar amount. Absent for everyone else. */
  logFare?: number | null;
};

/** Share the price in one tap, or adjust it first. */
export function QuoteActions({ fare, trip, listPrice, hasBreakdown, adjust, onAdjust, logFare }: Props) {
  const [adjusting, setAdjusting] = useState(false);
  const [logging, setLogging] = useState(0);
  const [logged, setLogged] = useState<Logged | null>(null);
  const [status, setStatus] = useState<"idle" | "copied" | "failed">("idle");
  const outbox = useOutbox();
  const canLog = logFare !== undefined;
  // The owner's fares carry their vehicle, as before.
  const vehicle = useLedger().data?.settings.vehicle;
  const photo = vehicle?.photo && /^data:image\/jpeg;base64,[A-Za-z0-9+/]+={0,2}$/.test(vehicle.photo) && vehicle.photo.length <= 120_000 ? vehicle.photo : null;
  const share = () => {
    setStatus("idle");
    shareFare(vehicle?.name || photo ? { ...fare, vehicle: { name: vehicle?.name || null, photo } } : fare).then(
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
      <div className="pointer-events-none fixed inset-x-0 bottom-0 z-10 px-4 pb-[calc(env(safe-area-inset-bottom)+0.5rem+var(--tab-bar,0px))]">
        <div className="pointer-events-auto mx-auto max-w-xl">
          {status === "failed" ? (
            <p role="alert" className="glass mb-2 rounded-2xl px-4 py-2.5 text-footnote text-red">Link didn’t save. Share again.</p>
          ) : null}
          {canLog && (logged || outbox.waiting) ? (
            <p role="status" className="glass mb-2 rounded-2xl px-4 py-2.5 text-footnote">
              {outbox.waiting
                ? (outbox.waiting === 1 ? "1 job" : outbox.waiting + " jobs") + " waiting to send"
                : logged === "sent" ? "Job logged" : "Job saved"}
            </p>
          ) : null}
          {/* One glass capsule holding the actions, as an iOS 26 toolbar group; Share is the tinted one. */}
          <div className="glass flex items-center gap-1 rounded-full p-1">
            <button type="button" onClick={() => setAdjusting(true)} className="min-h-12 flex-1 rounded-full font-semibold text-tint transition-colors active:bg-fill">
              Adjust
            </button>
            {canLog ? (
              <button type="button" onClick={() => { setLogged(null); setLogging(count => count + 1); }} className="min-h-12 flex-1 rounded-full font-semibold text-tint transition-colors active:bg-fill">
                Log job
              </button>
            ) : null}
            <button type="button" onClick={share} className="glass-tint flex min-h-12 flex-[1.4] items-center justify-center gap-2 rounded-full font-semibold transition-transform active:scale-[0.97]">
              <ShareIcon className="size-5" />
              {status === "copied" ? "Link copied" : "Share"}
            </button>
          </div>
        </div>
      </div>
      {canLog ? (
        <LogJobSheet
          key={logging}
          open={logging > 0}
          onClose={() => setLogging(0)}
          from={fare.from ?? ""}
          to={fare.to ?? ""}
          fare={logFare ?? null}
          onLogged={result => {
            setLogged(result);
            setTimeout(() => setLogged(current => (current === result ? null : current)), 2400);
          }}
        />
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
