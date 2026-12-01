import { supabase } from "../../lib/supabase";
import type { OutboxWriter } from "./outbox";

const options = { onConflict: "user_id,source,source_key", ignoreDuplicates: true };

/** Writes one new row. A row whose phone-made key the database already has is kept once, so a repeat is harmless. */
export const writeRow: OutboxWriter = async write => {
  const { error } = write.table === "fl2_jobs" ? await supabase.from("fl2_jobs").upsert(write.row, options)
    : write.table === "fl2_payments" ? await supabase.from("fl2_payments").upsert(write.row, options)
      : write.table === "fl2_expenses" ? await supabase.from("fl2_expenses").upsert(write.row, options)
        : await supabase.from("fl2_fuel_purchases").upsert(write.row, options);
  if (error) throw new Error(error.message);
};
