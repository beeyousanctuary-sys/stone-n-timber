import { computeCommission, dollarsToCents, centsToDollars, STONE_TIMBER_FEE } from './commissionMath.ts';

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
  | 'fireplace';

export type TimberAccent =
  | 'pergola'
  | 'gazebo'
  | 'privacy_screen'
  | 'timber_steps'
  | 'timber_bench';

export type JobType = StoneJob | TimberAccent;

export type StoneProjectType = StoneJob;
export type TimberProjectType = 'pergola' | 'gazebo' | 'deck' | 'portico';
export type ProjectType = StoneJob | TimberProjectType | 'privacy_screen' | 'timber_steps' | 'timber_bench';

export type StoneType =
  | 'BC Basalt'
  | 'Haddington Island Andesite'
  | 'Coastal BC Granite'
  | 'BC Fieldstone & River Rock'
  | 'Rundle Flagstone'
  | 'Natural Slate'
  | 'Cultured Stone Veneer';

export type PavingType = StoneType;

export type KitchenLayout =
  | '6ft Straight Stone Island with Built-in Grill'
  | '8ft Straight Stone Island with Built-in Grill'
  | 'L-Shaped Kitchen with Bar Seating & Stone Veneer';
export type CountertopType = 'Flamed Black Granite' | 'Poured Concrete Counter';
export type MantelType =
  | 'Rough-Sawn Douglas Fir (6x8)'
  | 'Live-Edge Western Red Cedar'
  | 'Modern Boxed White Oak'
  | 'Full Stone / No Mantel';
export type HearthType = 'Flamed Black Basalt Slab' | 'Raised Slate Ledger' | 'None / Flush Floor';
export type TimberType = 'Rough-Sawn Douglas Fir' | 'Live-Edge Western Red Cedar' | 'Modern Boxed White Oak';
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
  { id: 'harmony', label: 'Harmonized mix', blurb: 'A stone project plus timber accents' },
];

export interface StoneJobInfo {
  id: StoneJob;
  label: string;
  sizeLabel: string;
  sizeHint: string;
  defaultSqft: number;
}

export const STONE_JOBS: StoneJobInfo[] = [
  { id: 'patio', label: 'Patio', sizeLabel: 'Patio area', sizeHint: 'The stone patio only. A modest Victoria patio is about 200–300 sq ft. The rest of the yard stays as it is.', defaultSqft: 250 },
  { id: 'pathway', label: 'Pathway', sizeLabel: 'Path area', sizeHint: 'Walking surface only, about 3–5 ft wide. Not the whole yard.', defaultSqft: 80 },
  { id: 'retaining_wall', label: 'Retaining wall', sizeLabel: 'Wall face', sizeHint: 'Visible face. A 20 ft wall about 4 ft tall is 80 sq ft. Walls over 4 ft need an engineer, which is not in this estimate.', defaultSqft: 80 },
  { id: 'stone_steps', label: 'Stone steps', sizeLabel: 'Tread area', sizeHint: 'Treads and risers. A short run of about four steps is 40 sq ft.', defaultSqft: 40 },
  { id: 'firepit', label: 'Fire pit', sizeLabel: 'Stone apron', sizeHint: 'Paved area around the pit. The masonry pit is included. 80 sq ft is a small gathering pad.', defaultSqft: 80 },
  { id: 'garden_beds', label: 'Garden beds', sizeLabel: 'Bed wall face', sizeHint: 'Stone face of the beds, not the planting soil.', defaultSqft: 48 },
  { id: 'outdoor_kitchen', label: 'Outdoor kitchen', sizeLabel: 'Stone veneer', sizeHint: 'Stone on the island. The grill, frame, and counter are included.', defaultSqft: 45 },
  { id: 'fireplace', label: 'Fireplace', sizeLabel: 'Stone face', sizeHint: 'Stone on the fireplace. The firebox is included. 60 sq ft is one fireplace, not a whole wall.', defaultSqft: 60 },
];

export interface TimberAccentInfo {
  id: TimberAccent;
  label: string;
  blurb: string;
}

export const TIMBER_ACCENTS: TimberAccentInfo[] = [
  { id: 'pergola', label: 'Pergola', blurb: 'Cedar post-and-beam shade over part of the stone' },
  { id: 'gazebo', label: 'Gazebo', blurb: 'A modest cedar pavilion with a solid roof' },
  { id: 'privacy_screen', label: 'Cedar privacy screen', blurb: 'A screen along one edge, not a new fence around the yard' },
  { id: 'timber_steps', label: 'Timber steps', blurb: 'A short cedar stair run' },
  { id: 'timber_bench', label: 'Timber bench', blurb: 'A built-in cedar bench at the stone' },
];

