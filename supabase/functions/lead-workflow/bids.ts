// Pure bid rules for the quote workflow. No Deno APIs, so the acceptance
// check can import this file. Fee basis points stay 600 and 600. A mason
// referral uses partner 300 bps; the client deposit rate is unchanged.

import { labelForJob } from "./jobLabels.ts";

export const CLIENT_FEE_BPS = 600;
export const PARTNER_FEE_BPS = 600;
export const REFERRAL_PARTNER_BPS = 300;

const TIMBER = new Set([
  "pergola",
  "gazebo",
  "privacy_screen",
  "timber_steps",
  "timber_bench",
  "timber_mantel",
  "timber_shelves",
  "timber_nooks",
  "deck",
  "portico",
]);

export interface TradeBalance {
  role: "mason" | "carpenter";
  label: string;
  cents: number;
}

export interface ClientPackage {
  quoteCents: number;
  totalCents: number;
  depositCents: number;
  partnerFeeCents: number;
  balances: TradeBalance[];
  stripeCents: number;
}

export function feeCents(quoteCents: number, bps = CLIENT_FEE_BPS): number {
  if (!Number.isInteger(quoteCents) || quoteCents < 0) return 0;
  if (!Number.isInteger(bps) || bps < 0) return 0;
  return Math.round((quoteCents * bps) / 10_000);
}

/** One deposit on the sum of the trade quotes. Stripe charges depositCents. */
export function clientPackage(
  balances: TradeBalance[],
  clientBps = CLIENT_FEE_BPS,
  partnerBps = PARTNER_FEE_BPS,
): ClientPackage {
  const quoteCents = balances.reduce((sum, row) => sum + Math.max(0, row.cents), 0);
  const depositCents = feeCents(quoteCents, clientBps);
  return {
    quoteCents,
    totalCents: quoteCents + depositCents,
    depositCents,
    partnerFeeCents: feeCents(quoteCents, partnerBps),
    balances,
    stripeCents: depositCents,
  };
}

export function leadHasTimber(lead: Record<string, unknown>): boolean {
  if (timberJobIds(lead).length > 0) return true;
  const prefs = (lead.material_prefs ?? {}) as Record<string, unknown>;
  return String(prefs["Timber work"] ?? "").trim().length > 0;
}

export function masonHasQuoted(lead: Record<string, unknown>): boolean {
  return lead.quoted_at != null || lead.quote_terms_accepted_at != null;
}

export function carpenterHasQuoted(lead: Record<string, unknown>): boolean {
  return lead.carpenter_quoted_at != null;
}

export function separateCarpenter(lead: Record<string, unknown>): boolean {
  return lead.mason_covers_timber === false && carpenterHasQuoted(lead);
}

export function packageReady(lead: Record<string, unknown>): boolean {
  if (!masonHasQuoted(lead)) return false;
  if (!leadHasTimber(lead)) return true;
  if (lead.mason_covers_timber === true) return true;
  if (lead.mason_covers_timber === false) return carpenterHasQuoted(lead);
  return false;
}

export function tradeBalances(lead: Record<string, unknown>): TradeBalance[] {
  const stone = wholeCents(lead.quote_stone_cents);
  const masonTimber = wholeCents(lead.quote_timber_cents);
  const carpenter = wholeCents(lead.carpenter_quote_cents);
  const rows: TradeBalance[] = [];
  if (masonHasQuoted(lead)) {
    const masonCents = leadHasTimber(lead) && lead.mason_covers_timber === false ? stone : stone + masonTimber;
    rows.push({ role: "mason", label: "Mason", cents: masonCents });
  }
  if (leadHasTimber(lead) && lead.mason_covers_timber === false && carpenterHasQuoted(lead)) {
    rows.push({ role: "carpenter", label: "Carpenter", cents: carpenter });
  }
  return rows;
}

export interface BidHeadline {
  showPrices: boolean;
  headline: string;
}

