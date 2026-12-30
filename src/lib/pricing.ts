import { computeCommission, dollarsToCents, centsToDollars, STONE_TIMBER_FEE } from './commissionMath.ts';
import { STONE_COLOURS } from '../../supabase/functions/gemini-transform/stoneColour.ts';
import {
  FIXED_ALLOWANCES,
  INDOOR_HEARTH_RATES,
  MANTEL_STYLE_RATES,
  INSTALLED_RATES,
  SCREEN_RATE_PER_LF,
  STONE_RATE_NUMBERS,
  TIMBER_FLAT,
  TIMBER_STEP_RATE,
} from './pricingConfig.ts';
import {
  displayOutdoorTimber,
  timberSizePrompt,
  type TimberItemId,
  type TimberSizeChoice,
} from './timberSizes.ts';
import { VENEER_WALL_PREP_NOTE } from './houseVeneer.ts';

function catalogueColour(id: string): string {
  const found = STONE_COLOURS[id];
  if (!found) throw new Error(`missing stone colour: ${id}`);
  return found.prompt;
}

// ============================================================ //
// CRAFT, JOBS, AND STONE                                      //
// ============================================================ //

/** Timber-only stays in the type so older leads still load. The form does not offer it. */
export type CraftMode = 'stone' | 'harmony' | 'timber';
export type DesignMode = 'auto' | 'custom';
export type CraftBalance = 'pure_stone' | 'pure_timber' | 'harmony';
export type Craft = 'stone' | 'timber';

export type StoneJob =
  | 'patio'
  | 'pathway'
  | 'retaining_wall'
  | 'stone_steps'
  | 'firepit'
  | 'garden_beds'
  | 'outdoor_kitchen'
  | 'fireplace'
  | 'indoor_fireplace'
  | 'indoor_hearth'
  | 'house_veneer';

export type TimberAccent =
  | 'pergola'
  | 'gazebo'
  | 'privacy_screen'
  | 'timber_steps'
  | 'timber_bench'
  | 'timber_mantel'
  | 'timber_shelves'
  | 'timber_nooks';

export type ProjectSetting = 'outdoor' | 'indoor';
export type IndoorCoverage = 'surround' | 'half' | 'full' | 'custom';
export type CeilingHeight = '8' | '9' | '10' | 'vaulted';
export type IndoorStoneStyle = 'stacked' | 'fieldstone' | 'ashlar' | 'fullbed';
export type HearthKind = 'none' | 'flush' | 'raised';
export type MantelStyle = 'live_edge' | 'rustic' | 'squared';
export type FireboxKind = 'wood' | 'gas' | 'electric' | 'unsure';

export type JobType = StoneJob | TimberAccent;

export type StoneProjectType = StoneJob;
export type TimberProjectType = 'pergola' | 'gazebo' | 'deck' | 'portico';
export type ProjectType = StoneJob | TimberProjectType | 'privacy_screen' | 'timber_steps' | 'timber_bench';

export type StoneUse = 'flagstone' | 'wall' | 'veneer' | 'tread' | 'indoor_veneer' | 'hearth';

export type StoneType =
  | 'BC Basalt Flagstone'
  | 'Rundle Flagstone'
  | 'San Juan Slate Flagstone'
  | 'Mica Sandstone Flagstone'
  | 'Haddington Island Flagstone'
  | 'BC Basalt Wall Rock'
  | 'Coastal Granite'
  | 'BC Fieldstone & River Rock'
  | 'Haddington Island Ashlar'
  | 'Basalt Thin Veneer'
  | 'Slate Ledger Veneer'
  | 'Granite Thin Veneer'
  | 'Cultured Stone Veneer'
  | 'Match the flagstone'
  | 'Concrete'
  | 'BC Fieldstone Veneer'
  | 'Rundle Thin Veneer'
  | 'Granite Hearth Slab';

export type PavingType = StoneType;

export type KitchenLayout =
  | '6 ft straight stone island with grill opening'
  | '8 ft straight stone island with grill opening'
  | 'L-shaped stone kitchen with bar seating';
export type CountertopType = 'Flamed Black Granite' | 'Poured Concrete Counter';
export type MantelType =
  | 'Rough-Sawn Douglas Fir (6x8)'
  | 'Live-Edge Western Red Cedar'
  | 'Modern Boxed White Oak'
  | 'Full Stone / No Mantel';
export type HearthType = 'Flamed Black Basalt Slab' | 'Raised Slate Ledger' | 'None / Flush Floor';
export type TimberType = 'Western Red Cedar' | 'Rough-Sawn Douglas Fir' | 'Live-Edge Western Red Cedar' | 'Modern Boxed White Oak';
export type ColorProfile =
  | 'Coastal Charcoal / Basalt'
  | 'Warm Island Amber & Earth'
  | 'Glacier White & Mist'
  | 'Natural Pacific Driftwood';
export type StoneProfilePreference = StoneType | 'Open to Trades Recommendation';
export type TimberTone = 'Natural Cedar' | 'Deep Espresso Fir' | 'Weathered Driftwood Grey' | 'Clear Coat Douglas Fir';

export type BudgetTier = 'tier1' | 'tier2' | 'tier3' | 'tier4' | 'custom';

export interface BudgetTierInfo {
  id: BudgetTier;
  label: string;
  range: string;
  blurb: string;
}

export const OFFERED_CRAFT_MODES: { id: Exclude<CraftMode, 'timber'>; label: string; blurb: string }[] = [
  { id: 'stone', label: 'Stone only', blurb: 'Patios, walls, steps, and other stone work' },
  { id: 'harmony', label: 'Stone + wood accents', blurb: 'A stone project plus timber accents' },
];

export interface StoneJobInfo {
  id: StoneJob;
  label: string;
  sizeLabel: string;
  sizeHint: string;
  defaultSqft: number;
  place?: ProjectSetting;
}

export const STONE_JOBS: StoneJobInfo[] = [
  { id: 'patio', label: 'Patio', sizeLabel: 'Patio area', sizeHint: 'The stone patio only. A modest Victoria patio is about 200–300 sq ft. The rest of the yard stays as it is.', defaultSqft: 250 },
  { id: 'pathway', label: 'Pathway', sizeLabel: 'Path area', sizeHint: 'A separate walk, about 3–4 ft wide, with lawn on both sides. Not the whole yard.', defaultSqft: 80 },
  { id: 'retaining_wall', label: 'Retaining wall', sizeLabel: 'Wall face', sizeHint: 'Visible face. A 20 ft wall about 4 ft tall is 80 sq ft. Walls over 4 ft need an engineer, which is not in this estimate.', defaultSqft: 80 },
  { id: 'stone_steps', label: 'Stone steps', sizeLabel: 'Tread area', sizeHint: 'Treads and risers. A short run of about five steps is 40 sq ft.', defaultSqft: 40 },
  { id: 'firepit', label: 'Fire pit', sizeLabel: 'Surround pad', sizeHint: 'Only priced when there is no patio. With a patio, the pit sits on that patio and this size is not added again.', defaultSqft: 80 },
  { id: 'garden_beds', label: 'Garden beds', sizeLabel: 'Bed wall face', sizeHint: 'Stone face of the beds, not the planting soil.', defaultSqft: 48 },
  { id: 'outdoor_kitchen', label: 'Outdoor kitchen', sizeLabel: 'Stone veneer', sizeHint: 'Stone on the island. Stone/timber build only — grill, fridge and appliance inserts not included.', defaultSqft: 74 },
  { id: 'fireplace', label: 'Outdoor fireplace', sizeLabel: 'Stone face', sizeHint: 'An outdoor fireplace in the yard. The firebox is included. 60 sq ft is one fireplace, not a whole wall.', defaultSqft: 60 },
  { id: 'indoor_fireplace', label: 'Fireplace reface', sizeLabel: 'Stone surround', sizeHint: 'The stone on the existing fireplace only. Small is the insert surround. Large is a floor-to-ceiling wall.', defaultSqft: 65, place: 'indoor' },
  { id: 'indoor_hearth', label: 'Hearth', sizeLabel: 'Hearth slab', sizeHint: 'A stone slab at the floor. It does not include the firebox.', defaultSqft: 18, place: 'indoor' },
  { id: 'house_veneer', label: 'House stone veneer', sizeLabel: 'Veneer area', sizeHint: 'Thin stone on one part of the house: a base band, an entry, or a chimney. Not the whole wall.', defaultSqft: 100 },
];

export interface TimberAccentInfo {
  id: TimberAccent;
  label: string;
  blurb: string;
}

export const TIMBER_ACCENTS: TimberAccentInfo[] = [
  { id: 'pergola', label: 'Pergola', blurb: 'An open cedar frame with a slatted roof you can see the sky through' },
  { id: 'gazebo', label: 'Gazebo', blurb: 'A modest cedar pavilion with a solid roof, not an open pergola' },
  { id: 'privacy_screen', label: 'Cedar privacy screen', blurb: 'A screen along one edge, not a new fence around the yard' },
  { id: 'timber_steps', label: 'Timber steps', blurb: 'A short cedar stair run' },
  { id: 'timber_bench', label: 'Timber bench', blurb: 'A built-in cedar bench at the stone' },
];

export const INDOOR_TIMBER_ACCENTS: TimberAccentInfo[] = [
  { id: 'timber_mantel', label: 'Timber mantel', blurb: 'A live-edge slab, rustic beam, or clean squared beam' },
  { id: 'timber_shelves', label: 'Floating shelves', blurb: 'A pair of timber shelves beside the fireplace' },
  { id: 'timber_nooks', label: 'Built-in nooks', blurb: 'Wood niches in the stone' },
];

export const INDOOR_COVERAGE: { id: IndoorCoverage; band: SizeBand; label: string; detail: string; sqft: number }[] = [
  { id: 'surround', band: 's', label: 'Surround only', detail: 'Around the firebox opening, about 25–45 sq ft', sqft: 35 },
  { id: 'half', band: 'm', label: 'Half wall', detail: 'Surround up to mantel height, about 50–80 sq ft', sqft: 65 },
  { id: 'full', band: 'l', label: 'Floor to ceiling', detail: 'The full chimney breast, about 80–150 sq ft', sqft: 115 },
  { id: 'custom', band: 'custom', label: 'Custom', detail: 'Enter the stone face in square feet', sqft: 65 },
];

