import { useState } from "react";
import { Glass, MoreMenu, ShareIcon, type MenuItem } from "../../ui";
import type { PriceKey } from "../pricing";
import { shareFare, type PublicFare } from "../share";
import type { Adjustments } from "./adjust";
import { AdjustSheet } from "./AdjustSheet";
import { LogJobSheet, type Logged } from "./LogJobSheet";
import { useLedger, useOutbox } from "../ledger";

type Props = {
  fare: PublicFare;
  trip: PriceKey;
  listPrice: number | null;
  listLabel: string;
  perHour?: number | null;
  hasBreakdown: boolean;
  adjust: Adjustments;
  onAdjust: (value: Adjustments) => void;
  /** For the owner: the price to log as a job, or null if it isn't one dollar amount. Absent for everyone else. */
  logFare?: number | null;
  /** More things to do with this quote, after Adjust and Log job, in the More menu. */
  more?: MenuItem[];
  /** False where the price and add-ons are edited on the quote itself: no Adjust price sheet. */
  adjustable?: boolean;
  /** The main button's words, such as "Save and share". */
  shareLabel?: string;
  /** Runs beside the share, such as saving the price. Started in the same tap, since the share sheet needs it. */
  alongShare?: () => Promise<unknown>;
};

/** Share is the one action on the bar; Adjust, Log job and the rest are one tap away in More. */
export function QuoteActions({ fare, trip, listPrice, listLabel, perHour, hasBreakdown, adjust, onAdjust, logFare, more = [], adjustable = true, shareLabel = "Share", alongShare }: Props) {
  const [adjusting, setAdjusting] = useState(false);
  const [logging, setLogging] = useState(0);
  const [logged, setLogged] = useState<Logged | null>(null);
  const [status, setStatus] = useState<"idle" | "copied" | "failed" | "unsaved">("idle");
  const outbox = useOutbox();
  const canLog = logFare !== undefined;
  // The owner's fares carry their vehicle, as before.
  const settings = useLedger().data?.settings;
  const vehicle = settings?.vehicle;
  const photo = vehicle?.photo && /^data:image\/jpeg;base64,[A-Za-z0-9+/]+={0,2}$/.test(vehicle.photo) && vehicle.photo.length <= 120_000 ? vehicle.photo : null;
  const share = () => {
    setStatus("idle");
    alongShare?.().catch(() => setStatus("unsaved"));
    shareFare(vehicle?.name || photo ? { ...fare, vehicle: { name: vehicle?.name || null, photo } } : fare, undefined, settings?.minivanLabel).then(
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
          {status === "unsaved" ? (
            <p role="alert" data-glass-host="" className="glass mb-2 rounded-2xl px-4 py-2.5 text-footnote text-red"><Glass still />Your price didn’t save. Try again.</p>
          ) : null}
          {status === "failed" ? (
            <p role="alert" data-glass-host="" className="glass mb-2 rounded-2xl px-4 py-2.5 text-footnote text-red"><Glass still />Link didn’t save. Share again.</p>
          ) : null}
          {canLog && (logged || outbox.waiting) ? (
            <p role="status" data-glass-host="" className="glass mb-2 rounded-2xl px-4 py-2.5 text-footnote">
              <Glass still />
              {outbox.waiting
                ? (outbox.waiting === 1 ? "1 job" : outbox.waiting + " jobs") + " waiting to send"
                : logged === "sent" ? "Job logged" : "Job saved"}
            </p>
          ) : null}
          <div data-glass-host="" className="glass flex items-center gap-1 rounded-full p-1">
            <Glass still />
            <MoreMenu
              items={[
                ...(adjustable ? [{ label: "Adjust price", onSelect: () => setAdjusting(true) }] : []),
                ...(canLog ? [{ label: "Log job", onSelect: () => { setLogged(null); setLogging(count => count + 1); } }] : []),
                // The quote's own items start a new group, after the menu's actions.
                ...more.map((item, index) => (index === 0 && (adjustable || canLog) ? { ...item, group: true } : index === 0 ? { ...item, group: false } : item)),
              ]}
            />
            <button type="button" onClick={share} data-glass-host="" className="glass-tint flex min-h-12 flex-1 items-center justify-center gap-2 rounded-full font-semibold">
              <Glass tinted />
              <ShareIcon className="size-5" />
              {status === "copied" ? "Copied" : shareLabel}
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
      {adjustable ? <AdjustSheet
        open={adjusting}
        onClose={() => setAdjusting(false)}
        trip={trip}
        listPrice={listPrice}
        listLabel={listLabel}
        total={fare.amount}
        perHour={perHour}
        hasBreakdown={hasBreakdown}
        value={adjust}
        onChange={onAdjust}
      /> : null}
    </>
  );
}
