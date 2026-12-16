import { anonymousSessionId, type AttributionStore } from '@/lib/adSource';
import { shouldSkipTracking } from '@/lib/internalVisitor';
import { touchBriefDraftStep } from '@/lib/briefDraft';
import { BRIEF_STEPS } from '@/lib/briefDropoff';
import { currentBriefSource } from '@/lib/recordAdVisit';

export { BRIEF_STEPS, FUNNEL_STEPS, summarizeBriefDropoff, summarizeBriefFunnel, type BriefDropoff, type BriefFunnelRow, type BriefStepKey, type BriefStepRow } from '@/lib/briefDropoff';

const STORAGE_KEY = 'st.brief.steps.v1';
const sent = new Set<string>();

export function briefStepByKey(key: string): (typeof BRIEF_STEPS)[number] | null {
  return BRIEF_STEPS.find((step) => step.key === key) ?? null;
}

function rememberedSteps(store: AttributionStore): string[] {
  try {
    const parsed = JSON.parse(store.get(STORAGE_KEY) || '[]') as unknown;
    return Array.isArray(parsed) ? parsed.filter((item): item is string => typeof item === 'string') : [];
  } catch {
    return [];
  }
}

function sessionStore(): AttributionStore {
  if (typeof window === 'undefined') {
    return { get: () => null, set: () => undefined, remove: () => undefined };
  }
  return {
    get: (key) => {
      try { return window.sessionStorage.getItem(key); } catch { return null; }
    },
    set: (key, value) => {
      try { window.sessionStorage.setItem(key, value); } catch { /* private mode */ }
    },
    remove: (key) => {
      try { window.sessionStorage.removeItem(key); } catch { /* private mode */ }
    },
  };
}

/** First reach of a step for this browser tab. Failures stay silent. */
export function recordBriefStep(key: string): void {
  try {
    const step = briefStepByKey(key);
    if (!step || shouldSkipTracking()) return;
    if (sent.has(step.key)) return;
    const store = sessionStore();
    const already = rememberedSteps(store);
    if (already.includes(step.key)) {
      sent.add(step.key);
      return;
    }
    sent.add(step.key);
    const url = import.meta.env.VITE_SUPABASE_URL;
    const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY;
    if (!url || !anonKey) return;
    const source = currentBriefSource();
    const row = {
      session_id: anonymousSessionId(store),
      source: source.utm_source,
      campaign: source.utm_campaign,
      step_key: step.key,
      step_index: step.index,
    };
    touchBriefDraftStep(step.key);
    // Plain insert. ON CONFLICT needs SELECT, and anon is not allowed to read this table.
    void fetch(`${url}/rest/v1/brief_steps`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        apikey: anonKey,
        Authorization: `Bearer ${anonKey}`,
        Prefer: 'return=minimal',
      },
      body: JSON.stringify(row),
    }).then((response) => {
      if (!response.ok && response.status !== 409) return;
      const next = rememberedSteps(store);
      if (!next.includes(step.key)) store.set(STORAGE_KEY, JSON.stringify([...next, step.key]));
    }).catch(() => undefined);
  } catch {
    /* a tracking failure must not interrupt the visit */
  }
}
