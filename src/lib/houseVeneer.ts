/**
 * House stone veneer sizes. Square feet are the face being clad, not the whole wall.
 * Small / medium / large are 40 / 100 / 200 sq ft. Custom keeps the medium area as a
 * planning allowance and flags the lead for a tradesperson conversation.
 * The price uses the catalogue thin-veneer rate for the stone the client picked.
 */

export type VeneerArea = 'wainscot' | 'accent' | 'chimney';

export const VENEER_AREAS: { id: VeneerArea; label: string }[] = [
  { id: 'wainscot', label: 'Bottom trim / wainscot band' },
  { id: 'accent', label: 'Accent wall or entry section' },
  { id: 'chimney', label: 'Chimney or columns/posts' },
];

export const VENEER_SQFT = { s: 40, m: 100, l: 200, custom: 100 } as const;

export const VENEER_PHOTO_NOTE = 'For stone veneer, photograph only the section you want covered, or describe the exact area in your notes.';

export const VENEER_SEPARATE_QUOTE_NOTE = 'For the best result and a cleaner budget, request stone veneer as its own separate quote.';

export const VENEER_WALL_PREP_NOTE = 'Stone cladding only—if your wall needs prep (siding removal, moisture barrier, concrete board/lath, or flashing), expect the final price to be higher than the range shown.';

export function veneerAreaLabel(area: string | undefined | null): string {
  return VENEER_AREAS.find((item) => item.id === area)?.label ?? VENEER_AREAS[0].label;
}

export function veneerAreaPhrase(area: string | undefined | null): string {
  if (area === 'accent') return 'accent wall or entry';
  if (area === 'chimney') return 'chimney or columns';
  return 'bottom trim wainscot band';
}

export function isVeneerCustom(band: string | undefined | null): boolean {
  return band === 'custom';
}
