import React, { useEffect } from 'react';
import { captureLandingSource, rememberReferralInBrowser } from '@/lib/leadSource';
import { quoteWorkflow } from '@/services/quoteApi';

/** /b/:slug remembers the mason for 30 days, then opens the designer. */
export const ReferralGate: React.FC<{ slug: string }> = ({ slug }) => {
  useEffect(() => {
    captureLandingSource();
    void quoteWorkflow<{ partnerId?: string }>('resolveReferral', { slug })
      .then((payload) => {
        if (payload.partnerId) rememberReferralInBrowser(payload.partnerId);
      })
      .catch(() => undefined)
      .finally(() => {
        window.location.replace('/');
      });
  }, [slug]);

  return (
    <div className="min-h-screen bg-[#0B0C0E] text-stone-100 flex items-center justify-center px-6">
      <p className="text-sm text-stone-300">Opening Stone &amp; Timber…</p>
    </div>
  );
};