export const CEILING_HEIGHTS: { id: CeilingHeight; label: string; sqft: number }[] = [
  { id: '8', label: '8 ft', sqft: 90 },
  { id: '9', label: '9 ft', sqft: 115 },
  { id: '10', label: '10+ ft', sqft: 135 },
  { id: 'vaulted', label: 'Vaulted', sqft: 150 },
];

export const INDOOR_STONE_STYLES: { id: IndoorStoneStyle; label: string; detail: string; image: string }[] = [
  { id: 'stacked', label: 'Thin veneer', detail: 'Thin stone facing over the existing wall', image: '/stones/basalt-veneer.jpg' },
  { id: 'fieldstone', label: 'Irregular stones', detail: 'Uneven pieces, a rustic face', image: '/stones/basalt-flagstone.jpg' },
  { id: 'ashlar', label: 'Cut blocks', detail: 'Even rectangular pieces', image: '/stones/haddington-ashlar.jpg' },
  { id: 'fullbed', label: 'Full-bed stone', detail: 'Solid stone, built from the ground up', image: '/stones/basalt-wall.jpg' },
];

export const HEARTH_KINDS: { id: HearthKind; label: string; detail: string }[] = [
  { id: 'none', label: 'No hearth', detail: 'Leave the floor as it is' },
  { id: 'flush', label: 'Flush hearth', detail: 'A stone slab level with the floor' },
  { id: 'raised', label: 'Raised hearth', detail: 'A low stone step in front of the fire' },
];

export const MANTEL_STYLES: { id: MantelStyle; label: string; timber: TimberType }[] = [
  { id: 'live_edge', label: 'Live-edge slab', timber: 'Live-Edge Western Red Cedar' },
  { id: 'rustic', label: 'Rustic beam', timber: 'Rough-Sawn Douglas Fir' },
  { id: 'squared', label: 'Clean squared beam', timber: 'Modern Boxed White Oak' },
];

export const FIREBOX_KINDS: { id: FireboxKind; label: string }[] = [
  { id: 'wood', label: 'Wood-burning' },
  { id: 'gas', label: 'Gas insert' },
  { id: 'electric', label: 'Electric' },
  { id: 'unsure', label: 'Not sure' },
];

export function ceilingSqft(height: CeilingHeight): number {
  return CEILING_HEIGHTS.find((item) => item.id === height)?.sqft ?? 115;
}

export function projectsForSetting(projects: ProjectScope[], setting: ProjectSetting): ProjectScope[] {
  const allowed = new Set(STONE_JOBS.filter((job) => (job.place ?? 'outdoor') === setting).map((job) => job.id));
  return projects.filter((project) => allowed.has(project.job));
}

export function accentsForSetting(accents: TimberAccent[], setting: ProjectSetting): TimberAccent[] {
  const allowed = new Set((setting === 'indoor' ? INDOOR_TIMBER_ACCENTS : TIMBER_ACCENTS).map((accent) => accent.id));
  return accents.filter((accent) => allowed.has(accent));
}

export function stonesForIndoorStyle(style: IndoorStoneStyle): StoneType[] {
  if (style === 'stacked') return ['Basalt Thin Veneer', 'Slate Ledger Veneer'];
  if (style === 'fieldstone') return ['BC Fieldstone Veneer', 'Rundle Thin Veneer'];
  if (style === 'ashlar') return ['Haddington Island Ashlar'];
  return ['BC Basalt Wall Rock', 'BC Fieldstone & River Rock'];
}

const STONE_JOB_SET = new Set<string>(STONE_JOBS.map((job) => job.id));
const ACCENT_SET = new Set<string>([...TIMBER_ACCENTS, ...INDOOR_TIMBER_ACCENTS].map((accent) => accent.id));

export function isStoneJob(value: string): value is StoneJob {
  return STONE_JOB_SET.has(value);
}

export function isTimberAccent(value: string): value is TimberAccent {
  return ACCENT_SET.has(value);
}

export function defaultSqftFor(job: StoneJob): number {
  return STONE_JOBS.find((item) => item.id === job)?.defaultSqft ?? 250;
}

export type SizeBand = 's' | 'm' | 'l' | 'custom';

export interface SizeOption {
  band: SizeBand;
  label: string;
  detail: string;
  sqft: number;
  stepCount?: number;
  lengthFt?: number;
  heightFt?: number;
  linearFt?: number;
}

/** Face area for a garden bed is linear feet times a typical 18 inch height. */
const BED_FACE_PER_LF = 1.5;
/** Tread plus riser for one 4-foot-wide step. */
const SQFT_PER_STEP = 8;
export const KITCHEN_INSERTS_NOTE = 'Stone/timber build only — grill, fridge and appliance inserts not included.';
/**
 * Stone on a freestanding outdoor kitchen island, 3.5 ft high and 2.5 ft deep, all four sides.
 * Straight: 2 × 3.5 × (length + 2.5). L-shaped (12 ft or more, with a 6 ft return): 2 × 3.5 × (length + 6).
 */
export function sqftForKitchen(lengthFt: number): number {
  const length = Math.max(1, Math.round(lengthFt));
  return length >= 12 ? 7 * (length + 6) : Math.round(7 * (length + 2.5));
}

/**
 * Island frame, base, and counter allowance by island length, set so the cultured-stone totals are
 * 6 ft $7,700–13,900, 8 ft $8,700–14,900, and 12 ft L $11,200–17,400 including the return.
 * Straight islands run in a straight line from 6 ft to 8 ft (and on to 11 ft).
 */
function kitchenFrameAllowance(lengthFt: number): [number, number] {
  if (lengthFt >= 12) return [5300, 7650];
  const straight = Math.max(4, lengthFt);
  return [5850 + 300 * (straight - 6), 10950 + 150 * (straight - 6)];
}

/** Island length from the size picked, or worked out from its square footage for older leads that did not store it. */
function kitchenLengthOf(scope: ProjectScope): number {
  if (scope.lengthFt) return Math.round(scope.lengthFt);
  if (scope.sqft) {
    for (let length = 4; length <= 30; length++) {
      if (sqftForKitchen(length) === Math.round(scope.sqft) || Math.round(length * 5.5) === Math.round(scope.sqft)) return length;
    }
  }
  return scope.band === 's' ? 6 : scope.band === 'l' ? 12 : 8;
}

/** Kitchens saved before the four-side square footage keep the earlier frame allowance, so their price does not change. */
function kitchenIsOlderSqft(scope: ProjectScope): boolean {
  const length = kitchenLengthOf(scope);
  return Boolean(scope.sqft) && Math.round(scope.sqft) !== sqftForKitchen(length) && Math.round(scope.sqft) === Math.round(length * 5.5);
}

export const SIZE_OPTIONS: Record<StoneJob, SizeOption[]> = {
  patio: [
    { band: 's', label: 'Small', detail: 'Bistro set, about 10 × 12 ft', sqft: 120 },
    { band: 'm', label: 'Medium', detail: 'Dining table for 6, about 15 × 17 ft', sqft: 250 },
    { band: 'l', label: 'Large', detail: 'Dining plus lounge, about 18 × 25 ft', sqft: 450 },
    { band: 'custom', label: 'Custom', detail: 'Enter the patio area in square feet', sqft: 250 },
  ],
  pathway: [
    { band: 's', label: 'Small', detail: 'A short walk, about 4 × 10 ft', sqft: 40 },
    { band: 'm', label: 'Medium', detail: 'To the side gate, about 4 × 20 ft', sqft: 80 },
    { band: 'l', label: 'Large', detail: 'A long walk, about 4 × 40 ft', sqft: 160 },
    { band: 'custom', label: 'Custom', detail: 'Enter the path area in square feet', sqft: 80 },
  ],
  firepit: [
    { band: 's', label: 'Small', detail: 'The pit and a tight ring', sqft: 40 },
    { band: 'm', label: 'Medium', detail: 'Chairs close around the pit', sqft: 80 },
    { band: 'l', label: 'Large', detail: 'Room to sit around the pit', sqft: 140 },
    { band: 'custom', label: 'Custom', detail: 'Enter the surround pad in square feet. Skipped when a patio is selected.', sqft: 80 },
  ],
  stone_steps: [
    { band: 's', label: 'Small', detail: '3 steps', sqft: 3 * SQFT_PER_STEP, stepCount: 3 },
    { band: 'm', label: 'Medium', detail: '5 steps', sqft: 5 * SQFT_PER_STEP, stepCount: 5 },
    { band: 'l', label: 'Large', detail: '8 steps', sqft: 8 * SQFT_PER_STEP, stepCount: 8 },
    { band: 'custom', label: 'Custom', detail: 'Enter the number of steps', sqft: 5 * SQFT_PER_STEP, stepCount: 5 },
  ],
  retaining_wall: [
    { band: 's', label: 'Small', detail: '12 ft long × 2 ft tall', sqft: 24, lengthFt: 12, heightFt: 2 },
    { band: 'm', label: 'Medium', detail: '20 ft long × 3 ft tall', sqft: 60, lengthFt: 20, heightFt: 3 },
    { band: 'l', label: 'Large', detail: '30 ft long × 4 ft tall', sqft: 120, lengthFt: 30, heightFt: 4 },
    { band: 'custom', label: 'Custom', detail: 'Enter length and height in feet', sqft: 60, lengthFt: 20, heightFt: 3 },
  ],
  garden_beds: [
    { band: 's', label: 'Small', detail: '12 linear ft of bed wall', sqft: 12 * BED_FACE_PER_LF, linearFt: 12 },
    { band: 'm', label: 'Medium', detail: '24 linear ft of bed wall', sqft: 24 * BED_FACE_PER_LF, linearFt: 24 },
    { band: 'l', label: 'Large', detail: '40 linear ft of bed wall', sqft: 40 * BED_FACE_PER_LF, linearFt: 40 },
    { band: 'custom', label: 'Custom', detail: 'Enter the bed wall in linear feet', sqft: 24 * BED_FACE_PER_LF, linearFt: 24 },
  ],
  outdoor_kitchen: [
    { band: 's', label: 'Small', detail: '6 ft island', sqft: sqftForKitchen(6), lengthFt: 6 },
    { band: 'm', label: 'Medium', detail: '8 ft island', sqft: sqftForKitchen(8), lengthFt: 8 },
    { band: 'l', label: 'Large', detail: '12 ft island with a return', sqft: sqftForKitchen(12), lengthFt: 12 },
    { band: 'custom', label: 'Custom', detail: 'Enter the island length in feet', sqft: sqftForKitchen(8), lengthFt: 8 },
  ],
  fireplace: [
    { band: 's', label: 'Small', detail: 'A compact surround', sqft: 35 },
    { band: 'm', label: 'Medium', detail: 'A full fireplace', sqft: 60 },
    { band: 'l', label: 'Large', detail: 'A tall feature', sqft: 100 },
    { band: 'custom', label: 'Custom', detail: 'Enter the stone face in square feet', sqft: 60 },
  ],
  indoor_fireplace: [
    { band: 's', label: 'Surround only', detail: 'Around the firebox opening, about 25–45 sq ft', sqft: 35 },
    { band: 'm', label: 'Half wall', detail: 'Surround up to mantel height, about 50–80 sq ft', sqft: 65 },
    { band: 'l', label: 'Floor to ceiling', detail: 'Full chimney breast, about 80–150 sq ft', sqft: 115 },
    { band: 'custom', label: 'Custom', detail: 'Enter the stone face in square feet', sqft: 65 },
  ],
  indoor_hearth: [
    { band: 's', label: 'Small', detail: 'A compact slab in front of the insert', sqft: 12 },
    { band: 'm', label: 'Medium', detail: 'A full hearth slab', sqft: 18 },
    { band: 'l', label: 'Large', detail: 'A wide slab past the surround', sqft: 28 },
    { band: 'custom', label: 'Custom', detail: 'A hearth slab sized to the fireplace', sqft: 18 },
  ],
  house_veneer: [
    { band: 's', label: 'Small', detail: 'About 40 sq ft of veneer', sqft: 40 },
    { band: 'm', label: 'Medium', detail: 'About 100 sq ft of veneer', sqft: 100 },
    { band: 'l', label: 'Large', detail: 'About 200 sq ft of veneer', sqft: 200 },
    { band: 'custom', label: 'Custom', detail: 'Custom — discuss with our team', sqft: 100 },
  ],
};

