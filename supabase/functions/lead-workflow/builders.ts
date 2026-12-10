// Builder profiles. No Deno APIs, so the acceptance check can import this file.
// public.builders holds only fields a client may see. Phone and email live in
// public.builder_private, which no browser role can read. The edge function
// reads it with the service role and returns it only to a signed-in admin.

import { clientPackage } from "./bids.ts";

export interface PublicBuilder {
  id: string;
  businessName: string;
  contactName: string;
  experience: string;
  logoUrl: string;
  photoUrls: string[];
}

export interface BuilderContact {
  phone: string;
  email: string;
}

/** The only place a builders row becomes a client-safe object. It copies named fields. */
export function publicBuilder(row: Record<string, unknown> | null | undefined): PublicBuilder | null {
  if (!row || !row.id) return null;
  const photos = Array.isArray(row.photo_paths) ? row.photo_paths.map((item) => String(item)).filter(Boolean) : [];
  return {
    id: String(row.id),
    businessName: String(row.business_name ?? ""),
    contactName: String(row.contact_first_name ?? ""),
    experience: String(row.experience_label ?? ""),
    logoUrl: String(row.logo_path ?? ""),
    photoUrls: photos,
  };
}

export function builderContact(row: Record<string, unknown> | null | undefined): BuilderContact {
  return { phone: String(row?.phone ?? ""), email: String(row?.email ?? "") };
}

/** Builder's price in, deposit (6%) and project total out. Same rule Stripe uses. */
export function builderQuote(priceCents: number): { priceCents: number; depositCents: number; totalCents: number } {
  const pack = clientPackage([{ role: "mason", label: "Builder", cents: Math.max(0, priceCents) }]);
  return { priceCents: pack.quoteCents, depositCents: pack.depositCents, totalCents: pack.totalCents };
}