const STONE_JOB_SET = new Set<string>(STONE_JOBS.map((job) => job.id));
const ACCENT_SET = new Set<string>(TIMBER_ACCENTS.map((accent) => accent.id));

export function isStoneJob(value: string): value is StoneJob {
  return STONE_JOB_SET.has(value);
}

export function isTimberAccent(value: string): value is TimberAccent {
  return ACCENT_SET.has(value);
}

export function defaultSqftFor(job: StoneJob): number {
  return STONE_JOBS.find((item) => item.id === job)?.defaultSqft ?? 250;
}

export interface StoneRate {
  id: StoneType;
  thumbnail: string;
  note: string;
  /** Installed patio / path / apron, materials + labour + base. */
  pavingLow: number;
  pavingHigh: number;
  /** Installed wall or veneer face, including a drainage / footing allowance. */
  wallLow: number;
  wallHigh: number;
  /** Tread and riser area. */
  stepLow: number;
  stepHigh: number;
  paving: boolean;
  structural: boolean;
}

// Rates are CAD per sq ft, Greater Victoria and Metro Vancouver, 2026.
// Sources and the reasoning for each band are in docs/pricing.md.
export const STONE_RATES: StoneRate[] = [
  { id: 'BC Basalt', thumbnail: '/stone-basalt.webp', note: 'Squamish-corridor basalt. Stocked as flagstone, steps, and boulders.', pavingLow: 58, pavingHigh: 82, wallLow: 68, wallHigh: 112, stepLow: 90, stepHigh: 135, paving: true, structural: true },
  { id: 'Haddington Island Andesite', thumbnail: '/stone-porcelain.webp', note: 'North Island andesite. Specialty order through Adera in Burnaby, not a big-box pallet.', pavingLow: 78, pavingHigh: 115, wallLow: 98, wallHigh: 160, stepLow: 120, stepHigh: 180, paving: true, structural: true },
  { id: 'Coastal BC Granite', thumbnail: '/stone-cultured.webp', note: 'Hardy Island granite and local granite boulders.', pavingLow: 62, pavingHigh: 92, wallLow: 75, wallHigh: 125, stepLow: 95, stepHigh: 145, paving: true, structural: true },
  { id: 'BC Fieldstone & River Rock', thumbnail: '/stone-fieldstone.webp', note: 'South-coast river rock and Island fieldstone.', pavingLow: 45, pavingHigh: 70, wallLow: 55, wallHigh: 95, stepLow: 75, stepHigh: 120, paving: true, structural: true },
  { id: 'Rundle Flagstone', thumbnail: '/stone-fieldstone.webp', note: 'Canmore sandstone, the usual buff flagstone on BC patios.', pavingLow: 48, pavingHigh: 74, wallLow: 64, wallHigh: 108, stepLow: 80, stepHigh: 125, paving: true, structural: true },
  { id: 'Natural Slate', thumbnail: '/stone-basalt.webp', note: 'Includes Canadian San Juan slate and other slate yards keep in stock.', pavingLow: 52, pavingHigh: 80, wallLow: 66, wallHigh: 112, stepLow: 85, stepHigh: 130, paving: true, structural: true },
  { id: 'Cultured Stone Veneer', thumbnail: '/stone-cultured.webp', note: 'Manufactured veneer from building suppliers. Not for paving or a structural wall.', pavingLow: 0, pavingHigh: 0, wallLow: 36, wallHigh: 58, stepLow: 0, stepHigh: 0, paving: false, structural: false },
];

const VENEER_JOBS = new Set<StoneJob>(['fireplace', 'outdoor_kitchen', 'garden_beds']);

export function stonesForJob(job: StoneJob): StoneRate[] {
  if (VENEER_JOBS.has(job)) return STONE_RATES;
  return STONE_RATES.filter((stone) => stone.paving && stone.structural);
}

export function stoneRate(id: StoneType): StoneRate {
  return STONE_RATES.find((stone) => stone.id === id) ?? STONE_RATES[0];
}

export const STONE_OPTIONS: { label: StoneType; thumbnail: string }[] = STONE_RATES.map((stone) => ({
  label: stone.id,
  thumbnail: stone.thumbnail,
}));

export const PAVING_OPTIONS = STONE_OPTIONS;

