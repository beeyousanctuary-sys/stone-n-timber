/** Published site. The previous Bolt host is retired and must not be used for links. */
export const PUBLISHED_SITE_ORIGIN = 'https://stoneandtimbermarketplace.bolt.host';

const RETIRED_HOST = /beeyousanctuary-sys-m4h6\.bolt\.host/i;

export function canonicalSiteOrigin(value: string | undefined | null): string {
  const clean = String(value ?? '').trim().replace(/\/$/, '');
  if (!clean) return '';
  if (RETIRED_HOST.test(clean)) return PUBLISHED_SITE_ORIGIN;
  return clean;
}

/** Keep the path when a stored link still points at the retired host. */
export function rewriteSiteUrl(value: string): string {
  const clean = value.trim();
  if (!RETIRED_HOST.test(clean)) return clean;
  try {
    const url = new URL(clean);
    return `${PUBLISHED_SITE_ORIGIN}${url.pathname}${url.search}${url.hash}`;
  } catch {
    return PUBLISHED_SITE_ORIGIN;
  }
}
