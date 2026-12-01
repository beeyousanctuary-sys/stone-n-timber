import React from 'react';

interface STMonogramProps {
  className?: string;
}

/** Cropped from the original Stone & Timber lockup in /IMG_1164.jpeg. */
export const STMonogram: React.FC<STMonogramProps> = ({ className = 'h-10 w-10' }) => (
  <img src="/logo-mark.png" alt="" className={`${className} object-contain`} />
);

interface BrandLogoProps {
  compact?: boolean;
  centered?: boolean;
}

export const BrandLogo: React.FC<BrandLogoProps> = ({ compact = false, centered = false }) => (
  <div className={`flex items-center gap-2.5 ${centered ? 'justify-center text-center' : ''}`}>
    <div className={`${compact ? 'h-9 w-9 rounded-xl' : 'h-12 w-12 rounded-xl'} flex shrink-0 items-center justify-center overflow-hidden border border-white/15 bg-black shadow-[0_0_24px_rgba(255,255,255,0.08)]`}>
      <STMonogram className={compact ? 'h-9 w-9' : 'h-12 w-12'} />
    </div>
    <div className={centered ? 'text-center' : ''}>
      <div className={`${compact ? 'text-sm' : 'text-base'} whitespace-nowrap font-serif font-bold tracking-[0.12em] text-stone-100`}>
        STONE <span className="text-stone-400">&amp;</span> TIMBER
      </div>
      <div className="mt-0.5 whitespace-nowrap text-[8px] font-medium uppercase tracking-[0.28em] text-[#A0A5B1]">
        MASONRY &amp; ARCHITECTURAL WOOD
      </div>
    </div>
  </div>
);