export const JOB_TYPES: { id: JobType; label: string; icon: string; craft: 'stone' | 'timber' }[] = [
  ...STONE_JOBS.map((job) => ({ id: job.id as JobType, label: job.label, icon: job.id, craft: 'stone' as const })),
  ...TIMBER_ACCENTS.map((accent) => ({ id: accent.id as JobType, label: accent.label, icon: accent.id, craft: 'timber' as const })),
];

export const STONE_PROJECT_TYPES = STONE_JOBS.map((job) => ({ id: job.id, label: job.label, icon: job.id }));

export const TIMBER_PROJECT_TYPES: { id: TimberProjectType; label: string; icon: string }[] = [
  { id: 'pergola', label: 'Cedar / Fir Pergola', icon: 'pergola' },
  { id: 'gazebo', label: 'Cedar Gazebo', icon: 'gazebo' },
  { id: 'deck', label: 'Deck', icon: 'deck' },
  { id: 'portico', label: 'Timber Portico', icon: 'portico' },
];

export const KITCHEN_LAYOUT_OPTIONS: { label: KitchenLayout }[] = [
  { label: '6ft Straight Stone Island with Built-in Grill' },
  { label: '8ft Straight Stone Island with Built-in Grill' },
  { label: 'L-Shaped Kitchen with Bar Seating & Stone Veneer' },
];

export const COUNTERTOP_OPTIONS: { label: CountertopType }[] = [
  { label: 'Flamed Black Granite' },
  { label: 'Poured Concrete Counter' },
];

export const TIMBER_OPTIONS: { label: TimberType; thumbnail?: string }[] = [
  { label: 'Rough-Sawn Douglas Fir', thumbnail: '/mantel-douglas-fir.webp' },
  { label: 'Live-Edge Western Red Cedar', thumbnail: '/mantel-cedar.webp' },
  { label: 'Modern Boxed White Oak', thumbnail: '/mantel-white-oak.webp' },
];

export const MANTEL_OPTIONS: { label: MantelType; thumbnail?: string }[] = [
  { label: 'Rough-Sawn Douglas Fir (6x8)', thumbnail: '/mantel-douglas-fir.webp' },
  { label: 'Live-Edge Western Red Cedar', thumbnail: '/mantel-cedar.webp' },
  { label: 'Modern Boxed White Oak', thumbnail: '/mantel-white-oak.webp' },
  { label: 'Full Stone / No Mantel' },
];

export const HEARTH_OPTIONS: { label: HearthType; thumbnail?: string }[] = [
  { label: 'Flamed Black Basalt Slab', thumbnail: '/hearth-basalt-slab.webp' },
  { label: 'Raised Slate Ledger', thumbnail: '/hearth-slate.webp' },
  { label: 'None / Flush Floor' },
];

export const COLOR_PROFILES: { label: ColorProfile; swatch: string; swatch2: string }[] = [
  { label: 'Coastal Charcoal / Basalt', swatch: '#3A3D42', swatch2: '#1E2024' },
  { label: 'Warm Island Amber & Earth', swatch: '#B8855A', swatch2: '#8A5E38' },
  { label: 'Glacier White & Mist', swatch: '#E8E6E1', swatch2: '#C5C2BB' },
  { label: 'Natural Pacific Driftwood', swatch: '#A88A6B', swatch2: '#7A5E42' },
];

export const KITCHEN_STONE_OPTIONS = STONE_OPTIONS;

// Fixed allowances. See docs/pricing.md.
const FIREPIT_LOW = 3200;
const FIREPIT_HIGH = 6400;
const KITCHEN_LOW = 8500;
const KITCHEN_HIGH = 15500;
const KITCHEN_L_LOW = 2000;
const KITCHEN_L_HIGH = 3500;
const FIREPLACE_LOW = 6500;
const FIREPLACE_HIGH = 12000;
const MANTEL_LOW = 900;
const MANTEL_HIGH = 1600;
const HEARTH_LOW = 1100;
const HEARTH_HIGH = 1800;
const PERGOLA_LOW = 7500;
const PERGOLA_HIGH = 14000;
const GAZEBO_LOW = 12000;
const GAZEBO_HIGH = 25000;
const SCREEN_LOW_PER_LF = 95;
const SCREEN_HIGH_PER_LF = 145;
const TIMBER_STEP_LOW = 400;
const TIMBER_STEP_HIGH = 750;
const BENCH_LOW = 1400;
const BENCH_HIGH = 2800;
const MOBILIZATION_LOW = 1800;
const MOBILIZATION_HIGH = 2800;
const GARDEN_FACTOR = 0.75;

