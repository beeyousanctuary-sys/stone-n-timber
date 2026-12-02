import React, { useEffect, useRef, useState } from 'react';
import { BrandLogo } from '@/components/BrandLogo';
import { quoteWorkflow } from '@/services/quoteApi';
import { isSupabaseConfigured, supabase } from '@/lib/supabase';
import { absoluteAppLink, authRedirect, clientCanSeeQuote, isAdminEmail, leadStatusLabel, MANUAL_EMAIL_NOTE, quoteRequestHeading, SUPPORT_EMAIL } from '@/lib/quoteFlow';
import { jobTypeLabel, type JobType } from '@/lib/pricing';
import { DEPOSIT_LABEL, DEPOSIT_SUBTEXT, DEPOSIT_SUMMARY, POLICY_CHECKBOX, POLICY_VERSION } from '@/lib/depositPolicy';
import { SiteFooter } from '@/components/SiteFooter';
import { AdminPartners } from '@/components/AdminPartners';
import { computeBookingForBrief } from '@/utils/bookingFees';

interface LeadCard {
  id?: string;
  status?: string;
  name?: string;
  location?: string;
  summary?: string;
  beforeUrl?: string;
  conceptUrl?: string;
  stoneLabel?: string;
  timberLabel?: string;
  notes?: string;
  quoteNotes?: string;
  startDate?: string;
  priceLabel?: string;
  depositLabel?: string;
  hasTimber?: boolean;
  paid?: boolean;
  tradesName?: string;
  tradesPhone?: string;
  tradesEmail?: string;
  clientEmail?: string;
  clientPhone?: string;
  masonEmail?: string;
  carpenterEmail?: string;
  paymentsOpen?: boolean;
  quoteUrl?: string;
  projectUrl?: string;
  revisionNote?: string;
  quoteCents?: number;
  quoteStoneCents?: number | null;
  quoteTimberCents?: number | null;
  jobs?: string[];
  referralRateApplied?: boolean;
  referredByName?: string;
  referredByEmail?: string;
  suggestReferral?: boolean;
}

const previewLead = (kind: 'admin' | 'quote' | 'project'): LeadCard => ({
  id: 'preview',
  status: kind === 'project' ? 'approved' : kind === 'quote' ? 'assigned' : 'new',
  name: kind === 'quote' ? 'Alex' : 'Alex Morgan',
  location: 'Victoria',
  summary: 'Patio · 250 sq ft, BC Basalt Flagstone · Fire pit · 80 sq ft · Pergola · Palette: Dark charcoal',
  jobs: ['patio', 'firepit', 'pergola'],
  beforeUrl: '/stones/basalt-flagstone.jpg',
  conceptUrl: '/stones/rundle-flagstone.jpg',
  stoneLabel: '$14,500 – $20,500',
  timberLabel: '$12,000 – $25,000',
  notes: 'Keep the patio along the concrete.',
  quoteNotes: kind === 'project' ? 'We can start after the site visit.' : '',
  startDate: kind === 'project' ? '2026-06-15' : '',
  priceLabel: kind === 'quote' ? '' : '$32,000',
  depositLabel: kind === 'project' ? '$1,920' : '',
  hasTimber: true,
  paid: false,
  paymentsOpen: false,
  clientEmail: kind === 'admin' ? 'alex@example.com' : '',
  clientPhone: kind === 'admin' ? '250-555-0100' : '',
});

