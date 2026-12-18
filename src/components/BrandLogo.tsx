import React from 'react';

interface STMonogramProps {
  className?: string;
}

/** Bronze circular monogram, used for the favicon and the loading mark. */
export const STMonogram: React.FC<STMonogramProps> = ({ className = 'h-10 w-10' }) => (
  <img src="/logo-mark-bold.png" alt="" className={`${className} object-contain`} />
);

interface BrandLogoProps {
  compact?: boolean;
  centered?: boolean;
  /** Larger header lockup. The loading screen keeps the original size. */
  prominent?: boolean;
  /**
   * Site header only: the same emblem and wordmark, with "MASONRY & ARCHITECTURAL WOOD"
   * drawn as live text in its original spot so it stays readable on phones.
   * The loading screen leaves this off and keeps the original lockup image.
   */
  header?: boolean;
}

export const BrandLogo: React.FC<BrandLogoProps> = ({ compact = false, centered = false, prominent = false, header = false }) => {
  const size = prominent
    ? 'w-[min(100%,22rem)] sm:w-[26rem] lg:w-[30rem]'
    : `${compact ? 'h-9' : 'h-14 sm:h-16'} w-auto max-w-full`;

  if (header) {
    return (
      <div className={`flex items-center ${centered ? 'justify-center text-center' : ''}`}>
        <div className={`brand-header-logo relative ${size}`}>
          <img src="/logo-lockup-header.png" alt="Stone & Timber" className="block h-auto w-full" />
          <span className="brand-header-tagline" aria-hidden="true">MASONRY &amp; ARCHITECTURAL WOOD</span>
          <span className="sr-only">MASONRY &amp; ARCHITECTURAL WOOD</span>
        </div>
      </div>
    );
  }

  return (
    <div className={`flex items-center ${centered ? 'justify-center text-center' : ''}`}>
      <img
        src="/logo-lockup.png"
        alt="Stone & Timber"
        className={
          prominent
            ? 'h-auto w-[min(100%,22rem)] sm:w-[26rem] lg:w-[30rem]'
            : `${compact ? 'h-9' : 'h-14 sm:h-16'} w-auto max-w-full`
        }
      />
      <span className="sr-only">MASONRY &amp; ARCHITECTURAL WOOD</span>
    </div>
  );
};