export interface ProjectScope {
  job: StoneJob;
  band: SizeBand;
  stone: StoneType;
  sqft: number;
  /** Set when the homeowner picked a stone themselves. */
  stoneLocked?: boolean;
  stepCount?: number;
  lengthFt?: number;
  heightFt?: number;
  linearFt?: number;
  /** Which part of the house gets thin veneer. */
  veneerArea?: 'wainscot' | 'accent' | 'chimney';
}

export function defaultStoneFor(job: StoneJob): StoneType {
  return stonesForJob(job)[0].id;
}

export function scopeFromBand(job: StoneJob, band: SizeBand, stone?: StoneType): ProjectScope {
  const option = SIZE_OPTIONS[job].find((item) => item.band === band) ?? SIZE_OPTIONS[job][1];
  return {
    job,
    band,
    stone: stone && stonesForJob(job).some((item) => item.id === stone) ? stone : defaultStoneFor(job),
    sqft: option.sqft,
    stepCount: option.stepCount,
    lengthFt: option.lengthFt,
    heightFt: option.heightFt,
    linearFt: option.linearFt,
    veneerArea: job === 'house_veneer' ? 'wainscot' : undefined,
  };
}

export function sqftForSteps(count: number): number {
  return Math.max(1, Math.round(count)) * SQFT_PER_STEP;
}

/** Steps in a stone-steps scope: the number entered, or worked out from the tread-and-riser square footage. */
export function stepCountOf(scope: { stepCount?: number; sqft: number }): number {
  return Math.max(1, Math.round(scope.stepCount || scope.sqft / SQFT_PER_STEP));
}

export function sqftForWall(lengthFt: number, heightFt: number): number {
  return Math.max(1, Math.round(lengthFt * heightFt));
}

export function sqftForBeds(linearFt: number): number {
  return Math.max(1, Math.round(linearFt * BED_FACE_PER_LF));
}


/** Large simple pads spread delivery and setup. See docs/pricing.md. */
export function pavingVolumeFactor(sqft: number): number {
  if (sqft >= 1000) return 0.88;
  if (sqft >= 500) return 0.92;
  return 1;
}

export type PaletteId = 'dark' | 'warm' | 'cool' | 'coastal' | 'heritage';
export type ComfortBudget = 'to10' | 'to15' | 'to30' | 'to50' | 'over50';

export interface PaletteInfo {
  id: PaletteId;
  label: string;
  blurb: string;
  swatch: string;
}

/** Display names only. Ids still drive stoneForPalette and the render colour text. */
export const PALETTES: PaletteInfo[] = [
  { id: 'dark', label: 'Dark charcoal', blurb: 'Nearly black', swatch: '/stones/tones/dark-charcoal.jpg' },
  { id: 'warm', label: 'Warm buff', blurb: 'Warm tan', swatch: '/stones/tones/warm-buff.jpg' },
  { id: 'cool', label: 'Ash grey', blurb: 'Medium grey', swatch: '/stones/tones/ash-grey.jpg' },
  { id: 'heritage', label: 'Light grey', blurb: 'Pale grey', swatch: '/stones/tones/light-grey.jpg' },
  { id: 'coastal', label: 'Mixed', blurb: 'A blend of these tones', swatch: '/stones/river-rock.jpg' },
];

export const COMFORT_BUDGETS: { id: ComfortBudget; label: string; high: number }[] = [
  { id: 'to10', label: 'Under $10k', high: 10000 },
  { id: 'to15', label: 'Under $15k', high: 15000 },
  { id: 'to30', label: '$15k – $30k', high: 30000 },
  { id: 'to50', label: '$30k – $50k', high: 50000 },
  { id: 'over50', label: '$50k+', high: 120000 },
];

const PREMIUM_STONES = new Set<StoneType>([
  'Haddington Island Flagstone',
  'Haddington Island Ashlar',
  'Coastal Granite',
  'Granite Thin Veneer',
]);

/** Cheapest first. Premium stones are used when the comfortable budget reaches $30k. */
const PALETTE_STONES: Record<PaletteId, Record<StoneUse, StoneType[]>> = {
  dark: {
    flagstone: ['BC Basalt Flagstone'],
    wall: ['BC Basalt Wall Rock', 'Coastal Granite'],
    veneer: ['Basalt Thin Veneer', 'Granite Thin Veneer'],
    tread: ['Match the flagstone'],
    indoor_veneer: ['Basalt Thin Veneer', 'Slate Ledger Veneer'],
    hearth: ['Granite Hearth Slab'],
  },
  warm: {
    flagstone: ['Mica Sandstone Flagstone', 'Rundle Flagstone', 'Haddington Island Flagstone'],
    wall: ['BC Fieldstone & River Rock', 'Haddington Island Ashlar'],
    veneer: ['Cultured Stone Veneer'],
    tread: ['Match the flagstone'],
    indoor_veneer: ['Rundle Thin Veneer', 'BC Fieldstone Veneer'],
    hearth: ['Granite Hearth Slab'],
  },
  cool: {
    flagstone: ['San Juan Slate Flagstone'],
    wall: ['BC Basalt Wall Rock', 'Coastal Granite'],
    veneer: ['Slate Ledger Veneer', 'Granite Thin Veneer'],
    tread: ['Match the flagstone'],
    indoor_veneer: ['Slate Ledger Veneer', 'Basalt Thin Veneer'],
    hearth: ['Granite Hearth Slab'],
  },
  coastal: {
    flagstone: ['Mica Sandstone Flagstone', 'Rundle Flagstone', 'BC Basalt Flagstone'],
    wall: ['BC Fieldstone & River Rock', 'BC Basalt Wall Rock'],
    veneer: ['Cultured Stone Veneer', 'Slate Ledger Veneer'],
    tread: ['Match the flagstone'],
    indoor_veneer: ['BC Fieldstone Veneer', 'Rundle Thin Veneer', 'Slate Ledger Veneer'],
    hearth: ['Granite Hearth Slab'],
  },
  heritage: {
    flagstone: ['San Juan Slate Flagstone', 'Haddington Island Flagstone'],
    wall: ['BC Basalt Wall Rock', 'Haddington Island Ashlar'],
    veneer: ['Slate Ledger Veneer', 'Granite Thin Veneer'],
    tread: ['Match the flagstone'],
    indoor_veneer: ['Slate Ledger Veneer', 'Basalt Thin Veneer'],
    hearth: ['Granite Hearth Slab'],
  },
};

export function comfortBudgetsFor(setting: ProjectSetting): { id: ComfortBudget; label: string; high: number }[] {
  return setting === 'indoor' ? COMFORT_BUDGETS : COMFORT_BUDGETS.filter((item) => item.id !== 'to10');
}

export function allowsPremiumStone(budget: ComfortBudget): boolean {
  return budget === 'to50' || budget === 'over50';
}

export function stoneForPalette(job: StoneJob, palette: PaletteId, budget: ComfortBudget): StoneType {
  const use = JOB_STONE_USE[job];
  const ranked = PALETTE_STONES[palette][use].filter((id) => stonesForJob(job).some((stone) => stone.id === id));
  if (allowsPremiumStone(budget)) {
    const premium = [...ranked].reverse().find((id) => PREMIUM_STONES.has(id));
    if (premium) return premium;
  }
  return ranked.find((id) => !PREMIUM_STONES.has(id)) ?? ranked[0] ?? defaultStoneFor(job);
}

export function comfortBudgetLabel(id: ComfortBudget): string {
  return COMFORT_BUDGETS.find((item) => item.id === id)?.label ?? id;
}

export function paletteLabel(id: PaletteId): string {
  return PALETTES.find((item) => item.id === id)?.label ?? id;
}

export function colorProfileForPalette(palette: PaletteId): ColorProfile {
  if (palette === 'warm' || palette === 'coastal') return 'Warm Island Amber & Earth';
  if (palette === 'cool') return 'Glacier White & Mist';
  if (palette === 'heritage') return 'Natural Pacific Driftwood';
  return 'Coastal Charcoal / Basalt';
}

export interface StoneRate {
  id: StoneType;
  use: StoneUse;
  thumbnail: string;
  note: string;
  /** Words the design prompt uses so the picture matches the stone. */
  colour: string;
  low: number;
  high: number;
}

