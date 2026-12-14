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
  text?: string;
  from?: string;
  replyTo?: string;
}): Promise<{ sent: boolean; error?: string }> {
  try {
    const key = Deno.env.get("RESEND_API_KEY");
    if (!key) return { sent: false, error: "RESEND_API_KEY is not set" };
    const from = input.from || Deno.env.get("MAIL_FROM") || "Stone & Timber <onboarding@resend.dev>";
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
        ...(input.text ? { text: input.text } : {}),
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

export const PUBLISHED_SITE_ORIGIN = "https://stoneandtimbermarketplace.bolt.host";
const RETIRED_HOST = /beeyousanctuary-sys-m4h6\.bolt\.host/i;

function usableConfigured(value: string): string {
  const clean = cleanOrigin(value);
  if (!clean || RETIRED_HOST.test(clean) || isPreviewOrigin(clean)) return "";
  return clean;
}

export function appOrigin(req: Request): string {
  const configured = usableConfigured(Deno.env.get("APP_ORIGIN") || "");
  const requestOrigin = cleanOrigin(req.headers.get("origin") || req.headers.get("referer") || "");
  const requestUsable = requestOrigin && !RETIRED_HOST.test(requestOrigin) ? requestOrigin : "";
  const site = usableConfigured(Deno.env.get("SITE_URL") || "");
  if (configured) return configured;
  if (requestUsable) return requestUsable;
  if (site) return site;
  return PUBLISHED_SITE_ORIGIN;
}

export function money(cents: number): string {
  return `$${(cents / 100).toLocaleString("en-CA", { maximumFractionDigits: 0 })}`;
}
