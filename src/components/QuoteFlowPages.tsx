import React, { useEffect, useRef, useState } from 'react';
import { BrandLogo } from '@/components/BrandLogo';
import { quoteWorkflow } from '@/services/quoteApi';
import { supabase } from '@/lib/supabase';
import { EmailSignIn } from '@/components/EmailSignIn';
import { absoluteAppLink, clientCanSeeQuote, DEPOSIT_ESTIMATE_NOTE, depositComesOff, isAdminEmail, leadStatusLabel, MANUAL_EMAIL_NOTE, MASON_ESTIMATE_NOTE, PARTNER_TERMS, PREPARING_QUOTE, quoteClosedMessage, quoteRequestHeading, SUPPORT_EMAIL, validContactEmail, validPhone } from '@/lib/quoteFlow';
import { jobTypeLabel, PREVIEW_PLACEMENT_NOTE, type JobType } from '@/lib/pricing';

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
  tradesCompany?: string;
  tradesPhone?: string;
  tradesEmail?: string;
  tradesAddress?: string;
  connectUrl?: string;
  clientEmail?: string;
  clientPhone?: string;
  masonEmail?: string;
  carpenterEmail?: string;
  paymentsOpen?: boolean;
  quoteUrl?: string;
  projectUrl?: string;
  revisionNote?: string;
  clientRequestedChanges?: boolean;
  needsCustomReview?: boolean;
  quoteCents?: number;
  quoteStoneCents?: number | null;
  quoteTimberCents?: number | null;
  jobs?: string[];
  partnerTermsAgreed?: boolean;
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
  connectUrl: kind === 'admin' ? '/connect/preview' : '',
  partnerTermsAgreed: kind === 'admin',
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

function LeadLinks({ quoteUrl, projectUrl, connectUrl }: { quoteUrl?: string; projectUrl?: string; connectUrl?: string }) {
  const mason = absoluteAppLink('/quote/preview', quoteUrl);
  const client = absoluteAppLink('/project/preview', projectUrl);
  const connected = connectUrl ? absoluteAppLink('/connect/preview', connectUrl) : '';
  return (
    <div className="space-y-2">
      <CopyLinkButton label="Copy mason quote link" url={mason} />
      <p className="text-[11px] text-stone-500 leading-relaxed">Send the mason link after assigning.</p>
      <CopyLinkButton label="Copy client project link" url={client} />
      <p className="text-[11px] text-stone-500 leading-relaxed">Send the client link after approving. Only the admin shares this.</p>
      {connected && <CopyLinkButton label="Copy mason connected link" url={connected} />}
      {connected && <p className="text-[11px] text-stone-500 leading-relaxed">After the deposit is paid, forward this to the mason. It does not include the client project link.</p>}
    </div>
  );
}

function SigningIn() {
  return (
    <Shell>
      <p className="text-sm text-stone-200">Signing you in…</p>
    </Shell>
  );
}

function NotAdmin({ email }: { email: string }) {
  return (
    <Shell>
      <div className="bg-[#121316] rounded-3xl p-5 border border-white/10 space-y-3">
        <h2 className="font-serif text-xl font-bold">This email isn't an admin</h2>
        <p className="text-sm text-stone-300 leading-relaxed">Signed in as {email}. This address is not on the admin allowlist.</p>
        <button type="button" onClick={() => void supabase?.auth.signOut()} className="w-full min-h-11 rounded-xl border border-white/10 text-sm text-stone-200">Sign out</button>
      </div>
    </Shell>
  );
}

