/** Preview and editor traffic. bolt.host is the published site and is not included. */
const PREVIEW_TRAFFIC = /bolt\.new|stackblitz|webcontainer|local-credentialless|localhost|127\.0\.0\.1/i;

export function isPreviewTraffic(host: string, referrer = ""): boolean {
  return PREVIEW_TRAFFIC.test(host) || PREVIEW_TRAFFIC.test(referrer);
}

/**
 * Rows that must not appear in source stats.
 * `source` + `campaign` is the unsubstituted utm template, not a real campaign.
 */
export function isIgnoredStatSource(source: string | null | undefined, campaign: string | null | undefined): boolean {
  const name = (source ?? "").trim().toLowerCase();
  const camp = (campaign ?? "").trim().toLowerCase();
  if (name === "test") return true;
  if (name === "source" && camp === "campaign") return true;
  return PREVIEW_TRAFFIC.test(name) || PREVIEW_TRAFFIC.test(camp);
}

/**
 * Postgres timestamptz JSON often looks like `2026-12-12T18:04:01.123456+00`
 * (microseconds, short offset, or a space instead of T). `Date.parse` of the
 * short `+00` form is NaN, which dropped every step in the browser.
 */
export function parseUtcTimestamp(value: string | null | undefined): number {
  if (!value) return NaN;
  const text = value.trim().replace(" ", "T");
  const match = text.match(
    /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.(\d+))?(?:Z|([+-])(\d{2})(?::?(\d{2}))?)?$/,
  );
  if (!match) {
    const fallback = Date.parse(value);
    return Number.isFinite(fallback) ? fallback : NaN;
  }
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const hour = Number(match[4]);
  const minute = Number(match[5]);
  const second = Number(match[6]);
  const fraction = match[7] ? Number(match[7].slice(0, 3).padEnd(3, "0")) : 0;
  let utc = Date.UTC(year, month - 1, day, hour, minute, second, fraction);
  if (match[8]) {
    const offsetMs = ((Number(match[9]) * 60) + Number(match[10] || 0)) * 60 * 1000;
    utc += match[8] === "+" ? -offsetMs : offsetMs;
  }
  return utc;
}

/** Inclusive rolling window. A few minutes of clock skew in the future still counts. */
export function inStatsWindow(createdAt: string | null | undefined, now: number, days: number): boolean {
  const at = parseUtcTimestamp(createdAt);
  if (!Number.isFinite(at)) return false;
  const since = now - days * 24 * 60 * 60 * 1000;
  return at >= since && at <= now + 5 * 60 * 1000;
}
