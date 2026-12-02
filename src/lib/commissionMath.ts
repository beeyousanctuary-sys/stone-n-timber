/** Stone & Timber fee model (blueprint v2): 6% + 6%, remit after signing, no founding rate. */
import { computeBooking, type FeeRate } from '../utils/commissionMath.ts';

export const STONE_TIMBER_FEE = {
  clientBps: 600,
  partnerBps: 600,
  remit: 'after_signing' as const,
  founding: false,
} as const;

export interface CommissionBreakdown {
  quoteCents: number;
  clientFeeCents: number;
  partnerFeeCents: number;
  clientTotalCents: number;
  depositCents: number;
  dueCents: number;
  partnerNetCents: number;
  grossCents: number;
}

/** Integer cents only. The client amount is a design & reservation deposit, credited in full. */
export function computeCommission(
  quoteCents: number,
  clientBps: number = STONE_TIMBER_FEE.clientBps,
  partnerBps: number = STONE_TIMBER_FEE.partnerBps,
): CommissionBreakdown {
  const rate: FeeRate = { clientBps, partnerBps };
  const booking = computeBooking('stone_timber', quoteCents, rate);
  return {
    quoteCents: booking.partnerQuoteCents,
    clientFeeCents: booking.clientFeeCents,
    partnerFeeCents: booking.partnerFeeCents,
    clientTotalCents: booking.clientTotalCents,
    depositCents: booking.depositCents,
    dueCents: booking.partnerQuoteCents,
    partnerNetCents: booking.partnerNetCents,
    grossCents: booking.grossCents,
  };
}

export function dollarsToCents(dollars: number): number {
  return Math.round(dollars * 100);
}

export function centsToDollars(cents: number): number {
  return cents / 100;
}

export function formatCadFromCents(cents: number): string {
  return (cents / 100).toLocaleString('en-CA', { style: 'currency', currency: 'CAD' });
}
