// Swap this module for another provider. Callers only see a checkout URL or "not configured".

export interface CheckoutRequest {
  leadId: string;
  projectToken: string;
  amountCents: number;
  description: string;
  successUrl: string;
  cancelUrl: string;
}

export interface PaymentProvider {
  configured: boolean;
  createCheckout(input: CheckoutRequest): Promise<{ url: string; sessionId: string }>;
}

export function stripeProvider(): PaymentProvider {
  const secret = Deno.env.get("STRIPE_SECRET_KEY") ?? "";
  return {
    configured: secret.length > 0,
    async createCheckout(input) {
      const body = new URLSearchParams();
      body.set("mode", "payment");
      body.set("success_url", input.successUrl);
      body.set("cancel_url", input.cancelUrl);
      body.set("line_items[0][quantity]", "1");
      body.set("line_items[0][price_data][currency]", "cad");
      body.set("line_items[0][price_data][unit_amount]", String(input.amountCents));
      body.set("line_items[0][price_data][product_data][name]", "6% booking deposit — credited toward your confirmed total");
      body.set("line_items[0][price_data][product_data][description]", "Secures your build date. The remaining balance is paid directly to our team.");
      body.set("metadata[lead_id]", input.leadId);
      body.set("metadata[project_token]", input.projectToken);
      body.set("payment_intent_data[metadata][lead_id]", input.leadId);
      const res = await fetch("https://api.stripe.com/v1/checkout/sessions", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${secret}`,
          "Content-Type": "application/x-www-form-urlencoded",
        },
        body,
      });
      const payload = await res.json();
      if (!res.ok || !payload.url) {
        throw new Error(payload?.error?.message || "The deposit checkout could not be started.");
      }
      return { url: payload.url as string, sessionId: payload.id as string };
    },
  };
}

export async function verifyStripeSignature(payload: string, header: string, secret: string): Promise<boolean> {
  const parts = new Map<string, string>();
  for (const piece of header.split(",")) {
    const [key, value] = piece.split("=");
    if (key && value) parts.set(key, value);
  }
  const timestamp = parts.get("t");
  const signature = parts.get("v1");
  if (!timestamp || !signature) return false;
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const mac = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(`${timestamp}.${payload}`));
  const hex = [...new Uint8Array(mac)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
  return hex === signature;
}
