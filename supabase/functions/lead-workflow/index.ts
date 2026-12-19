import { clientCanSeeQuote } from "./clientQuote.ts";
import { labelForJob } from "./jobLabels.ts";
import { deliverClientMail, designApprovedLetter, priceReadyLetter } from "./clientMail.ts";
import { conceptPath, storageSignUrl } from "./signedPhoto.ts";
import { parseMasonContact, tradesForClient } from "./contact.ts";
import { builderContact, publicBuilder } from "./builders.ts";
import { adSourceWindows } from "./adSources.ts";
import { cleanFinishUtm, finishLaterLetter, finishLaterUrl } from "./finishLater.ts";
import { appOrigin, escapeHtml, money, PUBLISHED_SITE_ORIGIN, sendMail } from "./mail.ts";
import { stripeProvider } from "./payments.ts";
import {
  carpenterHasQuoted,
  clientBidHeadline,
  clientPackage,
  leadHasTimber,
  masonHasQuoted,
  packageReady,
  scrubTradePayload,
  timberItems,
  tradeBalances,
} from "./bids.ts";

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

function clientLabel(value: unknown): string {
  const name = String(value ?? "").trim();
  return name || "Homeowner";
}

const MANUAL_EMAIL_NOTE = "Email not sent automatically - copy the link and send it yourself";

const NEXT: Record<string, string[]> = {
  new: ["assigned", "quoted", "approved"],
  pending_mason: ["assigned", "quoted", "approved"],
  assigned: ["quoted", "approved"],
  quoted: ["approved", "quoted"],
  approved: ["approved", "booked", "assigned", "quoted"],
  approved_by_mason: ["approved"],
  booked: [],
};

function canMove(from: string, to: string): boolean {
  return (NEXT[from] ?? []).includes(to);
}

function masonSafe(body: Record<string, unknown>): Record<string, unknown> {
  return scrubTradePayload(body);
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
  const pack = clientPackage([{ role: "mason", label: "Mason", cents: Math.max(0, quoteCents) }]);
  return { depositCents: pack.depositCents, partnerFeeCents: pack.partnerFeeCents };
}

/** Post-walkthrough flow: the admin sent the confirmed all-in total. Legacy approved leads have no confirmed_price_sent_at. */
function isConfirmedFlow(lead: Record<string, unknown>): boolean {
  return Boolean(lead.confirmed_price_sent_at);
}

function isBooked(lead: Record<string, unknown>): boolean {
  return lead.deposit_status === "paid" || lead.status === "booked" || lead.status === "deposit_paid";
}

/** 6% of the all-in confirmed total, in integer cents. */
function bookingDepositCents(totalCents: number): number {
  return Math.round((Math.max(0, totalCents) * 6) / 100);
}

function confirmedLetter(lead: Record<string, unknown>, projectUrl: string) {
  const total = Number(lead.quote_total_cents ?? 0);
  const deposit = Number(lead.deposit_cents ?? 0) > 0 ? Number(lead.deposit_cents) : bookingDepositCents(total);
  return priceReadyLetter({
    email: String(lead.email ?? ""),
    projectUrl,
    depositCents: deposit,
    totalCents: total,
    balances: [],
  });
}

function readyLetter(lead: Record<string, unknown>, projectUrl: string) {
  const balances = tradeBalances(lead);
  const pack = clientPackage(balances.length > 0 ? balances : [{ role: "mason", label: "Mason", cents: Number(lead.quote_total_cents ?? 0) }]);
  return priceReadyLetter({
    email: String(lead.email ?? ""),
    projectUrl,
    depositCents: pack.depositCents,
    totalCents: pack.totalCents,
    balances: pack.balances.map((row) => ({ label: row.label, cents: row.cents })),
  });
}

function service() {
  const url = Deno.env.get("SUPABASE_URL") ?? "";
  const key = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
  return { url, key };
}

const FINISH_LATER_EMAIL = /^[A-Za-z0-9._%+\-]+@[A-Za-z0-9.\-]+\.[A-Za-z]{2,}$/;
const finishLaterHits = new Map<string, number[]>();

