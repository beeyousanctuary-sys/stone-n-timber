/** Integer cents and basis points. Deposit equals the client fee. Copy of src/utils/commissionMath.ts. */

export type Vertical = "stone_timber";

export interface FeeRate {
  clientBps: number;
  partnerBps: number;
}

export const FEE_CONFIG: Record<Vertical, FeeRate> = {
  stone_timber: { clientBps: 600, partnerBps: 600 },
};

export interface Booking {
  vertical: Vertical;
  partnerQuoteCents: number;
  clientBps: number;
  partnerBps: number;
  clientFeeCents: number;
  partnerFeeCents: number;
  depositCents: number;
  clientTotalCents: number;
  partnerNetCents: number;
  grossCents: number;
}

export function computeBooking(vertical: Vertical, partnerQuoteCents: number, cfg: FeeRate = FEE_CONFIG[vertical]): Booking {
  if (!Number.isInteger(partnerQuoteCents) || partnerQuoteCents < 0) {
    throw new Error("partnerQuoteCents must be a non-negative integer");
  }
  if (!cfg || !Number.isInteger(cfg.clientBps) || !Number.isInteger(cfg.partnerBps) || cfg.clientBps < 0 || cfg.partnerBps < 0) {
    throw new Error("basis points must be non-negative integers");
  }
  const clientFeeCents = Math.round((partnerQuoteCents * cfg.clientBps) / 10_000);
  const partnerFeeCents = Math.round((partnerQuoteCents * cfg.partnerBps) / 10_000);
  return {
    vertical,
    partnerQuoteCents,
    clientBps: cfg.clientBps,
    partnerBps: cfg.partnerBps,
    clientFeeCents,
    partnerFeeCents,
    depositCents: clientFeeCents,
    clientTotalCents: partnerQuoteCents + clientFeeCents,
    partnerNetCents: partnerQuoteCents - partnerFeeCents,
    grossCents: clientFeeCents + partnerFeeCents,
  };
}
