import { computeCommission, STONE_TIMBER_FEE } from '../src/lib/commissionMath.ts';
import { calculateEstimate, fitToBudget, scopeFromBand, OFFERED_CRAFT_MODES, stonesForJob, stoneForPalette, pavingVolumeFactor, type EstimateInput, type StoneJob, type StoneType, type TimberAccent } from '../src/lib/pricing.ts';
import { buildConceptPrompt } from '../supabase/functions/gemini-transform/prompt.ts';
import { reviewPhoto } from '../src/lib/photoCheck.ts';
import { designShareUrl } from '../src/lib/shareDesign.ts';
import { materialPrefsForLead } from '../supabase/functions/submit-lead/leadPrefs.ts';

function assertEqual(label: string, actual: number, expected: number) {
  if (actual !== expected) {
    throw new Error(`${label}: expected ${expected}, got ${actual}`);
  }
}

const quote = 1_200_000; // $12,000.00
const result = computeCommission(quote, STONE_TIMBER_FEE.clientBps, STONE_TIMBER_FEE.partnerBps);

assertEqual('clientFeeCents', result.clientFeeCents, 72_000);
assertEqual('partnerFeeCents', result.partnerFeeCents, 72_000);
assertEqual('clientTotalCents', result.clientTotalCents, 1_272_000);
assertEqual('depositCents', result.depositCents, 72_000);
assertEqual('dueCents', result.dueCents, 1_200_000);
assertEqual('grossCents', result.grossCents, 144_000);
assertEqual('partnerNetCents', result.partnerNetCents, 1_128_000);

if (STONE_TIMBER_FEE.founding !== false) throw new Error('founding rate must be off');
if (STONE_TIMBER_FEE.remit !== 'after_signing') throw new Error('remit must be after_signing');

console.log('acceptance-checks: $12,000 quote → 720/720/12,720/720/12,000/gross 1,440 OK');

function priceJob(job: StoneJob, sqft: number, stone: StoneType, accents: TimberAccent[] = []): ReturnType<typeof calculateEstimate> {
  const input: EstimateInput = {
    craft: 'stone',
    projectType: job,
    selectedJobs: [job, ...accents],
    stone,
    pavingType: stone,
    kitchenLayout: '8ft Straight Stone Island with Built-in Grill',
    countertopType: 'Flamed Black Granite',
    mantel: 'Full Stone / No Mantel',
    hearth: 'None / Flush Floor',
    timberType: 'Live-Edge Western Red Cedar',
    budget: 'tier2',
    crossCraftAddOn: 'none',
    projectSqft: sqft,
    projects: [],
    timberAccents: accents,
    privacyScreenLf: 16,
    timberStepCount: 4,
  };
  return calculateEstimate(input);
}

const patio = priceJob('patio', 250, 'BC Basalt Flagstone');
assertEqual('basalt patio low', patio.low, 14_500);
assertEqual('basalt patio high', patio.high, 20_500);

const estate = priceJob('patio', 600, 'Haddington Island Flagstone', ['gazebo']);
if (estate.high < 50_000) throw new Error(`large patio plus gazebo high was ${estate.high}, expected at least $50,000`);
if (!estate.lineItems.some((item) => item.label.toLowerCase().includes('gazebo'))) {
  throw new Error('gazebo accent missing from the estimate');
}

const walk = priceJob('pathway', 80, 'Mica Sandstone Flagstone');
if (walk.high >= 8_000) throw new Error('a short sandstone path should be able to price under $8k');

const large = priceJob('patio', 2000, 'BC Basalt Flagstone');
if (!(large.low < 2000 * 58)) throw new Error('a 2000 sq ft patio should receive the large-area adjustment');
if (pavingVolumeFactor(2000) !== 0.88) throw new Error('volume factor for 2000 sq ft');
if (pavingVolumeFactor(250) !== 1) throw new Error('a 250 sq ft patio keeps the full rate');

