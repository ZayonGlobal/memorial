// memorial-push: sends phone alerts to the family admins.
//  - POST from the database trigger (header x-hook-secret) when a new tribute or photo is waiting,
//    and when an admin approves one (sent to every other admin device, not the one that approved it)
//  - POST { type: 'test' } from a signed-in admin (Authorization: Bearer <session>) to test their phone
//  - GET ?publicKey=1 returns the public key phones need to subscribe
// The key pair is created on first use and kept in Supabase Vault; it never leaves the server.
import webpush from "npm:web-push@3.6.7";
import { createClient } from "npm:@supabase/supabase-js@2";

const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
  auth: { persistSession: false, autoRefreshToken: false },
});
const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });

type Cfg = { vapid_public: string | null; vapid_private: string | null; hook_secret: string | null };
let cfg: Cfg | null = null;
async function config(): Promise<Cfg> {
  if (cfg) return cfg;
  let { data, error } = await db.rpc("memorial_push_config");
  if (error) throw error;
  if (!data.vapid_private) {
    const k = webpush.generateVAPIDKeys();
    const r = await db.rpc("memorial_push_set_vapid", { pub: k.publicKey, priv: k.privateKey });
    if (r.error) throw r.error;
    ({ data, error } = await db.rpc("memorial_push_config")); // re-read: another call may have stored first
    if (error) throw error;
  }
  webpush.setVapidDetails("mailto:zayoncreatives@gmail.com", data.vapid_public, data.vapid_private);
  cfg = data as Cfg;
  return cfg;
}

const clip = (t: string, n: number) => (t.length > n ? t.slice(0, n - 1).trimEnd() + "…" : t);
function message(b: Record<string, string>) {
  const name = (b.name || "Someone").trim();
  if (b.type === "approved") {
    const isT = b.kind === "tribute";
    return {
      title: isT ? `Tribute approved: ${name}` : `Photo approved: ${name}`,
      body: isT
        ? `“${clip((b.excerpt || "").replace(/\s+/g, " "), 100)}” is now on the site.`
        : (b.excerpt ? `“${clip(b.excerpt.replace(/\s+/g, " "), 100)}” is now in the gallery.` : "It is now in the gallery."),
      url: isT ? "/admin?v=moderation&s=approved" : "/admin?v=moderation&t=photos&s=approved",
      tag: isT ? `approved-tribute-${b.id}` : `approved-photos-${name.toLowerCase()}`,
    };
  }
  if (b.type === "tribute") {
    return {
      title: `New tribute from ${name}`,
      body: `${b.relationship ? b.relationship + " · " : ""}“${clip((b.excerpt || "").replace(/\s+/g, " "), 110)}” Tap to review.`,
      url: "/admin?v=moderation",
      tag: `tribute-${b.id}`,
    };
  }
  return {
    title: `New photo from ${name}`,
    body: b.excerpt ? `“${clip(b.excerpt.replace(/\s+/g, " "), 110)}” Tap to review.` : "Waiting for your approval. Tap to review.",
    url: "/admin?v=moderation&t=photos",
    tag: `photos-${name.toLowerCase()}`, // several photos from one person collapse into one alert
  };
}

async function send(subs: { id: string; endpoint: string; p256dh: string; auth: string }[], msg: object) {
  let sent = 0, removed = 0;
  await Promise.all(subs.map(async (s) => {
    try {
      await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, JSON.stringify(msg), { TTL: 86400, urgency: "high" });
      sent++;
    } catch (e) {
      const code = (e as { statusCode?: number }).statusCode;
      if (code === 404 || code === 410) { await db.from("memorial_push_subscriptions").delete().eq("id", s.id); removed++; }
      else console.error("push failed", code, (e as Error).message);
    }
  }));
  return { sent, removed };
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  try {
    const c = await config();
    if (req.method === "GET") return json({ publicKey: c.vapid_public });

    const body = await req.json().catch(() => ({}));
    const hook = req.headers.get("x-hook-secret");
    if (hook) {
      if (!c.hook_secret || hook !== c.hook_secret) return json({ error: "forbidden" }, 403);
      if (body.type !== "tribute" && body.type !== "photo" && body.type !== "approved") return json({ error: "ignored" }, 200); // never candles
      const { data, error } = await db.from("memorial_push_subscriptions").select("id,endpoint,p256dh,auth");
      if (error) throw error;
      // the device that approved it already knows, so it is left out
      const subs = (data || []).filter((s) => !(body.type === "approved" && body.skip && s.endpoint === body.skip));
      return json(await send(subs, message(body)));
    }

    if (body.type === "test") {
      const token = (req.headers.get("authorization") || "").replace(/^Bearer\s+/i, "");
      const { data: u } = await db.auth.getUser(token);
      if (!u?.user) return json({ error: "sign in first" }, 401);
      const { data, error } = await db.from("memorial_push_subscriptions").select("id,endpoint,p256dh,auth").eq("user_id", u.user.id);
      if (error) throw error;
      if (!data?.length) return json({ error: "Turn on alerts on this phone first" }, 400);
      return json(await send(data, {
        title: "Alerts are working",
        body: "You will be notified here when someone sends a tribute or a photo.",
        url: "/admin?v=moderation",
        tag: "test",
      }));
    }
    return json({ error: "bad request" }, 400);
  } catch (e) {
    console.error(e);
    return json({ error: (e as Error).message }, 500);
  }
});
