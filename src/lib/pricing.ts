import { computeCommission, dollarsToCents, centsToDollars, STONE_TIMBER_FEE } from './commissionMath';

// ============================================================ //
// CORE CRAFT & PROJECT TYPE SYSTEM                            //
// ============================================================ //

// Unified craft mode — replaces separate Craft + CraftBalance
export type CraftMode = 'stone' | 'timber' | 'harmony';

// Flow mode: automatic (Design For Me) or manual (Design Myself)
export type DesignMode = 'auto' | 'custom';

// Legacy compat for CraftBalance mapping
export type CraftBalance = 'pure_stone' | 'pure_timber' | 'harmony';
export type Craft = 'stone' | 'timber';

// Unified job types — multi-select capable
export type JobType = 'fireplace' | 'patio' | 'outdoor_kitchen' | 'pergola' | 'retaining_wall' | 'garden_beds';
export type StoneProjectType = 'fireplace' | 'patio' | 'outdoor_kitchen' | 'retaining_wall';
export type TimberProjectType = 'pergola' | 'gazebo' | 'deck' | 'portico';
export type ProjectType = StoneProjectType | TimberProjectType;

// Stone types for vertical wall veneer
export type StoneType = 'Modern Basalt Ledgestone' | 'Rustic Island Fieldstone' | 'Fluted Porcelain Slab' | 'Cultured Split-Face';

// Paving stone types for horizontal patio surfaces
export type PavingType = 'Charcoal Riven Slate' | 'Golden Harvest Flagstone' | 'Blue Mountain Basalt Pavers' | 'Granite Cobblestone Borders';

export type KitchenLayout = '6ft Straight Stone Island with Built-in Grill' | '8ft Straight Stone Island with Built-in Grill' | 'L-Shaped Kitchen with Bar Seating & Stone Veneer';
export type CountertopType = 'Flamed Black Granite' | 'Poured Concrete Counter';
export type MantelType = 'Rough-Sawn Douglas Fir (6x8)' | 'Live-Edge Western Red Cedar' | 'Modern Boxed White Oak' | 'Full Stone / No Mantel';
export type HearthType = 'Flamed Black Basalt Slab' | 'Raised Slate Ledger' | 'None / Flush Floor';
export type TimberType = 'Rough-Sawn Douglas Fir' | 'Live-Edge Western Red Cedar' | 'Modern Boxed White Oak';
export type ColorProfile = 'Coastal Charcoal / Basalt' | 'Warm Island Amber & Earth' | 'Glacier White & Mist' | 'Natural Pacific Driftwood';
export type StoneProfilePreference = 'Charcoal Riven Slate (Dark Charcoal / Black)' | 'Vancouver Island Basalt (Deep Grey with Earth Tones)' | 'Warm Sandstone / Buff Quartzite (Gold, Tan & Cream)' | 'Blue-Grey Granite Ledgestone' | 'Open to Trades Recommendation';
export type TimberTone = 'Natural Cedar' | 'Deep Espresso Fir' | 'Weathered Driftwood Grey' | 'Clear Coat Douglas Fir';

export type BudgetTier = 'tier1' | 'tier2' | 'tier3';

export interface BudgetTierInfo {
  id: BudgetTier;
  label: string;
  range: string;
  blurb: string;
}

export const BUDGET_TIERS: BudgetTierInfo[] = [
  { id: 'tier1', label: 'Foundation Craft', range: '$3.5k - $7k', blurb: 'One focused feature with quality materials and careful detailing' },
  { id: 'tier2', label: 'Signature', range: '$7k - $14k', blurb: 'A complete feature build with premium materials and detailing' },
  { id: 'tier3', label: 'Luxury Estate Build', range: '$16k - $28k+', blurb: 'A fully integrated estate transformation with multiple features' },
];