// Rates are CAD per sq ft, Greater Victoria and Metro Vancouver, 2026.
// Sources and the reasoning for each band are in docs/pricing.md.
// Swatches in public/stones/ are original reference textures, one per stone.
export const STONE_RATES: StoneRate[] = STONE_RATE_NUMBERS.map((stone) => ({
  id: stone.id as StoneType,
  use: stone.use,
  thumbnail: stone.thumbnail,
  note: stone.note,
  colour: catalogueColour(stone.id),
  low: stone.low,
  high: stone.high,
}));

const JOB_STONE_USE: Record<StoneJob, StoneUse> = {
  patio: 'flagstone',
  pathway: 'flagstone',
  firepit: 'flagstone',
  retaining_wall: 'wall',
  garden_beds: 'wall',
  fireplace: 'veneer',
  outdoor_kitchen: 'veneer',
  house_veneer: 'veneer',
  stone_steps: 'tread',
  indoor_fireplace: 'indoor_veneer',
  indoor_hearth: 'hearth',
};

const INDOOR_SURROUND: StoneType[] = ['Basalt Thin Veneer', 'Slate Ledger Veneer', 'BC Fieldstone Veneer', 'Rundle Thin Veneer'];
const INDOOR_HEARTH_STONES: StoneType[] = ['Granite Hearth Slab'];

export function stonesForJob(job: StoneJob): StoneRate[] {
  const allow = job === 'indoor_fireplace' ? INDOOR_SURROUND : job === 'indoor_hearth' ? INDOOR_HEARTH_STONES : null;
  if (allow) {
    return allow.flatMap((id) => {
      const stone = STONE_RATES.find((item) => item.id === id);
      return stone ? [stone] : [];
    });
  }
  const use = JOB_STONE_USE[job];
  return STONE_RATES.filter((stone) => stone.use === use);
}

/** Saved leads from before the step options were simplified. */
const LEGACY_STONE_NAMES: Record<string, StoneType> = {
  'Basalt Slab Treads': 'Match the flagstone',
  'Granite Slab Treads': 'Match the flagstone',
};

export function stoneRate(id: StoneType): StoneRate {
  const key = (LEGACY_STONE_NAMES[id as string] ?? id) as StoneType;
  return STONE_RATES.find((stone) => stone.id === key) ?? STONE_RATES[0];
}

export const STONE_OPTIONS: { label: StoneType; thumbnail: string }[] = STONE_RATES.map((stone) => ({
  label: stone.id,
  thumbnail: stone.thumbnail,
}));

export const PAVING_OPTIONS = STONE_OPTIONS;

export const JOB_TYPES: { id: JobType; label: string; icon: string; craft: 'stone' | 'timber' }[] = [
  ...STONE_JOBS.map((job) => ({ id: job.id as JobType, label: job.label, icon: job.id, craft: 'stone' as const })),
  ...TIMBER_ACCENTS.map((accent) => ({ id: accent.id as JobType, label: accent.label, icon: accent.id, craft: 'timber' as const })),
  ...INDOOR_TIMBER_ACCENTS.map((accent) => ({ id: accent.id as JobType, label: accent.label, icon: accent.id, craft: 'timber' as const })),
];

export const STONE_PROJECT_TYPES = STONE_JOBS.map((job) => ({ id: job.id, label: job.label, icon: job.id }));

export const TIMBER_PROJECT_TYPES: { id: TimberProjectType; label: string; icon: string }[] = [
  { id: 'pergola', label: 'Cedar / Fir Pergola', icon: 'pergola' },
  { id: 'gazebo', label: 'Cedar Gazebo', icon: 'gazebo' },
  { id: 'deck', label: 'Deck', icon: 'deck' },
  { id: 'portico', label: 'Timber Portico', icon: 'portico' },
];

/** The kitchen layout follows the island length picked in the size step, so the two never disagree. */
export function kitchenLayoutForLength(lengthFt: number | undefined): KitchenLayout {
  const length = lengthFt ?? 8;
  if (length >= 12) return 'L-shaped stone kitchen with bar seating';
  if (length <= 6) return '6 ft straight stone island with grill opening';
  return '8 ft straight stone island with grill opening';
}

/** "Kitchen details" label: the standard sizes keep their wording; a custom straight length shows its real length. */
export function kitchenLayoutLabel(lengthFt: number | undefined): string {
  const length = Math.round(lengthFt ?? 8);
  if (length >= 12) return 'L-shaped stone kitchen with bar seating';
  if (length === 6) return '6 ft straight stone island with grill opening';
  if (length === 8) return '8 ft straight stone island with grill opening';
  return `${Math.max(1, length)} ft straight stone island`;
}

export const DEFAULT_KITCHEN_LAYOUT: KitchenLayout = '8 ft straight stone island with grill opening';

export const KITCHEN_LAYOUT_OPTIONS: { label: KitchenLayout }[] = [
  { label: '6 ft straight stone island with grill opening' },
  { label: '8 ft straight stone island with grill opening' },
  { label: 'L-shaped stone kitchen with bar seating' },
];

/** Accepts the current labels and older "built-in grill" wording from saved leads. */
export function normalizeKitchenLayout(value: string | undefined | null): KitchenLayout {
  const text = (value ?? '').toLowerCase();
  if (text.includes('l-shaped') || text.includes('l shaped') || text.includes('bar seating')) {
    return 'L-shaped stone kitchen with bar seating';
  }
  if (text.includes('6 ft') || text.includes('6ft') || text.startsWith('6')) {
    return '6 ft straight stone island with grill opening';
  }
  return DEFAULT_KITCHEN_LAYOUT;
}

export const COUNTERTOP_OPTIONS: { label: CountertopType; title: string; detail: string; image: string }[] = [
  { label: 'Flamed Black Granite', title: 'Black granite top', detail: 'A solid dark granite slab', image: '/stones/black-granite-top.jpg' },
  { label: 'Poured Concrete Counter', title: 'Concrete top', detail: 'A smooth poured top', image: '/stones/concrete-countertop.jpg' },
];

export const TIMBER_OPTIONS: { label: TimberType; thumbnail?: string }[] = [
  { label: 'Western Red Cedar', thumbnail: '/mantel-cedar.webp' },
  { label: 'Rough-Sawn Douglas Fir', thumbnail: '/mantel-douglas-fir.webp' },
  { label: 'Modern Boxed White Oak', thumbnail: '/mantel-white-oak.webp' },
];

export const MANTEL_OPTIONS: { label: MantelType; title: string; detail: string; image: string }[] = [
  { label: 'Rough-Sawn Douglas Fir (6x8)', title: 'Thick timber beam', detail: 'A heavy squared mantel', image: '/mantel-douglas-fir.webp' },
  { label: 'Live-Edge Western Red Cedar', title: 'Live-edge timber', detail: 'A natural wood slab', image: '/mantel-cedar.webp' },
  { label: 'Modern Boxed White Oak', title: 'Clean timber beam', detail: 'A straight, even mantel', image: '/mantel-white-oak.webp' },
  { label: 'Full Stone / No Mantel', title: 'Stone only', detail: 'No timber mantel', image: '/stones/basalt-veneer.jpg' },
];

export const HEARTH_OPTIONS: { label: HearthType; title: string; detail: string; image?: string }[] = [
  { label: 'Flamed Black Basalt Slab', title: 'Stone slab', detail: 'A dark stone hearth at the base', image: '/hearth-basalt-slab.webp' },
  { label: 'Raised Slate Ledger', title: 'Raised hearth', detail: 'A low stone step in front', image: '/hearth-slate.webp' },
  { label: 'None / Flush Floor', title: 'No extra hearth', detail: 'The floor stays as it is' },
];

export const COLOR_PROFILES: { label: ColorProfile; swatch: string; swatch2: string }[] = [
  { label: 'Coastal Charcoal / Basalt', swatch: '#3A3D42', swatch2: '#1E2024' },
  { label: 'Warm Island Amber & Earth', swatch: '#B8855A', swatch2: '#8A5E38' },
  { label: 'Glacier White & Mist', swatch: '#E8E6E1', swatch2: '#C5C2BB' },
  { label: 'Natural Pacific Driftwood', swatch: '#A88A6B', swatch2: '#7A5E42' },
];

export const KITCHEN_STONE_OPTIONS = STONE_OPTIONS;

// Fixed allowances. Numbers live in pricingConfig.ts. See docs/pricing.md.
const FIREPIT_LOW = FIXED_ALLOWANCES.firepit[0];
const FIREPIT_HIGH = FIXED_ALLOWANCES.firepit[1];
const MANTEL_LOW = FIXED_ALLOWANCES.outdoorMantel[0];
const MANTEL_HIGH = FIXED_ALLOWANCES.outdoorMantel[1];
const HEARTH_LOW = FIXED_ALLOWANCES.outdoorHearth[0];
const HEARTH_HIGH = FIXED_ALLOWANCES.outdoorHearth[1];
const INDOOR_DEMO_LOW = FIXED_ALLOWANCES.indoorDemo[0];
const INDOOR_DEMO_HIGH = FIXED_ALLOWANCES.indoorDemo[1];
const HEARTH_FLUSH: [number, number] = [...FIXED_ALLOWANCES.hearthFlush];
const HEARTH_RAISED: [number, number] = [...FIXED_ALLOWANCES.hearthRaised];
const MANTEL_STYLE_PRICE: Record<MantelStyle, [number, number]> = {
  live_edge: [...MANTEL_STYLE_RATES.live_edge],
  rustic: [...MANTEL_STYLE_RATES.rustic],
  squared: [...MANTEL_STYLE_RATES.squared],
};
const SHELF_LOW = FIXED_ALLOWANCES.shelves[0];
const SHELF_HIGH = FIXED_ALLOWANCES.shelves[1];
const NOOK_LOW = FIXED_ALLOWANCES.nooks[0];
const NOOK_HIGH = FIXED_ALLOWANCES.nooks[1];
const FULLBED_SUPPORT: [number, number] = [...FIXED_ALLOWANCES.fullbedSupport];
const INDOOR_HEARTH_BAND: Record<SizeBand, [number, number]> = {
  s: [...INDOOR_HEARTH_RATES.s],
  m: [...INDOOR_HEARTH_RATES.m],
  l: [...INDOOR_HEARTH_RATES.l],
  custom: [...INDOOR_HEARTH_RATES.custom],
};
const PERGOLA_LOW = TIMBER_FLAT.pergola.low;
const PERGOLA_HIGH = TIMBER_FLAT.pergola.high;
const GAZEBO_LOW = TIMBER_FLAT.gazebo.low;
const GAZEBO_HIGH = TIMBER_FLAT.gazebo.high;
const SCREEN_LOW_PER_LF = SCREEN_RATE_PER_LF.low;
const SCREEN_HIGH_PER_LF = SCREEN_RATE_PER_LF.high;
const TIMBER_STEP_LOW = TIMBER_STEP_RATE.low;
const TIMBER_STEP_HIGH = TIMBER_STEP_RATE.high;
const BENCH_LOW = TIMBER_FLAT.bench.low;
const BENCH_HIGH = TIMBER_FLAT.bench.high;
const MOBILIZATION_LOW = FIXED_ALLOWANCES.mobilization[0];
const MOBILIZATION_HIGH = FIXED_ALLOWANCES.mobilization[1];

