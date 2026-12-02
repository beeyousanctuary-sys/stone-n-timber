import React, { useState } from 'react';
import { isSupabaseConfigured, supabase } from '@/lib/supabase';
import { authRedirect } from '@/lib/quoteFlow';
import { rememberAuthReturn } from '@/lib/authCallback';

export const EmailSignIn: React.FC<{ returnPath: '/admin' | '/trades' }> = ({ returnPath }) => {
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [useCode, setUseCode] = useState(false);
  const [sent, setSent] = useState(false);
  const [sending, setSending] = useState(false);
  const [note, setNote] = useState<string | null>(null);

  const send = async (kind: 'link' | 'code') => {
    if (!supabase) {
      setNote('Supabase is not configured yet.');
      return;
    }
    setSending(true);
    setNote(null);
    rememberAuthReturn(returnPath);
    const { error } = await supabase.auth.signInWithOtp({
      email: email.trim(),
      options: { emailRedirectTo: authRedirect(returnPath) },
    });
    setSending(false);
    if (error) {
      setNote(error.message);
      return;
    }
    setSent(true);
    setNote(kind === 'code' ? 'Check your email for a 6-digit code.' : 'Check your email');
  };

  const verify = async () => {
    if (!supabase) return;
    setSending(true);
    setNote(null);
    const { error } = await supabase.auth.verifyOtp({
      email: email.trim(),
      token: code.trim(),
      type: 'email',
    });
    setSending(false);
    if (error) setNote(error.message);
  };

  return (
    <div className="space-y-3">
      <input value={email} onChange={(event) => setEmail(event.target.value)} type="email" autoComplete="email" placeholder="Email" className="w-full bg-[#21252D] border border-white/10 rounded-xl px-3 py-3 text-sm" />
      {!useCode && (
        <button type="button" disabled={!isSupabaseConfigured || sending || sent} onClick={() => void send('link')} className="w-full min-h-12 rounded-2xl bg-amber-600 text-white font-semibold text-sm disabled:opacity-40">
          {sent ? 'Check your email' : sending ? 'Sending…' : 'Email me a sign-in link'}
        </button>
      )}
      {useCode && (
        <>
          <button type="button" disabled={!isSupabaseConfigured || sending} onClick={() => void send('code')} className="w-full min-h-12 rounded-2xl bg-amber-600 text-white font-semibold text-sm disabled:opacity-40">
            {sending ? 'Sending…' : 'Email me a code'}
          </button>
          <input value={code} onChange={(event) => setCode(event.target.value)} inputMode="numeric" autoComplete="one-time-code" placeholder="6-digit code" className="w-full bg-[#21252D] border border-white/10 rounded-xl px-3 py-3 text-sm" />
          <button type="button" disabled={!isSupabaseConfigured || sending || code.trim().length < 6} onClick={() => void verify()} className="w-full min-h-12 rounded-2xl border border-white/10 text-sm font-semibold text-stone-100 disabled:opacity-40">
            Sign in with code
          </button>
        </>
      )}
      <button type="button" onClick={() => { setUseCode((value) => !value); setSent(false); setNote(null); }} className="text-sm text-amber-300 underline underline-offset-2">
        {useCode ? 'Use a magic link instead' : 'Use a 6-digit code instead'}
      </button>
      {note && <p className="text-xs text-stone-300">{note}</p>}
    </div>
  );
};
