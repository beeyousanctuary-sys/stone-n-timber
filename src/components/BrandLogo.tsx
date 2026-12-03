import React from 'react';

interface STMonogramProps {
  className?: string;
}

/** Gold S&T mark on the marketplace background. */
export const STMonogram: React.FC<STMonogramProps> = ({ className = 'h-10 w-10' }) => (
  <svg viewBox="0 0 64 64" className={className} aria-hidden="true">
    <rect width="64" height="64" rx="14" fill="#0B0C10" />
    <text x="32" y="38" textAnchor="middle" fill="#C5A059" fontFamily="Georgia, 'Times New Roman', serif" fontSize="16" fontWeight="700">S&amp;T</text>
  </svg>
);

interface BrandLogoProps {
  compact?: boolean;
  centered?: boolean;
}

export const BrandLogo: React.FC<BrandLogoProps> = ({ compact = false, centered = false }) => (
  <div className={`flex items-center ${compact ? 'gap-2.5' : 'gap-3'} ${centered ? 'justify-center text-center' : ''}`}>
    <div className={`${compact ? 'h-9 w-9 rounded-xl' : 'h-14 w-14 sm:h-16 sm:w-16 rounded-2xl'} flex shrink-0 items-center justify-center overflow-hidden border border-white/15 bg-black shadow-[0_0_24px_rgba(255,255,255,0.08)]`}>
      <STMonogram className={compact ? 'h-9 w-9' : 'h-14 w-14 sm:h-16 sm:w-16'} />
    </div>
    <div className={centered ? 'text-center' : ''}>
      <div className={`${compact ? 'text-sm tracking-[0.08em]' : 'text-xl tracking-[0.12em] sm:text-2xl'} font-serif font-bold text-stone-100`}>
        STONE <span className="text-stone-400">&amp;</span> TIMBER
      </div>
      <div className={`mt-0.5 font-medium uppercase text-[#A0A5B1] ${compact ? 'text-[8px] tracking-[0.12em]' : 'text-[10px] tracking-[0.14em] sm:text-xs sm:tracking-[0.18em]'}`}>
        MARKETPLACE
      </div>
    </div>
  </div>
);
