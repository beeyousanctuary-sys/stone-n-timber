import { inStatsWindow, isIgnoredStatSource } from './statsWindow.ts';

export const BRIEF_STEPS = [
  { key: 'photo', index: 0, label: 'Photo' },
  { key: 'project', index: 1, label: 'Project' },
  { key: 'colour', index: 2, label: 'Colour' },
  { key: 'send', index: 3, label: 'Send' },
  { key: 'design', index: 4, label: 'Design' },
  { key: 'saved_for_later', index: 5, label: 'Finish later' },
  { key: 'photo_uploaded', index: 6, label: 'Photo uploaded' },
  { key: 'project_picked', index: 7, label: 'Project picked' },
  { key: 'colour_picked', index: 8, label: 'Colour picked' },
  { key: 'design_created', index: 9, label: 'Design created' },
  { key: 'quote_requested', index: 10, label: 'Quote requested' },
] as const;

/** Admin funnel. `photo` is the upload box on screen. The rest are actions. */
export const FUNNEL_STEPS = [
  { key: 'photo', label: 'Saw upload box' },
  { key: 'photo_uploaded', label: 'Photo uploaded' },
  { key: 'project_picked', label: 'Project picked' },
  { key: 'colour_picked', label: 'Colour picked' },
  { key: 'design_created', label: 'Design created' },
  { key: 'quote_requested', label: 'Quote requested' },
] as const;

export type BriefStepKey = (typeof BRIEF_STEPS)[number]['key'];

export interface BriefStepRow {
  session_id: string;
  source: string | null;
  campaign: string | null;
  step_key: string;
  step_index: number;
  created_at: string;
}

export interface BriefDropoff {
  key: BriefStepKey;
  label: string;
  index: number;
  reached: number;
  stopped: number;
}

export interface BriefFunnelRow {
  key: string;
  label: string;
  count: number;
  /** Share of visits, from 0 to 1. Null when there are no visits to divide by. */
  percent: number | null;
}

const ACTION_KEYS = new Set<string>(FUNNEL_STEPS.map((step) => step.key).filter((key) => key !== 'photo'));
const LINEAR_STEPS = BRIEF_STEPS.filter((step) => step.key !== 'saved_for_later' && !ACTION_KEYS.has(step.key));

/** Sessions that reached each step, and how many did not reach the following step. */
export function summarizeBriefDropoff(rows: BriefStepRow[], now: number, days: number, source: string | null = null): BriefDropoff[] {
  const wanted = source && source !== 'all' ? source : null;
  const sessions = new Map<string, Set<string>>();
  for (const step of BRIEF_STEPS) sessions.set(step.key, new Set());
  for (const row of rows) {
    if (!inStatsWindow(row.created_at, now, days)) continue;
    if (isIgnoredStatSource(row.source, row.campaign)) continue;
    const name = (row.source || 'direct').trim().toLowerCase();
    if (wanted && name !== wanted) continue;
    const bucket = sessions.get(row.step_key);
    if (!bucket || !row.session_id) continue;
    bucket.add(row.session_id);
  }
  const linear = LINEAR_STEPS.map((step, index) => {
    const reached = sessions.get(step.key) ?? new Set<string>();
    const next = LINEAR_STEPS[index + 1];
    const nextSessions = next ? sessions.get(next.key) ?? new Set<string>() : null;
    const stopped = nextSessions ? [...reached].filter((id) => !nextSessions.has(id)).length : 0;
    return { key: step.key, label: step.label, index: step.index, reached: reached.size, stopped };
  });
  const later = BRIEF_STEPS.find((step) => step.key === 'saved_for_later');
  if (!later) return linear;
  const reached = sessions.get(later.key) ?? new Set<string>();
  const continued = sessions.get('project') ?? new Set<string>();
  const stopped = [...reached].filter((id) => !continued.has(id)).length;
  return [...linear, { key: later.key, label: later.label, index: later.index, reached: reached.size, stopped }];
}

function sessionsInWindow(rows: BriefStepRow[], now: number, days: number, source: string | null): Map<string, Set<string>> {
  const wanted = source && source !== 'all' ? source : null;
  const sessions = new Map<string, Set<string>>();
  for (const step of FUNNEL_STEPS) sessions.set(step.key, new Set());
  for (const row of rows) {
    if (!inStatsWindow(row.created_at, now, days)) continue;
    if (isIgnoredStatSource(row.source, row.campaign)) continue;
    const name = (row.source || 'direct').trim().toLowerCase();
    if (wanted && name !== wanted) continue;
    const bucket = sessions.get(row.step_key);
    if (!bucket || !row.session_id) continue;
    bucket.add(row.session_id);
  }
  return sessions;
}

/** Visits plus each funnel point, as a count and a share of those visits. */
export function summarizeBriefFunnel(
  rows: BriefStepRow[],
  now: number,
  days: number,
  source: string | null,
  visits: number,
): BriefFunnelRow[] {
  const sessions = sessionsInWindow(rows, now, days, source);
  const share = (count: number) => (visits > 0 ? count / visits : null);
  return [
    { key: 'visits', label: 'Visits', count: visits, percent: visits > 0 ? 1 : null },
    ...FUNNEL_STEPS.map((step) => {
      const count = sessions.get(step.key)?.size ?? 0;
      return { key: step.key, label: step.label, count, percent: share(count) };
    }),
  ];
}
