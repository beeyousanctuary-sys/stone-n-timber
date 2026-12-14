export const FINISH_LATER_FROM = "Stone & Timber <stoneandtimbermarketplace@gmail.com>";
export const FINISH_LATER_REPLY = "stoneandtimbermarketplace@gmail.com";

export function cleanFinishUtm(value: unknown): string | null {
  const cleaned = String(value ?? "").trim().toLowerCase().replace(/[^a-z0-9._-]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 80);
  return /^[a-z0-9][a-z0-9._-]{0,79}$/.test(cleaned) ? cleaned : null;
}

/** Link back to the design start, keeping the visit's source and campaign. */
export function finishLaterUrl(origin: string, source: { utm_source?: string | null; utm_medium?: string | null; utm_campaign?: string | null }): string {
  const page = new URL("/", origin);
  if (source.utm_source && source.utm_source !== "direct") page.searchParams.set("utm_source", source.utm_source);
  if (source.utm_medium) page.searchParams.set("utm_medium", source.utm_medium);
  if (source.utm_campaign) page.searchParams.set("utm_campaign", source.utm_campaign);
  return page.toString();
}

function escapeHtml(value: string): string {
  return value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

export function finishLaterLetter(url: string): { subject: string; text: string; html: string; from: string; replyTo: string } {
  const subject = "Finish your design";
  const text = `When you're home, open this link to start your design:\n\n${url}\n`;
  const safe = escapeHtml(url);
  const html = `<p>When you're home, open this link to start your design:</p><p><a href="${safe}">${safe}</a></p>`;
  return { subject, text, html, from: FINISH_LATER_FROM, replyTo: FINISH_LATER_REPLY };
}
