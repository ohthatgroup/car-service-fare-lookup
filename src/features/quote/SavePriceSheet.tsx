import { useState } from "react";
import { cleanMoney, MoneyField, Section, Sheet } from "../../ui";
import { useSaveRoutePrice } from "../prices";

/** A price for a route with none: one way and, if wanted, round trip. The owner's becomes the public fare. */
export function SavePriceSheet({ open, onClose, from, to }: { open: boolean; onClose: () => void; from: string; to: string }) {
  const save = useSaveRoutePrice();
  const [oneWay, setOneWay] = useState("");
  const [round, setRound] = useState("");
  const [problem, setProblem] = useState<string | null>(null);
  const done = async () => {
    const one = parseFloat(oneWay);
    const both = parseFloat(round);
    if (!(one > 0) && !(both > 0)) return setProblem("Enter a price");
    try {
      await save(from, to, { oneWay: one > 0 ? one : undefined, round: both > 0 ? both : undefined });
      onClose();
    } catch (error) {
      setProblem(error instanceof Error ? error.message : "Try again.");
    }
  };
  return (
    <Sheet open={open} onClose={onClose} title="Set a price" trailing={<button type="button" onClick={() => void done()} className="min-h-tap px-2 font-semibold text-tint">Save</button>}>
      <Section header={from + " → " + to} footer={problem ?? undefined}>
        <MoneyField label="One way" value={oneWay} onChange={value => setOneWay(cleanMoney(value))} />
        <MoneyField label="Round trip" value={round} onChange={value => setRound(cleanMoney(value))} />
      </Section>
    </Sheet>
  );
}
