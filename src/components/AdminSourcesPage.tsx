import React, { useEffect, useState } from 'react';
import { BrandLogo } from '@/components/BrandLogo';
import { EmailSignIn } from '@/components/EmailSignIn';
import { summarizeBriefFunnel, type BriefStepRow } from '@/lib/briefSteps';
import { isAdminEmail } from '@/lib/quoteFlow';
import { isIgnoredStatSource } from '@/lib/statsWindow';
import { supabase } from '@/lib/supabase';
import { adSourceWindows, type AdLeadRow, type AdVisitRow } from '../../supabase/functions/lead-workflow/adSources';
import { quoteWorkflow } from '@/services/quoteApi';

interface SourceRow {
  source: string;
  campaign: string;
  visits: number;
  started: number;
  submitted: number;
  conversion: number | null;
}

interface SourceWindow {
  days: number;
  rows: SourceRow[];
}

function percent(value: number | null): string {
  if (value == null) return '—';
  return `${Math.round(value * 100)}%`;
}

function visitLabel(count: number): string {
  return `${count} ${count === 1 ? 'visit' : 'visits'}`;
}

function postgresStamp(ms: number): string {
  return new Date(ms).toISOString().replace('.000Z', '.123456+00');
}

/** Dev-only rows so the 7-day window can be checked without the live admin session. */
function samplePayload(now: number): { visits: AdVisitRow[]; leads: AdLeadRow[]; steps: BriefStepRow[] } {
  const day = 24 * 60 * 60 * 1000;
  return {
    visits: [
      { event: 'visit', utm_source: 'sample-data', utm_campaign: 'screenshot', created_at: postgresStamp(now - 2 * day) },
      { event: 'visit', utm_source: 'sample-data', utm_campaign: 'screenshot', created_at: postgresStamp(now - 20 * day) },
      { event: 'visit', utm_source: 'bolt.new', utm_campaign: null, created_at: postgresStamp(now - day) },
      { event: 'visit', utm_source: 'source', utm_campaign: 'campaign', created_at: postgresStamp(now - day) },
    ],
    leads: [],
    steps: [
      { session_id: 'sample-1', source: 'sample-data', campaign: 'screenshot', step_key: 'photo', step_index: 0, created_at: postgresStamp(now - 2 * day) },
      { session_id: 'sample-1', source: 'sample-data', campaign: 'screenshot', step_key: 'photo_uploaded', step_index: 6, created_at: postgresStamp(now - 2 * day) },
      { session_id: 'sample-1', source: 'sample-data', campaign: 'screenshot', step_key: 'project_picked', step_index: 7, created_at: postgresStamp(now - 2 * day) },
      { session_id: 'sample-1', source: 'sample-data', campaign: 'screenshot', step_key: 'colour_picked', step_index: 8, created_at: postgresStamp(now - 2 * day) },
      { session_id: 'sample-1', source: 'sample-data', campaign: 'screenshot', step_key: 'design_created', step_index: 9, created_at: postgresStamp(now - 2 * day) },
      { session_id: 'sample-1', source: 'sample-data', campaign: 'screenshot', step_key: 'quote_requested', step_index: 10, created_at: postgresStamp(now - 2 * day) },
      { session_id: 'sample-1', source: 'sample-data', campaign: 'screenshot', step_key: 'saved_for_later', step_index: 5, created_at: postgresStamp(now - 2 * day) },
      { session_id: 'sample-bolt', source: 'bolt.new', campaign: null, step_key: 'photo', step_index: 0, created_at: postgresStamp(now - day) },
    ],
  };
}

