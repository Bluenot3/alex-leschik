import { createClient } from "jsr:@supabase/supabase-js@2";
import { corsHeaders } from "npm:@supabase/supabase-js@2/cors";
import { isStale, parseContributions } from "./parse.ts";

/* Public, read-only: serves the same activity GitHub shows on the profile.
   The account is fixed here and never taken from the request. */
const LOGIN = "Bluenot3";
const SOURCE = `https://github.com/users/${LOGIN}/contributions`;

const headers = {
  ...corsHeaders,
  "Content-Type": "application/json",
  "Cache-Control": "public, max-age=300",
};

const reply = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers });

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "GET" && req.method !== "POST") return reply({ error: "Method not allowed" }, 405);

  const db = createClient(Deno.env.get("SUPABASE_URL") ?? "", Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "");

  try {
    const { data: saved } = await db
      .from("github_activity_cache")
      .select("days,total,fetched_at")
      .eq("login", LOGIN)
      .maybeSingle();

    if (saved && !isStale(saved.fetched_at, Date.now())) {
      return reply({ login: LOGIN, total: saved.total, days: saved.days, fetchedAt: saved.fetched_at, stale: false });
    }

    try {
      const res = await fetch(SOURCE, {
        headers: { "User-Agent": "Mozilla/5.0 (portfolio activity reader)", "X-Requested-With": "XMLHttpRequest" },
        signal: AbortSignal.timeout(9000),
      });
      if (!res.ok) throw new Error(`GitHub answered ${res.status}`);
      const { days, total } = parseContributions(await res.text());
      if (days.length < 300) throw new Error(`GitHub page had only ${days.length} days`);

      const fetchedAt = new Date().toISOString();
      const { error } = await db
        .from("github_activity_cache")
        .upsert({ login: LOGIN, days, total, fetched_at: fetchedAt });
      if (error) console.error("github-activity: could not save copy:", error.message);
      return reply({ login: LOGIN, total, days, fetchedAt, stale: false });
    } catch (err) {
      console.error("github-activity: GitHub read failed:", err instanceof Error ? err.message : err);
      if (saved) {
        return reply({ login: LOGIN, total: saved.total, days: saved.days, fetchedAt: saved.fetched_at, stale: true });
      }
      return reply({ error: "GitHub activity is unavailable right now" }, 502);
    }
  } catch (err) {
    console.error("github-activity failed:", err instanceof Error ? err.message : err);
    return reply({ error: "GitHub activity is unavailable right now" }, 500);
  }
});
