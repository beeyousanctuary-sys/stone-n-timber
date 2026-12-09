/**
 * Stone and timber rates for Greater Victoria and Metro Vancouver, 2026.
 * CAD, installed. Components must not hard-code these numbers.
 * See docs/pricing.md for the sources. Fees and deposits are not in this file.
 */

export type StoneUseId = 'flagstone' | 'wall' | 'veneer' | 'tread' | 'indoor_veneer' | 'hearth';

export interface StoneRateNumbers {
  id: string;
  use: StoneUseId;
  thumbnail: string;
  note: string;
  /** CAD per square foot, low and high. Hearth slabs are priced as a piece, so both are 0. */
  low: number;
  high: number;
}

export const STONE_RATE_NUMBERS: StoneRateNumbers[] = [
  { id: 'BC Basalt Flagstone', use: 'flagstone', thumbnail: '/stones/basalt-flagstone.jpg', note: 'Squamish-corridor basalt, sold as flagstone and stepping stone.', low: 58, high: 82 },
  { id: 'Rundle Flagstone', use: 'flagstone', thumbnail: '/stones/rundle-flagstone.jpg', note: 'Buff Canmore sandstone. BC yards bring it in for patios. Not an Island quarry.', low: 48, high: 74 },
  { id: 'San Juan Slate Flagstone', use: 'flagstone', thumbnail: '/stones/slate-flagstone.jpg', note: 'Canadian slate flagstone stocked with the other patio stone.', low: 52, high: 80 },
  { id: 'Mica Sandstone Flagstone', use: 'flagstone', thumbnail: '/stones/mica-sandstone.jpg', note: 'Gold and brown mica flagstone (the Cowboy Coffee, Gold Rush, and Sockeye family).', low: 46, high: 72 },
  { id: 'Haddington Island Flagstone', use: 'flagstone', thumbnail: '/stones/haddington-flagstone.jpg', note: 'Warm grey andesite. A specialty order through Adera in Burnaby, not a yard pallet.', low: 78, high: 115 },
  { id: 'BC Basalt Wall Rock', use: 'wall', thumbnail: '/stones/basalt-wall.jpg', note: 'Split basalt wallstone quarried in southwest B.C., for walls and beds.', low: 68, high: 112 },
  { id: 'Coastal Granite', use: 'wall', thumbnail: '/stones/granite-boulders.jpg', note: 'Local granite boulders from the Squamish corridor and Hardy Island granite.', low: 75, high: 125 },
  { id: 'BC Fieldstone & River Rock', use: 'wall', thumbnail: '/stones/river-rock.jpg', note: 'Rounded south-coast river rock and fieldstone for dry-stack walls and beds.', low: 55, high: 95 },
  { id: 'Haddington Island Ashlar', use: 'wall', thumbnail: '/stones/haddington-ashlar.jpg', note: 'Cut andesite blocks. Specialty architectural order, not a landscape-yard pallet.', low: 98, high: 160 },
  { id: 'Basalt Thin Veneer', use: 'veneer', thumbnail: '/stones/basalt-veneer.jpg', note: 'Thin dark basalt ledgestone for a fireplace or kitchen face.', low: 48, high: 78 },
  { id: 'Slate Ledger Veneer', use: 'veneer', thumbnail: '/stones/slate-veneer.jpg', note: 'Thin slate ledges for a surround.', low: 46, high: 76 },
  { id: 'Granite Thin Veneer', use: 'veneer', thumbnail: '/stones/granite-veneer.jpg', note: 'Thin speckled granite face.', low: 52, high: 84 },
  { id: 'Cultured Stone Veneer', use: 'veneer', thumbnail: '/stones/cultured-veneer.jpg', note: 'Manufactured veneer from building suppliers. Cladding only, not a structural wall.', low: 36, high: 58 },
  { id: 'Match the flagstone', use: 'tread', thumbnail: '/stones/basalt-treads.jpg', note: 'Steps cut from the same flagstone as your patio or path, so everything matches.', low: 90, high: 135 },
  { id: 'Concrete', use: 'tread', thumbnail: '/stones/concrete-steps.jpg', note: 'Poured or precast concrete steps. A little less than stone.', low: 75, high: 115 },
  { id: 'BC Fieldstone Veneer', use: 'indoor_veneer', thumbnail: '/stones/river-rock.jpg', note: 'Thin fieldstone veneer for an indoor fireplace wall.', low: 55, high: 85 },
  { id: 'Rundle Thin Veneer', use: 'indoor_veneer', thumbnail: '/stones/rundle-flagstone.jpg', note: 'Thin buff Rundle ledges for an indoor surround.', low: 48, high: 78 },
  { id: 'Granite Hearth Slab', use: 'hearth', thumbnail: '/stones/granite-treads.jpg', note: 'A sawn granite slab for an indoor hearth.', low: 0, high: 0 },
];

/** Flat piece prices. Medium is this price; other sizes scale from it. */
export const TIMBER_FLAT = {
  pergola: { low: 7500, high: 14000, mediumWidthFt: 12, mediumLengthFt: 12 },
  gazebo: { low: 12000, high: 25000, mediumWidthFt: 12, mediumLengthFt: 12 },
  bench: { low: 1400, high: 2800, mediumLengthFt: 6 },
} as const;

/** Already a unit rate. Do not treat these as flat piece prices. */
export const SCREEN_RATE_PER_LF = { low: 95, high: 145 } as const;
export const TIMBER_STEP_RATE = { low: 400, high: 750 } as const;

export const FIXED_ALLOWANCES = {
  firepit: [3200, 6400],
  kitchen: [6500, 12000],
  kitchenReturn: [2000, 3500],
  fireplace: [6500, 12000],
  outdoorMantel: [900, 1600],
  outdoorHearth: [1100, 1800],
  indoorDemo: [800, 2500],
  hearthFlush: [1200, 2200],
  hearthRaised: [2400, 4200],
  shelves: [450, 950],
  nooks: [800, 1800],
  fullbedSupport: [800, 1800],
  mobilization: [1800, 2800],
} as const;

export const INDOOR_STYLE_RATES = {
  ashlar: { low: 72, high: 115 },
  fullbed: { low: 90, high: 145 },
  fieldstoneFloor: { low: 55, high: 85 },
} as const;

export const MANTEL_STYLE_RATES = {
  live_edge: [1600, 3200],
  rustic: [900, 2000],
  squared: [1100, 2400],
} as const;

export const INDOOR_HEARTH_RATES = {
  s: [1200, 1800],
  m: [1800, 2600],
  l: [2600, 3500],
  custom: [1800, 2600],
} as const;

export const GARDEN_BED_FACTOR = 0.75;

/**
 * Brian's installed rates (CAD, before GST). Estimates use low and high; mid is stored for reference and not used yet.
 * Patio, walkway, retaining wall, garden beds and stone steps have a $1,800–$2,800 job minimum (mobilization).
 */
export const INSTALLED_RATES = {
  patio: { low: 33, mid: 50, high: 70 },
  walkway: { low: 33, mid: 52, high: 72 },
  stoneVeneer: { low: 33, mid: 52, high: 82 },
  retainingWall: { low: 30, mid: 60, high: 85 },
  gardenBed: { low: 28, mid: 55, high: 75 },
  indoorReface: { low: 40, mid: 65, high: 100 },
  outdoorKitchen: { low: 65, mid: 105, high: 165 },
  stoneStepsPerStep: { low: 425, mid: 725, high: 1225 },
  outdoorFireplace: { low: 8500, mid: 14000, high: 20000 },
} as const;