export const AdminSourcesPage: React.FC<{ email: string | null; role: string | null; authChecking: boolean }> = ({ email, role, authChecking }) => {
  const allow = import.meta.env.VITE_ADMIN_EMAILS ?? '';
  const preview = import.meta.env.DEV && typeof window !== 'undefined' && new URLSearchParams(window.location.search).get('preview') === 'sources';
  const admin = preview || isAdminEmail(email, allow, role);
  const [windows, setWindows] = useState<SourceWindow[]>([]);
  const [steps, setSteps] = useState<BriefStepRow[]>([]);
  const [days, setDays] = useState(7);
  const [source, setSource] = useState('all');
  const [message, setMessage] = useState<string | null>(null);

  useEffect(() => {
    if (!admin) return;
    if (preview) {
      const sample = samplePayload(Date.now());
      setWindows(adSourceWindows(sample.visits, sample.leads));
      setSteps(sample.steps);
      return;
    }
    void quoteWorkflow<{ windows?: SourceWindow[]; visits?: AdVisitRow[]; leads?: AdLeadRow[]; steps?: BriefStepRow[] }>('adminAdSources', {}, true)
      .then((payload) => {
        const visits = Array.isArray(payload.visits) ? payload.visits : null;
        setWindows(visits ? adSourceWindows(visits, payload.leads ?? []) : payload.windows ?? []);
        setSteps(payload.steps ?? []);
      })
      .catch((err) => setMessage(err instanceof Error ? err.message : 'Could not load sources.'));
  }, [admin, preview]);

  const rows = (windows.find((window) => window.days === days)?.rows ?? []).filter((row) => !isIgnoredStatSource(row.source, row.campaign));
  const visibleSteps = steps.filter((row) => !isIgnoredStatSource(row.source, row.campaign));
  const totalVisits = rows.reduce((sum, row) => sum + row.visits, 0);
  const funnelVisits = source === 'all' ? totalVisits : rows.filter((row) => row.source === source).reduce((sum, row) => sum + row.visits, 0);
  const funnel = summarizeBriefFunnel(visibleSteps, Date.now(), days, source, funnelVisits);
  const sources = ['all', ...new Set(visibleSteps.map((row) => (row.source || 'direct').trim().toLowerCase()))];

  return (
    <div className="min-h-screen bg-[#0B0C0E] text-stone-100 font-sans pb-16">
      <header className="sticky top-0 z-50 bg-[#0B0C0E] border-b border-white/10 px-4 py-4">
        <div className="flex justify-center"><BrandLogo centered /></div>
      </header>
      <main className="max-w-3xl mx-auto px-4 pt-6 space-y-5">
        {preview && <p className="text-sm text-amber-200">Sample data, not live counts.</p>}
        {authChecking && !preview && <p className="text-sm text-stone-200">Signing you in…</p>}
        {!authChecking && email && !admin && (
          <div className="bg-[#121316] rounded-3xl p-5 border border-white/10 space-y-3">
            <h2 className="font-serif text-xl font-bold">This email isn't an admin</h2>
            <p className="text-sm text-stone-300">Signed in as {email}.</p>
            <button type="button" onClick={() => void supabase?.auth.signOut()} className="w-full min-h-11 rounded-xl border border-white/10 text-sm">Sign out</button>
          </div>
        )}
        {!authChecking && !admin && !email && (
          <div className="bg-[#121316] rounded-3xl p-5 border border-white/10 space-y-3">
            <h2 className="font-serif text-xl font-bold">Admin sign in</h2>
            <p className="text-xs text-stone-400">Use the same magic link as the trades desk. Only an allowlisted admin can review sources.</p>
            <EmailSignIn returnPath="/admin" />
          </div>
        )}
        {admin && (
          <>
            <div className="flex items-end justify-between gap-3">
              <div>
                <h2 className="font-serif text-xl font-bold">Sources</h2>
                <p className="text-xs text-stone-400 mt-1">Visits, briefs started, and briefs submitted. Conversion is submitted briefs divided by visits.</p>
              </div>
              <a href="/admin" className="text-[11px] text-amber-300">Leads</a>
            </div>
            <div className="flex gap-2">
              {[7, 14, 30].map((value) => (
                <button key={value} type="button" onClick={() => setDays(value)}
                  className={`min-h-11 px-3 rounded-full text-xs ${days === value ? 'bg-amber-600 text-white' : 'border border-white/10 text-stone-300'}`}>
                  {value} days
                </button>
              ))}
            </div>
            {!message && <p className="text-base text-stone-100" data-testid="visit-total">{visitLabel(totalVisits)}</p>}
            {message && <p className="text-sm text-stone-300">{message}</p>}
            {rows.length === 0 && !message && <p className="text-base text-stone-300">No visits in this window.</p>}
            {rows.length > 0 && (
              <div className="overflow-x-auto rounded-3xl border border-white/10">
                <table className="w-full text-left text-xs">
                  <thead className="text-stone-400">
                    <tr>
                      <th className="px-3 py-3 font-medium">Source</th>
                      <th className="px-3 py-3 font-medium">Campaign</th>
                      <th className="px-3 py-3 font-medium">Visits</th>
                      <th className="px-3 py-3 font-medium">Started</th>
                      <th className="px-3 py-3 font-medium">Submitted</th>
                      <th className="px-3 py-3 font-medium">Conversion</th>
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((row) => (
                      <tr key={`${row.source}-${row.campaign}`} className="border-t border-white/10 text-stone-200">
                        <td className="px-3 py-3">{row.source}</td>
                        <td className="px-3 py-3">{row.campaign || '—'}</td>
                        <td className="px-3 py-3">{row.visits}</td>
                        <td className="px-3 py-3">{row.started}</td>
                        <td className="px-3 py-3">{row.submitted}</td>
                        <td className="px-3 py-3">{percent(row.conversion)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            <div className="pt-4 space-y-3" data-testid="brief-funnel">
              <div className="flex flex-wrap items-end justify-between gap-3">
                <div>
                  <h2 className="font-serif text-xl font-bold">Funnel</h2>
                  <p className="text-base text-stone-300 mt-1">Visits, who picked a project and colour, who saw the upload box, and who took each action. Each percent is of visits in this window. No names or answers.</p>
                </div>
                <label className="text-base text-stone-200">
                  Source
                  <select value={source} onChange={(event) => setSource(event.target.value)} className="mt-1 block bg-[#21252D] border border-white/10 rounded-xl px-3 py-2 text-base">
                    {sources.map((item) => <option key={item} value={item}>{item === 'all' ? 'All sources' : item}</option>)}
                  </select>
                </label>
              </div>
              <div className="overflow-x-auto rounded-3xl border border-white/10">
                <table className="w-full text-left text-base">
                  <thead className="text-stone-300">
                    <tr>
                      <th className="px-3 py-3 font-medium">Step</th>
                      <th className="px-3 py-3 font-medium">Count</th>
                      <th className="px-3 py-3 font-medium">% of visits</th>
                    </tr>
                  </thead>
                  <tbody>
                    {funnel.map((row) => (
                      <tr key={row.key} className="border-t border-white/10 text-stone-100">
                        <td className="px-3 py-3">{row.label}</td>
                        <td className="px-3 py-3">{row.count}</td>
                        <td className="px-3 py-3">{percent(row.percent)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </>
        )}
      </main>
    </div>
  );
};
