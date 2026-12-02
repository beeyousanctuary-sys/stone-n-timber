import { computeBookingForBrief } from "./bookingFees.ts";
import { clientCanSeeQuote } from "./clientQuote.ts";
import { labelForJob } from "./jobLabels.ts";
import { appOrigin, escapeHtml, money, sendMail } from "./mail.ts";
import { stripeProvider } from "./payments.ts";
import { assertPolicyAccepted, hashIp, policyAcceptanceRow } from "./policyAccept.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization, X-Client-Info, Apikey",
};

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });

const MANUAL_EMAIL_NOTE = "Email not sent automatically - copy the link and send it yourself";

const NEXT: Record<string, string[]> = {
  new: ["assigned"],
  pending_mason: ["assigned"],
  assigned: ["quoted"],
  quoted: ["approved", "quoted"],
  approved: ["booked", "assigned"],
  booked: [],
};

function canMove(from: string, to: string): boolean {
  return (NEXT[from] ?? []).includes(to);
}

function feesFor(quoteCents: number, referralRateApplies: boolean) {
  const booking = computeBookingForBrief("stone_timber", quoteCents, { availableCreditCents: 0, referralRateApplies });
  return {
    depositCents: booking.depositCents,
    partnerFeeCents: booking.partnerFeeCents,
    onlineDueCents: booking.onlineDueCents,
    referralRateApplied: booking.referralRateApplied,
  };
}

async function referralApplies(lead: Record<string, unknown>): Promise<boolean> {
  const assigned = String(lead.assigned_partner_id ?? "");
  const referred = String(lead.referred_by_partner_id ?? "");
  if (!assigned || assigned !== referred) return false;
  const rows = await rest(`partners?id=eq.${encodeURIComponent(assigned)}&select=referral_rate_enabled&limit=1`);
  const row = Array.isArray(rows) ? rows[0] : null;
  return row?.referral_rate_enabled === true;
}

function clientIp(req: Request): string {
  const forwarded = req.headers.get("x-forwarded-for") ?? req.headers.get("cf-connecting-ip") ?? "";
  return forwarded.split(",")[0]?.trim() || "unknown";
}

function service() {
  const url = Deno.env.get("SUPABASE_URL") ?? "";
  const key = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
  return { url, key };
}

async function rest(path: string, init: RequestInit = {}) {
  const { url, key } = service();
  const res = await fetch(`${url}/rest/v1/${path}`, {
    ...init,
    headers: {
      Authorization: `Bearer ${key}`,
      apikey: key,
      "Content-Type": "application/json",
      ...(init.headers ?? {}),
    },
  });
  const text = await res.text();
  const body = text ? JSON.parse(text) : null;
  if (!res.ok) throw new Error(body?.message || body?.hint || `Database ${res.status}`);
  return body;
}

async function leadBy(column: string, value: string) {
  const rows = await rest(`leads?${column}=eq.${encodeURIComponent(value)}&select=*`);
  return Array.isArray(rows) ? rows[0] : null;
}

async function patchLead(id: string, patch: Record<string, unknown>) {
  const rows = await rest(`leads?id=eq.${id}&select=*`, {
    method: "PATCH",
    headers: { Prefer: "return=representation" },
    body: JSON.stringify(patch),
  });
  return Array.isArray(rows) ? rows[0] : rows;
}

