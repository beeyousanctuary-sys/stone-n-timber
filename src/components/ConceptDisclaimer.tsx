import React from 'react';
import { CONCEPT_DISCLAIMER, CONCEPT_EMAIL } from '@/lib/customReview';

/** The single disclaimer under a concept image. If it names the email, the email renders as a mailto link. */
export const ConceptDisclaimer: React.FC<{ className?: string }> = ({ className = 'text-base text-stone-300 leading-relaxed' }) => {
  if (!CONCEPT_DISCLAIMER.includes(CONCEPT_EMAIL)) return <p className={className}>{CONCEPT_DISCLAIMER}</p>;
  const [before, after] = CONCEPT_DISCLAIMER.split(CONCEPT_EMAIL);
  return (
    <p className={className}>
      {before}
      <a href={`mailto:${CONCEPT_EMAIL}`} className="text-amber-300 underline underline-offset-2">{CONCEPT_EMAIL}</a>
      {after}
    </p>
  );
};