const JOB_BASELINE_RANGES: Record<JobType, [number, number]> = {
  fireplace: [7000, 14000],
  patio: [6000, 11000],
  outdoor_kitchen: [6500, 12000],
  pergola: [7000, 14000],
  retaining_wall: [3500, 6000],
  garden_beds: [3500, 6000],
};

export function getDynamicBudgetTiers(selectedJobs: JobType[]): BudgetTierInfo[] {
  if (selectedJobs.length >= 3) {
    return [{ id: 'tier3', label: 'Full Architectural Estate', range: '$25k - $45k+', blurb: 'A complete multi-feature architectural estate package' }];
  }
  if (selectedJobs.length === 2) {
    return [
      { id: 'tier2', label: 'Signature Build', range: '$12k - $18k', blurb: 'A coordinated two-feature build with realistic trade scope' },
      { id: 'tier3', label: 'Luxury Estate Package', range: '$18k - $30k+', blurb: 'Two premium features with upgraded materials and detailing' },
    ];
  }
  const job = selectedJobs[0];
  const baseline = job ? JOB_BASELINE_RANGES[job] : JOB_BASELINE_RANGES.patio;
  return [
    { ...BUDGET_TIERS[0], range: `${Math.round(baseline[0] / 1000 * 2) / 2}k - $7k` },
    BUDGET_TIERS[1],
  ];
}

export function normalizeBudgetTier(tier: BudgetTier, selectedJobs: JobType[]): BudgetTier {
  const available = getDynamicBudgetTiers(selectedJobs);
  return available.some((option) => option.id === tier) ? tier : available[0].id;
}

export function dynamicBudgetRange(tier: BudgetTier, selectedJobs: JobType[]): [number, number] {
  if (selectedJobs.length >= 3) return [25000, 45000];
  if (selectedJobs.length === 2) return tier === 'tier3' ? [18000, 30000] : [12000, 18000];
  return tier === 'tier1' ? [3500, 7000] : [7000, 14000];
}

export type CrossCraftAddOn = 'none' | 'timber_mantel' | 'timber_pergola' | 'stone_wraps';

// Legacy compat
export type Category = Craft;
export type LeadStatus = 'pending_mason' | 'approved_by_mason' | 'accepted_by_client' | 'deposit_paid';

// ============================================================ //
// JOB TYPE CONFIG (multi-select)                              //
// ============================================================ //

export const JOB_TYPES: { id: JobType; label: string; icon: string; craft: 'stone' | 'timber' | 'both' }[] = [
  { id: 'fireplace', label: 'Fireplace', icon: 'flame', craft: 'stone' },
  { id: 'patio', label: 'Slate Patio', icon: 'patio', craft: 'stone' },
  { id: 'outdoor_kitchen', label: 'BBQ Kitchen', icon: 'kitchen', craft: 'stone' },
  { id: 'pergola', label: 'Timber Pergola', icon: 'pergola', craft: 'timber' },
  { id: 'retaining_wall', label: 'Curved Stone Seat-Wall / Retaining Wall', icon: 'wall', craft: 'stone' },
  { id: 'garden_beds', label: 'Raised Garden Beds', icon: 'beds', craft: 'stone' },
];

export const STONE_PROJECT_TYPES: { id: StoneProjectType; label: string; icon: string }[] = [
  { id: 'fireplace', label: 'Fireplace & Wall Veneer', icon: 'flame' },
  { id: 'patio', label: 'Flagstone / Slate Patio', icon: 'trees' },
  { id: 'outdoor_kitchen', label: 'Outdoor Stone Kitchen', icon: 'flame' },
  { id: 'retaining_wall', label: 'Natural Retaining Wall', icon: 'hammer' },
];

export const TIMBER_PROJECT_TYPES: { id: TimberProjectType; label: string; icon: string }[] = [
  { id: 'pergola', label: 'Cedar / Fir Pergola', icon: 'trees' },
  { id: 'gazebo', label: 'Heavy Timber Gazebo / Pavilion', icon: 'trees' },
  { id: 'deck', label: 'Floating Architectural Deck', icon: 'trees' },
  { id: 'portico', label: 'Timber Portico / Entryway', icon: 'trees' },
];