const NO_MANTEL: MantelType = 'Full Stone / No Mantel';
const NO_HEARTH: HearthType = 'None / Flush Floor';
const L_KITCHEN: KitchenLayout = 'L-Shaped Kitchen with Bar Seating & Stone Veneer';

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
  lineItems: AuditedLineItem[];
  materialsTotal: number;
  laborTotal: number;
  prepTotal: number;
  grandTotal: number;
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
  craftMode: CraftMode;
  craftBalance: CraftBalance;
  craft: Craft;
  projectType: ProjectType;
  selectedJobs: JobType[];
  projectSqft: number;
  timberAccents: TimberAccent[];
  privacyScreenLf: number;
  timberStepCount: number;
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
  timberAccents: TimberAccent[];
  privacyScreenLf: number;
  timberStepCount: number;
}

interface RangeLine {
  label: string;
  detail: string;
  low: number;
  high: number;
}

function areaBand(sqft: number, lowRate: number, highRate: number, floor: boolean): [number, number] {
  const [low, high] = band(sqft * lowRate, sqft * highRate);
  if (!floor) return [low, high];
  return [Math.max(low, MOBILIZATION_LOW), Math.max(high, MOBILIZATION_HIGH)];
}

export function calculateEstimate(input: EstimateInput): Estimate {
  const primary: StoneJob = isStoneJob(input.projectType)
    ? input.projectType
    : input.selectedJobs.find((job): job is StoneJob => isStoneJob(job)) ?? 'patio';
  const sqft = Math.max(20, Math.round(input.projectSqft || defaultSqftFor(primary)));
  const rate = stoneRate(input.stone);
  const accents = input.timberAccents.length > 0
    ? input.timberAccents
    : input.selectedJobs.filter((job): job is TimberAccent => isTimberAccent(job));
  const lines: RangeLine[] = [];
  const jobLabel = STONE_JOBS.find((job) => job.id === primary)?.label ?? primary;

  if (primary === 'patio' || primary === 'pathway') {
    const [low, high] = areaBand(sqft, rate.pavingLow, rate.pavingHigh, true);
    lines.push({
      label: `${rate.id} ${jobLabel.toLowerCase()}`,
      detail: `${sqft} sq ft installed, materials, labour, and base`,
      low,
      high,
    });
  } else if (primary === 'retaining_wall') {
    const [low, high] = areaBand(sqft, rate.wallLow, rate.wallHigh, true);
    lines.push({
      label: `${rate.id} retaining wall`,
      detail: `${sqft} sq ft of face, including drainage allowance. Engineering over 4 ft is extra.`,
      low,
      high,
    });
  } else if (primary === 'garden_beds') {
    const [low, high] = areaBand(sqft, rate.wallLow * GARDEN_FACTOR, rate.wallHigh * GARDEN_FACTOR, true);
    lines.push({
      label: `${rate.id} garden beds`,
      detail: `${sqft} sq ft of bed-wall face`,
      low,
      high,
    });
  } else if (primary === 'stone_steps') {
    const [low, high] = areaBand(sqft, rate.stepLow || rate.pavingLow, rate.stepHigh || rate.pavingHigh, true);
    lines.push({
      label: `${rate.id} steps`,
      detail: `${sqft} sq ft of treads and risers`,
      low,
      high,
    });
  } else if (primary === 'firepit') {
    const [pitLow, pitHigh] = band(FIREPIT_LOW, FIREPIT_HIGH);
    const [apronLow, apronHigh] = areaBand(sqft, rate.pavingLow, rate.pavingHigh, false);
    lines.push({ label: 'Stone fire pit', detail: 'Masonry ring, cap, and base', low: pitLow, high: pitHigh });
    lines.push({ label: `${rate.id} apron`, detail: `${sqft} sq ft around the pit`, low: apronLow, high: apronHigh });
  } else if (primary === 'outdoor_kitchen') {
    const [kitLow, kitHigh] = band(KITCHEN_LOW, KITCHEN_HIGH);
    const [veneerLow, veneerHigh] = areaBand(sqft, rate.wallLow, rate.wallHigh, false);
    lines.push({
      label: 'Grill, frame, and counter',
      detail: input.kitchenLayout,
      low: kitLow,
      high: kitHigh,
    });
    lines.push({ label: `${rate.id} veneer`, detail: `${sqft} sq ft on the island`, low: veneerLow, high: veneerHigh });
    if (input.kitchenLayout === L_KITCHEN) {
      const [extraLow, extraHigh] = band(KITCHEN_L_LOW, KITCHEN_L_HIGH);
      lines.push({ label: 'L-shaped bar', detail: 'Extra counter and stone', low: extraLow, high: extraHigh });
    }
  } else if (primary === 'fireplace') {
    const [boxLow, boxHigh] = band(FIREPLACE_LOW, FIREPLACE_HIGH);
    const [veneerLow, veneerHigh] = areaBand(sqft, rate.wallLow, rate.wallHigh, false);
    lines.push({ label: 'Firebox and structure', detail: 'One outdoor fireplace', low: boxLow, high: boxHigh });
    lines.push({ label: `${rate.id} face`, detail: `${sqft} sq ft of stone`, low: veneerLow, high: veneerHigh });
    if (input.mantel !== NO_MANTEL) {
      const [mantelLow, mantelHigh] = band(MANTEL_LOW, MANTEL_HIGH);
      lines.push({ label: `Mantel — ${input.mantel}`, detail: 'Beam and install', low: mantelLow, high: mantelHigh });
    }
    if (input.hearth !== NO_HEARTH) {
      const [hearthLow, hearthHigh] = band(HEARTH_LOW, HEARTH_HIGH);
      lines.push({ label: `Hearth — ${input.hearth}`, detail: 'Slab, cut, and set', low: hearthLow, high: hearthHigh });
    }
  }

  let addOnTotal = 0;
  if (input.craft !== 'timber') {
    for (const accent of accents) {
      if (accent === 'pergola') {
        const [low, high] = band(PERGOLA_LOW, PERGOLA_HIGH);
        lines.push({ label: `Cedar pergola — ${input.timberType}`, detail: 'About a 12×14 ft open structure, posts and footings', low, high });
        addOnTotal += Math.round((low + high) / 2);
      } else if (accent === 'gazebo') {
        const [low, high] = band(GAZEBO_LOW, GAZEBO_HIGH);
        lines.push({ label: `Cedar gazebo — ${input.timberType}`, detail: 'Modest solid-roof pavilion and footings', low, high });
        addOnTotal += Math.round((low + high) / 2);
      } else if (accent === 'privacy_screen') {
        const length = Math.max(4, Math.round(input.privacyScreenLf || 16));
        const [low, high] = band(length * SCREEN_LOW_PER_LF, length * SCREEN_HIGH_PER_LF);
        lines.push({ label: 'Cedar privacy screen', detail: `${length} linear ft, about 6 ft tall`, low, high });
        addOnTotal += Math.round((low + high) / 2);
      } else if (accent === 'timber_steps') {
        const steps = Math.max(1, Math.round(input.timberStepCount || 4));
        const [low, high] = band(steps * TIMBER_STEP_LOW, steps * TIMBER_STEP_HIGH);
        lines.push({ label: `Cedar steps — ${input.timberType}`, detail: `${steps} steps`, low, high });
        addOnTotal += Math.round((low + high) / 2);
      } else if (accent === 'timber_bench') {
        const [low, high] = band(BENCH_LOW, BENCH_HIGH);
        lines.push({ label: `Cedar bench — ${input.timberType}`, detail: 'Built-in bench at the stone', low, high });
        addOnTotal += Math.round((low + high) / 2);
      }
    }
  }

  const low = lines.reduce((sum, line) => sum + line.low, 0);
  const high = lines.reduce((sum, line) => sum + line.high, 0);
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
  if (high >= 50000) return `${money(low)} – ${money(high)}`;
  return `${money(low)} – ${money(high)}`;
}

export const ESTIMATE_DISCLAIMER =
  'This is an estimate to plan the design. The final quote is confirmed after a site visit. It does not include GST, permits, or engineering for walls over 4 ft. A 6% design and reservation deposit is added when the bid is confirmed, and it is credited in full toward the project.';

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
    stone: 'BC Basalt',
    pavingType: 'BC Basalt',
    kitchenLayout: '8ft Straight Stone Island with Built-in Grill',
    countertopType: 'Flamed Black Granite',
    mantel: 'Live-Edge Western Red Cedar',
    hearth: 'Flamed Black Basalt Slab',
    timberType: 'Live-Edge Western Red Cedar',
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
  const accent = TIMBER_ACCENTS.find((item) => item.id === pt);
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
    case 'harmony': return 'Harmonized mix';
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