const NO_MANTEL: MantelType = 'Full Stone / No Mantel';
const NO_HEARTH: HearthType = 'None / Flush Floor';
const L_KITCHEN: KitchenLayout = 'L-shaped stone kitchen with bar seating';

function round50(value: number): number {
  return Math.round(value / 50) * 50;
}

function band(low: number, high: number): [number, number] {
  const roundedLow = round50(low);
  const roundedHigh = round50(Math.max(high, low));
  return [roundedLow, Math.max(roundedHigh, roundedLow)];
}

// ============================================================ //
// ESTIMATE                                                     //
// ============================================================ //

export interface EstimateLineItem {
  label: string;
  detail: string;
  amount: number;
  low?: number;
  high?: number;
}

export interface Estimate {
  lineItems: EstimateLineItem[];
  materials: number;
  labor: number;
  prep: number;
  total: number;
  low: number;
  high: number;
  sqft: number;
  cornerLinearFt: number;
  addOnTotal: number;
  stoneLow: number;
  stoneHigh: number;
  timberLow: number;
  timberHigh: number;
  audited?: boolean;
}

export interface AuditedLineItem {
  description: string;
  quantity: string;
  cost: number;
}

export interface VerificationResult {
  passed: boolean;
  critique: string;
  regenerated: boolean;
  /** How many corrective redraws the checker requested. */
  retries?: number;
  /** What the checker said was missing or wrong, when a redraw was needed. */
  problems?: string[];
  lineItems: AuditedLineItem[];
  materialsTotal: number;
  laborTotal: number;
  prepTotal: number;
  grandTotal: number;
  stepsOmitted?: boolean;
  /** False when the scope check could not run. */
  checked?: boolean;
}

export type CrossCraftAddOn = 'none' | 'timber_mantel' | 'timber_pergola' | 'stone_wraps';
export type Category = Craft;
export type LeadStatus = 'pending_mason' | 'approved_by_mason' | 'accepted_by_client' | 'deposit_paid';

export interface Lead {
  id: string;
  clientName: string;
  email: string;
  phone: string;
  location: string;
  serverId?: string;
  accessToken?: string;
  designMode: DesignMode;
  setting?: ProjectSetting;
  ceiling?: CeilingHeight;
  indoorStyle?: IndoorStoneStyle;
  hearthKind?: HearthKind;
  firebox?: FireboxKind;
  existingFire?: boolean;
  mantelStyle?: MantelStyle;
  coverage?: string;
  craftMode: CraftMode;
  craftBalance: CraftBalance;
  craft: Craft;
  projectType: ProjectType;
  selectedJobs: JobType[];
  projectSqft: number;
  projects: ProjectScope[];
  timberAccents: TimberAccent[];
  privacyScreenLf: number;
  timberStepCount: number;
  timberSizes?: Partial<Record<TimberItemId, TimberSizeChoice>>;
  needsCustomReview?: boolean;
  clientRequestedChanges?: boolean;
  stepsOmitted?: boolean;
  stoneStyle: StoneType;
  pavingType: PavingType;
  kitchenLayout: KitchenLayout;
  countertopType: CountertopType;
  mantelType: MantelType;
  hearthType: HearthType;
  timberType: TimberType;
  colorProfile: ColorProfile;
  stoneProfile: StoneProfilePreference;
  timberTone: TimberTone;
  palette: PaletteId;
  comfortBudget: ComfortBudget;
  budget: BudgetTier;
  crossCraftAddOn: CrossCraftAddOn;
  photo: string;
  transformedImageBase64: string;
  estimate: Estimate;
  verification?: VerificationResult;
  notes: string;
  status: LeadStatus;
  submittedAt: number;
  claimingMason?: { name: string; company: string; phone?: string };
  masonBid?: MasonBid;
}

/** @deprecated use STONE_TIMBER_FEE / computeCommission. */
export const SUCCESS_FEE_RATE = STONE_TIMBER_FEE.clientBps / 10_000;

export interface BidLineItem {
  id: string;
  label: string;
  detail: string;
  amount: number;
}

export interface MasonBid {
  lineItems: BidLineItem[];
  contractorNet: number;
  clientTotal: number;
  crewDayRate?: number;
  estimatedDays?: number;
  rawMaterialCosts?: number;
  equipmentDisposal?: number;
  durationLabel?: string;
  approvedAt: number;
}

export function calculateClientTotal(contractorNet: number): number {
  if (contractorNet <= 0) return 0;
  return centsToDollars(computeCommission(dollarsToCents(contractorNet)).clientTotalCents);
}

export function commissionForQuote(contractorNet: number) {
  return computeCommission(dollarsToCents(Math.max(0, contractorNet)));
}

export interface EstimateInput {
  craft: Craft;
  projectType: ProjectType;
  selectedJobs: JobType[];
  stone: StoneType;
  pavingType: PavingType;
  kitchenLayout: KitchenLayout;
  countertopType: CountertopType;
  mantel: MantelType;
  hearth: HearthType;
  timberType: TimberType;
  budget: BudgetTier;
  crossCraftAddOn: CrossCraftAddOn;
  projectSqft: number;
  projects: ProjectScope[];
  timberAccents: TimberAccent[];
  privacyScreenLf: number;
  timberStepCount: number;
  /** Present when the homeowner picked a size. Old briefs omit it. */
  timberSizes?: Partial<Record<TimberItemId, TimberSizeChoice>>;
  indoorStyle?: IndoorStoneStyle;
  hearthKind?: HearthKind;
  mantelStyle?: MantelStyle;
}

interface RangeLine {
  label: string;
  detail: string;
  low: number;
  high: number;
  trade: 'stone' | 'timber';
}

function areaBand(sqft: number, lowRate: number, highRate: number, floor: boolean, volume = 1): [number, number] {
  const [low, high] = band(sqft * lowRate * volume, sqft * highRate * volume);
  if (!floor) return [low, high];
  return [Math.max(low, MOBILIZATION_LOW), Math.max(high, MOBILIZATION_HIGH)];
}

