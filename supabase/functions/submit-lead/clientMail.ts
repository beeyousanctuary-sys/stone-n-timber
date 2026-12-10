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

const RESEND_FROM = "Stone & Timber <onboarding@resend.dev>";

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

/** Project deposit: 6% of the quote, in integer cents. The rate is unchanged. */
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

export function priceReadyLetter(input: {
  email: string;
  projectUrl: string;
  depositCents: number;
  totalCents?: number;
  balances?: { label: string; cents: number }[];
}): ClientLetter {
  const amount = money(input.depositCents);
  const link = escapeHtml(input.projectUrl);
  const totals = packageLines(input.totalCents, input.depositCents, input.balances);
  return {
    clientEmail: input.email,
    subject: `Your price is ready: ${amount} deposit to secure your spot`,
    html: `<h2>Your price is ready</h2>
      ${totals}
      <p><strong>Deposit to secure your spot (6%) ${escapeHtml(amount)}</strong></p>
      <p>Reserves your design and your local builder. Credited in full toward your final build.</p>
      <p>Your local mason's price is an estimate. The final price is confirmed after the on-site walkthrough and signed contract.</p>
      <p><a href="${link}">Open your project</a></p>
      <p>Questions? Email stoneandtimbermarketplace@gmail.com</p>`,
  };
}

export function reminderLetter(input: {
  email: string;
  projectUrl: string;
  depositCents: number;
  totalCents?: number;
  balanceCents?: number;
}): ClientLetter {
  const amount = money(input.depositCents);
  const link = escapeHtml(input.projectUrl);
  const totals = input.totalCents
    ? `<p>Project total <strong>${escapeHtml(money(input.totalCents))}</strong>. Balance paid directly to your builder <strong>${escapeHtml(money(input.balanceCents ?? input.totalCents - input.depositCents))}</strong>.</p>`
    : "";
  return {
    clientEmail: input.email,
    subject: `Reminder: ${amount} deposit to secure your spot`,
    html: `<h2>Your price is still waiting</h2>
      ${totals}
      <p><strong>Deposit to secure your spot (6%) ${escapeHtml(amount)}</strong></p>
      <p>Reserves your design and your local builder. Credited in full toward your final build.</p>
      <p><a href="${link}">Open your project</a></p>
      <p>Questions? Email stoneandtimbermarketplace@gmail.com</p>`,
  };
}

export function bookedLetter(input: {
  email: string;
  projectUrl: string;
  totalCents: number;
  depositCents: number;
  balances: { label: string; cents: number }[];
  summary: string;
  startDate: string;
  trades: { role: string; company: string; email: string; phone: string }[];
}): ClientLetter {
  const link = escapeHtml(input.projectUrl);
  const team = input.trades.map((trade) => `<h4>${escapeHtml(trade.role)}</h4>
      <p>${escapeHtml(trade.company)}<br/>${escapeHtml(trade.phone)}<br/>${escapeHtml(trade.email)}</p>`).join("");
  return {
    clientEmail: input.email,
    subject: "Your deposit to secure your spot is received",
    html: `<h2>Your deposit to secure your spot is received</h2>
      <p><strong>Deposit to secure your spot (6%) ${escapeHtml(money(input.depositCents))}</strong></p>
      <p>Reserves your design and your local builder. Credited in full toward your final build.</p>
      ${packageLines(input.totalCents, input.depositCents, input.balances)}
      ${input.summary ? `<p>${escapeHtml(input.summary)}</p>` : ""}
      ${input.startDate ? `<p>Earliest start ${escapeHtml(input.startDate)}</p>` : ""}
      <p>Your local mason's price is an estimate. The final price is confirmed after the on-site walkthrough and signed contract. Your project deposit is credited in full toward your build.</p>
      <h3>Your local curated trades team</h3>
      <p>Your tradespeople will call you soon. If not, you can reach them here.</p>
      ${team}
      ${link ? `<p><a href="${link}">Open your project</a></p>` : ""}
      <p>Questions? Email stoneandtimbermarketplace@gmail.com</p>`,
  };
}

function packageLines(totalCents: number | undefined, depositCents: number, balances?: { label: string; cents: number }[]): string {
  if (!totalCents) return "";
  const heading = balances && balances.length > 1
    ? "Balance paid directly to your builders"
    : "Balance paid directly to your builder";
  const lines = (balances ?? []).map((row) => `<p>${escapeHtml(row.label)} <strong>${escapeHtml(money(row.cents))}</strong></p>`).join("");
  const single = !balances || balances.length <= 1
    ? `<p>${heading} <strong>${escapeHtml(money(totalCents - depositCents))}</strong></p>`
    : `<p>${heading}</p>${lines}`;
  return `<p>Project total <strong>${escapeHtml(money(totalCents))}</strong></p>${single}`;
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
