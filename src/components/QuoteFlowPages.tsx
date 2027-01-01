import React, { useEffect, useRef, useState } from 'react';
import { BrandLogo } from '@/components/BrandLogo';
import { quoteWorkflow } from '@/services/quoteApi';
import { supabase } from '@/lib/supabase';
import { EmailSignIn } from '@/components/EmailSignIn';
import { absoluteAppLink, balanceHeading, clientCanSeeQuote, DIRECT_PAY_NOTE, isAdminEmail, leadStatusLabel, CLIENT_ESTIMATE_DISCLAIMER, MANUAL_EMAIL_NOTE, MASON_ESTIMATE_NOTE, PARTNER_TERMS, PREPARING_QUOTE, quoteClosedMessage, quoteRequestHeading, SUPPORT_EMAIL, validContactEmail, validPhone } from '@/lib/quoteFlow';
import { clientDisplayName } from '@/lib/validation';
import { jobTypeLabel, type JobType } from '@/lib/pricing';
import { builderEstimate, centsLabel, type BuilderListItem, type PublicBuilder } from '@/lib/builders';
import { FeedbackAdmin } from './FeedbackPrompt';
import { UnfinishedBriefs } from './UnfinishedBriefs';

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
  balanceHeading?: string;
  balances?: { label: string; amountLabel: string }[];
  bidHeadline?: string;
  timberItems?: { label: string; detail: string }[];
  masonCoversTimber?: boolean | null;
  masonQuoted?: boolean;
  carpenterQuoted?: boolean;
  approveReady?: boolean;
  approveHint?: string;
  carpenterQuoteUrl?: string;
  carpenterConnectUrl?: string;
  trades?: { role: string; company: string; email: string; phone: string; address?: string }[];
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
  builderId?: string;
  builder?: PublicBuilder | null;
  builderContact?: { phone: string; email: string } | null;
  designApproved?: boolean;
  confirmedPriceSent?: boolean;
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
  priceLabel: kind === 'quote' ? '' : '$33,920',
  depositLabel: kind === 'project' ? '$1,920' : '',
  balanceHeading: kind === 'project' ? 'Balance paid directly to our team' : '',
  balances: kind === 'project' ? [{ label: 'Mason', amountLabel: '$32,000' }] : [],
  timberItems: [{ label: 'Pergola', detail: '12 by 12 ft' }],
  hasTimber: true,
  paid: false,
  paymentsOpen: false,
  clientEmail: kind === 'admin' ? 'alex@example.com' : '',
  clientPhone: kind === 'admin' ? '250-555-0100' : '',
  connectUrl: kind === 'admin' ? '/connect/preview' : '',
  partnerTermsAgreed: kind === 'admin',
  builder: kind === 'project' ? previewBuilders[0] : null,
});

const previewBuilders: BuilderListItem[] = [{
  id: 'rockstar-masonry',
  businessName: 'Rockstar Masonry',
  contactName: 'Brian',
  experience: '30+ years of experience',
  logoUrl: '/builders/rockstar-masonry/logo.webp',
  photoUrls: ['patio', 'fireplace', 'outdoor-kitchen', 'stone-steps'].map((name) => `/builders/rockstar-masonry/${name}.webp`),
}];

/** Client page top: builder logo, "Estimate received from {contact} at {business}", experience, 4 work photos in a 2x2 grid. Public fields only. */
function BuilderHeader({ builder }: { builder: PublicBuilder }) {
  const [hidden, setHidden] = useState<Record<string, boolean>>({});
  const hide = (url: string) => setHidden((current) => ({ ...current, [url]: true }));
  const photos = builder.photoUrls.filter((url) => !hidden[url]);
  const received = builder.contactName
    ? `From ${builder.contactName} at ${builder.businessName}`
    : `From ${builder.businessName}`;
  return (
    <div className="space-y-3" data-testid="builder-header">
      <div className="flex items-center gap-4">
        {builder.logoUrl && !hidden[builder.logoUrl] && (
          <div className="shrink-0 rounded-2xl bg-[#FAF8F2] p-2 shadow-sm">
            <img src={builder.logoUrl} alt={`${builder.businessName} logo`} className="h-20 w-20 rounded-xl object-contain" onError={() => hide(builder.logoUrl)} />
          </div>
        )}
        <div className="space-y-1">
          <h2 className="font-serif text-xl font-bold text-stone-100 leading-snug">{received}</h2>
          {builder.experience && <p className="text-sm text-amber-300">{builder.experience}</p>}
        </div>
      </div>
      {photos.length > 0 && (
        <div className="grid grid-cols-2 gap-2 max-w-[520px]">
          {photos.map((url, index) => (
            <img key={url} src={url} alt={`${builder.businessName} work ${index + 1}`} loading="lazy" decoding="async" className="w-full max-w-[256px] h-40 sm:h-48 object-cover rounded-2xl bg-[#0B0C0E]" onError={() => hide(url)} />
          ))}
        </div>
      )}
    </div>
  );
}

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