const offered = OFFERED_CRAFT_MODES.map((mode) => mode.id).join(',');
if (offered !== 'stone,harmony') throw new Error(`craft mix should be stone and harmony, got ${offered}`);
if (stonesForJob('patio').some((stone) => stone.use !== 'flagstone')) throw new Error('patio stones must be flagstone');
if (stonesForJob('stone_steps').some((stone) => stone.use !== 'tread')) throw new Error('steps must be slab treads');
if (!stonesForJob('fireplace').some((stone) => stone.id === 'Cultured Stone Veneer')) {
  throw new Error('cultured veneer should be available on a fireplace');
}
if (stoneForPalette('patio', 'dark', 'to15') !== 'BC Basalt Flagstone') throw new Error('dark palette on a small budget is basalt');
if (stoneForPalette('patio', 'dark', 'over50') !== 'BC Basalt Flagstone') throw new Error('dark flagstone stays basalt');
if (stoneForPalette('patio', 'warm', 'to15') !== 'Mica Sandstone Flagstone') throw new Error('warm palette on a small budget is the cheaper sandstone');
if (stoneForPalette('patio', 'warm', 'over50') !== 'Haddington Island Flagstone') throw new Error('a high warm budget can use Haddington flagstone');
if (stoneForPalette('retaining_wall', 'dark', 'to15') !== 'BC Basalt Wall Rock') throw new Error('a small budget stays on basalt wall rock');
if (stoneForPalette('retaining_wall', 'dark', 'over50') !== 'Coastal Granite') throw new Error('a high dark budget can use granite');

const scoped = buildConceptPrompt({
  craftMode: 'stone',
  projects: [{ label: 'patio', sqft: 250, stoneLabel: 'BC Basalt Flagstone', colour: 'dark charcoal, nearly black-grey' }],
  timberAccents: [],
  timberType: 'Live-Edge Western Red Cedar',
  timberTone: 'Natural Cedar',
  privacyScreenLf: 16,
  timberStepCount: 4,
  estimateLow: patio.low,
  estimateHigh: patio.high,
  notes: 'only a 250 sq ft patio',
});
for (const phrase of ['250', 'only a 250 sq ft patio', 'fence', 'chair', 'concrete', 'Do not pave', 'rest of the yard', 'This project is stone only', 'dark charcoal', '16 by 16', 'neatly mown']) {
  if (!scoped.includes(phrase)) throw new Error(`scope prompt missing: ${phrase}`);
}

const mixed = buildConceptPrompt({
  craftMode: 'harmony',
  projects: [{ label: 'patio', sqft: 250, stoneLabel: 'BC Basalt Flagstone', colour: 'dark charcoal, nearly black-grey' }],
  timberAccents: ['gazebo'],
  timberType: 'Live-Edge Western Red Cedar',
  timberTone: 'Natural Cedar',
  privacyScreenLf: 16,
  timberStepCount: 4,
  estimateLow: 20_000,
  estimateHigh: 34_000,
  notes: '',
});
if (!mixed.toLowerCase().includes('gazebo') || !mixed.includes('not on bare soil')) {
  throw new Error('harmonized prompt must put the gazebo on the stone');
}
if (mixed.includes('This project is stone only')) throw new Error('harmonized prompt must not forbid timber');

const tiny = reviewPhoto(400, 300, 20);
if (!tiny.blocked) throw new Error('a thumbnail should be rejected');
const normal = reviewPhoto(640, 480, 20);
if (normal.blocked) throw new Error('a 640×480 photo must be allowed');
if (!normal.warning) throw new Error('a 640×480 photo should warn that it is small');
const soft = reviewPhoto(1600, 1200, 2);
if (soft.blocked) throw new Error('a soft photo must still be allowed');
if (!soft.warning) throw new Error('a soft photo should warn');
if (reviewPhoto(1600, 1200, 20).warning) throw new Error('a clear large photo needs no warning');

