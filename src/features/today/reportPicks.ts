import { z } from "zod";

/** What a report can show: five groups, each with its own items, every item one piece of data. */
export const GROUPS = ["rides", "payments", "costs", "car", "takeHome"] as const;
export type Group = (typeof GROUPS)[number];

export const ITEMS = {
  rides: ["date", "pickup", "dropoff", "start", "end", "working", "driving", "waiting", "fare", "status", "customer", "notes", "source", "miles", "driveKind", "faresTotal", "hoursWorked"],
  payments: ["amount", "received", "method", "paid", "due", "over"],
  costs: ["costsTotal", "tolls", "parking", "charging", "gasReceipts", "gasEstimates", "gasPerDrive", "other"],
  car: ["rentalCost", "carPerHour", "plannedHours", "rentalPayments"],
  takeHome: ["takeHome", "perHour"],
} as const satisfies Record<Group, readonly string[]>;
export type Item = (typeof ITEMS)[Group][number];
export const ALL_ITEMS = GROUPS.flatMap(group => ITEMS[group]) as Item[];

export const GROUP_LABELS: Record<Group, string> = { rides: "Rides", payments: "Payments", costs: "Costs", car: "Car", takeHome: "Take-home" };
export const ITEM_LABELS: Record<Item, string> = {
  date: "Date", pickup: "Pickup", dropoff: "Drop-off", start: "Start time", end: "End time", working: "Working time", driving: "Driving time",
  waiting: "Waiting time", fare: "Fare", status: "Cancelled rides", customer: "Customer", notes: "Notes", source: "Where it came from", miles: "Miles",
  driveKind: "Drive kind", faresTotal: "Fares total", hoursWorked: "Hours worked",
  amount: "Amount", received: "Date received", method: "Method", paid: "Paid", due: "Still due", over: "Paid over",
  costsTotal: "Costs total", tolls: "Tolls", parking: "Parking", charging: "Charging", gasReceipts: "Gas receipts", gasEstimates: "Gas estimates",
  gasPerDrive: "Gas per drive", other: "Other",
  rentalCost: "Rental cost", carPerHour: "Car cost per hour", plannedHours: "Planned hours", rentalPayments: "Rental payments",
  takeHome: "Take-home", perHour: "Per hour",
};

/** The groups switched on, and the items switched on inside them; an item counts only while its group is on. */
export const Picks = z.object({ groups: z.array(z.enum(GROUPS)).max(GROUPS.length), items: z.array(z.enum(ALL_ITEMS as [Item, ...Item[]])).max(ALL_ITEMS.length) });
export type Picks = z.infer<typeof Picks>;

/** Everything: the report for all customers, as for the car's owner. */
export const ALL_PICKS: Picks = { groups: [...GROUPS], items: [...ALL_ITEMS] };

/** A customer's report until it's set: the rides and what was paid. Take-home, car and costs start off. */
export const CUSTOMER_PICKS: Picks = {
  groups: ["rides", "payments"],
  items: ["date", "pickup", "dropoff", "working", "fare", "faresTotal", "amount", "received", "paid", "due", "costsTotal", "tolls", "parking", "charging", "other",
    "rentalCost", "carPerHour", "plannedHours", "rentalPayments", "takeHome", "perHour"],
};

/** The key a report's picks are kept under: one customer's key, or "*" for all customers; several aren't kept. */
export function picksKey(chosen: ReadonlySet<string> | null): string | null {
  if (!chosen) return "*";
  return chosen.size === 1 ? ([...chosen][0] ?? null) : null;
}

export function picksFor(saved: Readonly<Record<string, unknown>> | undefined, key: string | null): Picks {
  const kept = key != null ? Picks.safeParse(saved?.[key]) : null;
  if (kept?.success) return kept.data;
  return key === "*" ? ALL_PICKS : CUSTOMER_PICKS;
}

export const groupOn = (picks: Picks, group: Group) => picks.groups.includes(group);
/** An item shows when it and its group are both on. */
export const shows = (picks: Picks, item: Item) => {
  const group = GROUPS.find(name => (ITEMS[name] as readonly string[]).includes(item));
  return !!group && picks.groups.includes(group) && picks.items.includes(item);
};

export function toggleGroup(picks: Picks, group: Group, on: boolean): Picks {
  return { ...picks, groups: GROUPS.filter(name => (name === group ? on : picks.groups.includes(name))) };
}

export function toggleItem(picks: Picks, item: Item, on: boolean): Picks {
  return { ...picks, items: ALL_ITEMS.filter(name => (name === item ? on : picks.items.includes(name))) };
}

/** "3 of 8": how many of a group's items are on. */
export function itemsLabel(picks: Picks, group: Group): string {
  const items = ITEMS[group] as readonly Item[];
  return items.filter(item => picks.items.includes(item)).length + " of " + items.length;
}

/** "All", or how many groups are on. */
export function picksLabel(picks: Picks): string {
  return picks.groups.length === GROUPS.length ? "All" : picks.groups.length + " of " + GROUPS.length;
}