export function clientBidHeadline(input: {
  hasTimber: boolean;
  masonCoversTimber: boolean | null;
  masonQuoted: boolean;
  carpenterQuoted: boolean;
  status: string;
  canSeeQuote: (status: string) => boolean;
}): BidHeadline {
  const visible = input.canSeeQuote(input.status);
  const splitOpen = input.hasTimber && input.masonCoversTimber !== true;
  if (!splitOpen) {
    if (visible) return { showPrices: true, headline: "" };
    if (input.status === "quoted" || input.masonQuoted) {
      return { showPrices: false, headline: "Your mason has sent a quote, final review in progress" };
    }
    return { showPrices: false, headline: "Your local mason is preparing your quote" };
  }
  if (visible) return { showPrices: true, headline: "" };
  if (input.masonQuoted && input.carpenterQuoted) {
    return { showPrices: false, headline: "Your bids are in for a final review" };
  }
  if (input.masonQuoted) return { showPrices: false, headline: "Masonry bid received — waiting on carpenter" };
  if (input.carpenterQuoted) return { showPrices: false, headline: "Carpenter bid received — waiting on mason" };
  return { showPrices: false, headline: "Your bids are being prepared" };
}

export function timberItems(lead: Record<string, unknown>): { label: string; detail: string }[] {
  const prefs = (lead.material_prefs ?? {}) as Record<string, unknown>;
  const brief = (lead.brief ?? {}) as Record<string, unknown>;
  const sizes = (brief.timberSizes ?? {}) as Record<string, unknown>;
  return timberJobIds(lead).map((job) => {
    const label = labelForJob(job);
    const pref = String(prefs[label] ?? "").trim();
    const sized = sizeSummary(job, sizes[job]);
    const detail = pref && !pref.includes("$") ? pref : sized;
    return { label, detail };
  });
}

export function scrubTradePayload(body: Record<string, unknown>): Record<string, unknown> {
  const safe: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(body)) {
    if (/project/i.test(key) || key === "connectUrl" || key.endsWith("_connect_token") || key === "carpenterConnectUrl") continue;
    if (typeof value === "string" && /\/project\//.test(value)) continue;
    safe[key] = value && typeof value === "object" && !Array.isArray(value)
      ? scrubTradePayload(value as Record<string, unknown>)
      : value;
  }
  return safe;
}

function timberJobIds(lead: Record<string, unknown>): string[] {
  const brief = (lead.brief ?? {}) as Record<string, unknown>;
  const ids: string[] = [];
  const push = (job: string) => {
    if (TIMBER.has(job) && !ids.includes(job)) ids.push(job);
  };
  if (Array.isArray(lead.jobs)) lead.jobs.forEach((job) => push(String(job)));
  if (Array.isArray(brief.timberAccents)) brief.timberAccents.forEach((job) => push(String(job)));
  return ids;
}

function wholeCents(value: unknown): number {
  const parsed = Number(value ?? 0);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : 0;
}

function sizeSummary(job: string, raw: unknown): string {
  if (!raw || typeof raw !== "object") return "Size not specified";
  const item = raw as Record<string, unknown>;
  const num = (key: string) => {
    const value = Number(item[key]);
    return Number.isFinite(value) && value > 0 ? value : 0;
  };
  if (job === "pergola" || job === "gazebo") {
    const width = num("widthFt");
    const length = num("lengthFt");
    return width && length ? `${width} by ${length} ft` : "Size not specified";
  }
  if (job === "privacy_screen") {
    const length = num("lengthFt");
    const height = num("heightFt");
    if (!length) return "Size not specified";
    return height ? `${length} ft long, ${height} ft tall` : `${length} ft long`;
  }
  if (job === "timber_steps") {
    const count = num("count");
    return count ? `${count} steps` : "Size not specified";
  }
  if (job === "timber_bench") {
    const length = num("lengthFt");
    return length ? `${length} ft long` : "Size not specified";
  }
  return "Size not specified";
}
