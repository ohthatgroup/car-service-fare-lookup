import { useEffect, useState } from "react";
import { supabase } from "../../lib/supabase";
import { Row, Section, Sheet } from "../../ui";

const ACTION = "https://farelookup.vercel.app/api/rides";

async function sha256(text: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return [...new Uint8Array(digest)].map(byte => byte.toString(16).padStart(2, "0")).join("");
}

function newKey(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(24));
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

/** The key ChatGPT sends rides in with. Only its hash is kept, so a key shows once, when it's made. */
export function ChatGptSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [has, setHas] = useState<boolean | null>(null);
  const [key, setKey] = useState<string | null>(null);
  const [copied, setCopied] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  useEffect(() => {
    void supabase.from("fl2_ride_keys").select("user_id").maybeSingle().then(({ data }) => setHas(!!data));
  }, []);
  const copy = (label: string, text: string) => void navigator.clipboard.writeText(text).then(() => setCopied(label), () => setProblem("Couldn’t copy"));
  const make = async () => {
    setProblem(null);
    const made = newKey();
    const { error } = await supabase.from("fl2_ride_keys").upsert({ key_hash: await sha256(made) }, { onConflict: "user_id" });
    if (error) return setProblem(error.message);
    setKey(made);
    setHas(true);
  };
  const turnOff = async () => {
    const { error } = await supabase.from("fl2_ride_keys").delete().not("user_id", "is", null);
    if (error) return setProblem(error.message);
    setKey(null);
    setHas(false);
  };
  return (
    <Sheet open={open} onClose={onClose} title="ChatGPT">
      <Section footer={problem ?? undefined}>
        <Row label="Action" detail={copied === "action" ? "Copied" : "Copy"} chevron={false} onClick={() => copy("action", ACTION)} />
        {key ? <Row label="Key" detail={copied === "key" ? "Copied" : "Copy"} chevron={false} onClick={() => copy("key", key)} /> : null}
      </Section>
      {has === null ? null : (
        <Section>
          <Row label={has ? "Make new key" : "Make key"} tint onClick={() => void make()} />
          {has ? <Row label="Turn off" danger onClick={() => void turnOff()} /> : null}
        </Section>
      )}
    </Sheet>
  );
}