async function signPhoto(path: string | null): Promise<string> {
  if (!path) return "";
  const { url, key } = service();
  const res = await fetch(`${url}/storage/v1/object/sign/lead-photos/${path}`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${key}`,
      apikey: key,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ expiresIn: 60 * 60 * 24 * 7 }),
  });
  if (!res.ok) return "";
  const data = await res.json();
  const signed = data.signedURL || data.signedUrl;
  if (!signed) return "";
  return signed.startsWith("http") ? signed : `${url}/storage/v1${signed}`;
}

function summaryOf(lead: Record<string, unknown>): string {
  const prefs = (lead.material_prefs ?? {}) as Record<string, unknown>;
  const jobs = Array.isArray(lead.jobs) ? lead.jobs.map((job) => labelForJob(String(job))).join(", ") : "";
  const bits = Object.entries(prefs)
    .filter(([key]) => key !== "Stone work" && key !== "Timber work")
    .map(([key, value]) => `${key}: ${value}`);
  return [jobs, ...bits].filter(Boolean).join(" · ");
}

function splitLabels(lead: Record<string, unknown>): { stone: string; timber: string } {
  const prefs = (lead.material_prefs ?? {}) as Record<string, string>;
  return {
    stone: prefs["Stone work"] || "",
    timber: prefs["Timber work"] || "",
  };
}

async function caller(req: Request): Promise<{ email: string; role: string } | null> {
  const header = req.headers.get("Authorization") ?? "";
  const token = header.replace(/^Bearer\s+/i, "");
  if (!token) return null;
  const { url, key } = service();
  const res = await fetch(`${url}/auth/v1/user`, {
    headers: { Authorization: `Bearer ${token}`, apikey: key },
  });
  if (!res.ok) return null;
  const user = await res.json();
  const role = user?.app_metadata?.role ?? "";
  return { email: String(user?.email ?? ""), role: String(role) };
}

function isAdmin(user: { email: string; role: string } | null): boolean {
  if (!user) return false;
  const listed = (Deno.env.get("ADMIN_EMAILS") ?? "")
    .split(",")
    .map((item) => item.trim().toLowerCase())
    .filter(Boolean);
  if (listed.length > 0) return listed.includes(user.email.trim().toLowerCase());
  return user.role === "admin";
}

async function present(lead: Record<string, unknown>, audience: "admin" | "quote" | "project", origin = "") {
  const before = await signPhoto((lead.photo_paths as string[] | null)?.[0] ?? null);
  const concept = await signPhoto((lead.concept_image_path as string | null) ?? null);
  const split = splitLabels(lead);
  const paid = lead.deposit_status === "paid" || lead.status === "booked";
  const quoteCents = Number(lead.quote_total_cents ?? 0);
  const referralRateApplied = await referralApplies(lead);
  const fees = quoteCents > 0 ? feesFor(quoteCents, referralRateApplied) : { depositCents: 0, partnerFeeCents: 0, onlineDueCents: 0, referralRateApplied };
  const referredId = String(lead.referred_by_partner_id ?? "");
  const referredRows = referredId ? await rest(`partners?id=eq.${encodeURIComponent(referredId)}&select=id,name,email&limit=1`) : [];
  const referred = Array.isArray(referredRows) ? referredRows[0] as { name?: string; email?: string } | undefined : undefined;
  const base = {
    id: lead.id,
    status: lead.status,
    name: audience === "quote" ? "" : lead.name,
    location: lead.location ?? "",
    summary: summaryOf(lead),
    beforeUrl: before,
    conceptUrl: concept,
    stoneLabel: split.stone,
    timberLabel: split.timber,
    jobs: lead.jobs ?? [],
    notes: lead.notes ?? "",
    quoteNotes: lead.quote_notes ?? "",
    startDate: lead.quote_start_date ?? "",
    quoteStoneCents: lead.quote_stone_cents ?? null,
    quoteTimberCents: lead.quote_timber_cents ?? null,
    quoteCents,
    depositCents: fees.depositCents,
    priceLabel: quoteCents ? money(quoteCents) : "",
    depositLabel: fees.depositCents ? money(fees.depositCents) : "",
    hasTimber: Boolean(split.timber) || Number(lead.quote_timber_cents ?? 0) > 0,
    paid,
    revisionNote: lead.revision_note ?? "",
  };
  if (audience === "admin") {
    return {
      ...base,
      clientEmail: lead.email,
      clientPhone: lead.phone ?? "",
      masonEmail: lead.mason_email ?? "",
      carpenterEmail: lead.carpenter_email ?? "",
      tradesName: lead.tradesperson_name ?? "",
      tradesPhone: lead.tradesperson_phone ?? "",
      quoteUrl: `${origin}/quote/${lead.quote_token}`,
      projectUrl: `${origin}/project/${lead.project_token}`,
      referralRateApplied,
      referredByName: referred?.name ?? "",
      referredByEmail: referred?.email ?? "",
      suggestReferral: Boolean(referred) && String(lead.assigned_partner_id ?? "") !== String(lead.referred_by_partner_id ?? ""),
    };
  }
  if (audience === "quote") {
    const first = String(lead.name ?? "").trim().split(/\s+/)[0] || "Client";
    return {
      ...base,
      name: first,
      clientEmail: "",
      clientPhone: "",
      tradesName: lead.tradesperson_name ?? "",
      tradesPhone: lead.tradesperson_phone ?? "",
      referralRateApplied,
      partnerFeeCents: fees.partnerFeeCents,
    };
  }
  const visible = clientCanSeeQuote(String(lead.status ?? ""));
  if (!visible) {
    return {
      ...base,
      notes: lead.notes ?? "",
      quoteNotes: "",
      startDate: "",
      quoteStoneCents: null,
      quoteTimberCents: null,
      quoteCents: 0,
      priceLabel: "",
      depositLabel: "",
      depositCents: 0,
      paid: false,
      tradesName: "",
      tradesPhone: "",
      tradesEmail: "",
      paymentsOpen: false,
    };
  }
  return {
    ...base,
    tradesName: paid ? (lead.tradesperson_name ?? "") : "",
    tradesPhone: paid ? (lead.tradesperson_phone ?? "") : "",
    tradesEmail: paid ? (lead.mason_email ?? "") : "",
    paymentsOpen: stripeProvider().configured,
  };
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response(null, { status: 200, headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);
  try {
    const body = await req.json();
    const action = String(body.action ?? "");
    const origin = appOrigin(req);
    const adminEmail = Deno.env.get("LEAD_NOTIFY_EMAIL") || "rockstarmasonryltd@gmail.com";

    if (action === "resolveReferral") {
      const slug = String(body.slug ?? "").trim().toLowerCase();
      if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)) return json({ error: "This referral link is not valid." }, 404);
      const rows = await rest(`partners?referral_slug=eq.${encodeURIComponent(slug)}&select=id,name&limit=1`);
      const partner = Array.isArray(rows) ? rows[0] : null;
      if (!partner?.id) return json({ error: "This referral link is not valid." }, 404);
      return json({ partnerId: partner.id, name: partner.name });
    }

    if (action === "adminList" || action === "adminGet" || action === "assign" || action === "approve" || action === "adminSources" || action === "adminPartners" || action === "adminSavePartner") {
      const user = await caller(req);
      if (!isAdmin(user)) return json({ error: "Sign in as an admin to review leads." }, 401);
      if (action === "adminSources") {
        const rows = await rest("leads?select=source,status,deposit_status&order=created_at.desc&limit=500");
        const groups = new Map<string, { source: string; placement: string; leads: number; quoted: number; approved: number; depositsPaid: number }>();
        for (const row of Array.isArray(rows) ? rows : []) {
          const source = (row.source ?? {}) as Record<string, string>;
          const sourceName = String(source.src || source.utm_source || "direct");
          const placement = String(source.placement || "(none)");
          const key = `${sourceName}\u0000${placement}`;
          const bucket = groups.get(key) ?? { source: sourceName, placement, leads: 0, quoted: 0, approved: 0, depositsPaid: 0 };
          bucket.leads += 1;
          const status = String(row.status ?? "");
          if (["quoted", "approved", "approved_by_mason", "accepted_by_client", "booked", "deposit_paid"].includes(status)) bucket.quoted += 1;
          if (["approved", "approved_by_mason", "accepted_by_client", "booked", "deposit_paid"].includes(status)) bucket.approved += 1;
          if (row.deposit_status === "paid" || status === "booked" || status === "deposit_paid") bucket.depositsPaid += 1;
          groups.set(key, bucket);
        }
        return json({ rows: [...groups.values()] });
      }
      if (action === "adminPartners") {
        const rows = await rest("partners?select=id,name,email,phone,referral_slug,referral_rate_enabled,created_at&order=created_at.desc");
        return json({ partners: Array.isArray(rows) ? rows : [] });
      }
      if (action === "adminSavePartner") {
        const name = String(body.name ?? "").trim();
        const email = String(body.email ?? "").trim().toLowerCase();
        const phone = String(body.phone ?? "").trim();
        const slug = String(body.slug ?? "").trim().toLowerCase();
        if (name.length < 2) return json({ error: "Enter the mason's name." }, 400);
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return json({ error: "Enter the mason's email." }, 400);
        if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)) return json({ error: "Use a slug like north-shore-mason." }, 400);
        const saved = await rest("partners", {
          method: "POST",
          headers: { Prefer: "return=representation" },
          body: JSON.stringify({
            name: name.slice(0, 120),
            email,
            phone: phone ? phone.slice(0, 40) : null,
            referral_slug: slug,
            referral_rate_enabled: body.referralRateEnabled === true,
          }),
        });
        return json({ partner: Array.isArray(saved) ? saved[0] : saved });
      }
      if (action === "adminList") {
        const rows = await rest("leads?select=id,name,status,jobs,quote_token,project_token,created_at&order=created_at.desc&limit=50");
        const leads = (Array.isArray(rows) ? rows : []).map((row) => ({
          id: row.id,
          name: row.name,
          status: row.status,
          jobs: Array.isArray(row.jobs) ? row.jobs.map((job: unknown) => labelForJob(String(job))).join(", ") : "",
          quoteUrl: `${origin}/quote/${row.quote_token}`,
          projectUrl: `${origin}/project/${row.project_token}`,
        }));
        return json({ leads });
      }
      const lead = await leadBy("id", String(body.leadId ?? ""));
      if (!lead) return json({ error: "Lead not found" }, 404);

      if (action === "adminGet") return json({ lead: await present(lead, "admin", origin) });

      if (action === "assign") {
        const mason = String(body.masonEmail ?? "").trim().toLowerCase();
        const carpenter = String(body.carpenterEmail ?? "").trim().toLowerCase();
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(mason)) return json({ error: "Enter the mason's email." }, 400);
        if (!canMove(String(lead.status), "assigned") && lead.status !== "assigned") {
          return json({ error: "This lead can no longer be assigned." }, 400);
        }
        const partnerRows = await rest(`partners?email=eq.${encodeURIComponent(mason)}&select=id&limit=1`);
        const partner = Array.isArray(partnerRows) ? partnerRows[0] : null;
        const updated = await patchLead(String(lead.id), {
          status: "assigned",
          mason_email: mason,
          carpenter_email: carpenter || null,
          assigned_partner_id: partner?.id ?? null,
        });
        const link = `${origin}/quote/${updated.quote_token}`;
        const html = `<h2>A Stone &amp; Timber lead is ready for your price</h2>
          <p>Review the brief and send your quote in the app. Please do not reply to this email.</p>
          <p><a href="${link}">Open the quote</a></p>`;
        const mail = await sendMail({ to: [mason, carpenter].filter(Boolean), subject: "Quote request from Stone & Timber", html });
        return json({
          lead: await present(updated, "admin", origin),
          quoteUrl: link,
          emailSent: mail.sent,
          emailNote: mail.sent ? undefined : MANUAL_EMAIL_NOTE,
        });
      }

      if (!canMove(String(lead.status), "approved")) return json({ error: "Approve a quote after it has been submitted." }, 400);
      const updated = await patchLead(String(lead.id), { status: "approved", approved_at: new Date().toISOString() });
      const link = `${origin}/project/${updated.project_token}`;
      const mail = await sendMail({
        to: [String(lead.email)],
        replyTo: "stoneandtimbermarketplace@gmail.com",
        subject: "Your design is approved",
        html: `<h2>Your design is approved</h2>
          <p>Your confirmed price is ${escapeHtml(money(Number(updated.quote_total_cents ?? 0)))}. Open your project to review it or pay the design &amp; reservation deposit.</p>
          <p><a href="${link}">Open your project</a></p>
          <p>Questions? Email stoneandtimbermarketplace@gmail.com</p>`,
      });
      return json({
        lead: await present(updated, "admin", origin),
        projectUrl: link,
        emailSent: mail.sent,
        emailNote: mail.sent ? undefined : MANUAL_EMAIL_NOTE,
      });
    }

    if (action === "quoteGet" || action === "quoteSubmit") {
      const lead = await leadBy("quote_token", String(body.token ?? ""));
      if (!lead) return json({ error: "This quote link is not valid." }, 404);
      if (action === "quoteGet") return json({ lead: await present(lead, "quote") });
      const stone = Math.round(Number(body.stoneDollars) * 100);
      const timber = Math.round(Number(body.timberDollars ?? 0) * 100);
      if (!Number.isInteger(stone) || stone < 0 || !Number.isInteger(timber) || timber < 0) {
        return json({ error: "Enter the price in dollars." }, 400);
      }
      if (!canMove(String(lead.status), "quoted")) return json({ error: "This lead is not waiting for a quote." }, 400);
      const total = stone + timber;
      const fees = feesFor(total, await referralApplies(lead));
      const updated = await patchLead(String(lead.id), {
        status: "quoted",
        quote_stone_cents: stone,
        quote_timber_cents: timber,
        quote_total_cents: total,
        quote_start_date: body.startDate || null,
        quote_notes: String(body.notes ?? "").slice(0, 2000),
        tradesperson_name: String(body.name ?? "").slice(0, 120),
        tradesperson_phone: String(body.phone ?? "").slice(0, 40),
        quoted_at: new Date().toISOString(),
        deposit_cents: fees.depositCents,
        partner_fee_cents: fees.partnerFeeCents,
      });
      const link = `${origin}/admin/leads/${lead.id}`;
      await sendMail({
        to: [adminEmail],
        subject: `Quote received for ${lead.name}`,
        html: `<h2>A quote is ready for your approval</h2>
          <p>Stone ${escapeHtml(money(stone))}${timber > 0 ? `, timber ${escapeHtml(money(timber))}` : ""}. Total ${escapeHtml(money(total))}.</p>
          <p><a href="${link}">Review and approve</a></p>`,
      });
      return json({ ok: true });
    }

    if (action === "projectGet" || action === "revise" || action === "checkout") {
      const lead = await leadBy("project_token", String(body.token ?? ""));
      if (!lead) return json({ error: "This project link is not valid." }, 404);
      if (action === "projectGet") return json({ lead: await present(lead, "project"), brief: lead.brief ?? {} });

      if (action === "revise") {
        if (!canMove(String(lead.status), "assigned")) return json({ error: "This design can no longer be adjusted." }, 400);
        const note = String(body.notes ?? "").slice(0, 2000);
        const updated = await patchLead(String(lead.id), {
          status: "assigned",
          revision_note: note,
          brief: { ...(lead.brief as object ?? {}), revision: body.design ?? null },
        });
        const link = `${origin}/quote/${lead.quote_token}`;
        const recipients = [lead.mason_email, lead.carpenter_email].filter(Boolean).map(String);
        if (recipients.length) {
          await sendMail({
            to: recipients,
            subject: "A client asked to adjust the design",
            html: `<h2>Revision request</h2><p>${escapeHtml(note || "The client adjusted the design within the approved price.")}</p><p><a href="${link}">Update your quote</a></p>`,
          });
        }
        return json({ ok: true, lead: await present(updated, "project") });
      }

      if (String(lead.status) !== "approved") return json({ error: "The quote needs approval before a deposit." }, 400);
      const policyError = assertPolicyAccepted(body.policyAccepted, body.policyVersion);
      if (policyError) return json({ error: policyError }, 400);
      await rest("policy_acceptances", {
        method: "POST",
        headers: { Prefer: "return=minimal" },
        body: JSON.stringify(policyAcceptanceRow(
          String(lead.id),
          await hashIp(clientIp(req), Deno.env.get("IP_HASH_SALT") ?? ""),
          req.headers.get("user-agent") ?? "",
        )),
      });
      const provider = stripeProvider();
      if (!provider.configured) {
        return json({ available: false, message: "Deposit payments opening soon, we'll contact you" });
      }
      const total = Number(lead.quote_total_cents ?? 0);
      const fees = feesFor(total, await referralApplies(lead));
      const session = await provider.createCheckout({
        leadId: String(lead.id),
        projectToken: String(lead.project_token),
        amountCents: fees.onlineDueCents,
        description: "Design & reservation deposit, credited in full toward your project",
        successUrl: `${origin}/project/${lead.project_token}?paid=1`,
        cancelUrl: `${origin}/project/${lead.project_token}`,
      });
      await patchLead(String(lead.id), {
        deposit_cents: fees.depositCents,
        partner_fee_cents: fees.partnerFeeCents,
        deposit_status: "pending",
        stripe_session_id: session.sessionId,
      });
      return json({ available: true, url: session.url });
    }

    return json({ error: "Unknown action" }, 400);
  } catch (err) {
    return json({ error: err instanceof Error ? err.message : "Something went wrong" }, 500);
  }
});
