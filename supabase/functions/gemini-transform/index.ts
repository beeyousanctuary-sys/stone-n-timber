import { runTransform } from "./run.ts";

// In-memory per-IP rate limit: 8 designs per hour. This map lives on a single
// isolate and resets on cold start, so it blunts bursts but is not a shared store.
// The shared daily cap (6 per IP per 24 hours) is overDailyIpLimit below.
const RATE_LIMIT_MAX = 8;
const RATE_LIMIT_WINDOW_MS = 60 * 60 * 1000;
const requestHits = new Map<string, { count: number; windowStart: number }>();

function clientIp(req: Request): string {
  const forwarded = req.headers.get("x-forwarded-for")?.split(",")[0].trim();
  if (forwarded) return forwarded;
  return req.headers.get("cf-connecting-ip")?.trim() || req.headers.get("x-real-ip")?.trim() || "unknown";
}

function isRateLimited(ip: string): boolean {
  const now = Date.now();
  const rec = requestHits.get(ip);
  if (!rec || now - rec.windowStart >= RATE_LIMIT_WINDOW_MS) {
    requestHits.set(ip, { count: 1, windowStart: now });
    return false;
  }
  rec.count += 1;
  return rec.count > RATE_LIMIT_MAX;
}

const DAILY_IP_LIMIT = 6;
const IP_BACKSTOP_MESSAGE = "You've explored a lot of designs today. Send your favourite for a free quote from our team, or come back tomorrow for more.";

async function hashIp(ip: string): Promise<string> {
  const bytes = new TextEncoder().encode(`design-ip:${ip}`);
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest)).map((b) => b.toString(16).padStart(2, "0")).join("");
}

type LimitOutcome = "allowed" | "blocked" | "fail-open";

function logLimit(outcome: LimitOutcome, reason: string, extra: Record<string, unknown> = {}) {
  // No IP or hash in the log: only the outcome and why.
  console.log(JSON.stringify({ event: "design-ip-daily-limit", outcome, reason, ...extra }));
}

/**
 * Daily per-IP backstop shared across isolates, via public.consume_design_slot.
 * It fails open so a database hiccup never blocks a client, but every fail-open
 * is logged with its reason (missing secrets, unknown IP, missing function, bad reply).
 */
async function overDailyIpLimit(ip: string): Promise<boolean> {
  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!supabaseUrl || !serviceKey) {
    logLimit("fail-open", "missing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY");
    return false;
  }
  if (ip === "unknown") {
    logLimit("fail-open", "no client IP header");
    return false;
  }
  try {
    const res = await fetch(`${supabaseUrl}/rest/v1/rpc/consume_design_slot`, {
      method: "POST",
      headers: { Authorization: `Bearer ${serviceKey}`, apikey: serviceKey, "Content-Type": "application/json" },
      body: JSON.stringify({ p_ip_hash: await hashIp(ip), p_limit: DAILY_IP_LIMIT }),
      signal: AbortSignal.timeout(5_000),
    });
    if (!res.ok) {
      // 404 usually means the design_ip_backstop migration has not been applied.
      logLimit("fail-open", "rpc http error", { status: res.status });
      return false;
    }
    const allowed = await res.json();
    if (typeof allowed !== "boolean") {
      logLimit("fail-open", "rpc returned a non-boolean");
      return false;
    }
    if (!allowed) logLimit("blocked", "daily limit reached", { limit: DAILY_IP_LIMIT });
    return allowed === false;
  } catch (err) {
    logLimit("fail-open", "rpc unreachable", { timedOut: err instanceof Error && err.name === "TimeoutError" });
    return false;
  }
}

Deno.serve(async (req: Request) => {
  const corsHeaders = {
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Methods": "GET, POST, PUT, DELETE, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type, Authorization, X-Client-Info, Apikey",
  };

  if (req.method === "OPTIONS") {
    return new Response(null, { status: 200, headers: corsHeaders });
  }

  const ip = clientIp(req);
  if (isRateLimited(ip)) {
    console.log(JSON.stringify({ event: "design-ip-hourly-limit", outcome: "blocked", limit: RATE_LIMIT_MAX }));
    return new Response(
      JSON.stringify({ error: "Too many design requests. Please try again later." }),
      { status: 429, headers: { ...corsHeaders, "Content-Type": "application/json" } },
    );
  }

  try {
    const body = await req.json();
    if (await overDailyIpLimit(ip)) {
      return new Response(
        JSON.stringify({ error: IP_BACKSTOP_MESSAGE }),
        { status: 429, headers: { ...corsHeaders, "Content-Type": "application/json" } },
      );
    }
    const apiKey = Deno.env.get("GEMINI_API_KEY") ?? "";
    const result = await runTransform(body, apiKey);
    return new Response(JSON.stringify(result.body), {
      status: result.status,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "The design could not be prepared.";
    return new Response(
      JSON.stringify({ error: message }),
      { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } },
    );
  }
});
