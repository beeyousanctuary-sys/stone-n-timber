/** Stone & Timber fee model (blueprint v2): 6% + 6%, remit after signing, no founding rate. */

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
  if (!Number.isInteger(quoteCents) || quoteCents < 0) {
    throw new Error('quoteCents must be a non-negative integer');
  }
  if (!Number.isInteger(clientBps) || !Number.isInteger(partnerBps) || clientBps < 0 || partnerBps < 0) {
    throw new Error('basis points must be non-negative integers');
  }
  const clientFeeCents = Math.round((quoteCents * clientBps) / 10_000);
  const partnerFeeCents = Math.round((quoteCents * partnerBps) / 10_000);
  return {
    quoteCents,
    clientFeeCents,
    partnerFeeCents,
    clientTotalCents: quoteCents + clientFeeCents,
    depositCents: clientFeeCents,
    dueCents: quoteCents,
    partnerNetCents: quoteCents - partnerFeeCents,
    grossCents: clientFeeCents + partnerFeeCents,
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
