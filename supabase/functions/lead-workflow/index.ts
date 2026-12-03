import { clientCanSeeQuote } from "./clientQuote.ts";
import { labelForJob } from "./jobLabels.ts";
import { deliverClientMail, priceReadyLetter } from "./clientMail.ts";
import { conceptPath, storageSignUrl } from "./signedPhoto.ts";
import { parseMasonContact, tradesForClient } from "./contact.ts";
import { appOrigin, escapeHtml, money, sendMail } from "./mail.ts";
import { stripeProvider } from "./payments.ts";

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
  new: ["assigned", "quoted", "approved"],
  pending_mason: ["assigned", "quoted", "approved"],
  assigned: ["quoted", "approved"],
  quoted: ["approved", "quoted"],
  approved: ["approved", "booked", "assigned"],
  approved_by_mason: ["approved"],
  booked: [],
};

function canMove(from: string, to: string): boolean {
  return (NEXT[from] ?? []).includes(to);
}

function masonSafe(body: Record<string, unknown>): Record<string, unknown> {
  const safe: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(body)) {
    if (key === "projectUrl" || key === "projectToken" || key === "project_token" || key === "connectUrl" || key === "mason_connect_token") continue;
    safe[key] = value && typeof value === "object" && !Array.isArray(value)
      ? masonSafe(value as Record<string, unknown>)
      : value;
  }
  return safe;
}

function quoteClosedMessage(status: string): string {
  if (status === "approved" || status === "approved_by_mason" || status === "accepted_by_client") {
    return "This quote is already approved. The client has the project link.";
  }
  if (status === "booked" || status === "deposit_paid") {
    return "This project is already booked.";
  }
  return "This quote link is not open.";
}

