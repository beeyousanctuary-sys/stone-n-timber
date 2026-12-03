/**
 * Outdoor timber sizes. Medium is the reference for flat-price items
 * (pergola, gazebo, bench). Screen and steps already have a unit rate.
 */

export type TimberItemId = 'pergola' | 'gazebo' | 'privacy_screen' | 'timber_steps' | 'timber_bench';
export type TimberSizeBand = 's' | 'm' | 'l' | 'custom';

export interface TimberSizeChoice {
  band: TimberSizeBand;
  widthFt?: number;
  lengthFt?: number;
  heightFt?: number;
  count?: number;
}

export interface TimberSizeOption {
  band: TimberSizeBand;
  label: string;
  detail: string;
  widthFt?: number;
  lengthFt?: number;
  heightFt?: number;
  count?: number;
}

export const TIMBER_ITEMS: TimberItemId[] = ['pergola', 'gazebo', 'privacy_screen', 'timber_steps', 'timber_bench'];

export const TIMBER_SIZE_OPTIONS: Record<TimberItemId, TimberSizeOption[]> = {
  pergola: [
    { band: 's', label: 'Small', detail: '10 × 10 ft', widthFt: 10, lengthFt: 10 },
    { band: 'm', label: 'Medium', detail: '12 × 12 ft', widthFt: 12, lengthFt: 12 },
    { band: 'l', label: 'Large', detail: '12 × 18 ft', widthFt: 12, lengthFt: 18 },
    { band: 'custom', label: 'Custom', detail: 'Enter width and length in feet', widthFt: 12, lengthFt: 12 },
  ],
  gazebo: [
    { band: 's', label: 'Small', detail: '10 × 10 ft', widthFt: 10, lengthFt: 10 },
    { band: 'm', label: 'Medium', detail: '12 × 12 ft', widthFt: 12, lengthFt: 12 },
    { band: 'l', label: 'Large', detail: '14 × 14 ft', widthFt: 14, lengthFt: 14 },
    { band: 'custom', label: 'Custom', detail: 'Enter width and length in feet', widthFt: 12, lengthFt: 12 },
  ],
  privacy_screen: [
    { band: 's', label: 'Small', detail: '8 ft long', lengthFt: 8 },
    { band: 'm', label: 'Medium', detail: '16 ft long', lengthFt: 16 },
    { band: 'l', label: 'Large', detail: '24 ft long', lengthFt: 24 },
    { band: 'custom', label: 'Custom', detail: 'Enter length, and height from 4 to 8 ft', lengthFt: 16, heightFt: 6 },
  ],
  timber_steps: [
    { band: 's', label: 'Small', detail: '3 steps', count: 3 },
    { band: 'm', label: 'Medium', detail: '5 steps', count: 5 },
    { band: 'l', label: 'Large', detail: '8 steps', count: 8 },
    { band: 'custom', label: 'Custom', detail: 'Enter the number of steps', count: 5 },
  ],
  timber_bench: [
    { band: 's', label: 'Small', detail: '4 ft long', lengthFt: 4 },
    { band: 'm', label: 'Medium', detail: '6 ft long', lengthFt: 6 },
    { band: 'l', label: 'Large', detail: '8 ft long', lengthFt: 8 },
    { band: 'custom', label: 'Custom', detail: 'Enter the length in feet', lengthFt: 6 },
  ],
};

export const TIMBER_LIMITS: Record<TimberItemId, { width?: [number, number]; length?: [number, number]; height?: [number, number]; count?: [number, number] }> = {
  pergola: { width: [6, 40], length: [6, 40] },
  gazebo: { width: [6, 40], length: [6, 40] },
  privacy_screen: { length: [4, 80], height: [4, 8] },
  timber_steps: { count: [1, 30] },
  timber_bench: { length: [3, 20] },
};

export const TIMBER_FINISH_NOTE = 'Wood style and finish details (such as live-edge) can be discussed with your builder at the site visit.';
export const SIZE_NOT_SPECIFIED = 'Size not specified';

export function isTimberItem(value: string): value is TimberItemId {
  return (TIMBER_ITEMS as string[]).includes(value);
}

