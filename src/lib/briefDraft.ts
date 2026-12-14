import { anonymousSessionId, type AttributionStore } from '@/lib/adSource';
import { shouldSkipTracking } from '@/lib/internalVisitor';
import { currentBriefSource } from '@/lib/recordAdVisit';
import {
  comfortBudgetLabel, jobTypeLabel, paletteLabel, projectTypeLabel,
  type ComfortBudget, type JobType, type PaletteId, type ProjectType,
} from '@/lib/pricing';
import { validContactEmail } from '@/lib/quoteFlow';

export interface DraftChoices {
  setting: string;
  craftMode: string;
  projects: { job: string; sqft?: number }[];
  timberAccents: string[];
  palette: string;
  comfortBudget: string;
}

/** Choices only. Names, emails, phones, notes, and photos are left out. */
export function designChoiceSummary(input: DraftChoices): string {
  const jobs = input.projects
    .map((project) => {
      const label = projectTypeLabel(project.job as ProjectType);
      return project.sqft ? `${label} ${project.sqft} sq ft` : label;
    })
    .filter(Boolean);
  const accents = input.timberAccents
    .map((accent) => jobTypeLabel(accent as JobType))
    .filter(Boolean);
  const parts = [
    input.setting,
    input.craftMode,
    jobs.join(', '),
    accents.length ? `Timber: ${accents.join(', ')}` : '',
    paletteLabel(input.palette as PaletteId),
    comfortBudgetLabel(input.comfortBudget as ComfortBudget),
  ].filter(Boolean);
  return parts.join(' · ').slice(0, 500);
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

async function callDraft(name: string, args: Record<string, unknown>): Promise<void> {
  const url = import.meta.env.VITE_SUPABASE_URL;
  const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY;
  if (!url || !anonKey || typeof window === 'undefined') return;
  await fetch(`${url}/rest/v1/rpc/${name}`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      apikey: anonKey,
      Authorization: `Bearer ${anonKey}`,
      Prefer: 'return=minimal',
    },
    body: JSON.stringify(args),
  }).catch(() => undefined);
}

export function saveBriefDraft(input: { name: string; email: string; summary: string; lastStepKey: string }): void {
  if (shouldSkipTracking() || !validContactEmail(input.email)) return;
  const source = currentBriefSource();
  void callDraft('save_brief_draft', {
    p_session_id: anonymousSessionId(sessionStore()),
    p_source: source.utm_source,
    p_campaign: source.utm_campaign,
    p_name: input.name.trim(),
    p_email: input.email.trim(),
    p_last_step_key: input.lastStepKey,
    p_summary: input.summary,
  });
}

export function touchBriefDraftStep(stepKey: string): void {
  if (shouldSkipTracking()) return;
  void callDraft('touch_brief_draft_step', {
    p_session_id: anonymousSessionId(sessionStore()),
    p_step_key: stepKey,
  });
}

export function markBriefDraftSubmitted(): void {
  if (shouldSkipTracking()) return;
  void callDraft('mark_brief_draft_submitted', {
    p_session_id: anonymousSessionId(sessionStore()),
  });
}