export const STONE_OPTIONS: { label: StoneType; thumbnail: string }[] = [
  { label: 'Modern Basalt Ledgestone', thumbnail: '/stone-basalt.webp' },
  { label: 'Rustic Island Fieldstone', thumbnail: '/stone-fieldstone.webp' },
  { label: 'Fluted Porcelain Slab', thumbnail: '/stone-porcelain.webp' },
  { label: 'Cultured Split-Face', thumbnail: '/stone-cultured.webp' },
];

export const PAVING_OPTIONS: { label: PavingType; thumbnail: string }[] = [
  { label: 'Charcoal Riven Slate', thumbnail: '/stone-basalt.webp' },
  { label: 'Golden Harvest Flagstone', thumbnail: '/stone-fieldstone.webp' },
  { label: 'Blue Mountain Basalt Pavers', thumbnail: '/stone-porcelain.webp' },
  { label: 'Granite Cobblestone Borders', thumbnail: '/stone-cultured.webp' },
];

export const KITCHEN_STONE_OPTIONS: { label: StoneType; thumbnail: string }[] = [
  { label: 'Modern Basalt Ledgestone', thumbnail: '/stone-basalt.webp' },
  { label: 'Rustic Island Fieldstone', thumbnail: '/stone-fieldstone.webp' },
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

// ============================================================ //
// ESTIMATE TYPES (with audit support)                         //
// ============================================================ //

export interface EstimateLineItem {
  label: string;
  detail: string;
  amount: number;
}

export interface Estimate {
  lineItems: EstimateLineItem[];
  materials: number;
  labor: number;
  prep: number;
  total: number;
  sqft: number;
  cornerLinearFt: number;
  addOnTotal: number;
  audited?: boolean;
}

// Image-audited line item from Gemini Vision quantity surveyor
export interface AuditedLineItem {
  description: string;
  quantity: string;
  cost: number;
}

// Result from the Actor-Critic verification loop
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
  claimingMason?: {
    name: string;
    company: string;
    phone?: string;
  };
  masonBid?: MasonBid;
}

// ============================================================ //
// MASON BID — Pre-filled interactive estimating desk           //
// ============================================================ //

/** @deprecated use STONE_TIMBER_FEE / computeCommission — kept as 0.06 for any remaining callers. */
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

export function defaultBidLineItems(vr: VerificationResult | undefined, fallback: Estimate): BidLineItem[] {
  if (vr && vr.lineItems.length > 0) {
    return vr.lineItems.map((li, i) => ({
      id: `bid-${i}`,
      label: li.description,
      detail: li.quantity,
      amount: li.cost,
    }));
  }
  return fallback.lineItems.map((li, i) => ({
    id: `bid-${i}`,
    label: li.label,
    detail: li.detail,
    amount: li.amount,
  }));
}

export function sumBidLineItems(items: BidLineItem[]): number {
  return items.reduce((sum, item) => sum + item.amount, 0);
}

// ============================================================ //
// VANCOUVER ISLAND INSTALLED RATES (BC 2026)                  //
// ============================================================ //

const STONE_RATE_PER_SQFT: Record<StoneType, number> = {
  'Modern Basalt Ledgestone': 95,
  'Rustic Island Fieldstone': 95,
  'Fluted Porcelain Slab': 80,
  'Cultured Split-Face': 70,
};

const CORNER_RATE_PER_LF = 50;
const MANTEL_FLAT = 950;
const HEARTH_FLAT = 1250;
const STONE_POST_WRAP_PER_BASE = 450;

export const PAVING_RATE_PER_SQFT: Record<PavingType, number> = {
  'Charcoal Riven Slate': 42,
  'Golden Harvest Flagstone': 42,
  'Blue Mountain Basalt Pavers': 48,
  'Granite Cobblestone Borders': 55,
};

