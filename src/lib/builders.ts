import { clientPackage } from './quoteFlow.ts';

/** Fields a client may see. Phone and email are not part of this type on purpose. */
export interface PublicBuilder {
  id: string;
  businessName: string;
  contactName: string;
  experience: string;
  logoUrl: string;
  photoUrls: string[];
}

/** Only an admin session ever receives this, from the builderList action. */
export interface BuilderListItem extends PublicBuilder {
  contact?: { phone: string; email: string };
}

/** Builder's price in, project deposit (6%) and project total out. Same math Stripe charges. */
export function builderEstimate(priceDollars: number): { priceCents: number; depositCents: number; totalCents: number } {
  const cents = Number.isFinite(priceDollars) && priceDollars > 0 ? Math.round(priceDollars * 100) : 0;
  const pack = clientPackage([{ role: 'mason', label: 'Builder', cents }]);
  return { priceCents: pack.quoteCents, depositCents: pack.depositCents, totalCents: pack.totalCents };
}

export function centsLabel(cents: number): string {
  return `$${(cents / 100).toLocaleString('en-CA', { minimumFractionDigits: 0, maximumFractionDigits: 2 })}`;
}