function depositCents(quoteCents: number): { depositCents: number; partnerFeeCents: number } {
  return {
    depositCents: Math.round((quoteCents * 600) / 10_000),
    partnerFeeCents: Math.round((quoteCents * 600) / 10_000),
  };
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
  const clean = path.replace(/^\/+/, "").replace(/^lead-photos\//, "");
  const { url, key } = service();
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const res = await fetch(`${url}/storage/v1/object/sign/lead-photos/${clean}`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${key}`,
          apikey: key,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ expiresIn: 60 * 60 * 24 * 7 }),
      });
      if (!res.ok) continue;
      const data = await res.json();
      const signed = String(data.signedURL || data.signedUrl || "");
      const absolute = storageSignUrl(url, signed);
      if (absolute) return absolute;
    } catch {
      // The first sign can miss a cold storage hop. Try once more.
    }
  }
  return "";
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
    .split(/[\s,;]+/)
    .map((item) => item.trim().toLowerCase())
    .filter(Boolean);
  const email = user.email.trim().toLowerCase();
  if (email && listed.includes(email)) return true;
  return user.role === "admin";
}

async function present(lead: Record<string, unknown>, audience: "admin" | "quote" | "project" | "connect", origin = "") {
  const photos = (lead.photo_paths as string[] | null) ?? [];
  const [before, concept] = await Promise.all([
    signPhoto(photos[0] ?? null),
    signPhoto(conceptPath((lead.concept_image_path as string | null) ?? null, photos)),
  ]);
  const split = splitLabels(lead);
  const paid = lead.deposit_status === "paid" || lead.status === "booked";
  const quoteCents = Number(lead.quote_total_cents ?? 0);
  const fees = quoteCents > 0 ? depositCents(quoteCents) : { depositCents: 0, partnerFeeCents: 0 };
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
    clientRequestedChanges: lead.client_requested_changes === true || (lead.brief as Record<string, unknown> | null)?.clientRequestedChanges === true,
    needsCustomReview: lead.needs_custom_review === true || (lead.brief as Record<string, unknown> | null)?.needsCustomReview === true,
  };
  if (audience === "admin") {
    return {
      ...base,
      ...tradesForClient(true, lead),
      clientEmail: lead.email,
      clientPhone: lead.phone ?? "",
      masonEmail: lead.mason_email ?? "",
      carpenterEmail: lead.carpenter_email ?? "",
      partnerTermsAgreed: Boolean(lead.quote_terms_accepted_at),
      quoteUrl: `${origin}/quote/${lead.quote_token}`,
      projectUrl: `${origin}/project/${lead.project_token}`,
      connectUrl: lead.mason_connect_token ? `${origin}/connect/${lead.mason_connect_token}` : "",
    };
  }
  if (audience === "connect") {
    return {
      ...base,
      name: String(lead.name ?? ""),
      clientEmail: String(lead.email ?? ""),
      clientPhone: String(lead.phone ?? ""),
      ...tradesForClient(true, lead),
    };
  }
  if (audience === "quote") {
    const first = String(lead.name ?? "").trim().split(/\s+/)[0] || "Client";
    return {
      ...base,
      ...tradesForClient(true, lead),
      name: first,
      clientEmail: "",
      clientPhone: "",
    };
  }
  const visible = clientCanSeeQuote(String(lead.status ?? ""));
  const hiddenTrades = tradesForClient(false, lead);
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
      ...hiddenTrades,
      paymentsOpen: false,
    };
  }
  return {
    ...base,
    ...tradesForClient(paid, lead),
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

    if (action === "adminList" || action === "adminGet" || action === "assign" || action === "approve") {
      const user = await caller(req);
      if (!isAdmin(user)) return json({ error: "Sign in as an admin to review leads." }, 401);
      if (action === "adminList") {
        const rows = await rest("leads?select=id,name,status,jobs,quote_token,project_token,mason_connect_token,created_at&order=created_at.desc&limit=50");
        const leads = (Array.isArray(rows) ? rows : []).map((row) => ({
          id: row.id,
          name: row.name,
          status: row.status,
          jobs: Array.isArray(row.jobs) ? row.jobs.map((job: unknown) => labelForJob(String(job))).join(", ") : "",
          quoteUrl: `${origin}/quote/${row.quote_token}`,
          projectUrl: `${origin}/project/${row.project_token}`,
          connectUrl: row.mason_connect_token ? `${origin}/connect/${row.mason_connect_token}` : "",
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
        const updated = await patchLead(String(lead.id), {
          status: "assigned",
          mason_email: mason,
          carpenter_email: carpenter || null,
        });
        const link = `${origin}/quote/${updated.quote_token}`;
        const html = `<h2>A Stone &amp; Timber Marketplace lead is ready for your price</h2>
          <p>Review the brief and send your quote in the app. Please do not reply to this email.</p>
          <p><a href="${link}">Open the quote</a></p>`;
        const mail = await sendMail({ to: [mason, carpenter].filter(Boolean), subject: "Quote request from Stone & Timber Marketplace", html });
        return json({
          lead: await present(updated, "admin", origin),
          quoteUrl: link,
          emailSent: mail.sent,
          emailNote: mail.sent ? undefined : MANUAL_EMAIL_NOTE,
        });
      }

      if (lead.status === "approved" || lead.status === "booked" || lead.status === "deposit_paid" || lead.status === "approved_by_mason") {
        return json({
          lead: await present(lead, "admin", origin),
          projectUrl: `${origin}/project/${lead.project_token}`,
          emailSent: true,
        });
      }
      if (!canMove(String(lead.status), "approved")) return json({ error: "Approve a quote after it has been submitted." }, 400);
      const updated = await patchLead(String(lead.id), { status: "approved", approved_at: new Date().toISOString() });
      const link = `${origin}/project/${updated.project_token}`;
      const deposit = Number(updated.deposit_cents) > 0
        ? Number(updated.deposit_cents)
        : depositCents(Number(updated.quote_total_cents ?? 0)).depositCents;
      const mail = await deliverClientMail(priceReadyLetter({
        email: String(updated.email),
        projectUrl: link,
        depositCents: deposit,
      }));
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
      if (action === "quoteGet") return json(masonSafe({ lead: await present(lead, "quote", origin) }));
      const stone = Math.round(Number(body.stoneDollars) * 100);
      const timber = Math.round(Number(body.timberDollars ?? 0) * 100);
      if (!Number.isInteger(stone) || stone < 0 || !Number.isInteger(timber) || timber < 0) {
        return json({ error: "Enter the price in dollars." }, 400);
      }
      if (body.termsAccepted !== true) return json({ error: "Agree to the partner terms before sending the quote." }, 400);
      const contact = parseMasonContact(body);
      if (!contact.ok) return json({ error: contact.error }, 400);
      const quoteStatus = String(lead.status ?? "");
      if (!canMove(quoteStatus, "approved")) return json({ error: quoteClosedMessage(quoteStatus) }, 400);
      const total = stone + timber;
      const fees = depositCents(total);
      const now = new Date().toISOString();
      const updated = await patchLead(String(lead.id), {
        status: "approved",
        quote_stone_cents: stone,
        quote_timber_cents: timber,
        quote_total_cents: total,
        quote_start_date: body.startDate || null,
        quote_notes: String(body.notes ?? "").slice(0, 2000),
        tradesperson_name: contact.contact.company,
        tradesperson_company: contact.contact.company,
        tradesperson_email: contact.contact.email,
        tradesperson_phone: contact.contact.phone,
        tradesperson_address: contact.contact.address || null,
        quoted_at: lead.quoted_at || now,
        approved_at: lead.approved_at || now,
        quote_terms_accepted_at: now,
        deposit_cents: fees.depositCents,
        partner_fee_cents: fees.partnerFeeCents,
      });
      const adminLink = `${origin}/admin/leads/${lead.id}`;
      await sendMail({
        to: [adminEmail],
        subject: `Quote sent for ${lead.name}`,
        html: `<h2>A mason sent a quote</h2>
          <p>Stone ${escapeHtml(money(stone))}${timber > 0 ? `, timber ${escapeHtml(money(timber))}` : ""}. Total ${escapeHtml(money(total))}. Open the admin page to copy the client project link.</p>
          <p><a href="${adminLink}">Review in admin</a></p>`,
      });
      await deliverClientMail(priceReadyLetter({
        email: String(updated.email),
        projectUrl: `${origin}/project/${updated.project_token}`,
        depositCents: fees.depositCents,
      }));
      return json(masonSafe({ ok: true, lead: await present(updated, "quote", origin) }));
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
      const provider = stripeProvider();
      if (!provider.configured) {
        return json({ available: false, message: "Deposit payments opening soon, we'll contact you" });
      }
      const total = Number(lead.quote_total_cents ?? 0);
      const fees = depositCents(total);
      const session = await provider.createCheckout({
        leadId: String(lead.id),
        projectToken: String(lead.project_token),
        amountCents: fees.depositCents,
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

    if (action === "setClientRequestedChanges") {
      const value = body.clientRequestedChanges === true;
      if (body.leadId) {
        const user = await caller(req);
        if (!isAdmin(user)) return json({ error: "Sign in as an admin to review leads." }, 401);
        const lead = await leadBy("id", String(body.leadId));
        if (!lead) return json({ error: "Lead not found" }, 404);
        const updated = await patchLead(String(lead.id), {
          client_requested_changes: value,
          brief: { ...(lead.brief as object ?? {}), clientRequestedChanges: value },
        });
        return json({ lead: await present(updated, "admin", origin) });
      }
      const lead = await leadBy("quote_token", String(body.token ?? ""));
      if (!lead) return json({ error: "This quote link is not valid." }, 404);
      const updated = await patchLead(String(lead.id), {
        client_requested_changes: value,
        brief: { ...(lead.brief as object ?? {}), clientRequestedChanges: value },
      });
      return json(masonSafe({ ok: true, lead: await present(updated, "quote", origin) }));
    }

    if (action === "connectGet") {
      const lead = await leadBy("mason_connect_token", String(body.token ?? ""));
      if (!lead) return json({ error: "This link is not valid." }, 404);
      const paid = lead.deposit_status === "paid" || lead.status === "booked" || lead.status === "deposit_paid";
      if (!paid) return json({ error: "This link opens after the client pays the deposit." }, 403);
      return json(masonSafe({ lead: await present(lead, "connect", origin) }));
    }

    return json({ error: "Unknown action" }, 400);
  } catch (err) {
    return json({ error: err instanceof Error ? err.message : "Something went wrong" }, 500);
  }
});
