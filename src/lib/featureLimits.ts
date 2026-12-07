/**
 * How many features one design can include.
 * Change these numbers here; the feature picker, its counter and its messages all read from this object.
 * Stone features are the chips in "Stone projects" (Patio, Pathway, Retaining wall, Stone steps, Fire pit,
 * Garden beds, Outdoor kitchen, Outdoor fireplace, House stone veneer, and indoors Fireplace reface and Hearth).
 * Timber accents are the chips in "Timber accents" (Pergola, Gazebo, Cedar privacy screen, Timber steps,
 * Timber bench, and indoors Timber mantel, Floating shelves, Built-in nooks).
 * Style, colour, size and material choices are not features and are never counted.
 * These limits only affect what can be picked in the form. They never block sending a brief.
 */
export const DESIGN_FEATURE_LIMITS = {
  maxTotal: 3,
  maxStone: 2,
  maxTimber: 1,
};

export const FEATURE_LIMIT_MESSAGE =
  'For the best results, we keep each design to a few features. If you want more, design and send them separately. Your builder will go through everything at the site visit.';

export interface FeatureLimitState {
  stone: number;
  timber: number;
  total: number;
  maxTotal: number;
  maxStone: number;
  maxTimber: number;
  totalReached: boolean;
  stoneCapReached: boolean;
  timberCapReached: boolean;
  /** An unselected stone feature cannot be added (stone cap or total reached). */
  blockStone: boolean;
  /** An unselected timber accent cannot be added (timber cap or total reached). */
  blockTimber: boolean;
}

export function featureLimitState(stone: number, timber: number): FeatureLimitState {
  const { maxTotal, maxStone, maxTimber } = DESIGN_FEATURE_LIMITS;
  const total = stone + timber;
  const totalReached = total >= maxTotal;
  const stoneCapReached = stone >= maxStone;
  const timberCapReached = timber >= maxTimber;
  return {
    stone,
    timber,
    total,
    maxTotal,
    maxStone,
    maxTimber,
    totalReached,
    stoneCapReached,
    timberCapReached,
    blockStone: totalReached || stoneCapReached,
    blockTimber: totalReached || timberCapReached,
  };
}

export const featureCountLabel = (state: FeatureLimitState): string =>
  `${state.total} of ${state.maxTotal} features used`;

export const stoneCapHint = (max: number): string =>
  `Up to ${max} stone feature${max === 1 ? '' : 's'} per design`;

export const timberCapHint = (max: number): string =>
  `Up to ${max} timber accent${max === 1 ? '' : 's'} per design`;

export const RENDER_TIP_EMAIL = 'stoneandtimbermarketplace@gmail.com';
