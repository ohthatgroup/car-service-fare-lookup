import { useId, useState } from "react";
import { Section, Sheet, WrapInput } from "../../ui";
import { MINIVAN } from "../pricing";

/** The mini van line's name on quotes and shared fares. Blank goes back to the built-in name. */
export function MinivanLabelSheet({ open, onClose, value, onSave }: {
  open: boolean; onClose: () => void; value: string | undefined; onSave: (minivanLabel: string) => Promise<void>;
}) {
  const [label, setLabel] = useState(value?.trim() || MINIVAN);
  const [problem, setProblem] = useState<string | null>(null);
  const id = useId();
  const done = () => {
    const next = label.trim();
    onSave(next === MINIVAN ? "" : next).then(onClose, (error: unknown) => setProblem(error instanceof Error ? error.message : "Couldn’t save."));
  };
  return (
    <Sheet open={open} onClose={onClose} title="Mini van line" trailing={<button type="button" onClick={done} className="min-h-tap px-2 font-semibold text-tint">Done</button>}>
      <Section footer={problem ?? undefined}>
        <div className="flex min-h-tap items-center px-4 py-2">
          <WrapInput id={id} aria-label="Mini van line" value={label} maxLength={60} placeholder={MINIVAN} onChange={setLabel} className="w-full" />
        </div>
      </Section>
    </Sheet>
  );
}