const PATIO_EXCAVATION_PER_SQFT = 12;
const PATIO_MATERIAL_PER_SQFT = 16;
const PATIO_INSTALL_PER_SQFT = 14;

const PATIO_TIER_SQFT: Record<BudgetTier, number> = { tier1: 140, tier2: 220, tier3: 280 };
const PATIO_SITTING_WALL_LF: Record<BudgetTier, number> = { tier1: 0, tier2: 16, tier3: 16 };
const SITTING_WALL_RATE_PER_LF = 145;

const KITCHEN_FRAME_PREP: Record<BudgetTier, number> = { tier1: 1800, tier2: 2200, tier3: 2800 };
const KITCHEN_STONE_SQFT: Record<BudgetTier, number> = { tier1: 30, tier2: 50, tier3: 65 };
const KITCHEN_GRILL_PACKAGE: Record<BudgetTier, number> = { tier1: 2800, tier2: 3200, tier3: 3800 };
const KITCHEN_GRANITE_COUNTER = 2400;
const KITCHEN_CONCRETE_COUNTER = 1400;
const KITCHEN_LSHAPE_UPCHARGE = 1800;

const PERGOLA_PRICE: Record<BudgetTier, number> = { tier1: 4800, tier2: 6800, tier3: 9500 };

// Raised garden bed pricing
const GARDEN_BED_PRICE: Record<BudgetTier, number> = { tier1: 1200, tier2: 2800, tier3: 4800 };
const GARDEN_BED_LINEAR_FT: Record<BudgetTier, number> = { tier1: 12, tier2: 24, tier3: 40 };
const GARDEN_BED_RATE_PER_LF = 95;

// Retaining wall tier sizing
const RETAINING_WALL_SQFT: Record<BudgetTier, number> = { tier1: 45, tier2: 80, tier3: 140 };
const RETAINING_WALL_LF: Record<BudgetTier, number> = { tier1: 10, tier2: 20, tier3: 35 };

interface FireplaceScope {
  sqft: number;
  cornerLinearFt: number;
  includesHearth: boolean;
  includesMantel: boolean;
  includesHearthBench: boolean;
}

function fireplaceScopeForTier(tier: BudgetTier): FireplaceScope {
  switch (tier) {
    case 'tier1': return { sqft: 30, cornerLinearFt: 0, includesHearth: false, includesMantel: true, includesHearthBench: false };
    case 'tier2': return { sqft: 65, cornerLinearFt: 12, includesHearth: true, includesMantel: true, includesHearthBench: false };
    case 'tier3': return { sqft: 120, cornerLinearFt: 24, includesHearth: true, includesMantel: true, includesHearthBench: true };
  }
}

export const TIMBER_BASE_PRICE: Record<TimberProjectType, Record<BudgetTier, number>> = {
  pergola: { tier1: 4800, tier2: 6800, tier3: 9500 },
  gazebo: { tier1: 6500, tier2: 8800, tier3: 13500 },
  deck: { tier1: 3500, tier2: 5800, tier3: 9200 },
  portico: { tier1: 2800, tier2: 4500, tier3: 7200 },
};

const NO_MANTEL: MantelType = 'Full Stone / No Mantel';
const NO_HEARTH: HearthType = 'None / Flush Floor';

// ============================================================ //
// AUTO-SELECT: AI-driven material matching for PNW            //
// ============================================================ //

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