function CopyLinkButton({ label, url }: { label: string; url: string }) {
  const field = useRef<HTMLInputElement>(null);
  const [note, setNote] = useState('');
  const copy = async () => {
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(url);
        setNote('Copied');
        return;
      }
    } catch {
      /* The clipboard is blocked on some phones. Select the text instead. */
    }
    const input = field.current;
    if (!input) return;
    input.focus();
    input.select();
    try {
      setNote(document.execCommand('copy') ? 'Copied' : 'Select the link and copy it');
    } catch {
      setNote('Select the link and copy it');
    }
  };
  return (
    <div className="space-y-1">
      <button type="button" onClick={() => void copy()} className="w-full min-h-11 rounded-xl border border-white/10 bg-[#21252D] px-3 py-2 text-left text-sm text-stone-100">{label}</button>
      <input ref={field} readOnly value={url} onFocus={(event) => event.currentTarget.select()} className="w-full bg-[#0B0C0E] border border-white/10 rounded-xl px-3 py-2 text-[11px] text-stone-300" />
      {note && <p className="text-[11px] text-amber-200">{note}</p>}
    </div>
  );
}

function LeadLinks({ quoteUrl, projectUrl }: { quoteUrl?: string; projectUrl?: string }) {
  const mason = absoluteAppLink('/quote/preview', quoteUrl);
  const client = absoluteAppLink('/project/preview', projectUrl);
  return (
    <div className="space-y-2">
      <CopyLinkButton label="Copy mason quote link" url={mason} />
      <p className="text-[11px] text-stone-500 leading-relaxed">Send the mason link after assigning.</p>
      <CopyLinkButton label="Copy client project link" url={client} />
      <p className="text-[11px] text-stone-500 leading-relaxed">Send the client link after approving.</p>
    </div>
  );
}

function AdminMagicLink({ email }: { email: string }) {
  const [sent, setSent] = useState(false);
  const [sending, setSending] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const send = async () => {
    if (!supabase) {
      setNote('Supabase is not configured yet.');
      return;
    }
    setSending(true);
    setNote(null);
    const { error } = await supabase.auth.signInWithOtp({
      email: email.trim(),
      options: { emailRedirectTo: authRedirect('/admin') },
    });
    setSending(false);
    if (error) {
      setNote(error.message);
      return;
    }
    setSent(true);
    setNote('Check your email');
  };
  return (
    <>
      <button type="button" disabled={!isSupabaseConfigured || sending || sent} onClick={() => void send()} className="w-full min-h-12 rounded-2xl bg-amber-600 text-white font-semibold text-sm disabled:opacity-40">
        {sent ? 'Check your email' : sending ? 'Sending…' : 'Email me a sign-in link'}
      </button>
      {note && <p className="text-xs text-stone-300">{note}</p>}
    </>
  );
}