const patioScope = { ...scopeFromBand('patio', 'm', 'BC Basalt Flagstone'), stone: 'BC Basalt Flagstone' as const };
const pitScope = { ...scopeFromBand('firepit', 'm', 'BC Basalt Flagstone'), stone: 'BC Basalt Flagstone' as const };
const overPlan: EstimateInput = {
  craft: 'stone',
  projectType: 'patio',
  selectedJobs: ['patio', 'firepit', 'gazebo'],
  stone: 'BC Basalt Flagstone',
  pavingType: 'BC Basalt Flagstone',
  kitchenLayout: '8ft Straight Stone Island with Built-in Grill',
  countertopType: 'Flamed Black Granite',
  mantel: 'Full Stone / No Mantel',
  hearth: 'None / Flush Floor',
  timberType: 'Live-Edge Western Red Cedar',
  budget: 'tier2',
  crossCraftAddOn: 'none',
  projectSqft: patioScope.sqft + pitScope.sqft,
  projects: [patioScope, pitScope],
  timberAccents: ['gazebo'],
  privacyScreenLf: 16,
  timberStepCount: 4,
};
const originalPlan = calculateEstimate(overPlan);
if (originalPlan.high <= 50_000) throw new Error(`expected the sample plan to exceed $50k, high was ${originalPlan.high}`);
const fitted = fitToBudget(overPlan, 'dark', 'to50');
if (!fitted.fits || fitted.estimate.high > 50_000) {
  throw new Error(`fitted plan still exceeds $50k (${fitted.estimate.high}): ${fitted.changes.join('; ')}`);
}
if (fitted.changes.length === 0) throw new Error('the fit should explain what changed');
const share = designShareUrl('https://stone.example');
if (!share.includes('design=yours') || share.includes('@') || share.includes('lead')) {
  throw new Error(`share link should be public only: ${share}`);
}

const prefs = materialPrefsForLead({
  jobs: ['patio', 'firepit', 'gazebo'],
  craft: 'harmony',
  projects: [
    { job: 'patio', sqft: 250, stone: 'BC Basalt Flagstone' },
    { job: 'firepit', sqft: 80, stone: 'BC Basalt Flagstone' },
  ],
  stoneStyle: 'BC Basalt Flagstone',
  pavingType: 'BC Basalt Flagstone',
  timberType: 'Live-Edge Western Red Cedar',
  timberTone: 'Natural Cedar',
  palette: 'dark',
  comfortBudget: 'to50',
  projectSqft: 330,
  kitchenLayout: '8ft Straight Stone Island with Built-in Grill',
  countertopType: 'Flamed Black Granite',
  mantelType: 'Live-Edge Western Red Cedar',
  hearthType: 'Flamed Black Basalt Slab',
  privacyScreenLf: 16,
  timberStepCount: 4,
  crossCraftAddOn: 'none',
  colorProfile: 'Coastal Charcoal / Basalt',
  stoneProfile: 'Open to Trades Recommendation',
});
const prefText = JSON.stringify(prefs);
for (const leftover of ['kitchenLayout', 'countertopType', 'mantelType', 'hearthType', 'privacyScreenLf', 'timberStepCount', 'crossCraftAddOn', 'Kitchen', 'Mantel', 'Hearth', 'Privacy screen']) {
  if (prefText.includes(leftover)) throw new Error(`material prefs still include ${leftover}: ${prefText}`);
}
if (!prefs['Patio']?.includes('250') || !prefs['Fire pit']?.includes('80')) throw new Error(`project lines missing: ${prefText}`);
if (prefs['Timber'] !== 'Live-Edge Western Red Cedar') throw new Error(`timber missing: ${prefText}`);
if (prefs['Palette'] !== 'Dark charcoal') throw new Error(`palette label: ${prefText}`);
if (prefs['Budget'] !== '$30k – $50k') throw new Error(`budget label: ${prefText}`);
if (prefs['Project size'] !== '330 sq ft') throw new Error(`size label: ${prefText}`);

console.log(`pricing+prompt: 250 sq ft basalt patio ${patio.low}-${patio.high}; estate high ${estate.high}; scope prompt OK`);
