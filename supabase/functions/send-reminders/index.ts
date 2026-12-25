// Sends the reminders that are due: the morning weigh-in, the evening workout and the food check.
// Meant to be called once an hour by a database cron job (README, "Optional features").
//
// Off until the owner sets these secrets:
//   CRON_SECRET                         required. The caller must send it in the x-cron-secret header.
//   VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY required. The public one also goes in config.js.
//   VAPID_SUBJECT                       optional, a mailto: address push services can contact.
// The database decides who is due and writes the message (nudges_due() in supabase/migrations), so this function never
// reads anyone's docs. Nothing is returned to the caller but counts.
import { createClient } from "npm:@supabase/supabase-js@2";
import webpush from "npm:web-push@3";

type Nudge = { endpoint: string; p256dh: string; auth: string; title: string; body: string };

Deno.serve(async (req) => {
  const secret = Deno.env.get("CRON_SECRET");
  if (!secret || req.headers.get("x-cron-secret") !== secret) return new Response("no", { status: 401 });
  const pub = Deno.env.get("VAPID_PUBLIC_KEY"), priv = Deno.env.get("VAPID_PRIVATE_KEY");
  if (!pub || !priv) return Response.json({ error: "not_configured" }, { status: 503 });
  webpush.setVapidDetails(Deno.env.get("VAPID_SUBJECT") ?? "mailto:admin@example.com", pub, priv);

  const sb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
  const { data, error } = await sb.rpc("nudges_due");
  if (error) return Response.json({ error: error.message }, { status: 500 });

  // All at once, so one slow push service doesn't hold up the rest.
  let sent = 0, removed = 0, failed = 0;
  await Promise.all(((data ?? []) as Nudge[]).map(async (n) => {
    try {
      await webpush.sendNotification({ endpoint: n.endpoint, keys: { p256dh: n.p256dh, auth: n.auth } },
        JSON.stringify({ title: n.title, body: n.body, url: "/" }), { TTL: 3 * 3600, timeout: 10_000 });
      sent++;
    } catch (e) {
      // 404 and 410 mean the phone dropped the subscription, so forget it.
      const code = (e as { statusCode?: number }).statusCode;
      if (code === 404 || code === 410) { await sb.from("push_subs").delete().eq("endpoint", n.endpoint); removed++; }
      else { failed++; console.error("push failed", code ?? "no answer"); }
    }
  }));
  return Response.json({ sent, removed, failed });
});
