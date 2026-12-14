import { anonymousSessionId, landingPath, rememberAdSource, shouldRecordLanding, type AdSource, type AttributionStore } from '@/lib/adSource';
import { shouldSkipTracking } from '@/lib/internalVisitor';

function memoryStore(): AttributionStore {
  const data = new Map<string, string>();
  return {
    get: (key) => data.get(key) ?? null,
    set: (key, value) => { data.set(key, value); },
    remove: (key) => { data.delete(key); },
  };
}

function webStore(storage: Storage): AttributionStore {
  return {
    get: (key) => {
      try { return storage.getItem(key); } catch { return null; }
    },
    set: (key, value) => {
      try { storage.setItem(key, value); } catch { /* private mode */ }
    },
    remove: (key) => {
      try { storage.removeItem(key); } catch { /* private mode */ }
    },
  };
}

const localFallback = memoryStore();
const sessionFallback = memoryStore();

function localStore(): AttributionStore {
  if (typeof window === 'undefined') return localFallback;
  return webStore(window.localStorage);
}

function sessionStore(): AttributionStore {
  if (typeof window === 'undefined') return sessionFallback;
  return webStore(window.sessionStorage);
}

export function currentBriefSource(): AdSource {
  if (typeof window === 'undefined') {
    return { utm_source: 'direct', utm_medium: null, utm_campaign: null, capturedAt: Date.now() };
  }
  return rememberAdSource(window.location.search, document.referrer, window.location.hostname, localStore()).brief;
}

let visitOnce: Promise<void> | null = null;
let briefOnce: Promise<void> | null = null;

async function insertEvent(event: 'visit' | 'brief_started'): Promise<void> {
  const url = import.meta.env.VITE_SUPABASE_URL;
  const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY;
  if (!url || !anonKey || typeof window === 'undefined') return;
  if (shouldSkipTracking()) return;
  if (event === 'visit' && !shouldRecordLanding(window.location.pathname)) return;
  const attributed = rememberAdSource(window.location.search, document.referrer, window.location.hostname, localStore());
  const source = event === 'visit' ? attributed.visit : attributed.brief;
  const row = {
    session_id: anonymousSessionId(sessionStore()),
    event,
    utm_source: source.utm_source,
    utm_medium: source.utm_medium,
    utm_campaign: source.utm_campaign,
    landing_path: landingPath(window.location.pathname),
  };
  const response = await fetch(`${url}/rest/v1/ad_visits`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      apikey: anonKey,
      Authorization: `Bearer ${anonKey}`,
      Prefer: 'return=minimal',
    },
    body: JSON.stringify(row),
  });
  if (response.ok || response.status === 409) return;
}

export function recordLandingVisit(): Promise<void> {
  if (visitOnce) return visitOnce;
  visitOnce = insertEvent('visit').catch(() => undefined);
  return visitOnce;
}

export function recordBriefStart(): Promise<void> {
  if (briefOnce) return briefOnce;
  briefOnce = insertEvent('brief_started').catch(() => undefined);
  return briefOnce;
}