export function defaultTimberSize(id: TimberItemId): TimberSizeChoice {
  const medium = TIMBER_SIZE_OPTIONS[id].find((option) => option.band === 'm') ?? TIMBER_SIZE_OPTIONS[id][1];
  return {
    band: 'm',
    widthFt: medium.widthFt,
    lengthFt: medium.lengthFt,
    heightFt: medium.heightFt,
    count: medium.count,
  };
}

export function timberSizeFromBand(id: TimberItemId, band: TimberSizeBand): TimberSizeChoice {
  const option = TIMBER_SIZE_OPTIONS[id].find((item) => item.band === band) ?? TIMBER_SIZE_OPTIONS[id][1];
  return {
    band: option.band,
    widthFt: option.widthFt,
    lengthFt: option.lengthFt,
    heightFt: option.heightFt,
    count: option.count,
  };
}

/** Drop a live-edge style word. The species, when one was stored, stays. */
export function displayOutdoorTimber(value: string | undefined | null): string {
  return String(value ?? '').replace(/live-edge\s+/gi, '').replace(/\s+/g, ' ').trim();
}

export function parseTimberMeasure(raw: string, min: number, max: number, label: string): { value: number | null; error: string | null } {
  const trimmed = raw.trim();
  if (!trimmed) return { value: null, error: `Enter a ${label}.` };
  if (trimmed.startsWith('-') || Number(trimmed) < 0) return { value: null, error: `${label} must be greater than zero.` };
  if (!/^\d+$/.test(trimmed)) return { value: null, error: `${label} must be a whole number greater than zero.` };
  const parsed = Number(trimmed);
  if (!Number.isInteger(parsed) || parsed <= 0) return { value: null, error: `${label} must be greater than zero.` };
  if (parsed < min || parsed > max) return { value: null, error: `${label} must be between ${min} and ${max}.` };
  return { value: parsed, error: null };
}

export function timberSizeSummary(id: TimberItemId, size: TimberSizeChoice | undefined | null): string {
  if (!size) return SIZE_NOT_SPECIFIED;
  if (id === 'pergola' || id === 'gazebo') {
    if (!size.widthFt || !size.lengthFt) return SIZE_NOT_SPECIFIED;
    return `${size.widthFt} by ${size.lengthFt} ft`;
  }
  if (id === 'privacy_screen') {
    if (!size.lengthFt) return SIZE_NOT_SPECIFIED;
    return size.heightFt ? `${size.lengthFt} ft long, ${size.heightFt} ft tall` : `${size.lengthFt} ft long`;
  }
  if (id === 'timber_steps') {
    if (!size.count) return SIZE_NOT_SPECIFIED;
    return `${size.count} steps`;
  }
  if (!size.lengthFt) return SIZE_NOT_SPECIFIED;
  return `${size.lengthFt} ft long`;
}

/** Words for the design prompt, for example "approximately 12 by 12 feet". */
export function timberSizePrompt(id: TimberItemId, size: TimberSizeChoice | undefined | null): string {
  if (!size) return '';
  if (id === 'pergola' || id === 'gazebo') {
    if (!size.widthFt || !size.lengthFt) return '';
    return `approximately ${size.widthFt} by ${size.lengthFt} feet`;
  }
  if (id === 'privacy_screen') {
    if (!size.lengthFt) return '';
    return size.heightFt
      ? `approximately ${size.lengthFt} feet long and ${size.heightFt} feet tall`
      : `approximately ${size.lengthFt} feet long`;
  }
  if (id === 'timber_steps') {
    if (!size.count) return '';
    return `approximately ${size.count} steps`;
  }
  if (!size.lengthFt) return '';
  return `approximately ${size.lengthFt} feet long`;
}

const PROMPT_NOUN: Record<TimberItemId, string> = {
  pergola: 'cedar pergola',
  gazebo: 'cedar gazebo',
  privacy_screen: 'cedar privacy screen',
  timber_steps: 'cedar steps',
  timber_bench: 'cedar bench',
};

export function timberPromptClause(id: TimberItemId, size: TimberSizeChoice | undefined | null): string {
  const phrase = timberSizePrompt(id, size);
  return phrase ? `${PROMPT_NOUN[id]}, ${phrase}` : PROMPT_NOUN[id];
}
