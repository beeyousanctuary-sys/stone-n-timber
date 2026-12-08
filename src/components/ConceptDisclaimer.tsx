import React from 'react';
import { CONCEPT_DISCLAIMER, CONCEPT_EMAIL } from '@/lib/customReview';

/** The single disclaimer under a concept image, with the email as a mailto link. */
export const ConceptDisclaimer: React.FC<{ className?: string }> = ({ className = 'text-[11px] text-stone-500 leading-relaxed' }) => {
  const [before, after] = CONCEPT_DISCLAIMER.split(CONCEPT_EMAIL);
  return (
    <p className={className}>
      {before}
      <a href={`mailto:${CONCEPT_EMAIL}`} className="text-amber-300 underline underline-offset-2">{CONCEPT_EMAIL}</a>
      {after}
    </p>
  );
};
