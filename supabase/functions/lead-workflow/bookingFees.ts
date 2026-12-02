import { computeBooking, FEE_CONFIG, type Vertical, type Booking } from "./commissionMath.ts";

export const REFERRAL_PARTNER_BPS = 300;

export interface BriefFeeOptions {
  referralRateApplies?: boolean;
  availableCreditCents?: number;
}

export interface BriefBooking extends Booking {
  referralRateApplied: boolean;
  creditAppliedCents: number;
  onlineDueCents: number;
}

export function computeBookingForBrief(vertical: Vertical, partnerQuoteCents: number, opts: BriefFeeOptions = {}): BriefBooking {
  const credit = opts.availableCreditCents ?? 0;
  if (!Number.isInteger(credit) || credit < 0) throw new Error("availableCreditCents must be a non-negative integer");
  const referral = !!opts.referralRateApplies;
  const cfg = referral ? { ...FEE_CONFIG[vertical], partnerBps: REFERRAL_PARTNER_BPS } : FEE_CONFIG[vertical];
  const b = computeBooking(vertical, partnerQuoteCents, cfg);
  const creditApplied = Math.min(credit, b.depositCents);
  return { ...b, referralRateApplied: referral, creditAppliedCents: creditApplied, onlineDueCents: b.depositCents - creditApplied };
}
