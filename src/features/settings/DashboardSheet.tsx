import { Checkmark, Row, Section, Sheet } from "../../ui";
import type { CalcSettings } from "../ledger";

type Period = NonNullable<CalcSettings["dashboardPeriod"]>;

export const PERIOD_LABELS: Record<Period, string> = { day: "Day", week: "Week", rental: "Rental period", all: "All time" };

/** The period Dashboard opens on. A tap saves it and closes. */
export function DashboardSheet({ open, onClose, value, onSave }: {
  open: boolean; onClose: () => void; value: Period; onSave: (period: Period) => Promise<void>;
}) {
  return (
    <Sheet open={open} onClose={onClose} title="Default period">
      <Section>
        {(Object.keys(PERIOD_LABELS) as Period[]).map(period => (
          <Row key={period} label={PERIOD_LABELS[period]} chevron={false}
            detail={period === value ? <Checkmark className="inline w-4 text-tint" /> : undefined}
            onClick={() => { if (period === value) onClose(); else void onSave(period).then(onClose); }} />
        ))}
      </Section>
    </Sheet>
  );
}
