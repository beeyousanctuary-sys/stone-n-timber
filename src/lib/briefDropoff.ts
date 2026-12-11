export const BRIEF_STEPS = [
  { key: 'photo', index: 0, label: 'Photo' },
  { key: 'project', index: 1, label: 'Project' },
  { key: 'colour', index: 2, label: 'Colour' },
  { key: 'send', index: 3, label: 'Send' },
  { key: 'design', index: 4, label: 'Design' },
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

/** Sessions that reached each step, and how many did not reach the following step. */
export function summarizeBriefDropoff(rows: BriefStepRow[], now: number, days: number, source: string | null = null): BriefDropoff[] {
  const since = now - days * 24 * 60 * 60 * 1000;
  const wanted = source && source !== 'all' ? source : null;
  const sessions = new Map<string, Set<string>>();
  for (const step of BRIEF_STEPS) sessions.set(step.key, new Set());
  for (const row of rows) {
    const at = Date.parse(row.created_at);
    if (!Number.isFinite(at) || at < since) continue;
    const name = (row.source || 'direct').trim().toLowerCase();
    if (wanted && name !== wanted) continue;
    const bucket = sessions.get(row.step_key);
    if (!bucket || !row.session_id) continue;
    bucket.add(row.session_id);
  }
  return BRIEF_STEPS.map((step, index) => {
    const reached = sessions.get(step.key) ?? new Set<string>();
    const next = BRIEF_STEPS[index + 1];
    const nextSessions = next ? sessions.get(next.key) ?? new Set<string>() : null;
    const stopped = nextSessions ? [...reached].filter((id) => !nextSessions.has(id)).length : 0;
    return { key: step.key, label: step.label, index: step.index, reached: reached.size, stopped };
  });
}
