import React, { useEffect, useState } from 'react';
import { BRIEF_STEPS } from '@/lib/briefSteps';
import { quoteWorkflow } from '@/services/quoteApi';

interface DraftRow {
  id: string;
  name: string | null;
  email: string;
  last_step_key: string;
  source: string | null;
  design_summary: string | null;
  submitted: boolean;
  updated_at: string;
}

function stepLabel(key: string): string {
  return BRIEF_STEPS.find((step) => step.key === key)?.label ?? key;
}

function csvCell(value: string): string {
  if (/[",\n]/.test(value)) return `"${value.replace(/"/g, '""')}"`;
  return value;
}

export const UnfinishedBriefs: React.FC = () => {
  const [drafts, setDrafts] = useState<DraftRow[] | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  useEffect(() => {
    void quoteWorkflow<{ drafts: DraftRow[] }>('adminBriefDrafts', {}, true)
      .then((payload) => setDrafts(payload.drafts ?? []))
      .catch((err) => {
        setDrafts([]);
        setMessage(err instanceof Error ? err.message : 'Could not load unfinished briefs.');
      });
  }, []);

  const unfinished = (drafts ?? []).filter((row) => !row.submitted);

  const download = () => {
    const header = ['name', 'email', 'last step', 'source', 'date', 'submitted'];
    const lines = (drafts ?? []).map((row) => [
      row.name ?? '',
      row.email,
      stepLabel(row.last_step_key),
      row.source ?? '',
      row.updated_at ? new Date(row.updated_at).toISOString() : '',
      row.submitted ? 'yes' : 'no',
    ].map(csvCell).join(','));
    const blob = new Blob([[header.join(','), ...lines].join('\n')], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'brief-contacts.csv';
    link.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-5" data-testid="unfinished-briefs">
      <h2 className="font-serif text-xl font-bold text-stone-100">Unfinished briefs</h2>
      {message && <p className="text-base text-stone-300">{message}</p>}
      {drafts && unfinished.length === 0 && !message && <p className="text-base text-stone-300">No unfinished briefs.</p>}
      {unfinished.map((row) => (
        <article key={row.id} className="bg-[#121316] rounded-3xl p-5 border border-white/10 space-y-1">
          <p className="text-base font-semibold text-stone-100">{row.name || 'No name yet'}</p>
          <p className="text-base text-stone-200">{row.email}</p>
          <p className="text-base text-stone-300">Stopped at {stepLabel(row.last_step_key)} · {row.source || 'direct'}</p>
          <p className="text-sm text-stone-300">{row.updated_at ? new Date(row.updated_at).toLocaleString() : ''}</p>
          {row.design_summary && <p className="text-base leading-snug text-stone-200">{row.design_summary}</p>}
        </article>
      ))}
      <div className="space-y-3" data-testid="brief-contacts">
        <h2 className="font-serif text-xl font-bold text-stone-100">Contacts</h2>
        <button type="button" onClick={download} disabled={!drafts || drafts.length === 0} className="w-full min-h-12 rounded-2xl border border-white/10 text-base font-semibold text-stone-100 disabled:opacity-40">
          Download contacts (CSV)
        </button>
      </div>
    </div>
  );
};