function Shell({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-screen bg-[#0B0C0E] text-stone-100 font-sans pb-16">
      <header className="sticky top-0 z-50 bg-[#0B0C0E] border-b border-white/10 px-4 py-4">
        <div className="flex justify-center"><BrandLogo centered /></div>
      </header>
      <main className="max-w-xl mx-auto px-4 pt-6 space-y-5">{children}<SiteFooter /></main>
    </div>
  );
}

function Photos({ lead }: { lead: LeadCard }) {
  return (
    <div className="grid grid-cols-2 gap-2">
      {lead.beforeUrl && <img src={lead.beforeUrl} alt="Before" className="w-full h-36 object-cover rounded-2xl bg-[#121316]" />}
      {lead.conceptUrl && <img src={lead.conceptUrl} alt="Design" className="w-full h-36 object-cover rounded-2xl bg-[#121316]" />}
    </div>
  );
}

function Brief({ lead }: { lead: LeadCard }) {
  return (
    <div className="bg-[#121316] rounded-3xl p-5 border border-white/10 space-y-2">
      <h2 className="font-serif text-xl font-bold text-stone-100">{lead.name || 'Lead'}</h2>
      {lead.location && <p className="text-xs text-stone-400">{lead.location}</p>}
      <p className="text-sm text-stone-300 leading-relaxed">{lead.summary}</p>
      {lead.stoneLabel && <p className="text-sm text-stone-200">Stone work: {lead.stoneLabel}</p>}
      {lead.timberLabel && <p className="text-sm text-stone-200">Timber work: {lead.timberLabel}</p>}
      {lead.notes && <p className="text-xs text-stone-400 leading-relaxed">{lead.notes}</p>}
      {lead.revisionNote && <p className="text-xs text-amber-200 leading-relaxed">Revision: {lead.revisionNote}</p>}
    </div>
  );
}

export const AdminHome: React.FC<{ email: string | null; role: string | null; authChecking: boolean }> = ({ email, role, authChecking }) => {
  const allow = import.meta.env.VITE_ADMIN_EMAILS ?? '';
  const admin = isAdminEmail(email, allow, role);
  const [leads, setLeads] = useState<{ id: string; name: string; status: string; jobs: string; quoteUrl?: string; projectUrl?: string }[]>([]);
  const [message, setMessage] = useState<string | null>(null);
  const [signInEmail, setSignInEmail] = useState('');

  useEffect(() => {
    if (!admin) return;
    void quoteWorkflow<{ leads: { id: string; name: string; status: string; jobs: string; quoteUrl?: string; projectUrl?: string }[] }>('adminList', {}, true)
      .then((payload) => setLeads(payload.leads ?? []))
      .catch((err) => setMessage(err.message));
  }, [admin]);

  if (authChecking || !admin) {
    return (
      <Shell>
        <div className="bg-[#121316] rounded-3xl p-5 border border-white/10 space-y-3">
          <h2 className="font-serif text-xl font-bold">Admin sign in</h2>
          <p className="text-xs text-stone-400">Use the same magic link as the trades desk. Only an allowlisted admin can review leads.</p>
          {email && !admin && <p className="text-xs text-stone-300">This account cannot review leads.</p>}
          <input value={signInEmail} onChange={(event) => setSignInEmail(event.target.value)} type="email" placeholder="Email" className="w-full bg-[#21252D] border border-white/10 rounded-xl px-3 py-3 text-sm" />
          <AdminMagicLink email={signInEmail} />
          {message && <p className="text-xs text-stone-300">{message}</p>}
        </div>
      </Shell>
    );
  }

  return (
    <Shell>
      <h2 className="font-serif text-xl font-bold">Leads</h2>
      <AdminPartners />
      {leads.length === 0 && <p className="text-sm text-stone-400">{message || 'No leads yet.'}</p>}
      {leads.map((lead) => (
        <div key={lead.id} className="bg-[#121316] rounded-3xl p-4 border border-white/10 space-y-3">
          <a href={`/admin/leads/${lead.id}`} className="block">
            <p className="text-sm font-semibold text-stone-100">{lead.name}</p>
            <p className="text-[11px] text-stone-400 mt-1">{lead.jobs}</p>
            <p className="text-[11px] text-amber-300 mt-2">{leadStatusLabel(lead.status)}</p>
          </a>
          <LeadLinks quoteUrl={lead.quoteUrl} projectUrl={lead.projectUrl} />
        </div>
      ))}
    </Shell>
  );
};

export const AdminLeadPage: React.FC<{ leadId: string; email: string | null; role: string | null; authChecking: boolean }> = ({ leadId, email, role, authChecking }) => {
  const preview = leadId === 'preview';
  const allow = import.meta.env.VITE_ADMIN_EMAILS ?? '';
  const admin = preview || isAdminEmail(email, allow, role);
  const [lead, setLead] = useState<LeadCard | null>(preview ? previewLead('admin') : null);
  const [masonEmail, setMasonEmail] = useState('');
  const [carpenterEmail, setCarpenterEmail] = useState('');
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [signInEmail, setSignInEmail] = useState('');

  useEffect(() => {
    if (preview || !admin) return;
    void quoteWorkflow<{ lead: LeadCard }>('adminGet', { leadId }, true).then((payload) => setLead(payload.lead)).catch((err) => setMessage(err.message));
  }, [admin, leadId, preview]);

  useEffect(() => {
    if (lead?.suggestReferral && lead.referredByEmail) setMasonEmail(lead.referredByEmail);
  }, [lead]);

  const assign = async () => {
    if (preview) {
      setMessage(MANUAL_EMAIL_NOTE);
      setLead((current) => current ? { ...current, status: 'assigned' } : current);
      return;
    }
    setBusy(true);
    try {
      const payload = await quoteWorkflow<{ lead: LeadCard; emailSent?: boolean; emailNote?: string }>('assign', { leadId, masonEmail, carpenterEmail }, true);
      setLead(payload.lead);
      setMessage(payload.emailSent ? 'Assigned. Copy the mason link and send it.' : (payload.emailNote || MANUAL_EMAIL_NOTE));
    } catch (err) {
      setMessage(err instanceof Error ? err.message : 'Could not assign.');
    } finally {
      setBusy(false);
    }
  };

  const approve = async () => {
    if (preview) {
      setLead((current) => current ? { ...current, status: 'approved' } : current);
      setMessage(MANUAL_EMAIL_NOTE);
      return;
    }
    setBusy(true);
    try {
      const payload = await quoteWorkflow<{ lead: LeadCard; emailSent?: boolean; emailNote?: string }>('approve', { leadId }, true);
      setLead(payload.lead);
      setMessage(payload.emailSent ? 'Approved. Copy the client link and send it.' : (payload.emailNote || MANUAL_EMAIL_NOTE));
    } catch (err) {
      setMessage(err instanceof Error ? err.message : 'Could not approve.');
    } finally {
      setBusy(false);
    }
  };

  if (!preview && (authChecking || (!admin && !email))) {
    return (
      <Shell>
        <div className="bg-[#121316] rounded-3xl p-5 border border-white/10 space-y-3">
          <h2 className="font-serif text-xl font-bold">Admin sign in</h2>
          <p className="text-xs text-stone-400">Use the same magic link as the trades desk. Only an allowlisted admin can assign leads.</p>
          <input value={signInEmail} onChange={(event) => setSignInEmail(event.target.value)} type="email" placeholder="Email" className="w-full bg-[#21252D] border border-white/10 rounded-xl px-3 py-3 text-sm" />
          <AdminMagicLink email={signInEmail} />
        </div>
      </Shell>
    );
  }
  if (!admin) {
    return <Shell><p className="text-sm text-stone-300">This account cannot review leads.</p></Shell>;
  }
  if (!lead) return <Shell><p className="text-sm text-stone-400">{message || 'Loading the lead…'}</p></Shell>;

  return (
    <Shell>
      <p className="text-[11px] uppercase tracking-wider text-amber-300">Review & assign · {leadStatusLabel(lead.status ?? '')}</p>
      <Photos lead={lead} />
      <Brief lead={lead} />
      {lead.referredByName && (
        <p className="text-sm text-amber-100 leading-relaxed">Referred by {lead.referredByName}.{lead.suggestReferral ? ' Assign this mason first.' : ''}</p>
      )}
      {lead.clientEmail && <p className="text-xs text-stone-400">Client: {lead.clientEmail}{lead.clientPhone ? ` · ${lead.clientPhone}` : ''}</p>}
      <div className="bg-[#121316] rounded-3xl p-5 border border-white/10 space-y-3">
        <h3 className="text-sm font-semibold">Assign trades</h3>
        <input value={masonEmail} onChange={(event) => setMasonEmail(event.target.value)} type="email" placeholder="Mason email" className="w-full bg-[#21252D] border border-white/10 rounded-xl px-3 py-3 text-sm" />
        <input value={carpenterEmail} onChange={(event) => setCarpenterEmail(event.target.value)} type="email" placeholder="Carpenter email, optional" className="w-full bg-[#21252D] border border-white/10 rounded-xl px-3 py-3 text-sm" />
        <button type="button" onClick={() => void assign()} disabled={busy} className="w-full min-h-12 rounded-2xl bg-amber-600 text-white font-semibold text-sm">Send quote link</button>
        {lead.status === 'quoted' && <button type="button" onClick={() => void approve()} disabled={busy} className="w-full min-h-12 rounded-2xl bg-emerald-600 text-white font-semibold text-sm">Approve quote</button>}
        <LeadLinks quoteUrl={lead.quoteUrl} projectUrl={lead.projectUrl} />
        {message && <p className="text-xs text-stone-300">{message}</p>}
      </div>
    </Shell>
  );
};

export const QuotePage: React.FC<{ token: string }> = ({ token }) => {
  const preview = token === 'preview';
  const [lead, setLead] = useState<LeadCard | null>(preview ? previewLead('quote') : null);
  const [stone, setStone] = useState('');
  const [timber, setTimber] = useState('');
  const [startDate, setStartDate] = useState('');
  const [notes, setNotes] = useState('');
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [editing, setEditing] = useState(false);
  const [sent, setSent] = useState(false);

  useEffect(() => {
    if (preview) return;
    void quoteWorkflow<{ lead: LeadCard }>('quoteGet', { token }).then((payload) => setLead(payload.lead)).catch((err) => setMessage(err.message));
  }, [preview, token]);

  const submit = async () => {
    if (preview) {
      setSent(true);
      setEditing(false);
      setLead((current) => current ? { ...current, status: 'quoted' } : current);
      return;
    }
    setBusy(true);
    try {
      await quoteWorkflow('quoteSubmit', { token, stoneDollars: Number(stone), timberDollars: Number(timber || 0), startDate, notes, name, phone });
      setSent(true);
      setEditing(false);
      setLead((current) => current ? { ...current, status: 'quoted' } : current);
    } catch (err) {
      setMessage(err instanceof Error ? err.message : 'Could not send the quote.');
    } finally {
      setBusy(false);
    }
  };

  if (!lead) return <Shell><p className="text-sm text-stone-400">{message || 'Loading the brief…'}</p></Shell>;
  const approved = clientCanSeeQuote(lead.status ?? '');
  const showForm = !approved && (editing || (!sent && lead.status !== 'quoted'));
  const heading = quoteRequestHeading((lead.jobs ?? []).map((job) => jobTypeLabel(job as JobType)));
  return (
    <Shell>
      <h2 className="font-serif text-xl font-bold text-stone-100">{heading}</h2>
      <Photos lead={lead} />
      <Brief lead={lead} />
      <div className="space-y-1">
        {lead.referralRateApplied && <p className="text-sm font-semibold text-amber-200">Referral rate: 3%</p>}
        <p className="text-xs text-stone-400 leading-relaxed">Clients you send through your link: 3% instead of 6%.</p>
        {showForm && <PartnerFeePreview stone={stone} timber={timber} referral={!!lead.referralRateApplied} />}
      </div>
      {!showForm && !approved && (
        <div className="rounded-3xl border border-emerald-400/50 bg-emerald-950/50 p-6 space-y-3 text-center">
          <h2 className="font-serif text-2xl font-bold text-emerald-200">Quote sent</h2>
          <p className="text-sm text-stone-100">We'll let you know when the client books.</p>
          <button type="button" onClick={() => {
            setEditing(true);
            const dollars = (cents?: number | null) => (cents ? String(cents / 100) : '');
            if (!stone) setStone(dollars(lead.quoteStoneCents));
            if (!timber) setTimber(dollars(lead.quoteTimberCents));
            if (!startDate && lead.startDate) setStartDate(lead.startDate);
            if (!notes && lead.quoteNotes) setNotes(lead.quoteNotes);
            if (!name && lead.tradesName) setName(lead.tradesName);
            if (!phone && lead.tradesPhone) setPhone(lead.tradesPhone);
          }} className="w-full min-h-11 rounded-xl border border-white/10 text-sm text-stone-200">Edit quote</button>
        </div>
      )}
      {approved && <p className="text-sm text-stone-300">This quote is approved. The client has the project link.</p>}
      {showForm && <div className="bg-[#121316] rounded-3xl p-5 border border-white/10 space-y-3">
        <label className="block text-[11px] text-stone-400">Stone price (CAD)<input value={stone} onChange={(event) => setStone(event.target.value)} inputMode="decimal" className="mt-1 w-full bg-[#21252D] border border-white/10 rounded-xl px-3 py-3 text-sm" /></label>
        {lead.hasTimber && <label className="block text-[11px] text-stone-400">Timber price (CAD)<input value={timber} onChange={(event) => setTimber(event.target.value)} inputMode="decimal" className="mt-1 w-full bg-[#21252D] border border-white/10 rounded-xl px-3 py-3 text-sm" /></label>}
        <label className="block text-[11px] text-stone-400">Earliest start<input value={startDate} onChange={(event) => setStartDate(event.target.value)} type="date" className="mt-1 w-full bg-[#21252D] border border-white/10 rounded-xl px-3 py-3 text-sm" /></label>
        <label className="block text-[11px] text-stone-400">Your name<input value={name} onChange={(event) => setName(event.target.value)} className="mt-1 w-full bg-[#21252D] border border-white/10 rounded-xl px-3 py-3 text-sm" /></label>
        <label className="block text-[11px] text-stone-400">Your phone<input value={phone} onChange={(event) => setPhone(event.target.value)} className="mt-1 w-full bg-[#21252D] border border-white/10 rounded-xl px-3 py-3 text-sm" /></label>
        <textarea value={notes} onChange={(event) => setNotes(event.target.value)} rows={3} placeholder="Notes for the admin and, after the deposit, the client" className="w-full bg-[#21252D] border border-white/10 rounded-xl px-3 py-3 text-sm" />
        <button type="button" onClick={() => void submit()} disabled={busy} className="w-full min-h-12 rounded-2xl bg-amber-600 text-white font-semibold text-sm">Submit quote</button>
        {message && <p className="text-xs text-stone-300">{message}</p>}
      </div>}
    </Shell>
  );
};

export const ProjectPage: React.FC<{ token: string }> = ({ token }) => {
  const preview = token === 'preview' || token === 'preparing';
  const [lead, setLead] = useState<LeadCard | null>(preview ? {
    ...previewLead('project'),
    ...(token === 'preparing' ? { status: 'quoted', priceLabel: '', depositLabel: '', quoteNotes: '', startDate: '' } : {}),
  } : null);
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [agreed, setAgreed] = useState(false);

  useEffect(() => {
    if (preview) return;
    void quoteWorkflow<{ lead: LeadCard }>('projectGet', { token }).then((payload) => setLead(payload.lead)).catch((err) => setMessage(err.message));
  }, [preview, token]);

  const pay = async () => {
    if (!agreed) return;
    if (preview || !lead?.paymentsOpen) {
      setMessage("Deposit payments opening soon, we'll contact you");
      return;
    }
    setBusy(true);
    try {
      const payload = await quoteWorkflow<{ available: boolean; url?: string; message?: string }>('checkout', { token, policyAccepted: true, policyVersion: POLICY_VERSION });
      if (!payload.available || !payload.url) {
        setMessage(payload.message || "Deposit payments opening soon, we'll contact you");
        return;
      }
      window.location.href = payload.url;
    } catch (err) {
      setMessage(err instanceof Error ? err.message : "Deposit payments opening soon, we'll contact you");
    } finally {
      setBusy(false);
    }
  };

  if (!lead) return <Shell><p className="text-sm text-stone-400">{message || 'Loading your project…'}</p></Shell>;
  const quoteReady = clientCanSeeQuote(lead.status ?? '');
  return (
    <Shell>
      <p className="text-[11px] uppercase tracking-wider text-amber-300">Your project</p>
      <Photos lead={lead} />
      <div className="bg-[#121316] rounded-3xl p-5 border border-white/10 space-y-2">
        {quoteReady ? (
          <h2 className="font-serif text-2xl font-bold text-amber-300">{lead.priceLabel || 'Price pending'}</h2>
        ) : (
          <h2 className="font-serif text-xl font-bold text-stone-100">Your mason is preparing your quote</h2>
        )}
        {lead.stoneLabel && <p className="text-sm text-stone-300">Stone work: {lead.stoneLabel}</p>}
        {lead.timberLabel && <p className="text-sm text-stone-300">Timber work: {lead.timberLabel}</p>}
        <p className="text-sm text-stone-200 leading-relaxed">{lead.summary}</p>
        {quoteReady && lead.quoteNotes && <p className="text-sm text-stone-300 leading-relaxed">{lead.quoteNotes}</p>}
        {quoteReady && lead.startDate && <p className="text-sm text-stone-300">Earliest start {lead.startDate}</p>}
        {quoteReady && lead.depositLabel && (
          <div className="space-y-1 pt-1">
            <p className="text-sm font-semibold text-stone-100">{DEPOSIT_LABEL}</p>
            <p className="text-lg font-semibold text-amber-300">{lead.depositLabel}</p>
            <p className="text-xs text-stone-300">{DEPOSIT_SUBTEXT}</p>
            <p className="text-xs text-stone-400 leading-relaxed">{DEPOSIT_SUMMARY} <a className="text-amber-300 underline" href="/refund-policy">Deposit and credit policy</a></p>
          </div>
        )}
        <p className="text-xs text-stone-400 leading-relaxed">Questions? Email <a className="text-amber-300" href={`mailto:${SUPPORT_EMAIL}`}>{SUPPORT_EMAIL}</a></p>
      </div>
      {lead.paid && (lead.tradesName || lead.tradesEmail) && (
        <div className="bg-[#121316] rounded-3xl p-5 border border-emerald-500/30 space-y-1">
          <h3 className="text-sm font-semibold text-emerald-200">Your tradesperson</h3>
          {lead.tradesName && <p className="text-sm">{lead.tradesName}</p>}
          {lead.tradesPhone && <p className="text-sm">{lead.tradesPhone}</p>}
          {lead.tradesEmail && <p className="text-sm">{lead.tradesEmail}</p>}
        </div>
      )}
      {quoteReady && <a href={`/?revise=${token}`} className="w-full min-h-12 rounded-2xl bg-[#21252D] border border-white/10 text-stone-100 font-semibold text-sm flex items-center justify-center">Adjust my design within this price</a>}
      {quoteReady && !lead.paid && (
        <>
          <label className="flex items-start gap-3 text-sm text-stone-200 leading-relaxed">
            <input type="checkbox" checked={agreed} onChange={(event) => setAgreed(event.target.checked)} className="mt-1" />
            <span>{POLICY_CHECKBOX}</span>
          </label>
          <button type="button" onClick={() => void pay()} disabled={busy || !agreed} className="w-full min-h-12 rounded-2xl bg-amber-600 text-white font-semibold text-sm disabled:opacity-40">Pay deposit to lock in your project</button>
        </>
      )}
      {message && <p className="text-sm text-stone-300 leading-relaxed">{message}</p>}
    </Shell>
  );
};

function PartnerFeePreview({ stone, timber, referral }: { stone: string; timber: string; referral: boolean }) {
  const cents = Math.round(Number(stone || 0) * 100) + Math.round(Number(timber || 0) * 100);
  if (!Number.isInteger(cents) || cents <= 0) return null;
  const booking = computeBookingForBrief('stone_timber', cents, { availableCreditCents: 0, referralRateApplies: referral });
  const dollars = (booking.partnerFeeCents / 100).toLocaleString('en-CA', { style: 'currency', currency: 'CAD' });
  return <p className="text-xs text-stone-300">Partner fee {dollars}, invoiced after signing. It is not taken from the client deposit.</p>;
}
