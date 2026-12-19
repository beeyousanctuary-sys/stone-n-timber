import { deliverClientMail, depositCentsFromQuote, reminderLetter } from "./clientMail.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization, X-Client-Info, Apikey, x-reminder-secret",
};

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });

const PUBLISHED_SITE_ORIGIN = "https://stoneandtimbermarketplace.bolt.host";
const RETIRED_HOST = /beeyousanctuary-sys-m4h6\.bolt\.host/i;

function origin(): string {
  const pick = (value: string) => {
    const clean = value.trim().replace(/\/$/, "");
    if (!clean || RETIRED_HOST.test(clean) || /webcontainer|local-credentialless|bolt\.new|stackblitz|localhost|127\.0\.0\.1/i.test(clean)) return "";
    return clean;
  };
  return pick(Deno.env.get("APP_ORIGIN") || "") || pick(Deno.env.get("SITE_URL") || "") || PUBLISHED_SITE_ORIGIN;
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response(null, { status: 200, headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);
  const secret = Deno.env.get("REMINDER_SECRET") ?? "";
  if (!secret || req.headers.get("x-reminder-secret") !== secret) {
    return json({ error: "Not allowed" }, 401);
  }
  const base = origin();
  if (!base) return json({ error: "APP_ORIGIN is not set" }, 500);

  const url = Deno.env.get("SUPABASE_URL") ?? "";
  const key = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
  if (!url || !key) return json({ error: "Server is not configured" }, 500);
  const headers = { Authorization: `Bearer ${key}`, apikey: key, "Content-Type": "application/json" };
  const cutoff = new Date(Date.now() - 48 * 60 * 60 * 1000).toISOString();
  const cutoffFilter = encodeURIComponent(cutoff);
  // 48 hours after the deposit link was sent; legacy approved leads fall back to approved_at.
  const query = `leads?select=id,email,project_token,quote_total_cents,deposit_cents,deposit_status,status,confirmed_price_sent_at,mason_covers_timber&status=in.(approved,approved_by_mason)&deposit_reminder_sent_at=is.null&or=(confirmed_price_sent_at.lt.${cutoffFilter},and(confirmed_price_sent_at.is.null,approved_at.lt.${cutoffFilter}))`;
  const listed = await fetch(`${url}/rest/v1/${query}`, { headers });
  if (!listed.ok) return json({ error: "Could not read leads" }, 500);
  const rows = await listed.json();
  const due = (Array.isArray(rows) ? rows : []).filter((row) => {
    const paid = row.deposit_status === "paid" || row.status === "booked" || row.status === "deposit_paid";
    return !paid && row.email && row.project_token;
  });

  let sent = 0;
  for (const row of due) {
    const claim = await fetch(`${url}/rest/v1/leads?id=eq.${row.id}&deposit_reminder_sent_at=is.null`, {
      method: "PATCH",
      headers: { ...headers, Prefer: "return=representation" },
      body: JSON.stringify({ deposit_reminder_sent_at: new Date().toISOString() }),
    });
    const claimed = claim.ok ? await claim.json() : [];
    if (!Array.isArray(claimed) || claimed.length === 0) continue;
    const quote = Number(row.quote_total_cents ?? 0);
    // New flow: quote_total_cents is the all-in confirmed total. Legacy: the deposit is added on top of the trades quote.
    const confirmedFlow = Boolean(row.confirmed_price_sent_at);
    const deposit = Number(row.deposit_cents) > 0
      ? Number(row.deposit_cents)
      : depositCentsFromQuote(quote);
    const totalCents = quote > 0 ? (confirmedFlow ? quote : quote + deposit) : undefined;
    const mail = await deliverClientMail(reminderLetter({
      email: String(row.email),
      projectUrl: `${base}/project/${row.project_token}`,
      depositCents: deposit,
      totalCents,
      balanceCents: totalCents ? totalCents - deposit : undefined,
    }));
    if (mail.sent) {
      sent += 1;
      continue;
    }
    await fetch(`${url}/rest/v1/leads?id=eq.${row.id}`, {
      method: "PATCH",
      headers,
      body: JSON.stringify({ deposit_reminder_sent_at: null }),
    });
  }
  return json({ checked: due.length, sent });
});
