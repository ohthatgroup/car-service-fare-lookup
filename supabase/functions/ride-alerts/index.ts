// Head-out alerts: once a minute (pg_cron), a ride whose leave time has come sends "Head out now" to the
// driver's phones. Its own VAPID keys are made on the first call and kept in fl2_push_keys, which only the
// service role reads. A signed-in call with {"kind":"key"} answers the public key a phone subscribes with.
import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";
import webpush from "npm:web-push@3.6.7";

const db = createClient(Deno.env.get("SUPABASE_URL") ?? "", Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "");

async function keys(): Promise<{ public_key: string; private_key: string }> {
  const { data } = await db.from("fl2_push_keys").select("public_key, private_key").eq("id", 1).maybeSingle();
  if (data) return data;
  const made = webpush.generateVAPIDKeys();
  // Two first calls at once keep whichever pair was saved first.
  await db.from("fl2_push_keys").upsert({ id: 1, public_key: made.publicKey, private_key: made.privateKey }, { onConflict: "id", ignoreDuplicates: true });
  const { data: saved, error } = await db.from("fl2_push_keys").select("public_key, private_key").eq("id", 1).single();
  if (error) throw new Error(error.message);
  return saved;
}

const clock = (iso: string) => new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", hour: "numeric", minute: "2-digit" }).format(new Date(iso));

Deno.serve(async req => {
  const body = await req.json().catch(() => ({})) as { kind?: string };
  const vapid = await keys();
  if (body.kind === "key") return Response.json({ key: vapid.public_key });

  webpush.setVapidDetails("https://farelookup.vercel.app", vapid.public_key, vapid.private_key);
  const now = Date.now();
  // Due now, or come due in the last ten minutes (a late minute still gets its alert), and not yet sent.
  const { data: rides, error } = await db.from("fl2_rides").select("id, user_id, leave_at, first_stop_at, stops, end_place")
    .eq("status", "upcoming").is("alerted_at", null)
    .lte("leave_at", new Date(now + 30_000).toISOString()).gte("leave_at", new Date(now - 10 * 60_000).toISOString());
  if (error) return Response.json({ error: error.message }, { status: 500 });
  let sent = 0;
  for (const ride of rides ?? []) {
    const stops = Array.isArray(ride.stops) ? ride.stops as string[] : [];
    const first = stops[0] ?? ride.end_place;
    const payload = JSON.stringify({
      title: "Head out now",
      body: first + (ride.first_stop_at ? " by " + clock(ride.first_stop_at) : ""),
      url: "/routes",
      tag: "ride-" + ride.id,
    });
    const { data: subs } = await db.from("fl2_push_subscriptions").select("endpoint, p256dh, auth").eq("user_id", ride.user_id);
    for (const sub of subs ?? []) {
      try {
        await webpush.sendNotification({ endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } }, payload, { TTL: 600, urgency: "high" });
        sent++;
      } catch (failure) {
        // A phone that turned alerts off, or a subscription that ran out, is dropped.
        const status = (failure as { statusCode?: number }).statusCode;
        if (status === 404 || status === 410) await db.from("fl2_push_subscriptions").delete().eq("endpoint", sub.endpoint);
      }
    }
    await db.from("fl2_rides").update({ alerted_at: new Date().toISOString() }).eq("id", ride.id);
  }
  return Response.json({ due: rides?.length ?? 0, sent });
});
