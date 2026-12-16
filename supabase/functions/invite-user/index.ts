// Invite a new admin (or retriever) by email. Only callers whose profile role
// is 'admin' may use it. The invited person gets an email with a link to set
// their password; their role is assigned right away.
import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "jsr:@supabase/supabase-js@2";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ error: "method_not_allowed" }, 405);

  try {
    const url = Deno.env.get("SUPABASE_URL")!;
    const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const admin = createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });

    // 1. Who is calling?
    const token = (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "");
    const { data: { user }, error: userErr } = await admin.auth.getUser(token);
    if (userErr || !user) return json({ error: "unauthorized" }, 401);

    const { data: me } = await admin.from("profiles").select("role").eq("id", user.id).single();
    if (me?.role !== "admin") return json({ error: "forbidden" }, 403);

    // 2. Validate input
    const body = await req.json().catch(() => ({}));
    const email = String(body.email ?? "").trim().toLowerCase();
    const fullName = String(body.full_name ?? "").trim();
    const role = body.role === "retriever" ? "retriever" : "admin";
    const redirectTo = typeof body.redirectTo === "string" ? body.redirectTo : undefined;
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return json({ error: "invalid_email" }, 400);

    // 3. Invite and assign the role
    const { data, error } = await admin.auth.admin.inviteUserByEmail(email, {
      data: { full_name: fullName },
      redirectTo,
    });
    if (error) {
      const m = error.message || "";
      if (/already/i.test(m)) return json({ error: "already_registered" }, 409);
      if (/rate limit/i.test(m)) return json({ error: "rate_limited" }, 429);
      return json({ error: m }, 400);
    }

    const { error: upErr } = await admin.from("profiles")
      .update({ role, full_name: fullName || null })
      .eq("id", data.user.id);
    if (upErr) return json({ error: "role_not_set", detail: upErr.message }, 500);

    return json({ ok: true, email, role });
  } catch (e) {
    return json({ error: String(e) }, 500);
  }
});
