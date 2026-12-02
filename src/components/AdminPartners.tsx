import React, { useEffect, useState } from 'react';
import { quoteWorkflow } from '@/services/quoteApi';
import { absoluteAppLink } from '@/lib/quoteFlow';
import { downloadQrPng } from '@/lib/qrPng';

interface PartnerRow {
  id: string;
  name: string;
  email: string;
  phone?: string;
  referral_slug: string;
  referral_rate_enabled: boolean;
}

export const AdminPartners: React.FC = () => {
  const [partners, setPartners] = useState<PartnerRow[]>([]);
  const [message, setMessage] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [slug, setSlug] = useState('');
  const [rate, setRate] = useState(false);
  const [busy, setBusy] = useState(false);

  const load = () => {
    void quoteWorkflow<{ partners: PartnerRow[] }>('adminPartners', {}, true)
      .then((payload) => setPartners(payload.partners ?? []))
      .catch((err) => setMessage(err.message));
  };

  useEffect(() => { load(); }, []);

  const save = async () => {
    setBusy(true);
    try {
      await quoteWorkflow('adminSavePartner', { name, email, phone, slug, referralRateEnabled: rate }, true);
      setName('');
      setEmail('');
      setPhone('');
      setSlug('');
      setRate(false);
      setMessage('Mason saved.');
      load();
    } catch (err) {
      setMessage(err instanceof Error ? err.message : 'Could not save the mason.');
    } finally {
      setBusy(false);
    }
  };

  const copy = async (url: string) => {
    try {
      await navigator.clipboard.writeText(url);
      setMessage('Referral link copied.');
    } catch {
      setMessage(url);
    }
  };

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-3">
        <h3 className="font-serif text-lg font-bold">Masons</h3>
        <a href="/admin/sources" className="text-[11px] text-amber-300">Sources</a>
      </div>
      {partners.map((partner) => {
        const link = absoluteAppLink(`/b/${partner.referral_slug}`);
        return (
          <div key={partner.id} className="bg-[#121316] rounded-3xl p-4 border border-white/10 space-y-2">
            <p className="text-sm font-semibold text-stone-100">{partner.name}</p>
            <p className="text-[11px] text-stone-400">{partner.email}{partner.referral_rate_enabled ? ' · Referral rate on' : ''}</p>
            <p className="text-[11px] text-stone-500 break-all">{link}</p>
            <div className="grid grid-cols-2 gap-2">
              <button type="button" onClick={() => void copy(link)} className="min-h-11 rounded-xl border border-white/10 text-xs text-stone-100">Copy referral link</button>
              <button type="button" onClick={() => void downloadQrPng(link, `${partner.referral_slug}.png`)} className="min-h-11 rounded-xl border border-white/10 text-xs text-stone-100">Download QR</button>
            </div>
          </div>
        );
      })}
      <div className="bg-[#121316] rounded-3xl p-5 border border-white/10 space-y-3">
        <h3 className="text-sm font-semibold">Add a mason</h3>
        <input value={name} onChange={(event) => setName(event.target.value)} placeholder="Name" className="w-full bg-[#21252D] border border-white/10 rounded-xl px-3 py-3 text-sm" />
        <input value={email} onChange={(event) => setEmail(event.target.value)} type="email" placeholder="Email" className="w-full bg-[#21252D] border border-white/10 rounded-xl px-3 py-3 text-sm" />
        <input value={phone} onChange={(event) => setPhone(event.target.value)} placeholder="Phone, optional" className="w-full bg-[#21252D] border border-white/10 rounded-xl px-3 py-3 text-sm" />
        <input value={slug} onChange={(event) => setSlug(event.target.value.toLowerCase())} placeholder="referral-slug" className="w-full bg-[#21252D] border border-white/10 rounded-xl px-3 py-3 text-sm" />
        <label className="flex items-start gap-3 text-sm text-stone-200">
          <input type="checkbox" checked={rate} onChange={(event) => setRate(event.target.checked)} className="mt-1" />
          <span>Referral rate on (3% partner fee for leads from their link)</span>
        </label>
        <button type="button" onClick={() => void save()} disabled={busy} className="w-full min-h-12 rounded-2xl bg-amber-600 text-white font-semibold text-sm">Save mason</button>
        {message && <p className="text-xs text-stone-300">{message}</p>}
      </div>
    </div>
  );
};
