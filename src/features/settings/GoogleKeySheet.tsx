import { useId, useState } from "react";
import { Row, Section, Sheet } from "../../ui";
import { useGoogleKey } from "../fares";

const GET_A_KEY = "https://developers.google.com/maps/get-started";

/**
 * The driver's own Google key, for Get price and address suggestions. Test checks it with Google (Places and Routes
 * both on) before it is kept, and says plainly whether it worked.
 */
export function GoogleKeySheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const google = useGoogleKey();
  const [key, setKey] = useState("");
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ good: boolean; text: string } | null>(null);
  const keyId = useId();
  const test = () => {
    setBusy(true);
    setResult(null);
    google.connect(key).then(
      () => { setKey(""); setResult({ good: true, text: "Key works" }); },
      (error: unknown) => setResult({ good: false, text: error instanceof Error ? error.message : "Google didn’t take this key." }),
    ).finally(() => setBusy(false));
  };
  const remove = () => {
    setBusy(true);
    setResult(null);
    google.disconnect().catch((error: unknown) => setResult({ good: false, text: error instanceof Error ? error.message : "Try again." })).finally(() => setBusy(false));
  };
  const outcome = result ? (
    <Section>
      <Row label={<span className={result.good ? "text-green" : "text-red"}>{result.good ? "✓ " : "✕ "}{result.text}</span>} />
    </Section>
  ) : null;
  if (google.saved) {
    return (
      <Sheet open={open} onClose={onClose} title="Google key" closeLabel="Close">
        {outcome}
        <Section>
          <Row label="Status" detail={<span className="text-green">Connected</span>} />
          <Row label="Remove key" danger onClick={busy ? undefined : remove} />
        </Section>
      </Sheet>
    );
  }
  return (
    <Sheet open={open} onClose={onClose} title="Google key"
      trailing={<button type="button" disabled={busy || !key.trim()} onClick={test} className="min-h-tap px-2 font-semibold text-tint disabled:text-label-3">{busy ? "Testing" : "Test"}</button>}>
      <Section>
        <div className="flex min-h-tap items-center gap-3 px-4">
          <label htmlFor={keyId} className="shrink-0">API key</label>
          <input id={keyId} type="password" value={key} autoComplete="off" autoCapitalize="off" spellCheck={false}
            onChange={event => { setKey(event.target.value); setResult(null); }} className="min-w-0 flex-1 bg-transparent text-right outline-none" />
        </div>
      </Section>
      {outcome}
      <Section>
        <Row label="Get a key" tint onClick={() => window.open(GET_A_KEY, "_blank", "noopener")} />
      </Section>
    </Sheet>
  );
}