function LeadLinks({ quoteUrl, projectUrl, connectUrl, carpenterQuoteUrl, carpenterConnectUrl }: { quoteUrl?: string; projectUrl?: string; connectUrl?: string; carpenterQuoteUrl?: string; carpenterConnectUrl?: string }) {
  const mason = absoluteAppLink('/quote/preview', quoteUrl);
  const client = absoluteAppLink('/project/preview', projectUrl);
  const connected = connectUrl ? absoluteAppLink('/connect/preview', connectUrl) : '';
  const carpenter = carpenterQuoteUrl ? absoluteAppLink('/carpenter/preview', carpenterQuoteUrl) : '';
  const carpenterConnected = carpenterConnectUrl ? absoluteAppLink('/connect/preview', carpenterConnectUrl) : '';
  return (
    <div className="space-y-2">
      <CopyLinkButton label="Copy mason quote link" url={mason} />
      <p className="text-[11px] text-stone-500 leading-relaxed">Send the mason link after assigning.</p>
      {carpenter && <CopyLinkButton label="Copy carpenter quote link" url={carpenter} />}
      {carpenter && <p className="text-[11px] text-stone-500 leading-relaxed">Timber items only. The carpenter never sees the client project link.</p>}
      <CopyLinkButton label="Copy client project link" url={client} />
      <p className="text-[11px] text-stone-500 leading-relaxed">Send the client link after sending the confirmed price. Only the admin shares this.</p>
      {connected && <CopyLinkButton label="Copy mason connected link" url={connected} />}
      {connected && <p className="text-[11px] text-stone-500 leading-relaxed">After the project deposit is paid, forward this to the mason. It does not include the client project link.</p>}
      {carpenterConnected && <CopyLinkButton label="Copy carpenter connected link" url={carpenterConnected} />}
      {carpenterConnected && <p className="text-[11px] text-stone-500 leading-relaxed">After the project deposit is paid, forward this to the carpenter. It does not include the client project link.</p>}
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
      <header className="sticky top-0 z-50 bg-[#0B0C0E] border-b border-white/10 px-4 py-3 sm:py-6">
        <div className="flex justify-center"><BrandLogo prominent centered header /></div>
      </header>
      <main className="max-w-xl mx-auto px-4 pt-6 space-y-5">{children}</main>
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
  if (!lead.beforeUrl && !lead.conceptUrl) {
    return <p className="text-sm text-stone-300">No space photo yet. This homeowner asked for a site walkthrough.</p>;
  }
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
      <h2 className="font-serif text-xl font-bold text-stone-100">{clientDisplayName(lead.name)}</h2>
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
  const [leads, setLeads] = useState<{ id: string; name: string; status: string; jobs: string; quoteUrl?: string; projectUrl?: string; connectUrl?: string; carpenterQuoteUrl?: string; carpenterConnectUrl?: string }[]>([]);
  const [message, setMessage] = useState<string | null>(null);

  useEffect(() => {
    if (!admin) return;
    void quoteWorkflow<{ leads: { id: string; name: string; status: string; jobs: string; quoteUrl?: string; projectUrl?: string; connectUrl?: string; carpenterQuoteUrl?: string; carpenterConnectUrl?: string }[] }>('adminList', {}, true)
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
      <div className="flex items-end justify-between gap-3">
        <h2 className="font-serif text-xl font-bold">Leads</h2>
        <a href="/admin/sources" className="text-[11px] text-amber-300">Sources</a>
      </div>
      {leads.length === 0 && <p className="text-sm text-stone-400">{message || 'No leads yet.'}</p>}
      {leads.map((lead) => (
        <div key={lead.id} className="bg-[#121316] rounded-3xl p-4 border border-white/10 space-y-3">
          <a href={`/admin/leads/${lead.id}`} className="block">
            <p className="text-sm font-semibold text-stone-100">{clientDisplayName(lead.name)}</p>
            <p className="text-[11px] text-stone-400 mt-1">{lead.jobs}</p>
            <p className="text-[11px] text-amber-300 mt-2">{leadStatusLabel(lead.status)}</p>
          </a>
          <LeadLinks quoteUrl={lead.quoteUrl} projectUrl={lead.projectUrl} connectUrl={lead.connectUrl} carpenterQuoteUrl={lead.carpenterQuoteUrl} carpenterConnectUrl={lead.carpenterConnectUrl} />
        </div>
      ))}
      <UnfinishedBriefs />
      <FeedbackAdmin />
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
  const [confirmedTotal, setConfirmedTotal] = useState('');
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

  const approveDesign = async () => {
    if (preview) {
      setLead((current) => current ? { ...current, designApproved: true } : current);
      setMessage('Preview only.');
      return;
    }
    setBusy(true);
    try {
      const payload = await quoteWorkflow<{ lead: LeadCard; emailSent?: boolean; emailNote?: string }>('approveDesign', { leadId }, true);
      setLead(payload.lead);
      setMessage(payload.emailSent ? 'Design approved. The homeowner was emailed about the free site walkthrough.' : (payload.emailNote || MANUAL_EMAIL_NOTE));
    } catch (err) {
      setMessage(err instanceof Error ? err.message : 'Could not approve the design.');
    } finally {
      setBusy(false);
    }
  };

  const sendBookingDeposit = async () => {
    const dollars = Number(confirmedTotal.replace(/[$,\s]/g, ''));
    if (!Number.isFinite(dollars) || dollars <= 0) {
      setMessage('Enter the confirmed final price in dollars.');
      return;
    }
    if (preview) {
      setMessage('Preview only.');
      return;
    }
    setBusy(true);
    try {
      const payload = await quoteWorkflow<{ lead: LeadCard; emailSent?: boolean; emailNote?: string }>('sendBookingDeposit', { leadId, confirmedTotalDollars: dollars }, true);
      setLead(payload.lead);
      setMessage(payload.emailSent ? 'Booking deposit link sent to the homeowner.' : 'Saved. ' + (payload.emailNote || MANUAL_EMAIL_NOTE));
    } catch (err) {
      setMessage(err instanceof Error ? err.message : 'Could not send the booking deposit link.');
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
  const confirmedDollars = Number(confirmedTotal.replace(/[$,\s]/g, ''));
  const confirmedPreview = Number.isFinite(confirmedDollars) && confirmedDollars > 0
    ? (() => {
      const total = Math.round(confirmedDollars * 100);
      const deposit = Math.round(total * 0.06);
      return { deposit: centsLabel(deposit), balance: centsLabel(total - deposit) };
    })()
    : null;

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
      {lead.builder && (
        <p className="text-xs text-stone-300" data-testid="admin-builder">
          Builder: {lead.builder.businessName}
          {lead.builderContact && (lead.builderContact.phone || lead.builderContact.email) ? ` · ${[lead.builderContact.phone, lead.builderContact.email].filter(Boolean).join(' · ')}` : ''}
        </p>
      )}
      {lead.clientEmail && <p className="text-xs text-stone-400">Client: {lead.clientEmail}{lead.clientPhone ? ` · ${lead.clientPhone}` : ''}</p>}
      <div className="bg-[#121316] rounded-3xl p-5 border border-white/10 space-y-3">
        <h3 className="text-sm font-semibold">Assign trades</h3>
        <input value={masonEmail} onChange={(event) => setMasonEmail(event.target.value)} type="email" placeholder="Mason email" className="w-full bg-[#21252D] border border-white/10 rounded-xl px-3 py-3 text-sm" />
        <input value={carpenterEmail} onChange={(event) => setCarpenterEmail(event.target.value)} type="email" placeholder="Carpenter email, optional" className="w-full bg-[#21252D] border border-white/10 rounded-xl px-3 py-3 text-sm" />
        <button type="button" onClick={() => void assign()} disabled={busy} className="w-full min-h-12 rounded-2xl bg-amber-600 text-white font-semibold text-sm">Send quote link</button>
      </div>

      <div className="bg-[#121316] rounded-3xl p-5 border border-white/10 space-y-3" data-testid="admin-booking">
        <h3 className="text-sm font-semibold">After the design review</h3>
        <p className="text-xs text-stone-400 leading-relaxed">
          {lead.paid ? 'Booking deposit paid.' : lead.confirmedPriceSent ? 'Confirmed price sent. Waiting for the 6% booking deposit.' : lead.designApproved ? 'Design approved. Arrange the free site walkthrough, then send the confirmed price.' : 'Design not approved yet.'}
        </p>
        {!lead.paid && !lead.confirmedPriceSent && (
          <button type="button" onClick={() => void approveDesign()} disabled={busy || lead.designApproved === true} className="w-full min-h-12 rounded-2xl bg-emerald-600 text-white font-semibold text-sm disabled:opacity-40">
            {lead.designApproved ? 'Design approved' : 'Approve design & arrange walkthrough'}
          </button>
        )}
        {!lead.paid && (
          <>
            <label className="block text-xs text-stone-300">
              Confirmed final price (all-in CAD total)
              <input value={confirmedTotal} onChange={(event) => setConfirmedTotal(event.target.value)} inputMode="decimal" placeholder="e.g. 33920" className="mt-1 w-full bg-[#21252D] border border-white/10 rounded-xl px-3 py-3 text-sm" />
            </label>
            {confirmedPreview && (
              <p className="text-xs text-stone-300 leading-relaxed" data-testid="admin-booking-preview">
                6% booking deposit {confirmedPreview.deposit}. Balance paid directly to our team {confirmedPreview.balance}.
              </p>
            )}
            <button type="button" onClick={() => void sendBookingDeposit()} disabled={busy} className="w-full min-h-12 rounded-2xl bg-amber-600 text-white font-semibold text-sm disabled:opacity-40">
              {lead.confirmedPriceSent ? 'Resend booking deposit link' : 'Send booking deposit link'}
            </button>
          </>
        )}
      </div>

      <div className="bg-[#121316] rounded-3xl p-5 border border-white/10 space-y-3">
        <LeadLinks quoteUrl={lead.quoteUrl} projectUrl={lead.projectUrl} connectUrl={lead.connectUrl} carpenterQuoteUrl={lead.carpenterQuoteUrl} carpenterConnectUrl={lead.carpenterConnectUrl} />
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
  const [coversTimber, setCoversTimber] = useState<'yes' | 'no' | ''>('');
  const [builders, setBuilders] = useState<BuilderListItem[]>(preview ? previewBuilders : []);
  const [builderId, setBuilderId] = useState('');

  useEffect(() => {
    if (preview) return;
    // Signed-in admins also get the builder's private phone and email. Everyone else gets public fields.
    void quoteWorkflow<{ builders: BuilderListItem[] }>('builderList', {}, true).then((payload) => setBuilders(payload.builders ?? [])).catch(() => setBuilders([]));
  }, [preview]);

  useEffect(() => {
    if (builderId || builders.length === 0 || !lead) return;
    const saved = builders.find((item) => item.id === lead.builderId);
    setBuilderId((saved ?? builders[0]).id);
  }, [builderId, builders, lead]);

  const chosenBuilder = builders.find((item) => item.id === builderId) ?? null;
  useEffect(() => {
    if (chosenBuilder && !company.trim()) setCompany(chosenBuilder.businessName);
  }, [chosenBuilder, company]);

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
      const payload = await quoteWorkflow<{ lead?: LeadCard }>('quoteSubmit', {
        token,
        stoneDollars: Number(stone),
        timberDollars: coversTimber === 'no' ? 0 : Number(timber || 0),
        coversTimber: lead?.hasTimber ? coversTimber === 'yes' : undefined,
        startDate,
        notes,
        company,
        contactEmail,
        phone,
        address,
        termsAccepted: true,
        ...(builderId ? { builderId } : {}),
      });
      setSent(true);
      setEditing(false);
      setLead((current) => payload.lead ?? (current ? { ...current, status: coversTimber === 'no' ? 'quoted' : 'approved', masonQuoted: true } : current));
    } catch (err) {
      setMessage(err instanceof Error ? err.message : 'Could not send the quote.');
    } finally {
      setBusy(false);
    }
  };

  if (!lead) return <Shell><p className="text-sm text-stone-400">{message || 'Loading the brief…'}</p></Shell>;
  const booked = lead.status === 'booked' || lead.status === 'deposit_paid';
  const masonSent = sent
    || lead.masonQuoted === true
    || (!lead.hasTimber && (lead.status === 'approved' || lead.status === 'quoted' || lead.status === 'approved_by_mason'))
    || (lead.masonCoversTimber === true && (lead.status === 'approved' || lead.status === 'approved_by_mason'));
  const showForm = !booked && (editing || !masonSent);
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
            if (!timber && lead.masonCoversTimber !== false) setTimber(dollars(lead.quoteTimberCents));
            if (!coversTimber && lead.masonCoversTimber === true) setCoversTimber('yes');
            if (!coversTimber && lead.masonCoversTimber === false) setCoversTimber('no');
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
        <p className="text-xs text-stone-200 leading-relaxed">{DIRECT_PAY_NOTE}</p>
        {lead.hasTimber && (
          <div className="space-y-2">
            <p className="text-sm text-stone-100">Can you also build the timber items?</p>
            {(lead.timberItems ?? []).map((item) => (
              <p key={item.label} className="text-xs text-stone-300">{item.label}{item.detail ? ` — ${item.detail}` : ''}</p>
            ))}
            <div className="grid grid-cols-2 gap-2">
              <button type="button" onClick={() => setCoversTimber('yes')} className={`min-h-11 rounded-xl border text-sm ${coversTimber === 'yes' ? 'border-amber-500 text-amber-200' : 'border-white/10 text-stone-300'}`}>Yes</button>
              <button type="button" onClick={() => setCoversTimber('no')} className={`min-h-11 rounded-xl border text-sm ${coversTimber === 'no' ? 'border-amber-500 text-amber-200' : 'border-white/10 text-stone-300'}`}>No</button>
            </div>
          </div>
        )}
        {builders.length > 0 && (
          <div className="space-y-2">
            <label className="block text-[11px] text-stone-400">Assigned builder
              <select value={builderId} onChange={(event) => setBuilderId(event.target.value)} className="mt-1 w-full bg-[#21252D] border border-white/10 rounded-xl px-3 py-3 text-sm text-stone-100">
                {builders.map((item) => <option key={item.id} value={item.id}>{item.businessName}</option>)}
              </select>
            </label>
            {chosenBuilder?.contact && (chosenBuilder.contact.phone || chosenBuilder.contact.email) && (
              <p className="rounded-xl border border-white/10 bg-[#21252D] px-3 py-2 text-[11px] leading-relaxed text-stone-300" data-testid="builder-private-contact">
                Private, only you see this. {chosenBuilder.contactName}: {chosenBuilder.contact.phone}{chosenBuilder.contact.phone && chosenBuilder.contact.email ? ' · ' : ''}{chosenBuilder.contact.email}
              </p>
            )}
          </div>
        )}
        <label className="block text-[11px] text-stone-400">{lead.hasTimber ? 'Stone price (CAD)' : chosenBuilder ? "Builder's price (CAD)" : 'Your price (CAD)'}<input value={stone} onChange={(event) => setStone(event.target.value)} inputMode="decimal" className="mt-1 w-full bg-[#21252D] border border-white/10 rounded-xl px-3 py-3 text-sm" /></label>
        {lead.hasTimber && coversTimber === 'yes' && <label className="block text-[11px] text-stone-400">Timber price (CAD)<input value={timber} onChange={(event) => setTimber(event.target.value)} inputMode="decimal" className="mt-1 w-full bg-[#21252D] border border-white/10 rounded-xl px-3 py-3 text-sm" /></label>}
        {chosenBuilder && (() => {
          const estimate = builderEstimate(Number(stone || 0) + (lead.hasTimber && coversTimber !== 'no' ? Number(timber || 0) : 0));
          if (estimate.priceCents <= 0) return null;
          return (
            <div className="rounded-xl border border-amber-500/30 bg-[#21252D] px-3 py-3 space-y-1" data-testid="builder-estimate">
              <p className="text-sm text-stone-200">Project deposit (6%) <span className="float-right font-semibold text-amber-200" data-testid="estimate-deposit">{centsLabel(estimate.depositCents)}</span></p>
              <p className="text-sm text-stone-200">Project total <span className="float-right font-semibold text-amber-300" data-testid="estimate-total">{centsLabel(estimate.totalCents)}</span></p>
            </div>
          );
        })()}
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
        <button type="button" onClick={() => void submit()} disabled={busy || !terms || !contactReady || (Boolean(lead.hasTimber) && coversTimber === '')} className="w-full min-h-12 rounded-2xl bg-amber-600 text-white font-semibold text-sm disabled:opacity-40">Submit quote</button>
        {message && <p className="text-xs text-stone-300">{message}</p>}
      </div>}
    </Shell>
  );
};

export const ProjectPage: React.FC<{ token: string }> = ({ token }) => {
  const preview = token === 'preview' || token === 'preparing' || token === 'walkthrough' || token === 'paid' || token === 'paid-split' || token === 'waiting' || token === 'waiting-mason' || token === 'waiting-carpenter';
  const [lead, setLead] = useState<LeadCard | null>(preview ? {
    ...previewLead('project'),
    ...(token === 'walkthrough' ? { status: 'quoted', designApproved: true, priceLabel: '', depositLabel: '', balances: [], balanceHeading: '', quoteNotes: '', startDate: '', bidHeadline: 'Design approved — arranging your free site walkthrough' } : {}),
    ...(token === 'preview' || token === 'paid' || token === 'paid-split' ? { confirmedPriceSent: true, priceLabel: '$33,920', depositLabel: '$2,035', balances: [{ label: 'Balance', amountLabel: '$31,885' }] } : {}),
    ...(token === 'preparing' ? { status: 'quoted', priceLabel: '', depositLabel: '', balances: [], balanceHeading: '', quoteNotes: '', startDate: '', bidHeadline: PREPARING_QUOTE } : {}),
    ...(token === 'waiting' ? { status: 'new', priceLabel: '', depositLabel: '', balances: [], balanceHeading: '', quoteNotes: '', startDate: '', bidHeadline: PREPARING_QUOTE } : {}),
    ...(token === 'waiting-mason' ? { status: 'quoted', hasTimber: true, priceLabel: '', depositLabel: '', balances: [], balanceHeading: '', quoteNotes: '', startDate: '', bidHeadline: 'Carpenter bid received — waiting on mason' } : {}),
    ...(token === 'waiting-carpenter' ? { status: 'quoted', hasTimber: true, priceLabel: '', depositLabel: '', balances: [], balanceHeading: '', quoteNotes: '', startDate: '', bidHeadline: 'Masonry bid received — waiting on carpenter' } : {}),
    ...(token === 'paid' || token === 'paid-split' ? {
      status: 'booked',
      paid: true,
      tradesCompany: 'Harbour Stone Co.',
      tradesName: 'Harbour Stone Co.',
      tradesEmail: 'jobs@harbourstone.example',
      tradesPhone: '250-555-0148',
      tradesAddress: '12 Wharf Street, Victoria',
      trades: token === 'paid-split'
        ? [
          { role: 'Mason', company: 'Harbour Stone Co.', email: 'jobs@harbourstone.example', phone: '250-555-0148', address: '12 Wharf Street, Victoria' },
          { role: 'Carpenter', company: 'Island Timber Co.', email: 'jobs@islandtimber.example', phone: '250-555-0199', address: '' },
        ]
        : [{ role: 'Mason', company: 'Harbour Stone Co.', email: 'jobs@harbourstone.example', phone: '250-555-0148', address: '12 Wharf Street, Victoria' }],
      ...(token === 'paid-split' ? {
        balanceHeading: 'Balance paid directly to our team',
        balances: [{ label: 'Mason', amountLabel: '$10,000' }, { label: 'Carpenter', amountLabel: '$6,000' }],
      } : {}),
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
      {quoteReady && lead.builder && <BuilderHeader builder={lead.builder} />}
      {lead.paid ? (
        <h2 className="font-serif text-2xl font-bold text-emerald-200 leading-snug">Booking deposit received. Your build date is secured. Your team&apos;s contact details are below.</h2>
      ) : quoteReady ? (
        <div className="space-y-2">
          <h2 className="font-serif text-2xl font-bold text-stone-100">Reserve your spot</h2>
        </div>
      ) : (
        <p className="text-[11px] uppercase tracking-wider text-amber-300">Your project</p>
      )}
      <Photos lead={lead} />
      <div className="bg-[#121316] rounded-3xl p-5 border border-white/10 space-y-2">
        {quoteReady ? (
          <>
            <p className="text-[11px] uppercase tracking-wider text-stone-400">Project total</p>
            <h2 className="font-serif text-2xl font-bold text-amber-300">{lead.priceLabel || 'Price pending'}</h2>
          </>
        ) : (
          <h2 className="font-serif text-xl font-bold text-stone-100">{lead.bidHeadline || PREPARING_QUOTE}</h2>
        )}
        <p className="text-sm text-stone-200 leading-relaxed">{lead.summary}</p>
        {quoteReady && lead.quoteNotes && <p className="text-sm text-stone-300 leading-relaxed">{lead.quoteNotes}</p>}
        {quoteReady && lead.startDate && <p className="text-sm text-stone-300">Earliest start {lead.startDate}</p>}
        {lead.needsCustomReview && <p className="rounded-xl border border-[#C5A059] bg-[#C5A059]/10 px-3 py-2 text-[11px] leading-relaxed text-amber-100">Your budget range and render assume a basic ground-level layout. Raised areas, grade changes and custom add-ons are not included in the budget range or the image, and may cost more. Our team can discuss and price them with you.</p>}
        {quoteReady && lead.depositLabel && (
          <>
            <p className="font-serif text-xl font-bold text-amber-200"><span>{lead.paid ? 'Booking deposit paid' : '6% booking deposit'}</span> <span className="whitespace-nowrap" data-testid="deposit-amount">{lead.depositLabel}</span></p>
          </>
        )}
        {quoteReady && (lead.balances?.length ?? 0) > 0 && (
          <div className="space-y-1 border-t border-white/10 pt-2">
            <p className="text-sm text-stone-100">{lead.balanceHeading || balanceHeading(lead.balances?.length ?? 1)}</p>
            {(lead.balances?.length ?? 0) > 1
              ? lead.balances?.map((row) => <p key={row.label} className="text-sm text-stone-300">{row.label} {row.amountLabel}</p>)
              : <p className="text-sm text-stone-300">{lead.balances?.[0]?.amountLabel}</p>}
          </div>
        )}
        {quoteReady && <p className="text-xs text-stone-400 leading-relaxed" data-testid="client-disclaimer">{CLIENT_ESTIMATE_DISCLAIMER}</p>}
        <p className="text-xs text-stone-400 leading-relaxed">Questions? Email <a className="text-amber-300" href={`mailto:${SUPPORT_EMAIL}`}>{SUPPORT_EMAIL}</a></p>
      </div>
      {lead.paid && (lead.trades?.length || lead.tradesCompany || lead.tradesName || lead.tradesEmail) && (
        <div className="bg-[#121316] rounded-3xl p-5 border border-emerald-500/30 space-y-3">
          <h3 className="text-sm font-semibold text-emerald-200">Contact your team</h3>
          <p className="text-[11px] text-stone-400 leading-relaxed">Call or email {lead.builder?.contactName || 'our team'} to confirm your build schedule.</p>
          {(lead.trades?.length ? lead.trades : [{
            role: 'Mason',
            company: lead.tradesCompany || lead.tradesName || '',
            email: lead.tradesEmail || '',
            phone: lead.tradesPhone || '',
            address: lead.tradesAddress || '',
          }]).map((trade) => (
            <div key={trade.role} className="space-y-1">
              {trade.company && <p className="text-sm">{trade.company}</p>}
              {trade.phone && <p className="text-sm"><a className="text-amber-300" href={`tel:${trade.phone}`}>{trade.phone}</a></p>}
              {trade.email && <p className="text-sm"><a className="text-amber-300" href={`mailto:${trade.email}`}>{trade.email}</a></p>}
              {trade.address && <p className="text-sm text-stone-300">{trade.address}</p>}
            </div>
          ))}
        </div>
      )}
      {quoteReady && <a href={`/?revise=${token}`} className="w-full min-h-12 rounded-2xl bg-[#21252D] border border-white/10 text-stone-100 font-semibold text-sm flex items-center justify-center">Adjust my design within this price</a>}
      {quoteReady && !lead.paid && <button type="button" onClick={() => void pay()} disabled={busy} className="w-full min-h-12 rounded-2xl bg-amber-600 text-white font-semibold text-sm">{lead.depositLabel ? `Pay 6% booking deposit – ${lead.depositLabel}` : 'Pay 6% booking deposit'}</button>}
      {quoteReady && !lead.paid && (
        <div className="bg-[#121316] rounded-3xl p-5 border border-white/10 space-y-2">
          <h3 className="text-sm font-semibold text-stone-200">What happens next</h3>
          <p className="text-xs text-stone-400 leading-relaxed">Once your deposit is paid, our team will confirm your build schedule.</p>
        </div>
      )}
      {message && <p className="text-sm text-stone-300 leading-relaxed">{message}</p>}
    </Shell>
  );
};

export const CarpenterQuotePage: React.FC<{ token: string }> = ({ token }) => {
  const preview = token === 'preview';
  const [lead, setLead] = useState<LeadCard | null>(preview ? previewLead('quote') : null);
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
    void quoteWorkflow<{ lead: LeadCard }>('carpenterGet', { token }).then((payload) => setLead(payload.lead)).catch((err) => setMessage(err.message));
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
      return;
    }
    setBusy(true);
    try {
      await quoteWorkflow('carpenterSubmit', {
        token,
        timberDollars: Number(timber),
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
    } catch (err) {
      setMessage(err instanceof Error ? err.message : 'Could not send the quote.');
    } finally {
      setBusy(false);
    }
  };

  if (!lead) return <Shell><p className="text-sm text-stone-400">{message || 'Loading the timber brief…'}</p></Shell>;
  const booked = lead.status === 'booked' || lead.status === 'deposit_paid';
  const alreadySent = sent || lead.carpenterQuoted === true;
  const showForm = !booked && (editing || !alreadySent);
  const items = lead.timberItems ?? [];
  return (
    <Shell>
      <h2 className="font-serif text-xl font-bold text-stone-100">Timber quote</h2>
      <Photos lead={lead} />
      <div className="bg-[#121316] rounded-3xl p-5 border border-white/10 space-y-2">
        <h3 className="text-sm font-semibold text-stone-100">Timber items</h3>
        {items.length === 0 && <p className="text-sm text-stone-300">No timber items on this brief.</p>}
        {items.map((item) => (
          <p key={item.label} className="text-sm text-stone-200">{item.label}{item.detail ? ` — ${item.detail}` : ''}</p>
        ))}
      </div>
      {!showForm && !booked && (
        <div className="rounded-3xl border border-emerald-400/50 bg-emerald-950/50 p-6 space-y-3 text-center">
          <h2 className="font-serif text-2xl font-bold text-emerald-200">Quote sent. Thank you.</h2>
          <button type="button" onClick={() => setEditing(true)} className="w-full min-h-11 rounded-xl border border-white/10 text-sm text-stone-200">Edit quote</button>
        </div>
      )}
      {booked && <p className="text-sm text-stone-300">{quoteClosedMessage(lead.status ?? '')}</p>}
      {showForm && <div className="bg-[#121316] rounded-3xl p-5 border border-white/10 space-y-3">
        <p className="text-xs text-stone-400 leading-relaxed">{MASON_ESTIMATE_NOTE}</p>
        <p className="text-xs text-stone-200 leading-relaxed">{DIRECT_PAY_NOTE}</p>
        <label className="block text-[11px] text-stone-400">Timber price (CAD)<input value={timber} onChange={(event) => setTimber(event.target.value)} inputMode="decimal" className="mt-1 w-full bg-[#21252D] border border-white/10 rounded-xl px-3 py-3 text-sm" /></label>
        <label className="block text-[11px] text-stone-400">Earliest start<input value={startDate} onChange={(event) => setStartDate(event.target.value)} type="date" className="mt-1 w-full bg-[#21252D] border border-white/10 rounded-xl px-3 py-3 text-sm" /></label>
        <label className="block text-[11px] text-stone-400">Company name<input value={company} onChange={(event) => setCompany(event.target.value)} autoComplete="organization" className="mt-1 w-full bg-[#21252D] border border-white/10 rounded-xl px-3 py-3 text-sm" /></label>
        <label className="block text-[11px] text-stone-400">Contact email<input value={contactEmail} onChange={(event) => setContactEmail(event.target.value)} type="email" autoComplete="email" className="mt-1 w-full bg-[#21252D] border border-white/10 rounded-xl px-3 py-3 text-sm" /></label>
        <label className="block text-[11px] text-stone-400">Phone number<input value={phone} onChange={(event) => setPhone(event.target.value)} type="tel" autoComplete="tel" className="mt-1 w-full bg-[#21252D] border border-white/10 rounded-xl px-3 py-3 text-sm" /></label>
        <label className="block text-[11px] text-stone-400">Address, optional<input value={address} onChange={(event) => setAddress(event.target.value)} autoComplete="street-address" className="mt-1 w-full bg-[#21252D] border border-white/10 rounded-xl px-3 py-3 text-sm" /></label>
        <textarea value={notes} onChange={(event) => setNotes(event.target.value)} rows={3} placeholder="Notes for the admin and, after the project deposit, the client" className="w-full bg-[#21252D] border border-white/10 rounded-xl px-3 py-3 text-sm" />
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
      <h2 className="font-serif text-2xl font-bold text-stone-100">{clientDisplayName(lead.name)}</h2>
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
