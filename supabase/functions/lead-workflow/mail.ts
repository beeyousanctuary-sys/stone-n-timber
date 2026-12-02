export function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

export async function sendMail(input: {
  to: string[];
  subject: string;
  html: string;
  replyTo?: string;
}): Promise<{ sent: boolean; error?: string }> {
  try {
    const key = Deno.env.get("RESEND_API_KEY");
    if (!key) return { sent: false, error: "RESEND_API_KEY is not set" };
    const from = Deno.env.get("MAIL_FROM") || "Stone & Timber <onboarding@resend.dev>";
    const replyTo = input.replyTo || Deno.env.get("MAIL_REPLY_TO") || "stoneandtimbermarketplace@gmail.com";
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${key}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from,
        to: input.to,
        reply_to: replyTo || undefined,
        subject: input.subject,
        html: input.html,
      }),
    });
    if (!res.ok) {
      const detail = await res.text();
      return { sent: false, error: `Resend ${res.status}: ${detail.slice(0, 240)}` };
    }
    return { sent: true };
  } catch (err) {
    return { sent: false, error: err instanceof Error ? err.message : "Email send failed" };
  }
}

function cleanOrigin(value: string): string {
  const trimmed = value.trim();
  if (!trimmed) return "";
  try {
    return new URL(trimmed).origin;
  } catch {
    return trimmed.replace(/\/$/, "");
  }
}

/** A Bolt or webcontainer preview is not the published site. */
export function isPreviewOrigin(value: string): boolean {
  return /webcontainer|local-credentialless|bolt\.new|stackblitz|localhost|127\.0\.0\.1/i.test(value);
}

export function appOrigin(req: Request): string {
  const configured = cleanOrigin(Deno.env.get("APP_ORIGIN") || "");
  const requestOrigin = cleanOrigin(req.headers.get("origin") || req.headers.get("referer") || "");
  if (configured && !isPreviewOrigin(configured)) return configured;
  if (requestOrigin) return requestOrigin;
  return cleanOrigin(Deno.env.get("SITE_URL") || "");
}

export function money(cents: number): string {
  return `$${(cents / 100).toLocaleString("en-CA", { maximumFractionDigits: 0 })}`;
}
