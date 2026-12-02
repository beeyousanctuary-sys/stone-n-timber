import React, { useEffect, useState } from 'react';
import { quoteWorkflow } from '@/services/quoteApi';
import { absoluteAppLink, isAdminEmail, MANUAL_EMAIL_NOTE } from '@/lib/quoteFlow';
import { isSupabaseConfigured, supabase } from '@/lib/supabase';
import { downloadQrPng } from '@/lib/qrPng';
import { SiteFooter } from '@/components/SiteFooter';
import { BrandLogo } from '@/components/BrandLogo';

interface SourceRow {
  source: string;
  placement: string;
  leads: number;
  quoted: number;
  approved: number;
  depositsPaid: number;
}

function Shell({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-screen bg-[#0B0C0E] text-stone-100 font-sans pb-16">
      <header className="sticky top-0 z-50 bg-[#0B0C0E] border-b border-white/10 px-4 py-3">
        <BrandLogo compact />
      </header>
      <main className="max-w-xl mx-auto px-4 pt-6 space-y-5">{children}<SiteFooter /></main>
    </div>
  );
}

export const AdminSourcesPage: React.FC<{ email: string | null; role: string | null; authChecking: boolean }> = ({ email, role, authChecking }) => {
  const allow = import.meta.env.VITE_ADMIN_EMAILS ?? '';
  const admin = isAdminEmail(email, allow, role);
  const [rows, setRows] = useState<SourceRow[]>([]);
  const [message, setMessage] = useState<string | null>(null);
  const [signInEmail, setSignInEmail] = useState('');
  const [code, setCode] = useState('card-stoneyard-01');

  useEffect(() => {
    if (!admin) return;
    void quoteWorkflow<{ rows: SourceRow[] }>('adminSources', {}, true)
      .then((payload) => setRows(payload.rows ?? []))
      .catch((err) => setMessage(err.message));
  }, [admin]);

  if (authChecking || !admin) {
    return (
      <Shell>
        <div className="bg-[#121316] rounded-3xl p-5 border border-white/10 space-y-3">
          <h2 className="font-serif text-xl font-bold">Admin sign in</h2>
          <p className="text-xs text-stone-400">Use the same magic link as the trades desk. Only an allowlisted admin can review sources.</p>
          {email && !admin && <p className="text-xs text-stone-300">This account cannot review leads.</p>}
          <input value={signInEmail} onChange={(event) => setSignInEmail(event.target.value)} type="email" placeholder="Email" className="w-full bg-[#21252D] border border-white/10 rounded-xl px-3 py-3 text-sm" />
          <button type="button" disabled={!isSupabaseConfigured} onClick={() => void supabase?.auth.signInWithOtp({ email: signInEmail.trim(), options: { emailRedirectTo: window.location.href } })} className="w-full min-h-12 rounded-2xl bg-amber-600 text-white font-semibold text-sm">Email me a sign-in link</button>
          {message && <p className="text-xs text-stone-300">{message}</p>}
        </div>
      </Shell>
    );
  }

  const placementUrl = absoluteAppLink(`/?placement=${encodeURIComponent(code.trim() || 'card-stoneyard-01')}`);

  return (
    <Shell>
      <a href="/admin" className="text-[11px] text-amber-300">Back to leads</a>
      <h2 className="font-serif text-xl font-bold">Sources</h2>
      {rows.length === 0 && <p className="text-sm text-stone-400">{message || 'No leads yet.'}</p>}
      {rows.map((row) => (
        <div key={`${row.source}-${row.placement}`} className="bg-[#121316] rounded-3xl p-4 border border-white/10 space-y-1">
          <p className="text-sm font-semibold text-stone-100">{row.source}</p>
          <p className="text-[11px] text-stone-400">Placement {row.placement}</p>
          <p className="text-[11px] text-stone-300">Leads {row.leads} · Quoted {row.quoted} · Approved {row.approved} · Deposits paid {row.depositsPaid}</p>
        </div>
      ))}
      <div className="bg-[#121316] rounded-3xl p-5 border border-white/10 space-y-3">
        <h3 className="text-sm font-semibold">Placement code</h3>
        <input value={code} onChange={(event) => setCode(event.target.value.toLowerCase())} className="w-full bg-[#21252D] border border-white/10 rounded-xl px-3 py-3 text-sm" placeholder="card-stoneyard-01" />
        <p className="text-[11px] text-stone-500 break-all">{placementUrl}</p>
        <button type="button" onClick={() => void downloadQrPng(placementUrl, `${code || 'placement'}.png`).catch(() => setMessage('The QR code could not be saved.'))} className="w-full min-h-11 rounded-xl border border-white/10 text-sm text-stone-100">Download QR</button>
        {message && <p className="text-xs text-stone-300">{message || MANUAL_EMAIL_NOTE}</p>}
      </div>
    </Shell>
  );
};
