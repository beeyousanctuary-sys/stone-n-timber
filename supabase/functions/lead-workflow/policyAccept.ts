/** Deposit and credit policy. owner-approval-pending: the owner has not signed off on this wording yet. */

export const POLICY_VERSION = "2026-12-02";

export const POLICY_TEXT = "Your deposit is credited in full toward your total. If your builder cancels or no builder can take your project, we hold your deposit as a credit while we find another builder, for up to 14 days. If we cannot, you can keep the credit for a future project or ask us for a full refund. If you decide not to go ahead after your design and builder have been confirmed, your deposit becomes a credit of the same amount, valid for 12 months, for any project booked through Stone & Timber. Credits are not redeemable for cash except as set out above.";

export function assertPolicyAccepted(accepted: unknown, version: unknown): string | null {
  if (accepted !== true || version !== POLICY_VERSION) {
    return "Accept the deposit and credit policy to continue.";
  }
  return null;
}

export function policyAcceptanceRow(leadId: string, ipHash: string, userAgent: string) {
  return {
    lead_id: leadId,
    policy_version: POLICY_VERSION,
    ip_hash: ipHash,
    user_agent: userAgent.slice(0, 300),
  };
}

export async function hashIp(ip: string, salt: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`${salt}:${ip}`));
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}