function Shell({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-screen bg-[#0B0C0E] text-stone-100 font-sans pb-16">
      <header className="sticky top-0 z-50 bg-[#0B0C0E] border-b border-white/10 px-4 py-4">
        <div className="flex justify-center"><BrandLogo centered /></div>
      </header>
      <main className="max-w-xl mx-auto px-4 pt-6 space-y-5">{children}</main>
      <footer className="mx-auto max-w-xl px-4 py-8 text-center text-[11px] text-stone-500">Stone & Timber Marketplace</footer>
    </div>
  );
}

function PhotoSlot({ src, alt }: { src?: string; alt: string }) {
  const [attempt, setAttempt] = useState(0);
  if (!src) return null;
  return (
    <img
      key={`${src}:${attempt}`}
      src={src}
      alt={alt}
      referrerPolicy="no-referrer"
      decoding="async"
      className="w-full h-36 object-cover rounded-2xl bg-[#121316]"
      onError={() => {
        if (attempt < 2) setAttempt((current) => current + 1);
      }}
    />
  );
}

function Photos({ lead }: { lead: LeadCard }) {
  return (
    <div className="grid grid-cols-2 gap-2">
      <PhotoSlot src={lead.beforeUrl} alt="Before" />
      <PhotoSlot src={lead.conceptUrl} alt="Design" />
    </div>
  );
}

function RequestedChanges({ lead, busy, onChange }: { lead: LeadCard; busy?: boolean; onChange: (value: boolean) => void }) {
  return (
    <label className="flex items-start gap-3 rounded-2xl border border-white/10 bg-[#121316] px-4 py-3 text-sm text-stone-200">
      <input type="checkbox" checked={Boolean(lead.clientRequestedChanges)} disabled={busy} onChange={(event) => onChange(event.target.checked)} className="mt-1" />
      <span>
        Client requested changes
        {lead.needsCustomReview && <span className="mt-1 block text-[11px] font-semibold text-amber-200">Custom details mentioned</span>}
      </span>
    </label>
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
  const [leads, setLeads] = useState<{ id: string; name: string; status: string; jobs: string; quoteUrl?: string; projectUrl?: string; connectUrl?: string }[]>([]);
  const [message, setMessage] = useState<string | null>(null);

  useEffect(() => {
    if (!admin) return;
    void quoteWorkflow<{ leads: { id: string; name: string; status: string; jobs: string; quoteUrl?: string; projectUrl?: string; connectUrl?: string }[] }>('adminList', {}, true)
      .then((payload) => setLeads(payload.leads ?? []))
      .catch((err) => setMessage(err.message));
  }, [admin]);

  if (authChecking) return <SigningIn />;
  if (email && !admin) return <NotAdmin email={email} />;
  if (!admin) {
    return (
      <Shell>
        <div className="bg-[#121316] rounded-3xl p-5 border border-white/10 space-y-3">
          <h2 className="font-serif text-xl font-bold">Admin sign in</h2>
          <p className="text-xs text-stone-400">Use the same magic link as the trades desk. Only an allowlisted admin can review leads.</p>
          <EmailSignIn returnPath="/admin" />
          {message && <p className="text-xs text-stone-300">{message}</p>}
        </div>
      </Shell>
    );
  }

  return (
    <Shell>
      <h2 className="font-serif text-xl font-bold">Leads</h2>
      {leads.length === 0 && <p className="text-sm text-stone-400">{message || 'No leads yet.'}</p>}
      {leads.map((lead) => (
        <div key={lead.id} className="bg-[#121316] rounded-3xl p-4 border border-white/10 space-y-3">
          <a href={`/admin/leads/${lead.id}`} className="block">
            <p className="text-sm font-semibold text-stone-100">{lead.name}</p>
            <p className="text-[11px] text-stone-400 mt-1">{lead.jobs}</p>
            <p className="text-[11px] text-amber-300 mt-2">{leadStatusLabel(lead.status)}</p>
          </a>
          <LeadLinks quoteUrl={lead.quoteUrl} projectUrl={lead.projectUrl} connectUrl={lead.connectUrl} />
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

  useEffect(() => {
    if (preview || !admin) return;
    void quoteWorkflow<{ lead: LeadCard }>('adminGet', { leadId }, true).then((payload) => setLead(payload.lead)).catch((err) => setMessage(err.message));
  }, [admin, leadId, preview]);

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

  if (!preview && authChecking) return <SigningIn />;
  if (!preview && email && !admin) return <NotAdmin email={email} />;
  if (!preview && !admin) {
    return (
      <Shell>
        <div className="bg-[#121316] rounded-3xl p-5 border border-white/10 space-y-3">
          <h2 className="font-serif text-xl font-bold">Admin sign in</h2>
          <p className="text-xs text-stone-400">Use the same magic link as the trades desk. Only an allowlisted admin can assign leads.</p>
          <EmailSignIn returnPath="/admin" />
        </div>
      </Shell>
    );
  }
  if (!lead) return <Shell><p className="text-sm text-stone-400">{message || 'Loading the lead…'}</p></Shell>;

  return (
    <Shell>
      <p className="text-[11px] uppercase tracking-wider text-amber-300">Review & assign · {leadStatusLabel(lead.status ?? '')}</p>
      {lead.partnerTermsAgreed && <p className="text-sm text-emerald-200">Partner terms agreed</p>}
      <Photos lead={lead} />
      <Brief lead={lead} />
      <RequestedChanges lead={lead} busy={busy} onChange={(value) => {
        setLead((current) => current ? { ...current, clientRequestedChanges: value } : current);
        if (!preview) void quoteWorkflow('setClientRequestedChanges', { leadId, clientRequestedChanges: value }, true).catch(() => undefined);
      }} />
      {lead.clientEmail && <p className="text-xs text-stone-400">Client: {lead.clientEmail}{lead.clientPhone ? ` · ${lead.clientPhone}` : ''}</p>}
      <div className="bg-[#121316] rounded-3xl p-5 border border-white/10 space-y-3">
        <h3 className="text-sm font-semibold">Assign trades</h3>
        <input value={masonEmail} onChange={(event) => setMasonEmail(event.target.value)} type="email" placeholder="Mason email" className="w-full bg-[#21252D] border border-white/10 rounded-xl px-3 py-3 text-sm" />
        <input value={carpenterEmail} onChange={(event) => setCarpenterEmail(event.target.value)} type="email" placeholder="Carpenter email, optional" className="w-full bg-[#21252D] border border-white/10 rounded-xl px-3 py-3 text-sm" />
        <button type="button" onClick={() => void assign()} disabled={busy} className="w-full min-h-12 rounded-2xl bg-amber-600 text-white font-semibold text-sm">Send quote link</button>
        {(lead.status === 'quoted' || lead.status === 'approved') && <button type="button" onClick={() => void approve()} disabled={busy} className="w-full min-h-12 rounded-2xl bg-emerald-600 text-white font-semibold text-sm">Approve quote</button>}
        <LeadLinks quoteUrl={lead.quoteUrl} projectUrl={lead.projectUrl} connectUrl={lead.connectUrl} />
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
  const [company, setCompany] = useState('');
  const [contactEmail, setContactEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [address, setAddress] = useState('');
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [editing, setEditing] = useState(false);
  const [sent, setSent] = useState(false);
  const [terms, setTerms] = useState(false);

  useEffect(() => {
    if (preview) return;
    void quoteWorkflow<{ lead: LeadCard }>('quoteGet', { token }).then((payload) => setLead(payload.lead)).catch((err) => setMessage(err.message));
  }, [preview, token]);

  const contactReady = company.trim().length >= 2 && validContactEmail(contactEmail) && validPhone(phone);
  const submit = async () => {
    if (!contactReady) {
      setMessage('Enter your company name, a valid email, and a phone number.');
      return;
    }
    if (preview) {
      setSent(true);
      setEditing(false);
      setMessage(null);
      setLead((current) => current ? { ...current, status: 'approved' } : current);
      return;
    }
    setBusy(true);
    try {
      await quoteWorkflow('quoteSubmit', {
        token,
        stoneDollars: Number(stone),
        timberDollars: Number(timber || 0),
        startDate,
        notes,
        company,
        contactEmail,
        phone,
        address,
        termsAccepted: true,
      });
      setSent(true);
      setEditing(false);
      setLead((current) => current ? { ...current, status: 'approved' } : current);
    } catch (err) {
      setMessage(err instanceof Error ? err.message : 'Could not send the quote.');
    } finally {
      setBusy(false);
    }
  };

  if (!lead) return <Shell><p className="text-sm text-stone-400">{message || 'Loading the brief…'}</p></Shell>;
  const booked = lead.status === 'booked' || lead.status === 'deposit_paid';
  const sentToClient = sent || lead.status === 'approved' || lead.status === 'quoted' || lead.status === 'approved_by_mason';
  const showForm = !booked && (editing || !sentToClient);
  const heading = quoteRequestHeading((lead.jobs ?? []).map((job) => jobTypeLabel(job as JobType)));
  return (
    <Shell>
      <h2 className="font-serif text-xl font-bold text-stone-100">{heading}</h2>
      <Photos lead={lead} />
      <Brief lead={lead} />
      <RequestedChanges lead={lead} busy={busy} onChange={(value) => {
        setLead((current) => current ? { ...current, clientRequestedChanges: value } : current);
        if (!preview) void quoteWorkflow('setClientRequestedChanges', { token, clientRequestedChanges: value }).catch(() => undefined);
      }} />
      {!showForm && !booked && (
        <div className="rounded-3xl border border-emerald-400/50 bg-emerald-950/50 p-6 space-y-3 text-center">
          <h2 className="font-serif text-2xl font-bold text-emerald-200">Quote sent. Thank you.</h2>
          <button type="button" onClick={() => {
            setEditing(true);
            setTerms(false);
            const dollars = (cents?: number | null) => (cents ? String(cents / 100) : '');
            if (!stone) setStone(dollars(lead.quoteStoneCents));
            if (!timber) setTimber(dollars(lead.quoteTimberCents));
            if (!startDate && lead.startDate) setStartDate(lead.startDate);
            if (!notes && lead.quoteNotes) setNotes(lead.quoteNotes);
            if (!company && (lead.tradesCompany || lead.tradesName)) setCompany(lead.tradesCompany || lead.tradesName || '');
            if (!contactEmail && lead.tradesEmail) setContactEmail(lead.tradesEmail);
            if (!phone && lead.tradesPhone) setPhone(lead.tradesPhone);
            if (!address && lead.tradesAddress) setAddress(lead.tradesAddress);
          }} className="w-full min-h-11 rounded-xl border border-white/10 text-sm text-stone-200">Edit quote</button>
        </div>
      )}
      {booked && <p className="text-sm text-stone-300">{quoteClosedMessage(lead.status ?? '')}</p>}
      {showForm && <div className="bg-[#121316] rounded-3xl p-5 border border-white/10 space-y-3">
        <p className="text-xs text-stone-400 leading-relaxed">{MASON_ESTIMATE_NOTE}</p>
        <label className="block text-[11px] text-stone-400">Stone price (CAD)<input value={stone} onChange={(event) => setStone(event.target.value)} inputMode="decimal" className="mt-1 w-full bg-[#21252D] border border-white/10 rounded-xl px-3 py-3 text-sm" /></label>
        {lead.hasTimber && <label className="block text-[11px] text-stone-400">Timber price (CAD)<input value={timber} onChange={(event) => setTimber(event.target.value)} inputMode="decimal" className="mt-1 w-full bg-[#21252D] border border-white/10 rounded-xl px-3 py-3 text-sm" /></label>}
        <label className="block text-[11px] text-stone-400">Earliest start<input value={startDate} onChange={(event) => setStartDate(event.target.value)} type="date" className="mt-1 w-full bg-[#21252D] border border-white/10 rounded-xl px-3 py-3 text-sm" /></label>
        <label className="block text-[11px] text-stone-400">Company name<input value={company} onChange={(event) => setCompany(event.target.value)} autoComplete="organization" className="mt-1 w-full bg-[#21252D] border border-white/10 rounded-xl px-3 py-3 text-sm" /></label>
        <label className="block text-[11px] text-stone-400">Contact email<input value={contactEmail} onChange={(event) => setContactEmail(event.target.value)} type="email" autoComplete="email" className="mt-1 w-full bg-[#21252D] border border-white/10 rounded-xl px-3 py-3 text-sm" /></label>
        <label className="block text-[11px] text-stone-400">Phone number<input value={phone} onChange={(event) => setPhone(event.target.value)} type="tel" autoComplete="tel" className="mt-1 w-full bg-[#21252D] border border-white/10 rounded-xl px-3 py-3 text-sm" /></label>
        <label className="block text-[11px] text-stone-400">Address, optional<input value={address} onChange={(event) => setAddress(event.target.value)} autoComplete="street-address" className="mt-1 w-full bg-[#21252D] border border-white/10 rounded-xl px-3 py-3 text-sm" /></label>
        <textarea value={notes} onChange={(event) => setNotes(event.target.value)} rows={3} placeholder="Notes for the admin and, after the deposit, the client" className="w-full bg-[#21252D] border border-white/10 rounded-xl px-3 py-3 text-sm" />
        <label className="flex items-start gap-3 text-sm text-stone-200 leading-relaxed">
          <input type="checkbox" checked={terms} onChange={(event) => setTerms(event.target.checked)} className="mt-1" />
          <span>{PARTNER_TERMS}</span>
        </label>
        <button type="button" onClick={() => void submit()} disabled={busy || !terms || !contactReady} className="w-full min-h-12 rounded-2xl bg-amber-600 text-white font-semibold text-sm disabled:opacity-40">Submit quote</button>
        {message && <p className="text-xs text-stone-300">{message}</p>}
      </div>}
    </Shell>
  );
};

export const ProjectPage: React.FC<{ token: string }> = ({ token }) => {
  const preview = token === 'preview' || token === 'preparing' || token === 'paid' || token === 'waiting';
  const [lead, setLead] = useState<LeadCard | null>(preview ? {
    ...previewLead('project'),
    ...(token === 'preparing' ? { status: 'quoted', priceLabel: '', depositLabel: '', quoteNotes: '', startDate: '' } : {}),
    ...(token === 'waiting' ? { status: 'new', priceLabel: '', depositLabel: '', quoteNotes: '', startDate: '' } : {}),
    ...(token === 'paid' ? {
      status: 'booked',
      paid: true,
      tradesCompany: 'Harbour Stone Co.',
      tradesName: 'Harbour Stone Co.',
      tradesEmail: 'jobs@harbourstone.example',
      tradesPhone: '250-555-0148',
      tradesAddress: '12 Wharf Street, Victoria',
    } : {}),
  } : null);
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (preview) return;
    let cancel = false;
    void quoteWorkflow<{ lead: LeadCard }>('projectGet', { token }).then((payload) => {
      if (!cancel) setLead(payload.lead);
    }).catch((err) => {
      if (!cancel) setMessage(err.message);
    });
    return () => { cancel = true; };
  }, [preview, token]);

  const pay = async () => {
    if (preview || !lead?.paymentsOpen) {
      setMessage("Deposit payments opening soon, we'll contact you");
      return;
    }
    setBusy(true);
    try {
      const payload = await quoteWorkflow<{ available: boolean; url?: string; message?: string }>('checkout', { token });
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
      {lead.conceptUrl && <p className="text-[11px] text-stone-500 leading-relaxed">{PREVIEW_PLACEMENT_NOTE}</p>}
      {lead.conceptUrl && <p className="text-[11px] text-stone-500 leading-relaxed">This image is a basic concept render for inspiration. Dimensions, materials, colours and details are approximate and will be refined with your builder. It is not a design drawing or a quote.</p>}
      <div className="bg-[#121316] rounded-3xl p-5 border border-white/10 space-y-2">
        {quoteReady ? (
          <h2 className="font-serif text-2xl font-bold text-amber-300">{lead.priceLabel || 'Price pending'}</h2>
        ) : (
          <h2 className="font-serif text-xl font-bold text-stone-100">{lead.status === 'quoted' ? 'Your mason has sent a quote, final review in progress' : PREPARING_QUOTE}</h2>
        )}
        <p className="text-sm text-stone-200 leading-relaxed">{lead.summary}</p>
        {quoteReady && lead.quoteNotes && <p className="text-sm text-stone-300 leading-relaxed">{lead.quoteNotes}</p>}
        {quoteReady && lead.startDate && <p className="text-sm text-stone-300">Earliest start {lead.startDate}</p>}
        {quoteReady && <p className="text-xs text-stone-400 leading-relaxed">Your builder confirms the final price after a site visit.</p>}
        {lead.needsCustomReview && <p className="rounded-xl border border-[#C5A059] bg-[#C5A059]/10 px-3 py-2 text-[11px] leading-relaxed text-amber-100">Your budget range and render assume a basic ground-level layout. Raised areas, grade changes and custom add-ons are not included in the budget range or the image, and may cost more. Your connected tradesperson can discuss and price them with you.</p>}
        {quoteReady && lead.depositLabel && <p className="text-xs text-stone-400 leading-relaxed">Design & reservation deposit {lead.depositLabel}, credited in full toward your project.</p>}
        {quoteReady && <p className="text-xs text-stone-400 leading-relaxed">{DEPOSIT_ESTIMATE_NOTE}</p>}
        <p className="text-xs text-stone-400 leading-relaxed">Questions? Email <a className="text-amber-300" href={`mailto:${SUPPORT_EMAIL}`}>{SUPPORT_EMAIL}</a></p>
      </div>
      {lead.paid && (lead.tradesCompany || lead.tradesName || lead.tradesEmail) && (
        <div className="bg-[#121316] rounded-3xl p-5 border border-emerald-500/30 space-y-1">
          <h3 className="text-sm font-semibold text-emerald-200">Your local mason</h3>
          {(lead.tradesCompany || lead.tradesName) && <p className="text-sm">{lead.tradesCompany || lead.tradesName}</p>}
          {lead.tradesEmail && <p className="text-sm"><a className="text-amber-300" href={`mailto:${lead.tradesEmail}`}>{lead.tradesEmail}</a></p>}
          {lead.tradesPhone && <p className="text-sm"><a className="text-amber-300" href={`tel:${lead.tradesPhone}`}>{lead.tradesPhone}</a></p>}
          {lead.tradesAddress && <p className="text-sm text-stone-300">{lead.tradesAddress}</p>}
        </div>
      )}
      {quoteReady && <a href={`/?revise=${token}`} className="w-full min-h-12 rounded-2xl bg-[#21252D] border border-white/10 text-stone-100 font-semibold text-sm flex items-center justify-center">Adjust my design within this price</a>}
      {quoteReady && !lead.paid && <p className="text-xs text-stone-400 leading-relaxed">{DEPOSIT_ESTIMATE_NOTE}</p>}
      {quoteReady && !lead.paid && lead.depositLabel && <p className="text-sm text-stone-200 leading-relaxed">{depositComesOff(lead.depositLabel)}</p>}
      {quoteReady && !lead.paid && <button type="button" onClick={() => void pay()} disabled={busy} className="w-full min-h-12 rounded-2xl bg-amber-600 text-white font-semibold text-sm">{lead.depositLabel ? `Pay ${lead.depositLabel} deposit` : 'Pay deposit to lock in your project'}</button>}
      {message && <p className="text-sm text-stone-300 leading-relaxed">{message}</p>}
    </Shell>
  );
};

const connectPreview: LeadCard = {
  ...previewLead('project'),
  name: 'Alex Morgan',
  clientEmail: 'alex@example.com',
  clientPhone: '250-555-0100',
  paid: true,
  status: 'booked',
};

export const ConnectPage: React.FC<{ token: string }> = ({ token }) => {
  const preview = token === 'preview';
  const [lead, setLead] = useState<LeadCard | null>(preview ? connectPreview : null);
  const [message, setMessage] = useState<string | null>(null);

  useEffect(() => {
    if (preview) return;
    void quoteWorkflow<{ lead: LeadCard }>('connectGet', { token })
      .then((payload) => setLead(payload.lead))
      .catch((err) => setMessage(err.message));
  }, [preview, token]);

  if (!lead) return <Shell><p className="text-sm text-stone-400">{message || 'Loading the client…'}</p></Shell>;
  return (
    <Shell>
      <p className="text-[11px] uppercase tracking-wider text-amber-300">Client connected</p>
      <h2 className="font-serif text-2xl font-bold text-stone-100">{lead.name}</h2>
      <div className="bg-[#121316] rounded-3xl p-5 border border-white/10 space-y-1">
        {lead.clientEmail && <p className="text-sm"><a className="text-amber-300" href={`mailto:${lead.clientEmail}`}>{lead.clientEmail}</a></p>}
        {lead.clientPhone && <p className="text-sm"><a className="text-amber-300" href={`tel:${lead.clientPhone}`}>{lead.clientPhone}</a></p>}
        {lead.location && <p className="text-sm text-stone-300">{lead.location}</p>}
      </div>
      <Photos lead={lead} />
      <Brief lead={lead} />
      {lead.quoteNotes && <p className="text-sm text-stone-300 leading-relaxed">{lead.quoteNotes}</p>}
      <p className="text-xs text-stone-500 leading-relaxed">Use this page to reach the client. The client project link stays with the admin.</p>
    </Shell>
  );
};