export function autoSelectMaterials(mode: CraftMode, tier: BudgetTier, detectedProjectType: ProjectType): AutoSelection {
  const isHarmony = mode === 'harmony';
  const isPureTimber = mode === 'timber';

  const base: AutoSelection = {
    craft: isPureTimber ? 'timber' : 'stone',
    projectType: detectedProjectType,
    stone: tier === 'tier1' ? 'Modern Basalt Ledgestone' : 'Rustic Island Fieldstone',
    pavingType: tier === 'tier1' ? 'Charcoal Riven Slate' : 'Golden Harvest Flagstone',
    kitchenLayout: tier === 'tier1' ? '6ft Straight Stone Island with Built-in Grill' : 'L-Shaped Kitchen with Bar Seating & Stone Veneer',
    countertopType: 'Flamed Black Granite',
    mantel: tier === 'tier1' ? 'Rough-Sawn Douglas Fir (6x8)' : 'Live-Edge Western Red Cedar',
    hearth: tier === 'tier1' ? 'None / Flush Floor' : 'Flamed Black Basalt Slab',
    timberType: 'Rough-Sawn Douglas Fir',
    colorProfile: 'Coastal Charcoal / Basalt',
    crossCraftAddOn: 'none',
  };

  if (isHarmony) {
    base.craft = 'stone';
    if (detectedProjectType === 'fireplace') {
      base.crossCraftAddOn = 'timber_mantel';
    } else if (detectedProjectType === 'patio' || detectedProjectType === 'outdoor_kitchen') {
      base.crossCraftAddOn = tier === 'tier3' ? 'timber_pergola' : 'none';
    }
  }

  if (isPureTimber) {
    base.craft = 'timber';
    base.projectType = detectedProjectType as TimberProjectType;
    if (tier === 'tier3') base.crossCraftAddOn = 'stone_wraps';
  }

  return base;
}

// ============================================================ //
// MULTI-JOB ESTIMATE CALCULATOR                                //
// ============================================================ //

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
}

function calcFireplace(input: EstimateInput): { items: EstimateLineItem[]; mat: number; lab: number; prep: number; sqft: number; corners: number } {
  const { stone, mantel, hearth, budget } = input;
  const scope = fireplaceScopeForTier(budget);
  const stoneRate = STONE_RATE_PER_SQFT[stone];
  const faceStoneTotal = stoneRate * scope.sqft;
  const cornerTotal = scope.cornerLinearFt * CORNER_RATE_PER_LF;
  const items: EstimateLineItem[] = [{ label: stone, detail: `${scope.sqft} sq ft @ $${stoneRate}/sq ft installed`, amount: faceStoneTotal }];

  if (scope.cornerLinearFt > 0) {
    items.push({ label: 'Corner Pieces', detail: `${scope.cornerLinearFt} linear ft @ $${CORNER_RATE_PER_LF}/lf`, amount: cornerTotal });
  }

  const mantelCost = scope.includesMantel && mantel !== NO_MANTEL ? MANTEL_FLAT : 0;
  const hearthCost = scope.includesHearth && hearth !== NO_HEARTH ? HEARTH_FLAT : 0;
  if (mantelCost > 0) items.push({ label: `Mantel — ${mantel}`, detail: 'Beam, corbels & install', amount: mantelCost });
  if (hearthCost > 0) items.push({ label: `Hearth — ${hearth}`, detail: 'Slab, cut & set', amount: hearthCost });

  let mat = Math.round(faceStoneTotal * 0.45) + Math.round(cornerTotal * 0.4) + mantelCost + hearthCost;
  let lab = Math.round(faceStoneTotal * 0.55) + Math.round(cornerTotal * 0.6);
  const prep = Math.round(scope.sqft * 12 + (scope.sqft > 80 ? 800 : 400));
  items.push({ label: 'Prep / Lath / Waterproofing', detail: scope.sqft > 80 ? 'Includes scaffolding' : 'Scratch coat & moisture barrier', amount: prep });

  if (scope.includesHearthBench) {
    const benchCost = 1800;
    items.push({ label: 'Integrated Hearth Bench', detail: 'Stone bench with seating cushion area', amount: benchCost });
    mat += Math.round(benchCost * 0.5);
    lab += Math.round(benchCost * 0.5);
  }

  return { items, mat, lab, prep, sqft: scope.sqft, corners: scope.cornerLinearFt };
}

