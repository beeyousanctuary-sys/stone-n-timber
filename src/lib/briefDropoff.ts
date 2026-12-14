import { inStatsWindow, isIgnoredStatSource } from './statsWindow.ts';

export const BRIEF_STEPS = [
  { key: 'photo', index: 0, label: 'Photo' },
  { key: 'project', index: 1, label: 'Project' },
  { key: 'colour', index: 2, label: 'Colour' },
  { key: 'send', index: 3, label: 'Send' },
  { key: 'design', index: 4, label: 'Design' },
  { key: 'saved_for_later', index: 5, label: 'Finish later' },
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

const LINEAR_STEPS = BRIEF_STEPS.filter((step) => step.key !== 'saved_for_later');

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
