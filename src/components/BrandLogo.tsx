import React from 'react';

interface STMonogramProps {
  className?: string;
}

/** Bolder redraw of the original ST monogram, for favicon and the phone header. */
export const STMonogram: React.FC<STMonogramProps> = ({ className = 'h-10 w-10' }) => (
  <img src="/logo-mark-bold.png" alt="" className={`${className} object-contain`} />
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
    <div className={`min-w-0 ${centered ? 'text-center' : ''}`}>
      <div className={`${compact ? 'text-sm tracking-[0.08em]' : 'text-base tracking-[0.12em]'} truncate font-serif font-bold text-stone-100`}>
        STONE <span className="text-stone-400">&amp;</span> TIMBER
      </div>
      <div className={`mt-0.5 truncate font-medium uppercase text-[#A0A5B1] ${compact ? 'text-[8px] tracking-[0.12em]' : 'text-[8px] tracking-[0.22em]'}`}>
        MASONRY &amp; ARCHITECTURAL WOOD
      </div>
    </div>
  </div>
);