function allowFinishLater(email: string): boolean {
  const now = Date.now();
  const key = email.toLowerCase();
  const recent = (finishLaterHits.get(key) ?? []).filter((at) => now - at < 60 * 60 * 1000);
  if (recent.length >= 5) {
    finishLaterHits.set(key, recent);
    return false;
  }
  recent.push(now);
  finishLaterHits.set(key, recent);
  return true;
}

/** Quoted UTC stamp with no fractional seconds, so the filter value has no extra dot. */
function statsSinceParam(): string {
  const iso = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString().replace(/\.\d{3}Z$/, "Z");
  return encodeURIComponent(`"${iso}"`);
}

/** Page past the project's row cap. Newest first, so a short first page still holds the last 7 days. */
async function restPages(baseQuery: string): Promise<unknown[]> {
  const page = 1000;
  const rows: unknown[] = [];
  let previous = "";
  for (let offset = 0; offset < 20000; offset += page) {
    const batch = await rest(`${baseQuery}&limit=${page}&offset=${offset}`);
    if (!Array.isArray(batch) || batch.length === 0) break;
    const marker = JSON.stringify(batch[0]);
    if (offset > 0 && marker === previous) break;
    previous = marker;
    rows.push(...batch);
    if (batch.length < page) break;
  }
  return rows;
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

/** Builder lookups never break the quote flow. If the builders table is not applied yet, they return nothing. */
async function loadBuilders(): Promise<Record<string, unknown>[]> {
  try {
    const rows = await rest("builders?active=eq.true&select=*&order=sort_order.asc,created_at.asc");
    return Array.isArray(rows) ? rows : [];
  } catch {
    return [];
  }
}

async function loadBuilder(id: unknown): Promise<Record<string, unknown> | null> {
  const key = String(id ?? "").trim();
  if (!key) return null;
  try {
    const rows = await rest(`builders?id=eq.${encodeURIComponent(key)}&select=*`);
    return Array.isArray(rows) && rows[0] ? rows[0] : null;
  } catch {
    return null;
  }
}

/** Phone and email. Called only after isAdmin() passed. */
async function loadBuilderContact(id: unknown): Promise<{ phone: string; email: string }> {
  const key = String(id ?? "").trim();
  if (!key) return { phone: "", email: "" };
  try {
    const rows = await rest(`builder_private?builder_id=eq.${encodeURIComponent(key)}&select=phone,email`);
    return builderContact(Array.isArray(rows) ? rows[0] : null);
  } catch {
    return { phone: "", email: "" };
  }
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

function balanceHeading(count: number): string {
  return count > 1 ? "Balance paid directly to our team" : "Balance paid directly to our team";
}

function moneyLines(rows: { label: string; cents: number }[]) {
  return rows.map((row) => ({ label: row.label, cents: row.cents, amountLabel: money(row.cents) }));
}

async function present(lead: Record<string, unknown>, audience: "admin" | "quote" | "project" | "connect" | "carpenter", origin = "") {
  const photos = (lead.photo_paths as string[] | null) ?? [];
  const [before, concept] = await Promise.all([
    signPhoto(photos[0] ?? null),
    signPhoto(conceptPath((lead.concept_image_path as string | null) ?? null, photos)),
  ]);
  const split = splitLabels(lead);
  const paid = lead.deposit_status === "paid" || lead.status === "booked" || lead.status === "deposit_paid";
  const hasTimber = leadHasTimber(lead);
  const covers = lead.mason_covers_timber === true ? true : lead.mason_covers_timber === false ? false : null;
  const masonQuoted = masonHasQuoted(lead);
  const carpenterQuoted = carpenterHasQuoted(lead);
  const ready = packageReady(lead);
  const balances = tradeBalances(lead);
  const confirmedFlow = isConfirmedFlow(lead);
  const confirmedTotal = Number(lead.quote_total_cents ?? 0);
  const confirmedDeposit = Number(lead.deposit_cents ?? 0) > 0 ? Number(lead.deposit_cents) : bookingDepositCents(confirmedTotal);
  const pack = confirmedFlow && confirmedTotal > 0
    ? {
      quoteCents: confirmedTotal - confirmedDeposit,
      totalCents: confirmedTotal,
      depositCents: confirmedDeposit,
      partnerFeeCents: 0,
      balances: [{ label: "Balance", cents: confirmedTotal - confirmedDeposit }],
      stripeCents: confirmedDeposit,
    }
    : ready && balances.length > 0 ? clientPackage(balances) : null;
  const bid = clientBidHeadline({
    hasTimber,
    masonCoversTimber: covers,
    masonQuoted,
    carpenterQuoted,
    status: String(lead.status ?? ""),
    canSeeQuote: clientCanSeeQuote,
  });
  const timber = timberItems(lead);
  const showCarpenterLink = hasTimber && covers !== true;
  const base = {
    id: lead.id,
    status: lead.status,
    name: audience === "quote" || audience === "carpenter" ? "" : clientLabel(lead.name),
    location: lead.location ?? "",
    summary: summaryOf(lead),
    beforeUrl: before,
    conceptUrl: concept,
    stoneLabel: split.stone,
    timberLabel: split.timber,
    jobs: lead.jobs ?? [],
    timberItems: timber,
    notes: lead.notes ?? "",
    quoteNotes: lead.quote_notes ?? "",
    startDate: lead.quote_start_date ?? "",
    quoteStoneCents: lead.quote_stone_cents ?? null,
    quoteTimberCents: lead.quote_timber_cents ?? null,
    quoteCents: pack?.quoteCents ?? 0,
    depositCents: pack?.depositCents ?? 0,
    priceLabel: pack ? money(pack.totalCents) : "",
    depositLabel: pack ? money(pack.depositCents) : "",
    balanceHeading: pack ? balanceHeading(balances.length) : "",
    balances: pack ? moneyLines(confirmedFlow ? pack.balances : balances) : [],
    hasTimber,
    masonCoversTimber: covers,
    masonQuoted,
    carpenterQuoted,
    approveReady: ready,
    bidHeadline: lead.design_approved_at && !confirmedFlow && !clientCanSeeQuote(String(lead.status ?? ""))
      ? "Design approved — arranging your free site walkthrough"
      : bid.headline,
    paid,
    revisionNote: lead.revision_note ?? "",
    clientRequestedChanges: lead.client_requested_changes === true || (lead.brief as Record<string, unknown> | null)?.clientRequestedChanges === true,
    builderId: String(lead.builder_id ?? ""),
    needsCustomReview: lead.needs_custom_review === true || (lead.brief as Record<string, unknown> | null)?.needsCustomReview === true,
    designApproved: Boolean(lead.design_approved_at),
    confirmedPriceSent: confirmedFlow,
  };
  if (audience === "admin") {
    const builderRow = await loadBuilder(lead.builder_id);
    return {
      ...base,
      builder: publicBuilder(builderRow),
      builderContact: builderRow ? await loadBuilderContact(builderRow.id) : null,
      ...tradesForClient(true, lead),
      clientEmail: lead.email,
      clientPhone: lead.phone ?? "",
      masonEmail: lead.mason_email ?? "",
      carpenterEmail: lead.carpenter_email ?? "",
      carpenterQuoteCents: lead.carpenter_quote_cents ?? null,
      partnerTermsAgreed: Boolean(lead.quote_terms_accepted_at),
      carpenterTermsAgreed: Boolean(lead.carpenter_terms_accepted_at),
      quoteUrl: `${origin}/quote/${lead.quote_token}`,
      projectUrl: `${origin}/project/${lead.project_token}`,
      connectUrl: lead.mason_connect_token ? `${origin}/connect/${lead.mason_connect_token}` : "",
      carpenterQuoteUrl: showCarpenterLink && lead.carpenter_quote_token ? `${origin}/carpenter/${lead.carpenter_quote_token}` : "",
      carpenterConnectUrl: showCarpenterLink && lead.carpenter_connect_token ? `${origin}/connect/${lead.carpenter_connect_token}` : "",
      approveHint: ready ? "" : hasTimber && covers !== true
        ? "Approve the package once the mason and the carpenter have both sent a price."
        : "Approve a quote after it has been submitted.",
    };
  }
  if (audience === "connect") {
    return {
      ...base,
      name: clientLabel(lead.name),
      clientEmail: String(lead.email ?? ""),
      clientPhone: String(lead.phone ?? ""),
      ...tradesForClient(true, lead),
    };
  }
  if (audience === "carpenter") {
    const first = String(lead.name ?? "").trim().split(/\s+/)[0] || "Homeowner";
    return {
      ...base,
      name: first,
      summary: timber.map((item) => `${item.label}: ${item.detail}`).join(" · "),
      stoneLabel: "",
      timberLabel: "",
      jobs: timberJobIdsFrom(lead),
      clientEmail: "",
      clientPhone: "",
      priceLabel: "",
      depositLabel: "",
      balances: [],
      quoteCents: 0,
      depositCents: 0,
      tradesCompany: String(lead.carpenter_company || ""),
      tradesName: String(lead.carpenter_company || ""),
      tradesEmail: String(lead.carpenter_contact_email || ""),
      tradesPhone: String(lead.carpenter_phone || ""),
      tradesAddress: String(lead.carpenter_address || ""),
      quoteTimberCents: lead.carpenter_quote_cents ?? null,
      startDate: lead.carpenter_start_date ?? "",
      quoteNotes: lead.carpenter_notes ?? "",
    };
  }
  if (audience === "quote") {
    const first = String(lead.name ?? "").trim().split(/\s+/)[0] || "Homeowner";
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
  if (!visible || !bid.showPrices) {
    return {
      ...base,
      stoneLabel: "",
      timberLabel: "",
      notes: lead.notes ?? "",
      quoteNotes: "",
      startDate: "",
      quoteStoneCents: null,
      quoteTimberCents: null,
      quoteCents: 0,
      priceLabel: "",
      depositLabel: "",
      depositCents: 0,
      balanceHeading: "",
      balances: [],
      paid: false,
      ...hiddenTrades,
      paymentsOpen: false,
    };
  }
  const builderRow = await loadBuilder(lead.builder_id);
  const trades = tradesForClient(paid, lead);
  // After a confirmed server-side paid status only: the assigned builder's private contact replaces the mason row.
  if (paid && builderRow) {
    const contact = await loadBuilderContact(builderRow.id);
    if (contact.phone || contact.email) {
      const company = String(builderRow.business_name ?? "");
      const mason = { role: "Mason" as const, company, email: contact.email, phone: contact.phone, address: "" };
      trades.trades = [mason, ...trades.trades.filter((row) => row.role !== "Mason")];
      trades.tradesCompany = company;
      trades.tradesName = company;
      trades.tradesEmail = contact.email;
      trades.tradesPhone = contact.phone;
      trades.tradesAddress = "";
    }
  }
  return {
    ...base,
    stoneLabel: "",
    timberLabel: "",
    builder: publicBuilder(builderRow),
    ...trades,
    paymentsOpen: stripeProvider().configured,
  };
}

function timberJobIdsFrom(lead: Record<string, unknown>): string[] {
  return timberItems(lead).map((item) => item.label);
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response(null, { status: 200, headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);
  try {
    const body = await req.json();
    const action = String(body.action ?? "");
    const origin = appOrigin(req);
    const adminEmail = Deno.env.get("LEAD_NOTIFY_EMAIL") || "rockstarmasonryltd@gmail.com";

    if (action === "builderList") {
      // Public fields for everyone. Phone and email only for a signed-in admin.
      const rows = await loadBuilders();
      const admin = isAdmin(await caller(req));
      const builders = await Promise.all(rows.map(async (row) => ({
        ...publicBuilder(row),
        ...(admin ? { contact: await loadBuilderContact(row.id) } : {}),
      })));
      return json({ builders });
    }

    if (action === "finishLater") {
      const email = String(body.email ?? "").trim();
      if (!FINISH_LATER_EMAIL.test(email) || email.length > 200) return json({ error: "Enter a valid email." }, 400);
      if (!allowFinishLater(email)) return json({ error: "Try again in a little while." }, 429);
      const url = finishLaterUrl(PUBLISHED_SITE_ORIGIN, {
        utm_source: cleanFinishUtm(body.utmSource),
        utm_medium: cleanFinishUtm(body.utmMedium),
        utm_campaign: cleanFinishUtm(body.utmCampaign),
      });
      const letter = finishLaterLetter(url);
      const mailed = await sendMail({
        to: [email],
        subject: letter.subject,
        html: letter.html,
        text: letter.text,
        from: letter.from,
        replyTo: letter.replyTo,
      });
      if (!mailed.sent) return json({ error: "We couldn't send that email. Try again." }, 502);
      return json({ sent: true });
    }

    if (action === "adminAdSources") {
      const user = await caller(req);
      if (!isAdmin(user)) return json({ error: "Sign in as an admin to review leads." }, 401);
      const stamp = statsSinceParam();
      const [visits, leads, steps] = await Promise.all([
        restPages(`ad_visits?select=event,utm_source,utm_campaign,created_at&created_at=gte.${stamp}&order=created_at.desc,id.desc`),
        restPages(`leads?select=utm_source,utm_campaign,created_at&created_at=gte.${stamp}&order=created_at.desc,id.desc`),
        restPages(`brief_steps?select=session_id,source,campaign,step_key,step_index,created_at&created_at=gte.${stamp}&order=created_at.desc,id.desc`).catch(() => []),
      ]);
      const visitRows = Array.isArray(visits) ? visits : [];
      const leadRows = Array.isArray(leads) ? leads : [];
      return json({
        visits: visitRows,
        leads: leadRows,
        windows: adSourceWindows(visitRows, leadRows),
        steps: Array.isArray(steps) ? steps : [],
      });
    }

    if (action === "adminBriefDrafts") {
      const user = await caller(req);
      if (!isAdmin(user)) return json({ error: "Sign in as an admin to review leads." }, 401);
      const rows = await rest("brief_drafts?select=id,name,email,last_step_key,source,design_summary,submitted,updated_at&order=updated_at.desc&limit=500").catch(() => []);
      return json({ drafts: Array.isArray(rows) ? rows : [] });
    }

    if (action === "adminList" || action === "adminGet" || action === "assign" || action === "approve") {
      const user = await caller(req);
      if (!isAdmin(user)) return json({ error: "Sign in as an admin to review leads." }, 401);
      if (action === "adminList") {
        const rows = await rest("leads?select=id,name,status,jobs,quote_token,project_token,mason_connect_token,carpenter_quote_token,carpenter_connect_token,mason_covers_timber,created_at&order=created_at.desc&limit=50");
        const leads = (Array.isArray(rows) ? rows : []).map((row) => {
          const timberLink = leadHasTimber(row) && row.mason_covers_timber !== true;
          return {
            id: row.id,
            name: clientLabel(row.name),
            status: row.status,
            jobs: Array.isArray(row.jobs) ? row.jobs.map((job: unknown) => labelForJob(String(job))).join(", ") : "",
            quoteUrl: `${origin}/quote/${row.quote_token}`,
            projectUrl: `${origin}/project/${row.project_token}`,
            connectUrl: row.mason_connect_token ? `${origin}/connect/${row.mason_connect_token}` : "",
            carpenterQuoteUrl: timberLink && row.carpenter_quote_token ? `${origin}/carpenter/${row.carpenter_quote_token}` : "",
            carpenterConnectUrl: timberLink && row.carpenter_connect_token ? `${origin}/connect/${row.carpenter_connect_token}` : "",
          };
        });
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
        const html = `<h2>A Stone &amp; Timber lead is ready for your price</h2>
          <p>Review the brief and send your quote in the app. Please do not reply to this email.</p>
          <p><a href="${link}">Open the quote</a></p>`;
        const timberJob = leadHasTimber(updated) && updated.mason_covers_timber !== true;
        const masonMail = await sendMail({
          to: timberJob ? [mason] : [mason, carpenter].filter(Boolean),
          subject: "Quote request from Stone & Timber",
          html,
        });
        let carpenterMail = { sent: false };
        if (timberJob && carpenter) {
          const carpenterLink = `${origin}/carpenter/${updated.carpenter_quote_token}`;
          carpenterMail = await sendMail({
            to: [carpenter],
            subject: "Timber quote request from Stone & Timber",
            html: `<h2>A Stone &amp; Timber lead needs a timber price</h2>
              <p>This page lists the timber items only. Please do not reply to this email.</p>
              <p><a href="${carpenterLink}">Open the timber quote</a></p>`,
          });
        }
        const sent = masonMail.sent || carpenterMail.sent;
        return json({
          lead: await present(updated, "admin", origin),
          quoteUrl: link,
          emailSent: sent,
          emailNote: sent ? undefined : MANUAL_EMAIL_NOTE,
        });
      }

      if (lead.status === "approved" || lead.status === "booked" || lead.status === "deposit_paid" || lead.status === "approved_by_mason") {
        return json({
          lead: await present(lead, "admin", origin),
          projectUrl: `${origin}/project/${lead.project_token}`,
          emailSent: true,
        });
      }
      if (!packageReady(lead)) {
        return json({ error: "Approve the package once the mason and the carpenter have both sent a price." }, 400);
      }
      if (!canMove(String(lead.status), "approved")) return json({ error: "Approve a quote after it has been submitted." }, 400);
      const patch: Record<string, unknown> = { status: "approved", approved_at: new Date().toISOString() };
      if (lead.mason_covers_timber === false) {
        const stone = Number(lead.quote_stone_cents ?? 0);
        const timber = Number(lead.carpenter_quote_cents ?? 0);
        const total = stone + timber;
        const fees = depositCents(total);
        patch.quote_timber_cents = timber;
        patch.quote_total_cents = total;
        patch.deposit_cents = fees.depositCents;
        patch.partner_fee_cents = fees.partnerFeeCents;
      }
      const updated = await patchLead(String(lead.id), patch);
      const link = `${origin}/project/${updated.project_token}`;
      // Trades prices stay internal. The client only gets a price when the admin sends the confirmed price.
      return json({
        lead: await present(updated, "admin", origin),
        projectUrl: link,
        emailSent: false,
        emailNote: "Saved in admin. The client is not emailed until you send the confirmed price.",
      });
    }

    if (action === "approveDesign" || action === "sendBookingDeposit") {
      const user = await caller(req);
      if (!isAdmin(user)) return json({ error: "Sign in as an admin to review leads." }, 401);
      const lead = await leadBy("id", String(body.leadId ?? ""));
      if (!lead) return json({ error: "Lead not found" }, 404);
      if (isBooked(lead)) return json({ error: "This deposit is already paid." }, 400);
      const link = `${origin}/project/${lead.project_token}`;

      if (action === "approveDesign") {
        if (isConfirmedFlow(lead)) return json({ error: "The confirmed price was already sent for this project." }, 400);
        const updated = lead.design_approved_at
          ? lead
          : await patchLead(String(lead.id), { design_approved_at: new Date().toISOString() });
        const mail = lead.design_approved_at
          ? { sent: true }
          : await deliverClientMail(designApprovedLetter({ email: String(updated.email ?? ""), projectUrl: link }));
        return json({
          lead: await present(updated, "admin", origin),
          projectUrl: link,
          emailSent: mail.sent,
          emailNote: mail.sent ? undefined : MANUAL_EMAIL_NOTE,
        });
      }

      const dollars = Number(body.confirmedTotalDollars);
      const total = Math.round(dollars * 100);
      if (!Number.isFinite(dollars) || dollars <= 0 || !Number.isInteger(total) || total <= 0) {
        return json({ error: "Enter the confirmed final price in dollars." }, 400);
      }
      const deposit = bookingDepositCents(total);
      const now = new Date().toISOString();
      const updated = await patchLead(String(lead.id), {
        status: "approved",
        approved_at: lead.approved_at || now,
        confirmed_price_sent_at: now,
        quote_total_cents: total,
        deposit_cents: deposit,
        partner_fee_cents: deposit,
        deposit_status: "unpaid",
        deposit_reminder_sent_at: null,
      });
      const mail = await deliverClientMail(confirmedLetter(updated, link));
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
      const builderId = String(body.builderId ?? "").trim();
      const builderRow = builderId ? await loadBuilder(builderId) : null;
      if (builderId && (!builderRow || builderRow.active === false)) return json({ error: "Choose a builder from the list." }, 400);
      const hasTimber = leadHasTimber(lead);
      if (hasTimber && body.coversTimber !== true && body.coversTimber !== false) {
        return json({ error: "Say whether you can also build the timber items." }, 400);
      }
      const coversTimber = hasTimber ? body.coversTimber === true : null;
      const quoteStatus = String(lead.status ?? "");
      if (!canMove(quoteStatus, "approved") && !canMove(quoteStatus, "quoted")) {
        return json({ error: quoteClosedMessage(quoteStatus) }, 400);
      }
      const now = new Date().toISOString();
      const contactPatch = {
        quote_start_date: body.startDate || null,
        quote_notes: String(body.notes ?? "").slice(0, 2000),
        tradesperson_name: contact.contact.company,
        tradesperson_company: contact.contact.company,
        tradesperson_email: contact.contact.email,
        tradesperson_phone: contact.contact.phone,
        tradesperson_address: contact.contact.address || null,
        quoted_at: lead.quoted_at || now,
        quote_terms_accepted_at: now,
        ...(builderRow ? { builder_id: String(builderRow.id) } : {}),
      };
      const builderLine = builderRow ? ` Builder ${escapeHtml(String(builderRow.business_name ?? ""))}.` : "";
      const adminLink = `${origin}/admin/leads/${lead.id}`;
      if (coversTimber === false) {
        // Internal quote only. A lead the client already has a price for keeps its status and price.
        const keepStatus = quoteStatus === "approved" || quoteStatus === "approved_by_mason";
        const priceLocked = keepStatus || isConfirmedFlow(lead);
        const updated = await patchLead(String(lead.id), {
          ...contactPatch,
          status: keepStatus ? quoteStatus : "quoted",
          mason_covers_timber: false,
          quote_stone_cents: stone,
          quote_timber_cents: 0,
          ...(priceLocked ? {} : { quote_total_cents: null, deposit_cents: null, partner_fee_cents: null, approved_at: null }),
        });
        await sendMail({
          to: [adminEmail],
          subject: `Masonry bid received for ${clientLabel(lead.name)}`,
          html: `<h2>A mason priced the stone only</h2>
            <p>Stone ${escapeHtml(money(stone))}.${builderLine} Copy the carpenter quote link from the admin page. The client does not see a price until you approve the full package.</p>
            <p><a href="${adminLink}">Review in admin</a></p>`,
        });
        return json(masonSafe({ ok: true, lead: await present(updated, "quote", origin) }));
      }
      const total = stone + timber;
      // Internal quote only: never approve the lead and never change a price the client was already sent.
      const keepStatus = quoteStatus === "approved" || quoteStatus === "approved_by_mason";
      const priceLocked = keepStatus || isConfirmedFlow(lead);
      const updated = await patchLead(String(lead.id), {
        ...contactPatch,
        status: keepStatus ? quoteStatus : "quoted",
        mason_covers_timber: coversTimber,
        quote_stone_cents: stone,
        quote_timber_cents: timber,
        ...(priceLocked ? {} : { quote_total_cents: total, deposit_cents: null, partner_fee_cents: null }),
      });
      await sendMail({
        to: [adminEmail],
        subject: `Quote sent for ${clientLabel(lead.name)}`,
        html: `<h2>A mason sent a quote</h2>
          <p>Quoted price ${escapeHtml(money(total))}.${builderLine} Internal quote only. The client is not emailed until you send the confirmed price after the site walkthrough.</p>
          <p><a href="${adminLink}">Review in admin</a></p>`,
      });
      return json(masonSafe({ ok: true, lead: await present(updated, "quote", origin) }));
    }

    if (action === "carpenterGet" || action === "carpenterSubmit") {
      const lead = await leadBy("carpenter_quote_token", String(body.token ?? ""));
      if (!lead) return json({ error: "This quote link is not valid." }, 404);
      if (!leadHasTimber(lead)) return json({ error: "This project has no timber items." }, 400);
      if (lead.mason_covers_timber === true) return json({ error: "The mason is pricing the timber on this project." }, 400);
      if (action === "carpenterGet") return json(masonSafe({ lead: await present(lead, "carpenter", origin) }));
      const timber = Math.round(Number(body.timberDollars) * 100);
      if (!Number.isInteger(timber) || timber <= 0) return json({ error: "Enter the timber price in dollars." }, 400);
      if (body.termsAccepted !== true) return json({ error: "Agree to the partner terms before sending the quote." }, 400);
      const contact = parseMasonContact(body);
      if (!contact.ok) return json({ error: contact.error }, 400);
      const quoteStatus = String(lead.status ?? "");
      if (quoteStatus === "booked" || quoteStatus === "deposit_paid") return json({ error: quoteClosedMessage(quoteStatus) }, 400);
      const now = new Date().toISOString();
      const nextStatus = quoteStatus === "approved" ? quoteStatus : "quoted";
      let updated = await patchLead(String(lead.id), {
        status: canMove(quoteStatus, nextStatus) || quoteStatus === nextStatus ? nextStatus : quoteStatus,
        carpenter_quote_cents: timber,
        carpenter_company: contact.contact.company,
        carpenter_contact_email: contact.contact.email,
        carpenter_phone: contact.contact.phone,
        carpenter_address: contact.contact.address || null,
        carpenter_notes: String(body.notes ?? "").slice(0, 2000),
        carpenter_start_date: body.startDate || null,
        carpenter_quoted_at: lead.carpenter_quoted_at || now,
        carpenter_terms_accepted_at: now,
      });
      if (String(updated.status) === "approved" && updated.mason_covers_timber === false && !isConfirmedFlow(updated)) {
        const stone = Number(updated.quote_stone_cents ?? 0);
        const total = stone + timber;
        const fees = depositCents(total);
        updated = await patchLead(String(lead.id), {
          quote_timber_cents: timber,
          quote_total_cents: total,
          deposit_cents: fees.depositCents,
          partner_fee_cents: fees.partnerFeeCents,
        });
      }
      await sendMail({
        to: [adminEmail],
        subject: `Carpenter bid received for ${clientLabel(lead.name)}`,
        html: `<h2>A carpenter priced the timber</h2>
          <p>Timber ${escapeHtml(money(timber))}. The client does not see a price until you approve the full package.</p>
          <p><a href="${origin}/admin/leads/${lead.id}">Review in admin</a></p>`,
      });
      return json(masonSafe({ ok: true, lead: await present(updated, "carpenter", origin) }));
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
        const revisionHtml = `<h2>Revision request</h2><p>${escapeHtml(note || "The client adjusted the design within the approved price.")}</p>`;
        if (lead.mason_email) {
          await sendMail({
            to: [String(lead.mason_email)],
            subject: "A client asked to adjust the design",
            html: `${revisionHtml}<p><a href="${link}">Update your quote</a></p>`,
          });
        }
        if (lead.carpenter_email && leadHasTimber(lead) && lead.mason_covers_timber !== true) {
          await sendMail({
            to: [String(lead.carpenter_email)],
            subject: "A client asked to adjust the design",
            html: `${revisionHtml}<p><a href="${origin}/carpenter/${lead.carpenter_quote_token}">Update your timber quote</a></p>`,
          });
        } else if (lead.carpenter_email && !leadHasTimber(lead)) {
          await sendMail({
            to: [String(lead.carpenter_email)],
            subject: "A client asked to adjust the design",
            html: `${revisionHtml}<p><a href="${link}">Update your quote</a></p>`,
          });
        }
        return json({ ok: true, lead: await present(updated, "project") });
      }

      if (String(lead.status) !== "approved") return json({ error: "The confirmed price needs to be sent before a deposit." }, 400);
      if (isBooked(lead)) return json({ available: false, message: "This deposit is already paid." });
      const provider = stripeProvider();
      if (!provider.configured) {
        return json({ available: false, message: "Deposit payments opening soon, we'll contact you" });
      }
      const total = Number(lead.quote_total_cents ?? 0);
      // New flow: 6% of the all-in confirmed total. Legacy approved leads keep 6% of the trades quote.
      const fees = isConfirmedFlow(lead)
        ? { depositCents: Number(lead.deposit_cents ?? 0) > 0 ? Number(lead.deposit_cents) : bookingDepositCents(total), partnerFeeCents: Number(lead.partner_fee_cents ?? 0) }
        : depositCents(total);
      if (fees.depositCents <= 0) return json({ error: "The confirmed price is missing." }, 400);
      const session = await provider.createCheckout({
        leadId: String(lead.id),
        projectToken: String(lead.project_token),
        amountCents: fees.depositCents,
        description: "Project deposit — credited in full toward your build",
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
      const token = String(body.token ?? "");
      const lead = await leadBy("mason_connect_token", token) || await leadBy("carpenter_connect_token", token);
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
