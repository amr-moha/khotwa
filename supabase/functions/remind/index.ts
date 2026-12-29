// بيتنادى كل دقيقة من قاعدة البيانات لو في تذكير جه وقته. GET بيرجع المفتاح العام بس.
import webpush from "npm:web-push@3.6.7";
import { createClient } from "npm:@supabase/supabase-js@2";

const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
const cors = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "apikey, authorization, content-type" };
const json = (x: unknown, status = 200) => new Response(JSON.stringify(x), { status, headers: { ...cors, "Content-Type": "application/json" } });

async function vapid() {
  let { data, error } = await db.rpc("push_vapid");
  if (!data && !error) ({ data, error } = await db.rpc("push_vapid", { fresh: webpush.generateVAPIDKeys() }));
  if (error || !data) throw new Error(error?.message || "no keys");
  return data as { publicKey: string; privateKey: string };
}
Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: cors });
  try {
    if (req.method === "GET") return json({ key: (await vapid()).publicKey });
    const keys = await vapid();
    const { data, error } = await db.rpc("claim_reminders", { key: req.headers.get("x-key") ?? "" });
    if (error) throw new Error(error.message);
    if (!data) return json({ error: "forbidden" }, 403);
    webpush.setVapidDetails("https://amr-moha.github.io/khotwa/", keys.publicKey, keys.privateKey);
    let sent = 0;
    await Promise.all(data.map(async (r: Record<string, string>) => {
      try {
        await webpush.sendNotification({ endpoint: r.endpoint, keys: { p256dh: r.p256dh, auth: r.auth } },
          JSON.stringify({ task: r.task, title: r.title, body: r.body }), { TTL: 3600, urgency: "high", timeout: 10000 });
        sent++;
      } catch (e) {
        const code = (e as { statusCode?: number }).statusCode;
        // الجهاز لغى الإشعارات أو التطبيق اتمسح
        if (code === 404 || code === 410) await db.from("push_subs").delete().eq("user_id", r.user).eq("endpoint", r.endpoint);
        else console.error("push failed", code, new URL(r.endpoint).hostname);
      }
    }));
    return json({ due: data.length, sent });
  } catch (e) {
    console.error(String(e));
    return json({ error: "failed" }, 500);
  }
});
