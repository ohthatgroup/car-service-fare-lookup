import { useId, useState } from "react";
import { Row, Section, Sheet } from "../../ui";
import { useAximoteConnection } from "../today/aximote";

/** Connects the driver's own Aximote, so their drives come in by themselves. The key is checked with Aximote before it is kept. */
export function AximoteSheet({ open, onClose, connected }: { open: boolean; onClose: () => void; connected: boolean }) {
  const connection = useAximoteConnection();
  const [key, setKey] = useState("");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const keyId = useId();
  const run = (action: () => Promise<void>) => {
    setBusy(true);
    setProblem(null);
    action().then(onClose, (error: unknown) => setProblem(error instanceof Error ? error.message : "Try again.")).finally(() => setBusy(false));
  };
  if (connected) {
    return (
      <Sheet open={open} onClose={onClose} title="Aximote" closeLabel="Close">
        <Section footer={problem ?? undefined}>
          <Row label="Status" detail="Connected" />
          <Row label="Disconnect" danger onClick={() => (busy ? undefined : run(connection.disconnect))} />
        </Section>
      </Sheet>
    );
  }
  return (
    <Sheet open={open} onClose={onClose} title="Aximote"
      trailing={<button type="button" disabled={busy || !key.trim()} onClick={() => run(() => connection.connect(key))} className="min-h-tap px-2 font-semibold text-tint disabled:text-label-3">{busy ? "Checking" : "Connect"}</button>}>
      <Section footer={problem ?? undefined}>
        <div className="flex min-h-tap items-center gap-3 px-4">
          <label htmlFor={keyId} className="shrink-0">API key</label>
          <input id={keyId} type="password" value={key} autoComplete="off" autoCapitalize="off" spellCheck={false}
            onChange={event => setKey(event.target.value)} className="min-w-0 flex-1 bg-transparent text-right outline-none" />
        </div>
      </Section>
    </Sheet>
  );
}