function scopeLines(scope: ProjectScope, input: EstimateInput): RangeLine[] {
  const rate = stoneRate(scope.stone);
  const sqft = Math.max(1, Math.round(scope.sqft || defaultSqftFor(scope.job)));
  const jobLabel = STONE_JOBS.find((job) => job.id === scope.job)?.label ?? scope.job;
  const lines: RangeLine[] = [];

  if (scope.job === 'patio' || scope.job === 'pathway') {
    const pavingRate = scope.job === 'pathway' ? INSTALLED_RATES.walkway : INSTALLED_RATES.patio;
    const [low, high] = areaBand(sqft, pavingRate.low, pavingRate.high, true, pavingVolumeFactor(sqft));
    const discount = pavingVolumeFactor(sqft);
    lines.push({
      label: `${rate.id} ${jobLabel.toLowerCase()}`,
      detail: discount < 1
        ? `${sqft} sq ft installed, with a large-area adjustment`
        : `${sqft} sq ft installed, materials, labour, and base`,
      low,
      high,
      trade: 'stone',
    });
  } else if (scope.job === 'retaining_wall') {
    const [low, high] = areaBand(sqft, INSTALLED_RATES.retainingWall.low, INSTALLED_RATES.retainingWall.high, true);
    lines.push({
      label: `${rate.id} retaining wall`,
      detail: `${sqft} sq ft of face, including drainage allowance. Engineering over 4 ft is extra.`,
      low,
      high,
      trade: 'stone',
    });
  } else if (scope.job === 'garden_beds') {
    const [low, high] = areaBand(sqft, INSTALLED_RATES.gardenBed.low, INSTALLED_RATES.gardenBed.high, true);
    lines.push({
      label: `${rate.id} garden beds`,
      detail: scope.linearFt ? `${scope.linearFt} linear ft of bed wall` : `${sqft} sq ft of bed-wall face`,
      low,
      high,
      trade: 'stone',
    });
  } else if (scope.job === 'stone_steps') {
    const steps = stepCountOf({ stepCount: scope.stepCount, sqft });
    const [low, high] = areaBand(steps, INSTALLED_RATES.stoneStepsPerStep.low, INSTALLED_RATES.stoneStepsPerStep.high, true);
    lines.push({
      label: `${rate.id}`,
      detail: scope.stepCount ? `${scope.stepCount} steps` : `${sqft} sq ft of treads and risers`,
      low,
      high,
      trade: 'stone',
    });
  } else if (scope.job === 'firepit') {
    const [pitLow, pitHigh] = band(FIREPIT_LOW, FIREPIT_HIGH);
    const onPatio = input.projects.some((project) => project.job === 'patio') || input.selectedJobs.includes('patio');
    lines.push({ label: 'Stone fire pit', detail: onPatio ? 'Masonry ring, cap, and base, set on the patio' : 'Masonry ring, cap, and base', low: pitLow, high: pitHigh, trade: 'stone' });
    if (!onPatio) {
      const [apronLow, apronHigh] = areaBand(sqft, rate.low, rate.high, false, pavingVolumeFactor(sqft));
      lines.push({
        label: 'Fire pit surround pad (recommended)',
        detail: `No patio is selected, so this ${sqft} sq ft of ${rate.id} is the paved base around the pit`,
        low: apronLow,
        high: apronHigh,
        trade: 'stone',
      });
    }
  } else if (scope.job === 'outdoor_kitchen') {
    const wide = (scope.lengthFt ?? 0) >= 12 || normalizeKitchenLayout(input.kitchenLayout) === L_KITCHEN;
    const [low, high] = areaBand(sqft, INSTALLED_RATES.outdoorKitchen.low, INSTALLED_RATES.outdoorKitchen.high, false);
    lines.push({
      label: 'Island frame, base, and counter',
      detail: `${wide ? 'L-shaped kitchen with bar seating' : (scope.lengthFt ? `${scope.lengthFt} ft island` : input.kitchenLayout)}. ${KITCHEN_INSERTS_NOTE}`,
      low,
      high,
      trade: 'stone',
    });
  } else if (scope.job === 'fireplace') {
    const [boxLow, boxHigh] = band(INSTALLED_RATES.outdoorFireplace.low, INSTALLED_RATES.outdoorFireplace.high);
    lines.push({ label: 'Firebox and structure', detail: 'One outdoor fireplace', low: boxLow, high: boxHigh, trade: 'stone' });
    if (input.mantel !== NO_MANTEL) {
      const [mantelLow, mantelHigh] = band(MANTEL_LOW, MANTEL_HIGH);
      lines.push({ label: `Mantel — ${input.mantel}`, detail: 'Beam and install', low: mantelLow, high: mantelHigh, trade: 'timber' });
    }
    if (input.hearth !== NO_HEARTH) {
      const [hearthLow, hearthHigh] = band(HEARTH_LOW, HEARTH_HIGH);
      lines.push({ label: `Hearth — ${input.hearth}`, detail: 'Slab, cut, and set', low: hearthLow, high: hearthHigh, trade: 'stone' });
    }
  } else if (scope.job === 'indoor_fireplace') {
    const style = input.indoorStyle ?? 'stacked';
    const installed = INSTALLED_RATES.indoorReface;
    const [low, high] = areaBand(sqft, installed.low, installed.high, false);
    lines.push({
      label: `${rate.id} fireplace reface`,
      detail: style === 'fullbed'
        ? `${sqft} sq ft of full-bed stone. The wall needs structural support.`
        : `${sqft} sq ft of ${style === 'ashlar' ? 'cut ashlar' : style === 'fieldstone' ? 'fieldstone' : 'stacked ledgestone'}`,
      low,
      high,
      trade: 'stone',
    });
    if (style === 'fullbed') {
      const [supportLow, supportHigh] = band(FULLBED_SUPPORT[0], FULLBED_SUPPORT[1]);
      lines.push({ label: 'Structural backing', detail: 'Check and prepare the wall for full-bed stone', low: supportLow, high: supportHigh, trade: 'stone' });
    }
    if (input.hearthKind === 'flush' || input.hearthKind === 'raised') {
      const [rawLow, rawHigh] = input.hearthKind === 'raised' ? HEARTH_RAISED : HEARTH_FLUSH;
      const [hearthLow, hearthHigh] = band(rawLow, rawHigh);
      lines.push({
        label: input.hearthKind === 'raised' ? 'Raised hearth' : 'Flush hearth',
        detail: 'Stone hearth slab, cut and set',
        low: hearthLow,
        high: hearthHigh,
        trade: 'stone',
      });
    }
  } else if (scope.job === 'house_veneer') {
    const [low, high] = areaBand(sqft, INSTALLED_RATES.stoneVeneer.low, INSTALLED_RATES.stoneVeneer.high, false);
    const area = scope.veneerArea === 'accent'
      ? 'Accent wall or entry section'
      : scope.veneerArea === 'chimney'
        ? 'Chimney or columns/posts'
        : 'Bottom trim / wainscot band';
    const custom = scope.band === 'custom' ? ' Custom — discuss with our team.' : '';
    lines.push({
      label: `${rate.id} house stone veneer`,
      detail: `${sqft} sq ft, ${area}.${custom} ${VENEER_WALL_PREP_NOTE}`,
      low,
      high,
      trade: 'stone',
    });
  } else if (scope.job === 'indoor_hearth') {
    const [rawLow, rawHigh] = INDOOR_HEARTH_BAND[scope.band] ?? INDOOR_HEARTH_BAND.m;
    const [low, high] = band(rawLow, rawHigh);
    lines.push({
      label: `${rate.id} hearth`,
      detail: 'Stone hearth slab, cut and set',
      low,
      high,
      trade: 'stone',
    });
  }
  return lines;
}

function scaleFlat(low: number, high: number, ratio: number): [number, number] {
  return band(low * ratio, high * ratio);
}

function outdoorWoodLabel(value: string): string {
  return displayOutdoorTimber(value);
}

/** Flat piece prices scale from the Medium size. Unit rates scale by length or count. No size keeps the previous flat or unit default. */
function outdoorTimberLine(accent: TimberAccent, input: EstimateInput): RangeLine | null {
  const wood = outdoorWoodLabel(input.timberType);
  const woodSuffix = wood ? ` — ${wood}` : '';
  if (accent === 'pergola') {
    const size = input.timberSizes?.pergola;
    const medium = TIMBER_FLAT.pergola.mediumWidthFt * TIMBER_FLAT.pergola.mediumLengthFt;
    const area = size?.widthFt && size.lengthFt ? size.widthFt * size.lengthFt : medium;
    const [low, high] = scaleFlat(PERGOLA_LOW, PERGOLA_HIGH, area / medium);
    const phrase = timberSizePrompt('pergola', size);
    return {
      label: `Cedar pergola${woodSuffix}`,
      detail: phrase ? `${phrase}, open slatted roof, posts and footings` : 'About a 12×14 ft open slatted roof, posts and footings',
      low,
      high,
      trade: 'timber',
    };
  }
  if (accent === 'gazebo') {
    const size = input.timberSizes?.gazebo;
    const medium = TIMBER_FLAT.gazebo.mediumWidthFt * TIMBER_FLAT.gazebo.mediumLengthFt;
    const area = size?.widthFt && size.lengthFt ? size.widthFt * size.lengthFt : medium;
    const [low, high] = scaleFlat(GAZEBO_LOW, GAZEBO_HIGH, area / medium);
    const phrase = timberSizePrompt('gazebo', size);
    return {
      label: `Cedar gazebo${woodSuffix}`,
      detail: phrase ? `${phrase}, solid roof and footings` : 'Modest pavilion with a solid roof and footings',
      low,
      high,
      trade: 'timber',
    };
  }
  if (accent === 'privacy_screen') {
    const size = input.timberSizes?.privacy_screen;
    const length = Math.max(4, Math.round(size?.lengthFt || input.privacyScreenLf || 16));
    const [low, high] = band(length * SCREEN_LOW_PER_LF, length * SCREEN_HIGH_PER_LF);
    const phrase = timberSizePrompt('privacy_screen', size);
    return {
      label: 'Cedar privacy screen',
      detail: phrase ? phrase : `${length} linear ft, about 6 ft tall`,
      low,
      high,
      trade: 'timber',
    };
  }
  if (accent === 'timber_steps') {
    const size = input.timberSizes?.timber_steps;
    const steps = Math.max(1, Math.round(size?.count || input.timberStepCount || 4));
    const [low, high] = band(steps * TIMBER_STEP_LOW, steps * TIMBER_STEP_HIGH);
    const phrase = timberSizePrompt('timber_steps', size);
    return {
      label: `Cedar steps${woodSuffix}`,
      detail: phrase || `${steps} steps`,
      low,
      high,
      trade: 'timber',
    };
  }
  if (accent === 'timber_bench') {
    const size = input.timberSizes?.timber_bench;
    const medium = TIMBER_FLAT.bench.mediumLengthFt;
    const length = size?.lengthFt || medium;
    const [low, high] = size?.lengthFt ? scaleFlat(BENCH_LOW, BENCH_HIGH, length / medium) : band(BENCH_LOW, BENCH_HIGH);
    const phrase = timberSizePrompt('timber_bench', size);
    return {
      label: `Cedar bench${woodSuffix}, footings included`,
      detail: phrase
        ? `${phrase}. Timber bench on the patio or existing ground, footings included. No separate stone base.`
        : 'Timber bench on the patio or existing ground, footings included. No separate stone base.',
      low,
      high,
      trade: 'timber',
    };
  }
  return null;
}

export function calculateEstimate(input: EstimateInput): Estimate {
  const primary: StoneJob = isStoneJob(input.projectType)
    ? input.projectType
    : input.selectedJobs.find((job): job is StoneJob => isStoneJob(job)) ?? 'patio';
  const scopes: ProjectScope[] = input.projects.length > 0
    ? input.projects
    : [{
      job: primary,
      band: 'custom',
      stone: input.stone,
      sqft: Math.max(1, Math.round(input.projectSqft || defaultSqftFor(primary))),
    }];
  const accents = input.timberAccents.length > 0
    ? input.timberAccents
    : input.selectedJobs.filter((job): job is TimberAccent => isTimberAccent(job));
  const lines: RangeLine[] = scopes.flatMap((scope) => scopeLines(scope, input));
  const hasPatio = scopes.some((scope) => scope.job === 'patio');
  const sqft = scopes.reduce((sum, scope) => (
    scope.job === 'indoor_hearth' || (scope.job === 'firepit' && hasPatio) ? sum : sum + Math.max(1, Math.round(scope.sqft || 0))
  ), 0);
  if (scopes.some((scope) => scope.job === 'indoor_fireplace' || scope.job === 'indoor_hearth')) {
    lines.push({
      label: 'Fireplace demo and prep',
      detail: 'Protect the room, remove the old face, and prepare the wall',
      low: INDOOR_DEMO_LOW,
      high: INDOOR_DEMO_HIGH,
      trade: 'stone',
    });
  }

  let addOnTotal = 0;
  if (input.craft !== 'timber') {
    for (const accent of accents) {
      const priced = outdoorTimberLine(accent, input);
      if (priced) {
        lines.push(priced);
        addOnTotal += Math.round((priced.low + priced.high) / 2);
      } else if (accent === 'timber_mantel') {
        const [rawLow, rawHigh] = MANTEL_STYLE_PRICE[input.mantelStyle ?? 'live_edge'];
        const [low, high] = band(rawLow, rawHigh);
        const styleLabel = input.mantelStyle === 'rustic' ? 'Rustic beam' : input.mantelStyle === 'squared' ? 'Clean squared beam' : 'Live-edge slab';
        lines.push({ label: `Timber mantel — ${styleLabel}`, detail: input.timberType, low, high, trade: 'timber' });
        addOnTotal += Math.round((low + high) / 2);
      } else if (accent === 'timber_shelves') {
        const [low, high] = band(SHELF_LOW, SHELF_HIGH);
        lines.push({ label: 'Floating timber shelves', detail: 'A pair of shelves beside the stone', low, high, trade: 'timber' });
        addOnTotal += Math.round((low + high) / 2);
      } else if (accent === 'timber_nooks') {
        const [low, high] = band(NOOK_LOW, NOOK_HIGH);
        lines.push({ label: 'Built-in wood nooks', detail: 'Niches set into the stone', low, high, trade: 'timber' });
        addOnTotal += Math.round((low + high) / 2);
      }
    }
  }

  const stoneLow = lines.reduce((sum, line) => sum + (line.trade === 'stone' ? line.low : 0), 0);
  const stoneHigh = lines.reduce((sum, line) => sum + (line.trade === 'stone' ? line.high : 0), 0);
  const timberLow = lines.reduce((sum, line) => sum + (line.trade === 'timber' ? line.low : 0), 0);
  const timberHigh = lines.reduce((sum, line) => sum + (line.trade === 'timber' ? line.high : 0), 0);
  const low = stoneLow + timberLow;
  const high = stoneHigh + timberHigh;
  const lineItems: EstimateLineItem[] = lines.map((line) => ({
    label: line.label,
    detail: line.detail,
    low: line.low,
    high: line.high,
    amount: Math.round((line.low + line.high) / 2),
  }));
  const total = Math.round((low + high) / 2);
  const materials = Math.round(total * 0.42);
  const labor = total - materials;

  return {
    lineItems,
    materials,
    labor,
    prep: 0,
    total,
    low,
    high,
    sqft,
    cornerLinearFt: 0,
    addOnTotal,
    stoneLow,
    stoneHigh,
    timberLow,
    timberHigh,
  };
}

