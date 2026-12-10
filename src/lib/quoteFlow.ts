import { computeCommission, dollarsToCents } from './commissionMath.ts';
import { canonicalSiteOrigin, PUBLISHED_SITE_ORIGIN, rewriteSiteUrl } from './publishedSite.ts';

/** Inbox to booked. Admin approval sits between a quote and a deposit. */
export const QUOTE_STATUSES = ['new', 'assigned', 'quoted', 'approved', 'booked'] as const;
export type QuoteFlowStatus = (typeof QUOTE_STATUSES)[number];

const NEXT: Record<string, readonly string[]> = {
  new: ['assigned', 'quoted', 'approved'],
  pending_mason: ['assigned', 'quoted', 'approved'],
  assigned: ['quoted', 'approved'],
  quoted: ['approved', 'quoted'],
  approved: ['approved', 'booked', 'assigned', 'quoted'],
  approved_by_mason: ['approved'],
  booked: [],
};

export function canTransition(from: string, to: string): boolean {
  return (NEXT[from] ?? []).includes(to);
}

/** Project types only, in a short heading. First label keeps its case; the rest are lower case, joined with an Oxford &. */
export function quoteRequestHeading(labels: string[]): string {
  const clean = labels.map((label) => label.trim()).filter(Boolean);
  if (clean.length === 0) return 'Quote request';
  const titled = clean.map((label, index) => (index === 0 ? label : label.toLowerCase()));
  const list = titled.length === 1
    ? titled[0]
    : titled.length === 2
      ? `${titled[0]} & ${titled[1]}`
      : `${titled.slice(0, -1).join(', ')} & ${titled[titled.length - 1]}`;
  return `Quote request: ${list}`;
}

/** A mason can price a new or assigned lead, and can edit until the deposit is paid. */
export function masonCanQuote(status: string): boolean {
  return status === 'new' || status === 'pending_mason' || status === 'assigned' || status === 'quoted' || status === 'approved' || status === 'approved_by_mason';
}

export const PROJECT_DEPOSIT_NAME = 'Project deposit — credited in full toward your build';
/** Results screen: the line under the initial project deposit. */
export const INITIAL_DEPOSIT_LINE = 'To secure your spot and start your build.';
export const PROJECT_DEPOSIT_LINE = 'Reserves your design and your local builder. Credited in full toward your final build.';
export const TRADES_TEAM_HEADING = 'Your local curated trades team';
export const TRADES_TEAM_NOTE = 'Your tradespeople will call you soon. If not, you can reach them here.';
export const DIRECT_PAY_NOTE = "The client pays you your quoted price directly. The client's reservation deposit is handled by Stone & Timber.";
export const MASONRY_WAITING = 'Masonry bid received — waiting on carpenter';
export const CARPENTER_WAITING = 'Carpenter bid received — waiting on mason';
export const BIDS_PREPARING = 'Your bids are being prepared';
export const BIDS_IN_REVIEW = 'Your bids are in for a final review';
export const MASON_REVIEW = 'Your mason has sent a quote, final review in progress';

export const DEPOSIT_ESTIMATE_NOTE = "Your local mason's price is an estimate. The final price is confirmed after the on-site walkthrough and signed contract. Your project deposit is credited in full toward your build.";

export const CLIENT_ESTIMATE_DISCLAIMER = 'This is an estimate. Your builder confirms the final price at the site walkthrough. Your deposit is part of your project total and is credited in full toward your final price. If a cancellation happens, your deposit can be credited toward another design within 12 months, or you can contact us to request a refund, which we review.';

export const PREPARING_QUOTE = 'Your local mason is preparing your quote';

export function impliedDepositAmount(lowDollars: number, highDollars: number): string {
  const low = depositForQuote(Math.round(lowDollars * 100)).depositCents;
  const high = depositForQuote(Math.round(highDollars * 100)).depositCents;
  const fmt = (cents: number) => `$${Math.round(cents / 100).toLocaleString('en-CA')}`;
  const range = low === high ? fmt(low) : `${fmt(low)} – ${fmt(high)}`;
  return `Deposit to secure your spot (6%) ${range}`;
}

export function impliedDepositCopy(lowDollars: number, highDollars: number): string {
  return `${impliedDepositAmount(lowDollars, highDollars)}\n${PROJECT_DEPOSIT_LINE}`;
}

export function balanceHeading(count: number): string {
  return count > 1 ? 'Balance paid directly to your builders' : 'Balance paid directly to your builder';
}

export const MASON_ESTIMATE_NOTE = 'This is an estimate for the client; the final price is set after your site walkthrough.';

