import React, { useEffect, useRef, useState } from 'react';
import { feedbackSource, listFeedback, submitFeedback, type FeedbackRow } from '@/lib/feedback';
import { isSupabaseConfigured } from '@/lib/supabase';

export const FeedbackPrompt: React.FC = () => {
  const [open, setOpen] = useState(false);
  const [message, setMessage] = useState('');
  const [contact, setContact] = useState('');
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const sending = useRef(false);

  const send = async () => {
    if (sending.current || done) return;
    const note = message.trim();
    if (!note) {
      setError('Write a short note first.');
      return;
    }
    if (note.length > 1000) {
      setError('Please keep it under 1000 characters.');
      return;
    }
    if (!isSupabaseConfigured) {
      setError('Feedback is not available yet.');
      return;
    }
    sending.current = true;
    setBusy(true);
    setError(null);
    try {
      await submitFeedback({
        message: note,
        contact: contact.trim() || null,
        page: window.location.pathname || '/',
        source: feedbackSource(window.location.search),
      });
      setDone(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not send your note. Please try again.');
    } finally {
      sending.current = false;
      setBusy(false);
    }
  };

  return (
    <div className="bg-[#121316] rounded-3xl border border-white/10 p-6 space-y-4" data-testid="feedback-prompt">
      <p className="text-base leading-relaxed text-stone-200">
        Like what you see? This tool is free and always improving. Tell us what would make it better.
      </p>
      <p className="text-base leading-relaxed text-stone-200" data-testid="custom-work-note">
        We&apos;re just getting started, so the pictures aren&apos;t always perfect. Want stonework that&apos;s different from what the app offers? Send us an{' '}
        <a className="text-amber-300 underline underline-offset-2" href="mailto:stoneandtimbermarketplace@gmail.com">email</a>
        {' '}or give us a{' '}
        <a className="text-amber-300 underline underline-offset-2" href="tel:+17786790781">call</a>
        {' '}and we&apos;ll get you set up.
      </p>
      {done ? (
        <p className="text-base font-medium text-emerald-200" data-testid="feedback-thanks">Thanks! We read every message.</p>
      ) : (
        <>
          {!open && (
            <button
              type="button"
              onClick={() => setOpen(true)}
              className="w-full min-h-12 rounded-2xl border border-amber-500/40 bg-amber-950/30 text-base font-semibold text-amber-100"
            >
              Share feedback
            </button>
          )}
          {open && (
            <form
              className="space-y-3"
              onSubmit={(event) => {
                event.preventDefault();
                void send();
              }}
            >
              <label className="block text-base text-stone-200">
                Your note
                <textarea
                  required
                  maxLength={1000}
                  rows={5}
                  value={message}
                  onChange={(event) => setMessage(event.target.value)}
                  className="mt-2 w-full bg-[#21252D] border border-white/10 rounded-xl px-3 py-3 text-base text-stone-100 focus:border-amber-500/50 focus:outline-none"
                />
              </label>
              <p className="text-sm text-stone-300">{message.trim().length} / 1000</p>
              <label className="block text-base text-stone-200">
                Name or email, optional
                <input
                  value={contact}
                  maxLength={200}
                  autoComplete="email"
                  onChange={(event) => setContact(event.target.value)}
                  className="mt-2 w-full bg-[#21252D] border border-white/10 rounded-xl px-3 py-3 text-base text-stone-100 focus:border-amber-500/50 focus:outline-none"
                />
              </label>
              <button
                type="submit"
                disabled={busy}
                className="w-full min-h-12 rounded-2xl bg-amber-600 text-white text-base font-semibold disabled:opacity-40"
              >
                {busy ? 'Sending…' : 'Send'}
              </button>
              {error && <p className="text-base text-red-200">{error}</p>}
            </form>
          )}
        </>
      )}
    </div>
  );
};

export const FeedbackAdmin: React.FC = () => {
  const [rows, setRows] = useState<FeedbackRow[] | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  useEffect(() => {
    if (!isSupabaseConfigured) {
      setMessage('Supabase is not configured in this environment yet.');
      setRows([]);
      return;
    }
    void listFeedback()
      .then(setRows)
      .catch((err) => {
        setRows([]);
        setMessage(err instanceof Error ? err.message : 'Could not load feedback.');
      });
  }, []);

  return (
    <section id="admin-feedback" className="space-y-4" data-testid="admin-feedback">
      <h2 className="font-serif text-xl font-bold text-stone-100">Feedback</h2>
      {message && <p className="text-base text-stone-300">{message}</p>}
      {rows && rows.length === 0 && !message && <p className="text-base text-stone-300">No feedback yet.</p>}
      {rows?.map((row) => (
        <article key={row.id} className="bg-[#121316] rounded-3xl p-5 border border-white/10 space-y-2">
          <p className="text-sm text-stone-300">{new Date(row.created_at).toLocaleString()}</p>
          <p className="text-base leading-relaxed text-stone-100">{row.message}</p>
          {row.contact && <p className="text-base text-stone-200">{row.contact}</p>}
          <p className="text-sm text-stone-300">{row.page}{row.source ? ` · ${row.source}` : ''}</p>
        </article>
      ))}
    </section>
  );
};
