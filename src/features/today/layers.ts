import type { DayCost, DriveRow, ExpenseRow, PaymentRow, PurchaseRow } from "../ledger";
import type { AddKind } from "./AddSheet";

/** Everything Today can open, as sheets stacked one on another: the newest is on top. */
export type Layer =
  | { kind: "job"; id: string }
  | { kind: "entry"; entry: AddKind; jobId?: string; rentalId?: string; date: string }
  | { kind: "payment"; payment: PaymentRow }
  | { kind: "cost"; expense: ExpenseRow }
  | { kind: "dayCost"; cost: DayCost; date: string }
  | { kind: "purchase"; purchase: PurchaseRow }
  | { kind: "drive"; drive: DriveRow | null; date: string }
  | { kind: "drives"; date: string }
  /** One drive, or with `all` every drive still to match, one after another. */
  | { kind: "match"; date: string; driveId: string | null; all: boolean }
  | { kind: "closeout"; date: string }
  | { kind: "transactions"; title: string; start: string | null; end: string | null }
  | { kind: "rentalPayments"; rentalId: string }
  /** A period's gas receipts, or its tolls, item by item. */
  | { kind: "gasReceipts"; start: string | null; end: string | null }
  | { kind: "tolls"; start: string | null; end: string | null }
  /** The jobs behind one flag, such as every job missing its fare. */
  | { kind: "jobs"; title: string; ids: string[] }
  /** The days behind one flag: drives to match, or gas to enter. */
  | { kind: "days"; title: string; open: "fuel" | "drives"; days: { date: string; detail: string }[] }
  | { kind: "rental" };

export type Open = (layer: Layer) => void;

/** A payment, cost or gas receipt logged with no signal and not sent yet: it has no row on the server to edit. */
export function waitingToSend(layer: Layer): boolean {
  const row = layer.kind === "payment" ? layer.payment : layer.kind === "cost" ? layer.expense : layer.kind === "purchase" ? layer.purchase : null;
  return !!row?.id.startsWith("pending:");
}

/** Day costs entered as one amount a day open their own sheet, not the general cost sheet. */
export function normalize(layer: Layer): Layer {
  if (layer.kind !== "cost") return layer;
  if (layer.expense.source === "manual_day_other") return { kind: "dayCost", cost: "other", date: layer.expense.business_date };
  if (layer.expense.source === "manual_day_fuel") return { kind: "dayCost", cost: "fuel", date: layer.expense.business_date };
  return layer;
}