function calcPatio(input: EstimateInput): { items: EstimateLineItem[]; mat: number; lab: number; prep: number; sqft: number; corners: number } {
  const { pavingType, budget, timberType, crossCraftAddOn } = input;
  const patioSqft = PATIO_TIER_SQFT[budget];
  const wallLf = PATIO_SITTING_WALL_LF[budget];
  const excavation = PATIO_EXCAVATION_PER_SQFT * patioSqft;
  const pavingMaterials = PATIO_MATERIAL_PER_SQFT * patioSqft;
  const pavingInstall = PATIO_INSTALL_PER_SQFT * patioSqft;

  const items: EstimateLineItem[] = [
    { label: 'Excavation, Sub-base & Compaction', detail: `${patioSqft} sq ft @ $${PATIO_EXCAVATION_PER_SQFT}/sq ft`, amount: excavation },
    { label: `${pavingType} Materials & Sand`, detail: `${patioSqft} sq ft @ $${PATIO_MATERIAL_PER_SQFT}/sq ft`, amount: pavingMaterials },
    { label: 'Masonry Installation & Polymeric Jointing', detail: `${patioSqft} sq ft @ $${PATIO_INSTALL_PER_SQFT}/sq ft`, amount: pavingInstall },
  ];

  let mat = pavingMaterials;
  let lab = pavingInstall;
  const prep = excavation;

  if (wallLf > 0) {
    const wallCost = wallLf * SITTING_WALL_RATE_PER_LF;
    items.push({ label: 'Curved Stone Sitting Wall', detail: `${wallLf} linear ft @ $${SITTING_WALL_RATE_PER_LF}/lf installed`, amount: wallCost });
    mat += Math.round(wallCost * 0.45);
    lab += Math.round(wallCost * 0.55);
  }

  if (crossCraftAddOn === 'timber_pergola') {
    const pergolaCost = PERGOLA_PRICE[budget];
    items.push({ label: `Heavy Timber Pergola — ${timberType}`, detail: 'Posts, beams, rafters & hardware', amount: pergolaCost });
    mat += Math.round(pergolaCost * 0.5);
    lab += Math.round(pergolaCost * 0.5);
  }

  return { items, mat, lab, prep, sqft: patioSqft, corners: 0 };
}

function calcOutdoorKitchen(input: EstimateInput): { items: EstimateLineItem[]; mat: number; lab: number; prep: number; sqft: number; corners: number } {
  const { stone, kitchenLayout, countertopType, budget, timberType, crossCraftAddOn } = input;
  const framePrep = KITCHEN_FRAME_PREP[budget];
  const stoneSqft = KITCHEN_STONE_SQFT[budget];
  const grillPkg = KITCHEN_GRILL_PACKAGE[budget];
  const stoneRate = STONE_RATE_PER_SQFT[stone];
  const stoneVeneerTotal = stoneRate * stoneSqft;
  const counterCost = countertopType === 'Flamed Black Granite' ? KITCHEN_GRANITE_COUNTER : KITCHEN_CONCRETE_COUNTER;
  const isLShape = kitchenLayout === 'L-Shaped Kitchen with Bar Seating & Stone Veneer';
  const layoutUpcharge = isLShape ? KITCHEN_LSHAPE_UPCHARGE : 0;

  const items: EstimateLineItem[] = [
    { label: 'Modular Frame & Cement Board Prep', detail: kitchenLayout, amount: framePrep },
    { label: `${stone} Veneer Wrap`, detail: `${stoneSqft} sq ft @ $${stoneRate}/sq ft`, amount: stoneVeneerTotal },
    { label: 'Stainless BBQ Grill & Access Doors', detail: budget === 'tier3' ? '36" premium grill, smoke hood & drawers' : '32" grill, smoke hood & drawers', amount: grillPkg },
    { label: `${countertopType} Countertop`, detail: 'Slab, cut, polish & install', amount: counterCost },
  ];
  if (layoutUpcharge > 0) items.push({ label: 'L-Shape Bar Seating Extension', detail: 'Additional counter & veneer', amount: layoutUpcharge });

  let mat = Math.round(stoneVeneerTotal * 0.45) + grillPkg + counterCost + layoutUpcharge;
  let lab = Math.round(stoneVeneerTotal * 0.55);

  if (crossCraftAddOn === 'timber_pergola') {
    const pergolaCost = PERGOLA_PRICE[budget];
    items.push({ label: `Timber Pergola Pavilion — ${timberType}`, detail: 'Posts, beams, rafters & hardware', amount: pergolaCost });
    mat += Math.round(pergolaCost * 0.5);
    lab += Math.round(pergolaCost * 0.5);
  }

  return { items, mat, lab, prep: framePrep, sqft: stoneSqft, corners: 0 };
}

