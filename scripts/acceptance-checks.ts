import { computeCommission, STONE_TIMBER_FEE } from '../src/lib/commissionMath.ts';
import { calculateEstimate, OFFERED_CRAFT_MODES, stonesForJob, type EstimateInput, type StoneJob, type StoneType, type TimberAccent } from '../src/lib/pricing.ts';
import { buildConceptPrompt } from '../supabase/functions/gemini-transform/prompt.ts';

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
    timberAccents: accents,
    privacyScreenLf: 16,
    timberStepCount: 4,
  };
  return calculateEstimate(input);
}

const patio = priceJob('patio', 250, 'BC Basalt');
assertEqual('basalt patio low', patio.low, 14_500);
assertEqual('basalt patio high', patio.high, 20_500);
if (patio.low <= 14_000) throw new Error('a 250 sq ft basalt patio must price above the old $14k cap');

const estate = priceJob('patio', 600, 'Haddington Island Andesite', ['gazebo']);
if (estate.high < 50_000) throw new Error(`large patio plus gazebo high was ${estate.high}, expected at least $50,000`);
if (!estate.lineItems.some((item) => item.label.toLowerCase().includes('gazebo'))) {
  throw new Error('gazebo accent missing from the estimate');
}

const path = priceJob('pathway', 80, 'BC Fieldstone & River Rock');
if (path.high >= 8_000) throw new Error('a short fieldstone path should be able to price under $8k');

const offered = OFFERED_CRAFT_MODES.map((mode) => mode.id).join(',');
if (offered !== 'stone,harmony') throw new Error(`craft mix should be stone and harmony, got ${offered}`);
if (stonesForJob('patio').some((stone) => stone.id === 'Cultured Stone Veneer')) {
  throw new Error('cultured veneer is not a paving stone');
}
if (!stonesForJob('fireplace').some((stone) => stone.id === 'Cultured Stone Veneer')) {
  throw new Error('cultured veneer should be available on a fireplace');
}

const scoped = buildConceptPrompt({
  designMode: 'custom',
  craftMode: 'stone',
  projectLabel: 'patio',
  projectSqft: 250,
  stoneLabel: 'BC Basalt',
  timberAccents: [],
  timberType: 'Live-Edge Western Red Cedar',
  timberTone: 'Natural Cedar',
  privacyScreenLf: 16,
  timberStepCount: 4,
  estimateLow: patio.low,
  estimateHigh: patio.high,
  notes: 'only a 250 sq ft patio',
});
for (const phrase of ['250', 'only a 250 sq ft patio', 'fence', 'chair', 'concrete', 'Do not pave', 'rest of the yard', 'This project is stone only', 'Follow their written description', '$14,500', '$20,500']) {
  if (!scoped.includes(phrase)) throw new Error(`scope prompt missing: ${phrase}`);
}
if (scoped.toLowerCase().includes('pave the entire')) throw new Error('scope prompt must not ask to pave the entire yard');

const mixed = buildConceptPrompt({
  designMode: 'auto',
  craftMode: 'harmony',
  projectLabel: 'patio',
  projectSqft: 250,
  stoneLabel: 'BC Basalt',
  timberAccents: ['pergola'],
  timberType: 'Live-Edge Western Red Cedar',
  timberTone: 'Natural Cedar',
  privacyScreenLf: 16,
  timberStepCount: 4,
  estimateLow: 20_000,
  estimateHigh: 34_000,
  notes: '',
});
if (!mixed.includes('pergola') || !mixed.toLowerCase().includes('clearly visible')) {
  throw new Error('harmonized prompt must require the pergola to be visible');
}
if (mixed.includes('This project is stone only')) throw new Error('harmonized prompt must not forbid timber');

console.log(`pricing+prompt: 250 sq ft basalt patio ${patio.low}-${patio.high}; estate high ${estate.high}; scope prompt OK`);
