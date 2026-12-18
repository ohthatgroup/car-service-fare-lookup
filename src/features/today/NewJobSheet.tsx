import { useState } from "react";
import { cleanMoney, MoneyField, Row, Section, Sheet, SuggestField, SwitchRow } from "../../ui";
import { useCatalog } from "../fares";
import { matchingCustomers, savedCustomer, useLedger, workDay, type DriveRow } from "../ledger";
import { StopPicker } from "../quote";
import { DriveRoute } from "./DriveRoute";
import { listedFare, stopFor, type JobDraft } from "./newJob";

/**
 * A new job for the drive being matched: its stops, from what Aximote named where they're on the price list,
 * and its fare, from the price list until one is typed. Nothing is saved until the match is.
 */
export function NewJobSheet({ drive, userId, customers: names, draft, onClose, onAdd }: {
  drive: DriveRow; userId: string; customers: readonly string[]; draft: JobDraft | null; onClose: () => void; onAdd: (draft: JobDraft) => void;
}) {
  const [customer, setCustomer] = useState(draft?.customer ?? "");
  const catalog = useCatalog().data;
  const [id] = useState(() => draft?.id ?? crypto.randomUUID());
  const [pickup, setPickup] = useState(() => draft?.pickup ?? (catalog ? stopFor(catalog, drive.origin) : ""));
  const [destination, setDestination] = useState(() => draft?.destination ?? (catalog ? stopFor(catalog, drive.destination) : ""));
  const listed = (from: string, to: string) => {
    const price = catalog ? listedFare(catalog, from, to) : null;
    return price == null ? "" : String(price);
  };
  const [fare, setFare] = useState(() => (draft ? String(draft.fare) : listed(pickup, destination)));
  // The listed fare follows the stops until a fare is typed.
  const [typed, setTyped] = useState(draft?.typed ?? false);
  const paidAtRide = useLedger().data?.settings.paidAtRide ?? true;
  const [paid, setPaid] = useState(draft?.paid ?? paidAtRide);
  const [picking, setPicking] = useState<"pickup" | "dropoff" | null>(null);
  const amount = parseFloat(fare);
  const ready = !!pickup && !!destination && amount >= 0;

  const pick = (place: string) => {
    const [from, to] = picking === "pickup" ? [place, destination] : [pickup, place];
    setPickup(from);
    setDestination(to);
    if (!typed) setFare(listed(from, to));
    setPicking(null);
  };

  return (
    <Sheet open onClose={onClose} title="New job"
      trailing={<button type="button" disabled={!ready} onClick={() => onAdd({ id, pickup, destination, fare: amount, paid, typed, customer: savedCustomer(names, customer) })} className="min-h-tap px-2 font-semibold text-tint disabled:text-label-3">Add</button>}>
      <DriveRoute drive={drive} userId={userId} className="mb-7" />
      <Section>
        <Row label="Pickup" detail={pickup || undefined} onClick={catalog ? () => setPicking("pickup") : undefined} chevron />
        <Row label="Drop-off" detail={destination || undefined} onClick={catalog ? () => setPicking("dropoff") : undefined} chevron />
      </Section>
      <Section>
        <MoneyField label="Fare" value={fare} onChange={value => { setTyped(true); setFare(cleanMoney(value)); }} />
        <SwitchRow label={drive.business_date === workDay() ? "Paid today" : "Paid that day"} checked={paid} onChange={setPaid} />
      </Section>
      <Section>
        <SuggestField label="Customer" value={customer} onChange={setCustomer} placeholder="None" suggest={typed => matchingCustomers(names, typed)} />
      </Section>
      {catalog ? (
        <StopPicker which={picking ?? "pickup"} open={picking != null} onClose={() => setPicking(null)} catalog={catalog}
          other={(picking === "pickup" ? destination : pickup) || undefined} onPick={pick} />
      ) : null}
    </Sheet>
  );
}
