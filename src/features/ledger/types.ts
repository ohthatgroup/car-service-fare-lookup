import { z } from "zod";

const num = z.coerce.number();
const optionalNum = z.union([z.null(), z.coerce.number()]).optional().transform(v => (v == null || !Number.isFinite(v) ? null : v));

/** The driver's cost settings, kept in calc_configs.config. Unknown keys are kept as they are. */
export const CalcSettings = z
  .object({
    monthlyFixed: optionalNum,
    targetHours: optionalNum,
    earningsTarget: optionalNum,
    gasPrice: optionalNum,
    mpg: optionalNum,
    hourlyMiles: optionalNum,
    dailyHours: optionalNum,
    weeklyHours: optionalNum,
    /** How the car's cost counts: by each hour worked (the default) or by each day of the rental. */
    carRecovery: z.enum(["hour", "day"]).optional().catch(undefined),
    operatingZones: z.array(z.string()).optional().catch(undefined),
    allFareSheetZones: z.boolean().optional().catch(undefined),
    aliases: z.record(z.string(), z.string()).optional().catch(undefined),
    /** Built-in names for a place that the owner removed, by place. */
    hiddenAliases: z.record(z.string(), z.array(z.string())).optional().catch(undefined),
    customStops: z.array(z.string()).optional().catch(undefined),
    /** The period Dashboard opens on; Day when unset. */
    dashboardPeriod: z.enum(["day", "week", "rental", "all"]).optional().catch(undefined),
    /** Quotes include the mini van addition unless switched off for one quote; on when unset. */
    minivanDefault: z.boolean().optional().catch(undefined),
    /** The mini van line's name on quotes and shared fares; the built-in name when unset or blank. */
    minivanLabel: z.string().max(60).optional().catch(undefined),
    /** The driver's own places (home, a base): drives to and from them are never a ride, and rides and runs start and end at the marked one. */
    ownPlaces: z.array(z.object({
      id: z.string(),
      name: z.string().max(40),
      address: z.string().max(250),
      start: z.boolean().optional().catch(undefined),
    })).optional().catch(undefined),
    /** Minutes added before a ride's leave time, to park and be early; none when unset. */
    leaveBufferMinutes: z.number().int().min(0).max(120).optional().catch(undefined),
    /** Head-out alerts come this many minutes before the leave time; at the leave time when unset. */
    alertLeadMinutes: z.number().int().min(0).max(60).optional().catch(undefined),
    /** Minutes from a flight landing to the passenger at the curb; 20 when unset. */
    curbMinutes: z.number().int().min(0).max(120).optional().catch(undefined),
    /** Why a delivery wasn't made, as the Not delivered sheet offers; the built-in list when unset. */
    failureReasons: z.array(z.string().min(1).max(60)).max(10).optional().catch(undefined),
    /** Whether Not delivered starts with Try again at the end on; on when unset. */
    retryAtEnd: z.boolean().optional().catch(undefined),
    /** New quotes start with Breakdown on link on; off when unset. */
    breakdownOnLinks: z.boolean().optional().catch(undefined),
    /** The name at the top of report and run PDFs; FareLookup when unset or blank. */
    businessName: z.string().max(60).optional().catch(undefined),
    /** What a report leaves out, by customer (customerKey): the groups switched off under Shows. */
    reportHidden: z.record(z.string(), z.array(z.string())).optional().catch(undefined),
    /** What a report shows, by customer (customerKey) or "*" for all customers: the groups and items switched on under Shows. */
    reportPicks: z.record(z.string(), z.unknown()).optional().catch(undefined),
    /** Whether a run link shows each stop's photo and note; both shown when unset. */
    runLinkPhotos: z.boolean().optional().catch(undefined),
    runLinkNotes: z.boolean().optional().catch(undefined),
    /** The hour the work day starts (0 to 8), New York time; 4 AM when unset. */
    dayStartsAt: z.number().int().min(0).max(8).optional().catch(undefined),
    /** The hour night work starts (16 to 23); 8 PM when unset. */
    nightStartsAt: z.number().int().min(16).max(23).optional().catch(undefined),
    /** Zip code for the work week's Shabbos times; Crown Heights (11233) when unset. */
    shabbosZip: z.string().regex(/^\d{5}$/).optional().catch(undefined),
    /** The format Report opens on; On screen when unset. */
    reportFormat: z.enum(["screen", "pdf", "csv", "link"]).optional().catch(undefined),
    /** Whether a job made while matching drives starts as paid; on when unset. */
    paidAtRide: z.boolean().optional().catch(undefined),
    /** Whether a job's breakdown counts the car's time as well as money paid out; on when unset. */
    jobCarTime: z.boolean().optional().catch(undefined),
    vehicle: z.object({ name: z.string().max(80).optional().catch(undefined), photo: z.string().optional().catch(undefined) }).optional().catch(undefined),
  })
  .passthrough();
