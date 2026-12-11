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
}

export const BrandLogo: React.FC<BrandLogoProps> = ({ compact = false, centered = false, prominent = false }) => (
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