function calcRetainingWall(input: EstimateInput): { items: EstimateLineItem[]; mat: number; lab: number; prep: number; sqft: number; corners: number } {
  const { stone, budget } = input;
  const wallSqft = RETAINING_WALL_SQFT[budget];
  const wallLf = RETAINING_WALL_LF[budget];
  const stoneRate = STONE_RATE_PER_SQFT[stone];
  const wallTotal = stoneRate * wallSqft;
  const prep = Math.round(wallSqft * 10 + 600);

  const items: EstimateLineItem[] = [
    { label: `${stone} Retaining Wall`, detail: `${wallSqft} sq ft (${wallLf} lf) @ $${stoneRate}/sq ft installed`, amount: wallTotal },
    { label: 'Excavation & Footing', detail: 'Trench, gravel base & drainage', amount: prep },
  ];

  return { items, mat: Math.round(wallTotal * 0.45), lab: Math.round(wallTotal * 0.55), prep, sqft: wallSqft, corners: 0 };
}

function calcGardenBeds(input: EstimateInput): { items: EstimateLineItem[]; mat: number; lab: number; prep: number; sqft: number; corners: number } {
  const { stone, budget } = input;
  const lf = GARDEN_BED_LINEAR_FT[budget];
  const totalPrice = GARDEN_BED_PRICE[budget];

  const items: EstimateLineItem[] = [
    { label: `Raised Stone Garden Beds — ${stone}`, detail: `${lf} linear ft @ $${GARDEN_BED_RATE_PER_LF}/lf installed`, amount: totalPrice },
  ];

  return { items, mat: Math.round(totalPrice * 0.45), lab: Math.round(totalPrice * 0.55), prep: 0, sqft: 0, corners: 0 };
}

function calcPergola(input: EstimateInput): { items: EstimateLineItem[]; mat: number; lab: number; prep: number; sqft: number; corners: number } {
  const { timberType, budget, stone, crossCraftAddOn } = input;
  const base = PERGOLA_PRICE[budget];
  const timberMat = Math.round(base * 0.5);
  const timberLab = Math.round(base * 0.4);
  const timberPrep = Math.round(base * 0.1);

  const items: EstimateLineItem[] = [
    { label: `Heavy Timber Pergola — ${timberType}`, detail: 'Posts, beams, rafters & hardware', amount: base },
    { label: 'Site Prep & Footings', detail: 'Concrete pads, post brackets & leveling', amount: timberPrep },
  ];

  let mat = timberMat;
  let lab = timberLab;

  if (crossCraftAddOn === 'stone_wraps') {
    const wrapCost = STONE_POST_WRAP_PER_BASE * 4;
    items.push({ label: `Stone Post Wraps — ${stone}`, detail: `4 post bases @ $${STONE_POST_WRAP_PER_BASE}/base`, amount: wrapCost });
    mat += Math.round(wrapCost * 0.45);
    lab += Math.round(wrapCost * 0.55);
  }

  return { items, mat, lab, prep: timberPrep, sqft: 0, corners: 0 };
}

