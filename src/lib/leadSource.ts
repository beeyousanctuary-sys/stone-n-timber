const SOURCE_KEY = 'st.source.v1';
const REFERRAL_KEY = 'st.referral.v1';
export const ATTRIBUTION_MAX_AGE_MS = 30 * 24 * 60 * 60 * 1000;

const SOURCE_FIELDS = ['src', 'placement', 'utm_source', 'utm_medium', 'utm_campaign'] as const;

export interface AttributedSource {
  src?: string;
  placement?: string;
  utm_source?: string;
  utm_medium?: string;
  utm_campaign?: string;
  capturedAt: number;
}

export interface AttributionStore {
  get(key: string): string | null;
  set(key: string, value: string): void;
  remove(key: string): void;
}

function browserStore(): AttributionStore | null {
  if (typeof window === 'undefined') return null;
  return {
    get: (key) => window.localStorage.getItem(key),
    set: (key, value) => window.localStorage.setItem(key, value),
    remove: (key) => window.localStorage.removeItem(key),
  };
}

function readFresh<T extends { capturedAt: number }>(store: AttributionStore, key: string, now: number): T | null {
  const raw = store.get(key);
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as T;
    if (!parsed || typeof parsed.capturedAt !== 'number' || now - parsed.capturedAt > ATTRIBUTION_MAX_AGE_MS) {
      store.remove(key);
      return null;
    }
    return parsed;
  } catch {
    store.remove(key);
    return null;
  }
}

/** First landing wins for 30 days. Later query strings do not replace a fresh capture. */
export function captureLeadSource(search: string, store: AttributionStore, now = Date.now()): AttributedSource | null {
  const existing = readFresh<AttributedSource>(store, SOURCE_KEY, now);
  if (existing) return existing;
  const params = new URLSearchParams(search.startsWith('?') ? search.slice(1) : search);
  const next: AttributedSource = { capturedAt: now };
  for (const field of SOURCE_FIELDS) {
    const value = params.get(field)?.trim().slice(0, 120);
    if (value) next[field] = value;
  }
  if (Object.keys(next).length === 1) return null;
  store.set(SOURCE_KEY, JSON.stringify(next));
  return next;
}

export function readLeadSource(store: AttributionStore, now = Date.now()): AttributedSource | null {
  return readFresh<AttributedSource>(store, SOURCE_KEY, now);
}

export function rememberReferral(partnerId: string, store: AttributionStore, now = Date.now()): void {
  store.set(REFERRAL_KEY, JSON.stringify({ partnerId, capturedAt: now }));
}

export function readReferralId(store: AttributionStore, now = Date.now()): string | null {
  const saved = readFresh<{ partnerId: string; capturedAt: number }>(store, REFERRAL_KEY, now);
  return saved?.partnerId ?? null;
}

export function captureLandingSource(): AttributedSource | null {
  const store = browserStore();
  if (!store || typeof window === 'undefined') return null;
  return captureLeadSource(window.location.search, store);
}

export function currentLeadSource(): AttributedSource | null {
  const store = browserStore();
  if (!store) return null;
  return readLeadSource(store);
}

export function currentReferralId(): string | null {
  const store = browserStore();
  if (!store) return null;
  return readReferralId(store);
}

export function rememberReferralInBrowser(partnerId: string): void {
  const store = browserStore();
  if (!store) return;
  rememberReferral(partnerId, store);
}
