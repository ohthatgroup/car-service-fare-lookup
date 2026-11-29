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
    operatingZones: z.array(z.string()).optional().catch(undefined),
    allFareSheetZones: z.boolean().optional().catch(undefined),
    aliases: z.record(z.string(), z.string()).optional().catch(undefined),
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
});
export type RentalRow = z.infer<typeof RentalRow>;

export const JobRow = z.object({
  id: z.string(),
  business_date: z.string(),
  pickup: z.string().nullable(),
  destination: z.string().nullable(),
  status: z.string(),
  review_state: z.string(),
  fare: optionalNum,
  working_minutes: optionalNum,
  drive_ids: z.array(z.string()).nullable().optional().transform(v => v ?? []),
});
export type JobRow = z.infer<typeof JobRow>;

export const DriveRow = z.object({
  id: z.string(),
  job_id: z.string().nullable(),
  category: z.string(),
  source: z.string(),
  source_key: z.string().nullable(),
  distance_mi: optionalNum,
  duration_minutes: optionalNum,
});
export type DriveRow = z.infer<typeof DriveRow>;

export const Ledger = z.object({
  settings: CalcSettings,
  rentals: z.array(RentalRow),
  jobs: z.array(JobRow),
  drives: z.array(DriveRow),
});
export type Ledger = z.infer<typeof Ledger>;
