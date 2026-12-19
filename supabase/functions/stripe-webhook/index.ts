import { bookedLetter, deliverClientMail } from "./clientMail.ts";
import { adminConnectMail, adminRecipients } from "./depositNotice.ts";

async function sendMail(to: string[], subject: string, html: string) {
  const key = Deno.env.get("RESEND_API_KEY");
  if (!key || to.length === 0) return;
  await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      from: Deno.env.get("MAIL_FROM") || "Stone & Timber <onboarding@resend.dev>",
      to,
      reply_to: Deno.env.get("MAIL_REPLY_TO") || "stoneandtimbermarketplace@gmail.com",
      subject,
      html,
    }),
  });
}

const PUBLISHED_SITE_ORIGIN = "https://stoneandtimbermarketplace.bolt.host";
const RETIRED_HOST = /beeyousanctuary-sys-m4h6\.bolt\.host/i;

function publishedOrigin(): string {
  const pick = (value: string) => {
    const clean = value.trim().replace(/\/$/, "");
    if (!clean || RETIRED_HOST.test(clean) || /webcontainer|local-credentialless|bolt\.new|stackblitz|localhost|127\.0\.0\.1/i.test(clean)) return "";
    return clean;
  };
  return pick(Deno.env.get("APP_ORIGIN") || "") || pick(Deno.env.get("SITE_URL") || "") || PUBLISHED_SITE_ORIGIN;
}

async function verifyStripeSignature(payload: string, header: string, secret: string): Promise<boolean> {
  const parts = new Map<string, string>();
  for (const piece of header.split(",")) {
    const [key, value] = piece.split("=");
    if (key && value) parts.set(key, value);
  }
  const timestamp = parts.get("t");
  const signature = parts.get("v1");
  if (!timestamp || !signature) return false;
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const mac = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(`${timestamp}.${payload}`));
  const hex = [...new Uint8Array(mac)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
  return hex === signature;
}

Deno.serve(async (req: Request) => {
  if (req.method !== "POST") return new Response("Method not allowed", { status: 405 });
  const secret = Deno.env.get("STRIPE_WEBHOOK_SECRET") ?? "";
  const payload = await req.text();
  const header = req.headers.get("stripe-signature") ?? "";
  if (!secret || !(await verifyStripeSignature(payload, header, secret))) {
    return new Response("Invalid signature", { status: 400 });
  }
  const event = JSON.parse(payload);
  if (event.type !== "checkout.session.completed") return new Response("ok");
  const session = event.data?.object ?? {};
  if (session.payment_status !== "paid") return new Response("ok");
  const leadId = session.metadata?.lead_id;
  if (!leadId) return new Response("ok");

  const url = Deno.env.get("SUPABASE_URL") ?? "";
  const key = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
  const existingRes = await fetch(`${url}/rest/v1/leads?id=eq.${leadId}&select=*`, {
    headers: { Authorization: `Bearer ${key}`, apikey: key },
  });
  const rows = await existingRes.json();
  const lead = Array.isArray(rows) ? rows[0] : null;
  if (!lead || lead.deposit_status === "paid") return new Response("ok");

  const patch = await fetch(`${url}/rest/v1/leads?id=eq.${leadId}`, {
    method: "PATCH",
    headers: {
      Authorization: `Bearer ${key}`,
      apikey: key,
      "Content-Type": "application/json",
      Prefer: "return=representation",
    },
    body: JSON.stringify({
      status: "booked",
      deposit_status: "paid",
      deposit_paid_at: new Date().toISOString(),
      stripe_session_id: session.id ?? lead.stripe_session_id,
    }),
  });
  if (!patch.ok) return new Response("Could not record the deposit", { status: 500 });
  const updatedRows = await patch.json();
  const updated = Array.isArray(updatedRows) ? updatedRows[0] : lead;
  const origin = publishedOrigin();
  const projectLink = origin ? `${origin}/project/${updated.project_token}` : "";
  const quote = Number(updated.quote_total_cents ?? 0);
  const deposit = Number(updated.deposit_cents ?? 0);
  // New flow: quote_total_cents is the all-in confirmed total and the balance is one line. Legacy: deposit added on top.
  const confirmedFlow = Boolean(updated.confirmed_price_sent_at);
  const separate = !confirmedFlow && updated.mason_covers_timber === false && updated.carpenter_quoted_at;
  const balances = separate
    ? [
      { label: "Mason", cents: Number(updated.quote_stone_cents ?? 0) },
      { label: "Carpenter", cents: Number(updated.carpenter_quote_cents ?? 0) },
    ]
    : [{ label: "Mason", cents: quote }];
  const trades = [{
    role: "Mason",
    company: String(updated.tradesperson_company || updated.tradesperson_name || ""),
    email: String(updated.tradesperson_email || updated.mason_email || ""),
    phone: String(updated.tradesperson_phone || ""),
  }];
  if (separate) {
    trades.push({
      role: "Carpenter",
      company: String(updated.carpenter_company || ""),
      email: String(updated.carpenter_contact_email || ""),
      phone: String(updated.carpenter_phone || ""),
    });
  }
  // Assigned builder's saved contact (admin-only table, service role). Falls back to the contact typed in the quote form.
  const builderId = String(updated.builder_id ?? "").trim();
  if (builderId) {
    try {
      const headers = { Authorization: `Bearer ${key}`, apikey: key };
      const [builderRes, privateRes] = await Promise.all([
        fetch(`${url}/rest/v1/builders?id=eq.${encodeURIComponent(builderId)}&select=business_name`, { headers }),
        fetch(`${url}/rest/v1/builder_private?builder_id=eq.${encodeURIComponent(builderId)}&select=phone,email`, { headers }),
      ]);
      const builderRows = builderRes.ok ? await builderRes.json() : [];
      const privateRows = privateRes.ok ? await privateRes.json() : [];
      const contact = Array.isArray(privateRows) ? privateRows[0] : null;
      if (contact && (contact.phone || contact.email)) {
        const company = Array.isArray(builderRows) && builderRows[0]?.business_name ? String(builderRows[0].business_name) : trades[0].company;
        trades[0] = { role: "Mason", company, email: String(contact.email ?? ""), phone: String(contact.phone ?? "") };
      }
    } catch {
      // Keep the typed contact.
    }
  }
  const jobs = Array.isArray(updated.jobs) ? updated.jobs.map((job: unknown) => String(job).replaceAll("_", " ")).join(", ") : "";
  await deliverClientMail(bookedLetter({
    email: String(updated.email),
    projectUrl: projectLink,
    totalCents: confirmedFlow ? quote : quote + deposit,
    depositCents: deposit,
    balances,
    summary: jobs,
    startDate: String(updated.quote_start_date ?? ""),
    trades,
  }));
  const admins = adminRecipients(
    Deno.env.get("ADMIN_EMAILS") ?? "",
    Deno.env.get("LEAD_NOTIFY_EMAIL") || "rockstarmasonryltd@gmail.com",
  );
  const notice = adminConnectMail({
    origin,
    token: String(updated.mason_connect_token ?? ""),
    carpenterToken: separate ? String(updated.carpenter_connect_token ?? "") : "",
    clientName: String(updated.name ?? ""),
  });
  await sendMail(admins, notice.subject, notice.html);
  return new Response("ok");
});