export function budgetTierForRange(high: number): BudgetTier {
  if (high >= 50000) return 'custom';
  if (high >= 30000) return 'tier4';
  if (high >= 15000) return 'tier3';
  if (high >= 8000) return 'tier2';
  return 'tier1';
}

export const BUDGET_TIERS: BudgetTierInfo[] = [
  { id: 'tier1', label: 'Smaller project', range: 'Under $8k', blurb: 'A short path, a few steps, or a small bed' },
  { id: 'tier2', label: 'Yard project', range: '$8k – $15k', blurb: 'A compact stone project' },
  { id: 'tier3', label: 'Full feature', range: '$15k – $30k', blurb: 'A full patio, kitchen, or fireplace' },
  { id: 'tier4', label: 'Large build', range: '$30k – $50k', blurb: 'A large stone area or several accents' },
  { id: 'custom', label: 'Custom', range: '$50k+', blurb: 'Sized from the square footage. Confirmed on a site visit.' },
];

export function getDynamicBudgetTiers(selectedJobs: JobType[]): BudgetTierInfo[] {
  if (selectedJobs.length >= 3) return BUDGET_TIERS.filter((tier) => tier.id === 'tier4' || tier.id === 'custom');
  if (selectedJobs.length === 2) return BUDGET_TIERS.filter((tier) => tier.id === 'tier3' || tier.id === 'tier4');
  return BUDGET_TIERS.filter((tier) => tier.id === 'tier1' || tier.id === 'tier2' || tier.id === 'tier3');
}

export function normalizeBudgetTier(tier: BudgetTier, selectedJobs: JobType[]): BudgetTier {
  const available = getDynamicBudgetTiers(selectedJobs);
  return available.some((option) => option.id === tier) ? tier : available[0].id;
}

export function dynamicBudgetRange(tier: BudgetTier, _selectedJobs: JobType[] = []): [number, number] {
  switch (tier) {
    case 'tier1': return [3500, 8000];
    case 'tier2': return [8000, 15000];
    case 'tier3': return [15000, 30000];
    case 'tier4': return [30000, 50000];
    case 'custom': return [50000, 120000];
    default: return [8000, 15000];
  }
}

export function leadBudgetWindow(lead: { estimate?: Estimate; budget: BudgetTier; selectedJobs?: JobType[] }): [number, number] {
  if (lead.estimate && lead.estimate.low > 0 && lead.estimate.high >= lead.estimate.low) {
    return [lead.estimate.low, lead.estimate.high];
  }
  return dynamicBudgetRange(lead.budget, lead.selectedJobs ?? []);
}

export function formatRange(low: number, high: number): string {
  const money = (value: number) => `$${Math.round(value).toLocaleString('en-CA')}`;
  return `${money(low)} – ${money(high)}`;
}

/**
 * Top of the range shown to homeowners: low to mid instead of low to high.
 * Uses the estimate midpoint, rounded to the nearest $50 like every line band.
 * The stored low/high stay untouched for leads, admin, trades and bid limits.
 */
export function clientEstimateHigh(estimate: { low: number; high: number; total?: number }): number {
  const mid = estimate.total && estimate.total > 0 ? estimate.total : (estimate.low + estimate.high) / 2;
  return Math.min(estimate.high, Math.max(estimate.low, round50(mid)));
}

/** Homeowner-facing estimate label, e.g. "$12,000 – $15,000" (low to mid). */
export function formatClientEstimateRange(estimate: { low: number; high: number; total?: number }): string {
  return formatRange(estimate.low, clientEstimateHigh(estimate));
}

export function tradeSplitLines(estimate: { stoneLow?: number; stoneHigh?: number; timberLow?: number; timberHigh?: number }): { label: string; value: string }[] {
  const lines: { label: string; value: string }[] = [];
  if ((estimate.stoneLow ?? 0) > 0 || (estimate.stoneHigh ?? 0) > 0) {
    lines.push({ label: 'Stone work', value: formatRange(estimate.stoneLow ?? 0, estimate.stoneHigh ?? 0) });
  }
  if ((estimate.timberLow ?? 0) > 0 || (estimate.timberHigh ?? 0) > 0) {
    lines.push({ label: 'Timber work', value: formatRange(estimate.timberLow ?? 0, estimate.timberHigh ?? 0) });
  }
  return lines;
}

export const LAWN_ILLUSTRATION_NOTE =
  'Lawn and planting shown for illustration only.';

export const INDOOR_SCOPE_NOTE =
  'The gas line, insert, venting, chimney, electrical, and permits are not included unless we quote them.';

export const INDOOR_CLEARANCE_NOTE =
  'Final dimensions depend on the firebox and the clearances its maker requires. The mantel height above the opening may change to meet code.';

export const INDOOR_PREP_NOTE =
  'The old face may need to come off, or we may add cement board. That is in the demo and prep line.';

export const ESTIMATE_RANGE_NOTE =
  'Typical range before GST—varies by stone choice, building style, and site prep. Custom stone or complex builds are priced at the free site walkthrough.';

export const ESTIMATE_DISCLAIMER_INDOOR =
  'This estimate is to plan your design and does not include GST or permits. When our team confirms your estimate range and is available to take on your build, you pay a deposit to secure your spot. That deposit comes off your project total at the site walkthrough, and the remaining balance is paid directly to our team.';

export const INDOOR_PHOTO_GUIDANCE =
  'Stand back so the whole fireplace wall is in frame, straight on, lights on.';

export const PREVIEW_PLACEMENT_NOTE =
  'This preview shows the layout and style. Our team will fine-tune placement with you on the site walkthrough, keeping roughly the same size and square footage, before any work starts.';

export const ESTIMATE_DISCLAIMER =
  'This estimate is to plan your design and does not include GST or permits. When our team confirms your estimate range and is available to take on your build, you pay a deposit to secure your spot. That deposit comes off your project total at the site walkthrough, and the remaining balance is paid directly to our team.';

export interface AutoSelection {
  craft: Craft;
  projectType: ProjectType;
  stone: StoneType;
  pavingType: PavingType;
  kitchenLayout: KitchenLayout;
  countertopType: CountertopType;
  mantel: MantelType;
  hearth: HearthType;
  timberType: TimberType;
  colorProfile: ColorProfile;
  crossCraftAddOn: CrossCraftAddOn;
}

export function autoSelectMaterials(mode: CraftMode, _tier: BudgetTier, detectedProjectType: ProjectType): AutoSelection {
  const projectType: ProjectType = isStoneJob(detectedProjectType) ? detectedProjectType : 'patio';
  return {
    craft: 'stone',
    projectType,
    stone: 'BC Basalt Flagstone',
    pavingType: 'BC Basalt Flagstone',
    kitchenLayout: '8 ft straight stone island with grill opening',
    countertopType: 'Flamed Black Granite',
    mantel: 'Live-Edge Western Red Cedar',
    hearth: 'Flamed Black Basalt Slab',
    timberType: 'Western Red Cedar',
    colorProfile: 'Coastal Charcoal / Basalt',
    crossCraftAddOn: mode === 'harmony' && (projectType === 'patio' || projectType === 'outdoor_kitchen') ? 'timber_pergola' : 'none',
  };
}

export function buildAuditedEstimate(vr: VerificationResult): Estimate {
  const lineItems: EstimateLineItem[] = vr.lineItems.map((item) => ({
    label: item.description,
    detail: item.quantity,
    amount: item.cost,
    low: item.cost,
    high: item.cost,
  }));
  const total = vr.grandTotal || lineItems.reduce((sum, item) => sum + item.amount, 0);
  return {
    lineItems,
    materials: vr.materialsTotal,
    labor: vr.laborTotal,
    prep: vr.prepTotal,
    total,
    low: total,
    high: total,
    sqft: 0,
    cornerLinearFt: 0,
    addOnTotal: 0,
    stoneLow: total,
    stoneHigh: total,
    timberLow: 0,
    timberHigh: 0,
    audited: true,
  };
}

export function constrainEstimateToBudget(estimate: Estimate, lowOrTier: number | BudgetTier, highOrJobs?: number | JobType[]): Estimate {
  const [minimum, maximum] = typeof lowOrTier === 'number'
    ? [lowOrTier, typeof highOrJobs === 'number' ? highOrJobs : estimate.high]
    : dynamicBudgetRange(lowOrTier, Array.isArray(highOrJobs) ? highOrJobs : []);
  if (estimate.low > 0 && estimate.high >= estimate.low && typeof lowOrTier !== 'number') {
    return estimate;
  }
  const total = Math.min(Math.max(estimate.total, minimum), maximum);
  if (total === estimate.total || estimate.lineItems.length === 0) return { ...estimate, total, low: estimate.low || minimum, high: estimate.high || maximum };
  const lineItems = [...estimate.lineItems];
  const last = lineItems.length - 1;
  lineItems[last] = { ...lineItems[last], amount: Math.max(0, lineItems[last].amount + total - estimate.total) };
  return { ...estimate, lineItems, total, low: estimate.low || minimum, high: estimate.high || maximum };
}