export const PARTNER_TERMS = 'I agree that, in exchange for this referred client, Stone & Timber receives 6% of the final contract price (3% if I referred the client myself), payable when the client signs.';

export function quoteClosedMessage(status: string): string {
  if (status === 'approved' || status === 'approved_by_mason' || status === 'accepted_by_client') {
    return 'This quote is already approved. The client has the project link.';
  }
  if (status === 'booked' || status === 'deposit_paid') {
    return 'This project is already booked.';
  }
  return 'This quote link is not open.';
}

/** Confirmed price, mason notes, start date, and deposit stay hidden until an admin approves. */
export function clientCanSeeQuote(status: string): boolean {
  return status === 'approved' || status === 'booked' || status === 'approved_by_mason' || status === 'deposit_paid' || status === 'accepted_by_client';
}

export function assertTransition(from: string, to: string): void {
  if (!canTransition(from, to)) {
    throw new Error(`A lead cannot move from ${from} to ${to}.`);
  }
}

export function quoteTotalCents(stoneCents: number, timberCents: number): number {
  if (!Number.isInteger(stoneCents) || stoneCents < 0) {
    throw new Error('The stone price must be a whole number of cents.');
  }
  if (!Number.isInteger(timberCents) || timberCents < 0) {
    throw new Error('The timber price must be a whole number of cents.');
  }
  return stoneCents + timberCents;
}

export interface DepositQuote {
  quoteCents: number;
  depositCents: number;
  partnerFeeCents: number;
  dueCents: number;
}

/** Project deposit: 6% of the confirmed quote, in integer cents. Partner 6% is recorded, not charged here. A mason referral records partner 3% and does not change this deposit. */
export function depositForQuote(quoteCents: number): DepositQuote {
  const fees = computeCommission(quoteCents);
  return {
    quoteCents: fees.quoteCents,
    depositCents: fees.depositCents,
    partnerFeeCents: fees.partnerFeeCents,
    dueCents: fees.dueCents,
  };
}

export function centsFromDollars(dollars: number): number {
  return dollarsToCents(dollars);
}

export interface TradeBalance {
  role: 'mason' | 'carpenter';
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

/** One project deposit on the sum of the trade quotes. The Stripe charge is depositCents. */
export function clientPackage(
  balances: TradeBalance[],
  clientBps = 600,
  partnerBps = 600,
): ClientPackage {
  const quoteCents = balances.reduce((sum, row) => sum + Math.max(0, Math.round(row.cents)), 0);
  const fees = computeCommission(quoteCents, clientBps, partnerBps);
  return {
    quoteCents,
    totalCents: fees.clientTotalCents,
    depositCents: fees.depositCents,
    partnerFeeCents: fees.partnerFeeCents,
    balances,
    stripeCents: fees.depositCents,
  };
}

export function clientBidHeadline(input: {
  hasTimber: boolean;
  masonCoversTimber: boolean | null;
  masonQuoted: boolean;
  carpenterQuoted: boolean;
  status: string;
}): { showPrices: boolean; headline: string } {
  const visible = clientCanSeeQuote(input.status);
  const splitOpen = input.hasTimber && input.masonCoversTimber !== true;
  if (!splitOpen) {
    if (visible) return { showPrices: true, headline: '' };
    if (input.status === 'quoted' || input.masonQuoted) return { showPrices: false, headline: MASON_REVIEW };
    return { showPrices: false, headline: PREPARING_QUOTE };
  }
  if (visible) return { showPrices: true, headline: '' };
  if (input.masonQuoted && input.carpenterQuoted) return { showPrices: false, headline: BIDS_IN_REVIEW };
  if (input.masonQuoted) return { showPrices: false, headline: MASONRY_WAITING };
  if (input.carpenterQuoted) return { showPrices: false, headline: CARPENTER_WAITING };
  return { showPrices: false, headline: BIDS_PREPARING };
}

export const DEPOSIT_UNAVAILABLE = "Deposit payments opening soon, we'll contact you";

export const SUPPORT_EMAIL = 'stoneandtimbermarketplace@gmail.com';

export const MANUAL_EMAIL_NOTE = 'Email not sent automatically - copy the link and send it yourself';

export function validContactEmail(value: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim());
}

export function validPhone(value: string): boolean {
  const digits = value.replace(/\D/g, '');
  return digits.length >= 10 && digits.length <= 15;
}

export function leadStatusLabel(status: string): string {
  switch (status) {
    case 'new':
    case 'pending_mason':
      return 'New';
    case 'assigned':
      return 'Mason assigned';
    case 'quoted':
      return 'Quote received';
    case 'approved':
    case 'approved_by_mason':
    case 'accepted_by_client':
      return 'Approved';
    case 'deposit_paid':
    case 'booked':
      return 'Deposit paid';
    case 'closed':
      return 'Closed';
    default:
      return status;
  }
}

