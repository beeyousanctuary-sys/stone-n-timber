// One helper for every email the client should receive.
// When MAIL_FROM is set, it goes straight to the client.
// When MAIL_FROM is empty (no verified domain yet), the admin gets a
// ready-to-forward copy. The mason is never a recipient.

export interface ClientLetter {
  clientEmail: string;
  subject: string;
  html: string;
}

export interface MailPlan {
  mode: "client" | "forward" | "unsent";
  from: string;
  to: string[];
  subject: string;
  html: string;
  error?: string;
}

const RESEND_FROM = "Stone & Timber Marketplace <onboarding@resend.dev>";

export function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

export function money(cents: number): string {
  return `$${(cents / 100).toLocaleString("en-CA", { maximumFractionDigits: 0 })}`;
}

/** Design & reservation deposit: 6% of the quote, in integer cents. */
export function depositCentsFromQuote(quoteCents: number): number {
  if (!Number.isInteger(quoteCents) || quoteCents < 0) return 0;
  return Math.round((quoteCents * 600) / 10_000);
}

export function adminAddressList(adminEmails: string, fallback: string): string[] {
  const listed = adminEmails
    .split(/[\s,;]+/)
    .map((item) => item.trim().toLowerCase())
    .filter((item) => item.includes("@"));
  if (listed.length > 0) return [...new Set(listed)];
  const notify = fallback.trim().toLowerCase();
  return notify.includes("@") ? [notify] : [];
}

export function planClientMail(input: {
  letter: ClientLetter;
  mailFrom: string;
  resendKey: string;
  adminEmails: string;
  notifyFallback: string;
}): MailPlan {
  const subject = input.letter.subject;
  const html = input.letter.html;
  if (!input.resendKey.trim()) {
    return { mode: "unsent", from: "", to: [], subject, html, error: "RESEND_API_KEY is not set" };
  }
  const fromConfigured = input.mailFrom.trim();
  if (fromConfigured) {
    return {
      mode: "client",
      from: fromConfigured,
      to: [input.letter.clientEmail.trim()],
      subject,
      html,
    };
  }
  const admins = adminAddressList(input.adminEmails, input.notifyFallback);
  if (admins.length === 0) {
    return { mode: "unsent", from: "", to: [], subject, html, error: "No admin address for the forward copy" };
  }
  const client = escapeHtml(input.letter.clientEmail.trim());
  return {
    mode: "forward",
    from: RESEND_FROM,
    to: admins,
    subject: `Forward to client: ${subject}`,
    html: `<p><strong>Forward this email to ${client}</strong></p>${html}`,
  };
}

export function preparingLetter(input: { email: string; projectUrl: string }): ClientLetter {
  const link = escapeHtml(input.projectUrl);
  return {
    clientEmail: input.email,
    subject: "Your local mason is preparing your quote",
    html: `<h2>Your local mason is preparing your quote</h2>
      <p>Your brief is in. Open your project any time. The price appears there when your local mason sends it.</p>
      <p><a href="${link}">Open your project</a></p>
      <p>Questions? Email stoneandtimbermarketplace@gmail.com</p>`,
  };
}

export function priceReadyLetter(input: { email: string; projectUrl: string; depositCents: number }): ClientLetter {
  const amount = money(input.depositCents);
  const link = escapeHtml(input.projectUrl);
  return {
    clientEmail: input.email,
    subject: `Your price is ready: ${amount} design & reservation deposit`,
    html: `<h2>Your price is ready</h2>
      <p>Your local mason sent a price. The design &amp; reservation deposit is <strong>${escapeHtml(amount)}</strong>, credited in full toward that price.</p>
      <p>Your local mason's price is an estimate. The final price is confirmed after the on-site walkthrough and signed contract.</p>
      <p><a href="${link}">Open your project</a></p>
      <p>Questions? Email stoneandtimbermarketplace@gmail.com</p>`,
  };
}

export function reminderLetter(input: { email: string; projectUrl: string; depositCents: number }): ClientLetter {
  const amount = money(input.depositCents);
  const link = escapeHtml(input.projectUrl);
  return {
    clientEmail: input.email,
    subject: `Reminder: ${amount} design & reservation deposit`,
    html: `<h2>Your price is still waiting</h2>
      <p>Your local mason's price is ready. The design &amp; reservation deposit of <strong>${escapeHtml(amount)}</strong> is credited in full toward your project.</p>
      <p><a href="${link}">Open your project</a></p>
      <p>Questions? Email stoneandtimbermarketplace@gmail.com</p>`,
  };
}

export async function deliverClientMail(letter: ClientLetter): Promise<{ sent: boolean; mode: MailPlan["mode"]; error?: string }> {
  const plan = planClientMail({
    letter,
    mailFrom: Deno.env.get("MAIL_FROM") ?? "",
    resendKey: Deno.env.get("RESEND_API_KEY") ?? "",
    adminEmails: Deno.env.get("ADMIN_EMAILS") ?? "",
    notifyFallback: Deno.env.get("LEAD_NOTIFY_EMAIL") || "rockstarmasonryltd@gmail.com",
  });
  if (plan.mode === "unsent") return { sent: false, mode: "unsent", error: plan.error };
  try {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${Deno.env.get("RESEND_API_KEY")}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from: plan.from,
        to: plan.to,
        reply_to: Deno.env.get("MAIL_REPLY_TO") || "stoneandtimbermarketplace@gmail.com",
        subject: plan.subject,
        html: plan.html,
      }),
    });
    if (!res.ok) {
      const detail = await res.text();
      return { sent: false, mode: plan.mode, error: `Resend ${res.status}: ${detail.slice(0, 240)}` };
    }
    return { sent: true, mode: plan.mode };
  } catch (err) {
    return { sent: false, mode: plan.mode, error: err instanceof Error ? err.message : "Email send failed" };
  }
}