export function projectTypeLabel(pt: ProjectType): string {
  const stone = STONE_JOBS.find((job) => job.id === pt);
  if (stone) return stone.label;
  const accent = [...TIMBER_ACCENTS, ...INDOOR_TIMBER_ACCENTS].find((item) => item.id === pt);
  if (accent) return accent.label;
  const timber = TIMBER_PROJECT_TYPES.find((item) => item.id === pt);
  if (timber) return timber.label;
  return pt;
}

export function jobTypeLabel(jt: JobType): string {
  return JOB_TYPES.find((job) => job.id === jt)?.label ?? jt;
}

export function budgetTierLabel(tier: BudgetTier): string {
  const match = BUDGET_TIERS.find((item) => item.id === tier);
  return match ? `${match.label} (${match.range})` : tier;
}

export function craftModeLabel(mode: CraftMode): string {
  switch (mode) {
    case 'stone': return 'Stone only';
    case 'harmony': return 'Stone + wood accents';
    case 'timber': return 'Timber';
  }
}

export function craftModeToBalance(mode: CraftMode): CraftBalance {
  switch (mode) {
    case 'stone': return 'pure_stone';
    case 'timber': return 'pure_timber';
    case 'harmony': return 'harmony';
  }
}

export function craftModeToCraft(mode: CraftMode): Craft {
  return mode === 'timber' ? 'timber' : 'stone';
}

export function defaultBidLineItems(vr: VerificationResult | undefined, fallback: Estimate): BidLineItem[] {
  if (vr && vr.lineItems.length > 0) {
    return vr.lineItems.map((item, index) => ({
      id: `bid-${index}`,
      label: item.description,
      detail: item.quantity,
      amount: item.cost,
    }));
  }
  return fallback.lineItems.map((item, index) => ({
    id: `bid-${index}`,
    label: item.label,
    detail: item.detail,
    amount: item.amount,
  }));
}

export function sumBidLineItems(items: BidLineItem[]): number {
  return items.reduce((sum, item) => sum + item.amount, 0);
}

export function comfortBudgetCap(id: ComfortBudget): number {
  return COMFORT_BUDGETS.find((item) => item.id === id)?.high ?? 50_000;
}

export function budgetThatCovers(high: number): ComfortBudget {
  return COMFORT_BUDGETS.find((item) => item.high >= high)?.id ?? 'over50';
}

export interface BudgetFit {
  projects: ProjectScope[];
  timberAccents: TimberAccent[];
  changes: string[];
  estimate: Estimate;
  fits: boolean;
  changed: boolean;
}

function cheapestPaletteStone(job: StoneJob, palette: PaletteId): StoneType {
  const ranked = PALETTE_STONES[palette][JOB_STONE_USE[job]];
  return ranked.find((id) => !PREMIUM_STONES.has(id)) ?? ranked[0] ?? defaultStoneFor(job);
}

function stepProjectDown(project: ProjectScope): ProjectScope | null {
  const presets = SIZE_OPTIONS[project.job].filter((option) => option.band !== 'custom');
  const smaller = presets.filter((option) => option.sqft < project.sqft).sort((a, b) => b.sqft - a.sqft);
  const next = smaller[0];
  if (!next) return null;
  const stepped = scopeFromBand(project.job, next.band, project.stone);
  return { ...stepped, stone: project.stone, stoneLocked: project.stoneLocked, veneerArea: project.veneerArea };
}

function accentHighCost(accent: TimberAccent, input: EstimateInput): number {
  const priced = outdoorTimberLine(accent, input);
  if (priced) return priced.high;
  switch (accent) {
    case 'timber_mantel': return MANTEL_STYLE_PRICE.live_edge[1];
    case 'timber_shelves': return SHELF_HIGH;
    case 'timber_nooks': return NOOK_HIGH;
    default: return 0;
  }
}

function quotePlan(base: EstimateInput, projects: ProjectScope[], accents: TimberAccent[]): Estimate {
  const primary = projects[0];
  return calculateEstimate({
    ...base,
    projects,
    timberAccents: accents,
    selectedJobs: projects.map((project) => project.job),
    projectType: primary?.job ?? base.projectType,
    stone: primary?.stone ?? base.stone,
    pavingType: primary?.stone ?? base.pavingType,
    projectSqft: projects.reduce((sum, project) => sum + project.sqft, 0),
  });
}

/** Smaller sizes and a less expensive stone. Every timber piece the client chose stays. */
export function shrinkToBudget(base: EstimateInput, palette: PaletteId, comfortBudget: ComfortBudget): BudgetFit {
  const cap = comfortBudgetCap(comfortBudget);
  let projects = base.projects.map((project) => ({ ...project }));
  const accents = [...base.timberAccents];
  const changes: string[] = [];
  const price = () => quotePlan(base, projects, accents);
  const starting = price();
  if (starting.high <= cap) {
    return { projects, timberAccents: accents, changes, estimate: starting, fits: true, changed: false };
  }

  for (let index = 0; index < projects.length; index += 1) {
    const project = projects[index];
    const cheaper = cheapestPaletteStone(project.job, palette);
    if (cheaper === project.stone) continue;
    const trial = projects.map((item, itemIndex) => itemIndex === index ? { ...item, stone: cheaper } : item);
    if (quotePlan(base, trial, accents).high >= quotePlan(base, projects, accents).high) continue;
    changes.push(`using ${cheaper} instead of ${project.stone} on the ${projectTypeLabel(project.job).toLowerCase()}`);
    projects = trial;
  }

  let guard = 0;
  while (price().high > cap && guard < 12) {
    guard += 1;
    const index = projects
      .map((project, itemIndex) => ({ project, itemIndex, down: stepProjectDown(project) }))
      .filter((item) => item.down)
      .sort((a, b) => b.project.sqft - a.project.sqft)[0];
    const down = index?.down;
    if (!index || !down) break;
    const from = SIZE_OPTIONS[index.project.job].find((option) => option.band === index.project.band)?.label.toLowerCase() ?? index.project.band;
    const to = SIZE_OPTIONS[index.project.job].find((option) => option.band === down.band)?.label.toLowerCase() ?? down.band;
    changes.push(`a ${to} ${projectTypeLabel(index.project.job).toLowerCase()} instead of a ${from} one`);
    projects = projects.map((project, itemIndex) => itemIndex === index.itemIndex ? down : project);
  }

  const estimate = price();
  return {
    projects,
    timberAccents: accents,
    changes,
    estimate,
    fits: estimate.high <= cap,
    changed: changes.length > 0,
  };
}

/** Bring a plan's high end inside the comfortable budget. Original picks stay on the form until this is applied. */
export function fitToBudget(base: EstimateInput, palette: PaletteId, comfortBudget: ComfortBudget): BudgetFit {
  const shrunk = shrinkToBudget(base, palette, comfortBudget);
  const cap = comfortBudgetCap(comfortBudget);
  let projects = shrunk.projects.map((project) => ({ ...project }));
  let accents = [...shrunk.timberAccents];
  const changes = [...shrunk.changes];
  const price = () => quotePlan(base, projects, accents);
  if (price().high <= cap) {
    return { ...shrunk, projects, timberAccents: accents, changes, estimate: price() };
  }

  let guard = 0;
  while (price().high > cap && accents.length > 0 && guard < 6) {
    guard += 1;
    if (accents.includes('gazebo')) {
      accents = accents.filter((accent) => accent !== 'gazebo');
      if (!accents.includes('pergola')) {
        accents = [...accents, 'pergola'];
        changes.push('a pergola instead of a gazebo');
      } else {
        changes.push('leaving off the gazebo');
      }
      continue;
    }
    const costliest = [...accents].sort((a, b) => accentHighCost(b, base) - accentHighCost(a, base))[0];
    accents = accents.filter((accent) => accent !== costliest);
    changes.push(`leaving off the ${jobTypeLabel(costliest).toLowerCase()}`);
  }

  const estimate = price();
  return {
    projects,
    timberAccents: accents,
    changes,
    estimate,
    fits: estimate.high <= cap,
    changed: changes.length > 0,
  };
}

/** What Fit to my budget would still change, compared with the design on screen. A size already at its minimum is not listed. */
export function changesVersus(
  current: { projects: ProjectScope[]; timberAccents: TimberAccent[] },
  next: { projects: ProjectScope[]; timberAccents: TimberAccent[] },
): string[] {
  const lines: string[] = [];
  const gazeboBecomesPergola = current.timberAccents.includes('gazebo')
    && !next.timberAccents.includes('gazebo')
    && next.timberAccents.includes('pergola')
    && !current.timberAccents.includes('pergola');
  for (const accent of current.timberAccents) {
    if (next.timberAccents.includes(accent)) continue;
    if (accent === 'gazebo' && gazeboBecomesPergola) {
      lines.push('A pergola instead of a gazebo');
      continue;
    }
    lines.push(`Leave off the ${jobTypeLabel(accent).toLowerCase()}`);
  }
  for (const project of current.projects) {
    const updated = next.projects.find((item) => item.job === project.job);
    if (!updated) {
      lines.push(`Leave off the ${projectTypeLabel(project.job).toLowerCase()}`);
      continue;
    }
    const presets = SIZE_OPTIONS[project.job].filter((option) => option.band !== 'custom');
    const minimum = Math.min(...presets.map((option) => option.sqft));
    if (updated.sqft < project.sqft && project.sqft > minimum) {
      const from = presets.find((option) => option.sqft === project.sqft)?.label.toLowerCase() ?? 'larger';
      const to = presets.find((option) => option.band === updated.band)?.label.toLowerCase() ?? 'smaller';
      lines.push(`A ${to} ${projectTypeLabel(project.job).toLowerCase()} instead of a ${from} one`);
    }
    if (updated.stone !== project.stone) {
      lines.push(`Using ${updated.stone} instead of ${project.stone} on the ${projectTypeLabel(project.job).toLowerCase()}`);
    }
  }
  return lines;
}
