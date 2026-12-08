import { useEffect, useRef, useState } from "react";
import { Screen } from "../../ui";
import { SUPABASE_ANON_KEY, SUPABASE_URL } from "../../lib/config";
import { supabase } from "../../lib/supabase";
import { OWNER_ID } from "../account/owner";

const RUN_SLUG = "brooklyn-2026-12-08";
const RUN_SITE = "https://brooklyn-delivery-run.inbox405419.chatgpt.site";
const cta = "inline-flex min-h-tap items-center justify-center rounded-full bg-tint px-4 font-semibold text-white";

async function getRun(signal: AbortSignal): Promise<string> {
  const { data: { session } } = await supabase.auth.getSession();
  if (session?.user.id !== OWNER_ID) throw new Error("Sign in to your owner account.");
  if (typeof DecompressionStream === "undefined") throw new Error("Use the original app on this device.");
  const url = new URL("/rest/v1/owner_delivery_runs", SUPABASE_URL);
  url.searchParams.set("slug", "eq." + RUN_SLUG);
  url.searchParams.set("select", "frame_gzip_base64");
  const response = await fetch(url, {
    headers: { apikey: SUPABASE_ANON_KEY, Authorization: "Bearer " + session.access_token },
    cache: "no-store",
    signal,
  });
  if (!response.ok) throw new Error("The private run could not load.");
  const rows = await response.json() as Array<{ frame_gzip_base64?: unknown }>;
  const packed = rows[0]?.frame_gzip_base64;
  if (typeof packed !== "string" || packed.length > 1_000_000) throw new Error("The private run is not available.");
  const bytes = Uint8Array.from(atob(packed), ch => ch.charCodeAt(0));
  const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream("gzip"));
  return new Response(stream).text();
}

export default function DeliveriesScreen() {
  const [open, setOpen] = useState(false);
  const [html, setHtml] = useState("");
  const [error, setError] = useState("");
  const [revision, setRevision] = useState(0);
  const frame = useRef<HTMLIFrameElement>(null);

  useEffect(() => {
    if (!open || html) return;
    const abort = new AbortController();
    let live = true;
    getRun(abort.signal).then(doc => { if (live) setHtml(doc); }).catch((reason: unknown) => {
      if (live) {
        setError(reason instanceof Error ? reason.message : "Could not open Brooklyn Run.");
        setOpen(false);
      }
    });
    return () => { live = false; abort.abort(); };
  }, [open, html]);

  useEffect(() => {
    if (!open) return;
    const handle = (event: MessageEvent<unknown>) => {
      if (event.origin !== window.location.origin || event.source !== frame.current?.contentWindow) return;
      const data = event.data;
      if (typeof data === "object" && data !== null && "type" in data && data.type === "brooklyn-progress-restored") {
        setRevision(previous => previous + 1);
      }
    };
    window.addEventListener("message", handle);
    return () => window.removeEventListener("message", handle);
  }, [open]);

  if (open && html) return (
    <main className="fixed inset-x-0 top-0 bottom-[calc(var(--tab-bar,4.5rem)+env(safe-area-inset-bottom))] z-10 flex flex-col bg-white pt-[env(safe-area-inset-top)]">
      <header className="flex min-h-12 items-center justify-between px-4">
        <h1 className="text-lg font-semibold">Deliveries</h1>
        <button className="min-h-tap px-3 text-tint" type="button" onClick={() => setOpen(false)}>Close run</button>
      </header>
      <iframe
        key={revision}
        ref={frame}
        title="Brooklyn Run"
        className="min-h-0 w-full flex-1 border-0"
        referrerPolicy="no-referrer"
        sandbox="allow-scripts allow-same-origin allow-downloads allow-popups allow-popups-to-escape-sandbox allow-top-navigation-by-user-activation"
        allow="geolocation; web-share"
        srcDoc={html}
      />
    </main>
  );

  return (
    <Screen title="Deliveries">
      <section aria-labelledby="brooklyn-run-title" className="glass space-y-3 rounded-3xl p-4">
        <h2 id="brooklyn-run-title" className="text-xl font-semibold">Brooklyn Run</h2>
        <button className={cta} type="button" disabled={open} onClick={() => { setError(""); setOpen(true); }}>
          {open ? "Opening…" : "Open in FareLookup"}
        </button>
        {error ? <p role="alert" className="text-sm text-label-2">{error}</p> : null}
        <p className="text-sm text-label-2">
          Already started on your iPhone? Keep using your original Brooklyn Run icon, or choose Export progress
          there and Import progress under All stops here before marking deliveries.
        </p>
        <a className="inline-flex min-h-tap items-center text-tint underline" href={RUN_SITE} target="_blank" rel="noopener noreferrer">
          Open Brooklyn Run
        </a>
      </section>
    </Screen>
  );
}
