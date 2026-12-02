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
  const key = Deno.env.get("RESEND_API_KEY");
  if (!key) return { sent: false, error: "RESEND_API_KEY is not set" };
  const from = Deno.env.get("MAIL_FROM") || "Stone & Timber <onboarding@resend.dev>";
  const replyTo = input.replyTo || Deno.env.get("MAIL_REPLY_TO") || Deno.env.get("LEAD_NOTIFY_EMAIL") || "";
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
}

export function appOrigin(req: Request): string {
  const configured = Deno.env.get("APP_ORIGIN") || Deno.env.get("SITE_URL") || "";
  if (configured) return configured.replace(/\/$/, "");
  const origin = req.headers.get("origin") || "";
  return origin.replace(/\/$/, "");
}

export function money(cents: number): string {
  return `$${(cents / 100).toLocaleString("en-CA", { maximumFractionDigits: 0 })}`;
}