function isLocalOrigin(value: string): boolean {
  return /localhost|127\.0\.0\.1/i.test(value);
}

/** Magic-link return URL. The page the person is on is already allowed by Supabase. A different configured origin is used only from localhost. */
export function authRedirect(path: string, origins?: { configured?: string; pageOrigin?: string }): string {
  const configured = canonicalSiteOrigin(origins?.configured ?? import.meta.env.VITE_APP_ORIGIN ?? '');
  const page = canonicalSiteOrigin(origins?.pageOrigin ?? (typeof window !== 'undefined' ? window.location.origin : ''));
  const origin = page && !isLocalOrigin(page)
    ? page
    : configured && !isLocalOrigin(configured)
      ? configured
      : (page || configured);
  const route = path.startsWith('/') ? path : `/${path}`;
  return `${origin}${route}`;
}

/** Comma, space, or semicolon separated. Blank entries are dropped. */
export function parseAllowlist(raw: string): string[] {
  return raw.split(/[\s,;]+/).map((item) => item.trim().toLowerCase()).filter(Boolean);
}

/** Absolute link for the admin to copy. Prefer a server URL, then VITE_APP_ORIGIN, then this page's origin. */
export function absoluteAppLink(path: string, serverUrl?: string): string {
  if (serverUrl && /^https?:\/\//.test(serverUrl)) return rewriteSiteUrl(serverUrl);
  const configured = canonicalSiteOrigin(import.meta.env.VITE_APP_ORIGIN ?? '');
  const page = typeof window !== 'undefined' ? canonicalSiteOrigin(window.location.origin) : '';
  const origin = configured || page || PUBLISHED_SITE_ORIGIN;
  return `${origin}${path.startsWith('/') ? path : `/${path}`}`;
}

export function checkoutOffer(hasStripeSecret: boolean): { available: boolean; message?: string } {
  if (!hasStripeSecret) return { available: false, message: DEPOSIT_UNAVAILABLE };
  return { available: true };
}

export function isAdminEmail(email: string | null | undefined, allowlist: string, role?: string | null): boolean {
  const listed = parseAllowlist(allowlist);
  const normalized = (email ?? '').trim().toLowerCase();
  if (normalized && listed.includes(normalized)) return true;
  return role === 'admin';
}

export interface PublicProjectView {
  name: string;
  location: string;
  summary: string;
  beforeUrl: string;
  conceptUrl: string;
  stoneLabel: string;
  timberLabel: string;
  priceLabel: string;
  depositLabel: string;
  notes: string;
  startDate: string;
  status: string;
  depositAvailable: boolean;
  depositMessage: string;
  paid: boolean;
  tradesName: string;
  tradesPhone: string;
  tradesEmail: string;
  quoteCents: number;
  hasTimber: boolean;
}

export function projectView(input: {
  name: string;
  location: string;
  summary: string;
  beforeUrl: string;
  conceptUrl: string;
  stoneCents: number;
  timberCents: number;
  notes: string;
  startDate: string;
  status: string;
  paid: boolean;
  tradesName: string;
  tradesPhone: string;
  tradesEmail: string;
  paymentsOpen: boolean;
}): PublicProjectView {
  const total = quoteTotalCents(input.stoneCents, Math.max(0, input.timberCents));
  const deposit = total > 0 ? depositForQuote(total) : null;
  const money = (cents: number) => `$${(cents / 100).toLocaleString('en-CA', { maximumFractionDigits: 0 })}`;
  return {
    name: input.name,
    location: input.location,
    summary: input.summary,
    beforeUrl: input.beforeUrl,
    conceptUrl: input.conceptUrl,
    stoneLabel: money(input.stoneCents),
    timberLabel: input.timberCents > 0 ? money(input.timberCents) : '',
    priceLabel: deposit ? money(total + deposit.depositCents) : money(total),
    depositLabel: deposit ? money(deposit.depositCents) : '',
    notes: input.notes,
    startDate: input.startDate,
    status: input.status,
    depositAvailable: input.paymentsOpen && input.status === 'approved' && !input.paid,
    depositMessage: input.paymentsOpen ? '' : DEPOSIT_UNAVAILABLE,
    paid: input.paid,
    tradesName: input.paid ? input.tradesName : '',
    tradesPhone: input.paid ? input.tradesPhone : '',
    tradesEmail: input.paid ? input.tradesEmail : '',
    quoteCents: total,
    hasTimber: input.timberCents > 0,
  };
}
