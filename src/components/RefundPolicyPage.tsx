import React from 'react';
import { BrandLogo } from '@/components/BrandLogo';
import { POLICY_APPROVAL, POLICY_TEXT, POLICY_VERSION } from '@/lib/depositPolicy';
import { SiteFooter } from '@/components/SiteFooter';

/** Public policy page. The wording constant is marked owner-approval-pending. */
export const RefundPolicyPage: React.FC = () => (
  <div className="min-h-screen bg-[#0B0C0E] text-stone-100 font-sans pb-16" data-policy-approval={POLICY_APPROVAL}>
    <header className="sticky top-0 z-50 bg-[#0B0C0E] border-b border-white/10 px-4 py-3">
      <BrandLogo compact />
    </header>
    <main className="max-w-xl mx-auto px-4 pt-6 space-y-4">
      <p className="text-[11px] uppercase tracking-wider text-amber-300">Policy {POLICY_VERSION}</p>
      <h1 className="font-serif text-2xl font-bold text-stone-100">Deposit and credit policy</h1>
      <p className="text-sm text-stone-200 leading-relaxed">{POLICY_TEXT}</p>
      <SiteFooter />
    </main>
  </div>
);