export function calculateEstimate(input: EstimateInput): Estimate {
  const jobs = input.selectedJobs.length > 0 ? input.selectedJobs : [input.projectType as unknown as JobType];
  const allItems: EstimateLineItem[] = [];
  let materials = 0, labor = 0, prep = 0, sqft = 0, cornerLinearFt = 0, addOnTotal = 0;

  for (const job of jobs) {
    let result;
    switch (job) {
      case 'fireplace': result = calcFireplace(input); break;
      case 'patio': result = calcPatio(input); break;
      case 'outdoor_kitchen': result = calcOutdoorKitchen(input); break;
      case 'retaining_wall': result = calcRetainingWall(input); break;
      case 'garden_beds': result = calcGardenBeds(input); break;
      case 'pergola': result = calcPergola(input); break;
      default: continue;
    }
    allItems.push(...result.items);
    materials += result.mat;
    labor += result.lab;
    prep += result.prep;
    sqft += result.sqft;
    cornerLinearFt += result.corners;
  }

  if (input.crossCraftAddOn === 'timber_mantel' && jobs.includes('fireplace')) {
    addOnTotal += MANTEL_FLAT;
  }
  if (input.crossCraftAddOn === 'timber_pergola' && (jobs.includes('patio') || jobs.includes('outdoor_kitchen'))) {
    addOnTotal += PERGOLA_PRICE[input.budget];
  }
  if (input.crossCraftAddOn === 'stone_wraps' && jobs.includes('pergola')) {
    addOnTotal += STONE_POST_WRAP_PER_BASE * 4;
  }

  const total = materials + labor + prep;
  return { lineItems: allItems, materials, labor, prep, total, sqft, cornerLinearFt, addOnTotal };
}

// ============================================================ //
// IMAGE-AUDITED ESTIMATE BUILDER                               //
// ============================================================ //

export function buildAuditedEstimate(vr: VerificationResult): Estimate {
  const lineItems: EstimateLineItem[] = vr.lineItems.map((li) => ({
    label: li.description,
    detail: li.quantity,
    amount: li.cost,
  }));

  return {
    lineItems,
    materials: vr.materialsTotal,
    labor: vr.laborTotal,
    prep: vr.prepTotal,
    total: vr.grandTotal,
    sqft: 0,
    cornerLinearFt: 0,
    addOnTotal: 0,
    audited: true,
  };
}

export function constrainEstimateToBudget(estimate: Estimate, tier: BudgetTier, selectedJobs: JobType[]): Estimate {
  const [minimum, maximum] = dynamicBudgetRange(tier, selectedJobs);
  const total = Math.min(Math.max(estimate.total, minimum), maximum);
  if (total === estimate.total || estimate.lineItems.length === 0) return { ...estimate, total };

  const lineItems = [...estimate.lineItems];
  const lastItem = lineItems.length - 1;
  lineItems[lastItem] = { ...lineItems[lastItem], amount: Math.max(0, lineItems[lastItem].amount + total - estimate.total) };
  return { ...estimate, lineItems, total };
}

// ============================================================ //
// HELPERS                                                      //
// ============================================================ //

export function projectTypeLabel(pt: ProjectType): string {
  const stone = STONE_PROJECT_TYPES.find((s) => s.id === pt);
  if (stone) return stone.label;
  const timber = TIMBER_PROJECT_TYPES.find((t) => t.id === pt);
  if (timber) return timber.label;
  return pt;
}

export function jobTypeLabel(jt: JobType): string {
  const job = JOB_TYPES.find((j) => j.id === jt);
  return job ? job.label : jt;
}

export function budgetTierLabel(tier: BudgetTier): string {
  const t = BUDGET_TIERS.find((b) => b.id === tier);
  return t ? `${t.label} (${t.range})` : tier;
}

export function craftModeLabel(mode: CraftMode): string {
  switch (mode) {
    case 'stone': return 'Just Stone';
    case 'timber': return 'Just Timber';
    case 'harmony': return 'Harmonized Mix';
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
