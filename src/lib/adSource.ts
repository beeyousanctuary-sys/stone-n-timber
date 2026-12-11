const SOURCE_KEY = 'st.ad.v1';
const SESSION_KEY = 'st.ad.session';
export const AD_SOURCE_MAX_AGE_MS = 30 * 24 * 60 * 60 * 1000;

const TOKEN = /^[a-z0-9][a-z0-9._-]{0,79}$/;
const SKIP_PATH = /^\/(admin|trades|quote|project|connect|carpenter)(\/|$)/;

export interface AdSource {
  utm_source: string;
  utm_medium: string | null;
  utm_campaign: string | null;
  capturedAt: number;
}

export interface AttributionStore {
  get(key: string): string | null;
  set(key: string, value: string): void;
  remove(key: string): void;
}

export function cleanAdToken(value: string | null | undefined): string | null {
  if (!value) return null;
  const cleaned = value.trim().toLowerCase().replace(/[^a-z0-9._-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 80);
  return TOKEN.test(cleaned) ? cleaned : null;
}

export function landingPath(pathname: string): string {
  const path = (pathname.startsWith('/') ? pathname : `/${pathname}`).slice(0, 200);
  return /^\/[a-zA-Z0-9/_.-]{0,199}$/.test(path) ? path : '/';
}

export function shouldRecordLanding(pathname: string): boolean {
  return !SKIP_PATH.test(pathname);
}

/** A referrer on this site, or an unreadable referrer, is not a source. */
export function referrerSource(referrer: string, pageHost: string): string | null {
  if (!referrer) return null;
  try {
    const host = new URL(referrer).hostname.toLowerCase().replace(/^www\./, '');
    const page = pageHost.toLowerCase().replace(/^www\./, '');
    if (!host || host === page) return null;
    return cleanAdToken(host);
  } catch {
    return null;
  }
}

export function sourceFromLanding(search: string, referrer: string, pageHost: string, now = Date.now()): AdSource {
  const params = new URLSearchParams(search.startsWith('?') ? search.slice(1) : search);
  const utmSource = cleanAdToken(params.get('utm_source'));
  const utmMedium = cleanAdToken(params.get('utm_medium'));
  const utmCampaign = cleanAdToken(params.get('utm_campaign'));
  return {
    utm_source: utmSource ?? referrerSource(referrer, pageHost) ?? 'direct',
    utm_medium: utmMedium,
    utm_campaign: utmCampaign,
    capturedAt: now,
  };
}

function readFresh(store: AttributionStore, now: number): AdSource | null {
  const raw = store.get(SOURCE_KEY);
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as AdSource;
    if (!parsed || typeof parsed.capturedAt !== 'number' || now - parsed.capturedAt > AD_SOURCE_MAX_AGE_MS) {
      store.remove(SOURCE_KEY);
      return null;
    }
    const source = cleanAdToken(parsed.utm_source) ?? 'direct';
    return {
      utm_source: source,
      utm_medium: cleanAdToken(parsed.utm_medium),
      utm_campaign: cleanAdToken(parsed.utm_campaign),
      capturedAt: parsed.capturedAt,
    };
  } catch {
    store.remove(SOURCE_KEY);
    return null;
  }
}

function worthKeeping(source: AdSource): boolean {
  return source.utm_source !== 'direct' || source.utm_medium != null || source.utm_campaign != null;
}

/**
 * First landing that names a source wins for 30 days. A direct visit does not
 * block a later ad click, and a later ad click does not replace a fresh source.
 */
export function rememberAdSource(search: string, referrer: string, pageHost: string, store: AttributionStore, now = Date.now()): { visit: AdSource; brief: AdSource } {
  const visit = sourceFromLanding(search, referrer, pageHost, now);
  const existing = readFresh(store, now);
  if (existing) return { visit, brief: existing };
  if (worthKeeping(visit)) store.set(SOURCE_KEY, JSON.stringify(visit));
  return { visit, brief: visit };
}

export function anonymousSessionId(store: AttributionStore): string {
  const existing = store.get(SESSION_KEY);
  if (existing && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(existing)) return existing;
  const id = crypto.randomUUID();
  store.set(SESSION_KEY, id);
  return id;
}
