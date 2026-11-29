import { useQueryClient } from "@tanstack/react-query";
import { useId, useState } from "react";
import { supabase } from "../../lib/supabase";
import { money } from "../../lib/money";
import { cleanMoney, cleanNumber, MoneyField, NumberField, Row, Section, Sheet, SwitchRow } from "../../ui";
import type { Ledger, RentalRow } from "../ledger";
import { dateOffset } from "../today/totals";

/**
 * Add or change a rental period. The last day is shown as chosen and saved as the day after (ends_before),
 * as the old app did. A change only saves if the period hasn't changed elsewhere meanwhile.
 */
export function RentalSheet({ open, onClose, rental, ledger, userId, today }: {
  open: boolean; onClose: () => void; rental: RentalRow | null; ledger: Ledger; userId: string; today: string;
}) {
  const queryClient = useQueryClient();
  const [start, setStart] = useState(rental?.starts_on ?? today);
  const [end, setEnd] = useState(rental ? dateOffset(rental.ends_before, -1) : "");
  const [vehicle, setVehicle] = useState(rental?.vehicle_name ?? ledger.settings.vehicle?.name ?? "");
  const [cost, setCost] = useState(rental ? String(rental.fixed_cost) : "");
  const [hours, setHours] = useState(String(rental?.planned_hours ?? ledger.settings.targetHours ?? 160));
  const [repay, setRepay] = useState(rental?.repayment_required ?? false);
  const [problem, setProblem] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const startId = useId();
  const endId = useId();
  const vehicleId = useId();

  const save = async () => {
    setProblem(null);
    const planned = parseFloat(hours);
    const fixed = parseFloat(cost);
    if (!start || !end) return setProblem("Pick the first and last rental day.");
    if (end < start) return setProblem("The last rental day must be on or after the first.");
    if (!(fixed >= 0)) return setProblem("Enter the total rental cost.");
    if (!(planned >= 0.001)) return setProblem("Enter the planned working hours.");
    const endsBefore = dateOffset(end, 1);
    if (ledger.rentals.some(row => row.id !== rental?.id && start < row.ends_before && endsBefore > row.starts_on)) {
      return setProblem("These dates overlap another rental period.");
    }
    const values = { starts_on: start, ends_before: endsBefore, vehicle_name: vehicle.trim() || null, fixed_cost: fixed, planned_hours: planned, repayment_required: repay };
    setSaving(true);
    try {
      if (rental) {
        const { data, error } = await supabase.from("fl2_rentals").update(values)
          .eq("id", rental.id).eq("user_id", userId).eq("starts_on", rental.starts_on).eq("ends_before", rental.ends_before)
          .eq("fixed_cost", rental.fixed_cost).eq("planned_hours", rental.planned_hours).select("id");
        if (error) throw new Error(error.message);
        if (!data.length) throw new Error("This rental changed. Close it, then try again.");
      } else {
        const { data, error } = await supabase.from("fl2_rentals")
          .upsert({ ...values, user_id: userId, hourly_goal: ledger.settings.earningsTarget ?? 40 }, { onConflict: "user_id,starts_on", ignoreDuplicates: true }).select("id");
        if (error) throw new Error(error.message);
        if (!data.length) throw new Error("A rental already starts on that date.");
      }
      await queryClient.invalidateQueries({ queryKey: ["ledger"] });
      onClose();
    } catch (error) {
      setProblem(error instanceof Error ? error.message : "Couldn’t save");
    } finally {
      setSaving(false);
    }
  };

  return (
    <Sheet open={open} onClose={onClose} title={rental ? "Rental period" : "New rental period"}
      trailing={<button type="button" disabled={saving} onClick={() => void save()} className="min-h-tap px-2 font-semibold text-tint disabled:text-label-3">Save</button>}>
      <Section>
        <div className="flex min-h-tap items-center gap-3 px-4">
          <label htmlFor={startId} className="flex-1">First day</label>
          <input id={startId} type="date" value={start} onChange={event => setStart(event.target.value)} className="bg-transparent text-right tabular-nums text-tint outline-none" />
        </div>
        <div className="flex min-h-tap items-center gap-3 px-4">
          <label htmlFor={endId} className="flex-1">Last day</label>
          <input id={endId} type="date" value={end} min={start} onChange={event => setEnd(event.target.value)} className="bg-transparent text-right tabular-nums text-tint outline-none" />
        </div>
        <div className="flex min-h-tap items-center gap-3 px-4">
          <label htmlFor={vehicleId} className="flex-1">Vehicle</label>
          <input id={vehicleId} type="text" value={vehicle} maxLength={80} onChange={event => setVehicle(event.target.value)} placeholder="Name" className="w-40 bg-transparent text-right outline-none placeholder:text-label-3" />
        </div>
      </Section>
      <Section footer={problem ?? undefined}>
        <MoneyField label="Total rental cost" value={cost} onChange={value => setCost(cleanMoney(value))} />
        <NumberField label="Planned working hours" unit="hr" value={hours} onChange={value => setHours(cleanNumber(value))} />
        {parseFloat(cost) > 0 && parseFloat(hours) > 0 ? <Row label="Car per hour" detail={money(Math.round((parseFloat(cost) / parseFloat(hours)) * 100) / 100)} /> : null}
        <SwitchRow label="I pay this back" checked={repay} onChange={setRepay} />
      </Section>
    </Sheet>
  );
}