export type CalcSettings = z.infer<typeof CalcSettings>;

export const RentalRow = z.object({
  id: z.string(),
  starts_on: z.string(),
  ends_before: z.string(),
  fixed_cost: num,
  planned_hours: num,
  hourly_goal: num,
  vehicle_name: z.string().nullable(),
  repayment_required: z.boolean(),
  /** Hours worked in the rental so far; worked out on the phone, not stored. */
  worked_hours: z.number().optional(),
});
export type RentalRow = z.infer<typeof RentalRow>;

export const JobRow = z.object({
  id: z.string(),
  business_date: z.string(),
  pickup: z.string().nullable(),
  destination: z.string().nullable(),
  customer: z.string().nullable().optional().transform(v => v ?? null),
  status: z.string(),
  review_state: z.string(),
  fare: optionalNum,
  working_minutes: optionalNum,
  waiting_minutes: optionalNum,
  driving_minutes: optionalNum,
  rental_id: z.string().nullable().optional().transform(v => v ?? null),
  rental_hourly_snapshot: optionalNum,
  started_at: z.string().nullable().optional().transform(v => v ?? null),
  /** When it was logged. Jobs are logged when done, so drives that ended before this belong to it. */
  created_at: z.string().nullable().optional().transform(v => v ?? null),
  ended_at: z.string().nullable().optional(),
  notes: z.string().nullable().optional(),
  /** Where the job was logged from: manual, whatsapp, user_reconciliation, legacy_calculator. */
  source: z.string().nullable().optional(),
  /** Null on older jobs, which link their drives through segments.job_id instead. */
  drive_ids: z.array(z.string()).nullable().optional().transform(v => v ?? null),
});
export type JobRow = z.infer<typeof JobRow>;

export const DriveRow = z.object({
  id: z.string(),
  job_id: z.string().nullable(),
  business_date: z.string().optional().default(""),
  started_at: z.string().nullable().optional().transform(v => v ?? null),
  ended_at: z.string().nullable().optional().transform(v => v ?? null),
  category: z.string(),
  source: z.string(),
  source_key: z.string().nullable(),
  origin: z.string().nullable().optional().transform(v => v ?? null),
  destination: z.string().nullable().optional().transform(v => v ?? null),
  distance_mi: optionalNum,
  duration_minutes: optionalNum,
  reported_fuel_cost: optionalNum,
  fuel_gallons: optionalNum,
});
export type DriveRow = z.infer<typeof DriveRow>;

export const ExpenseRow = z.object({
  id: z.string(),
  job_id: z.string().nullable(),
  job_ids: z.array(z.string()).nullable().optional().transform(v => v ?? []),
  business_date: z.string(),
  category: z.string(),
  amount: num,
  review_state: z.string(),
  source: z.string(),
  notes: z.string().nullable(),
  /** The phone-made key a row logged through the outbox was sent with, so a queued copy isn't counted beside it. */
  source_key: z.string().nullable().optional().transform(v => v ?? null),
});
export type ExpenseRow = z.infer<typeof ExpenseRow>;

export const PurchaseRow = z.object({
  id: z.string(),
  business_date: z.string(),
  purchased_at: z.string().nullable(),
  amount: num,
  gallons: optionalNum,
  /** The phone-made key a row logged through the outbox was sent with, so a queued copy isn't counted beside it. */
  source_key: z.string().nullable().optional().transform(v => v ?? null),
});
export type PurchaseRow = z.infer<typeof PurchaseRow>;

export const AllocationRow = z.object({ segment_id: z.string(), allocated_cost: num, method: z.string() });
export type AllocationRow = z.infer<typeof AllocationRow>;

export const PaymentRow = z.object({
  id: z.string(), job_id: z.string(), received_on: z.string().nullable(), amount: num,
  received_at: z.string().nullable().optional(),
  method: z.string().nullable().optional(),
  /** The phone-made key a row logged through the outbox was sent with, so a queued copy isn't counted beside it. */
  source_key: z.string().nullable().optional().transform(v => v ?? null),
});
export type PaymentRow = z.infer<typeof PaymentRow>;

export const ReconciliationRow = z.object({ business_date: z.string(), state: z.string(), reviewed_at: z.string().nullable(), notes: z.string().nullable() });
export type ReconciliationRow = z.infer<typeof ReconciliationRow>;

export const Ledger = z.object({
  settings: CalcSettings,
  rentals: z.array(RentalRow),
  jobs: z.array(JobRow),
  drives: z.array(DriveRow),
  expenses: z.array(ExpenseRow).default([]),
  purchases: z.array(PurchaseRow).default([]),
  allocations: z.array(AllocationRow).default([]),
  payments: z.array(PaymentRow).default([]),
  /** Days closed out against Aximote. */
  reconciliations: z.array(ReconciliationRow).default([]),
});
export type Ledger = z.infer<typeof Ledger>;
