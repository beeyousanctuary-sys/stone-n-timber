import { computeCommission, STONE_TIMBER_FEE } from '../src/lib/commissionMath.ts';
import { computeBookingForBrief } from '../src/utils/bookingFees.ts';
import { computeBookingForBrief as edgeBooking } from '../supabase/functions/lead-workflow/bookingFees.ts';
import { assertPolicyAccepted, hashIp, policyAcceptanceRow, POLICY_TEXT as edgePolicyText, POLICY_VERSION as edgePolicyVersion } from '../supabase/functions/lead-workflow/policyAccept.ts';
import { POLICY_APPROVAL, POLICY_TEXT, POLICY_VERSION } from '../src/lib/depositPolicy.ts';
import { captureLeadSource, readReferralId, rememberReferral, ATTRIBUTION_MAX_AGE_MS, type AttributionStore } from '../src/lib/leadSource.ts';
import { calculateEstimate, fitToBudget, shrinkToBudget, changesVersus, scopeFromBand, OFFERED_CRAFT_MODES, stonesForJob, stoneForPalette, pavingVolumeFactor, projectTypeLabel, ceilingSqft, projectsForSetting, accentsForSetting, type EstimateInput, type StoneJob, type StoneType, type TimberAccent } from '../src/lib/pricing.ts';
import { buildConceptPrompt } from '../supabase/functions/gemini-transform/prompt.ts';
import { reviewPhoto } from '../src/lib/photoCheck.ts';
import { designShareUrl } from '../src/lib/shareDesign.ts';
import { briefForLead, JOB_LABEL, materialPrefsForLead } from '../supabase/functions/submit-lead/leadPrefs.ts';
import { JOB_LABEL as workflowJobLabels, labelForJob } from '../supabase/functions/lead-workflow/jobLabels.ts';
import { clientCanSeeQuote as edgeCanSeeQuote } from '../supabase/functions/lead-workflow/clientQuote.ts';
import { canTransition, clientCanSeeQuote, depositForQuote, checkoutOffer, leadStatusLabel, quoteRequestHeading, authRedirect, MANUAL_EMAIL_NOTE, SUPPORT_EMAIL } from '../src/lib/quoteFlow.ts';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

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

function expectBooking(label: string, actual: ReturnType<typeof computeBookingForBrief>, expected: Partial<ReturnType<typeof computeBookingForBrief>>) {
  for (const [key, value] of Object.entries(expected)) {
    if (actual[key as keyof typeof actual] !== value) {
      throw new Error(`${label} ${key}: expected ${value}, got ${actual[key as keyof typeof actual]}`);
    }
  }
}
const plain = computeBookingForBrief('stone_timber', 1_200_000);
expectBooking('plain', plain, { clientFeeCents: 72_000, partnerFeeCents: 72_000, depositCents: 72_000, grossCents: 144_000, onlineDueCents: 72_000, creditAppliedCents: 0, referralRateApplied: false });
const referred = computeBookingForBrief('stone_timber', 1_200_000, { referralRateApplies: true, availableCreditCents: 0 });
expectBooking('referral', referred, { clientFeeCents: 72_000, depositCents: 72_000, partnerFeeCents: 36_000, grossCents: 108_000, partnerNetCents: 1_164_000, onlineDueCents: 72_000 });
if (referred.clientFeeCents !== plain.clientFeeCents || referred.depositCents !== plain.depositCents) {
  throw new Error('a referral rate must not change the client fee');
}
const partialCredit = computeBookingForBrief('stone_timber', 1_200_000, { availableCreditCents: 50_000 });
expectBooking('credit 50000', partialCredit, { creditAppliedCents: 50_000, onlineDueCents: 22_000 });
const fullCredit = computeBookingForBrief('stone_timber', 1_200_000, { availableCreditCents: 90_000 });
expectBooking('credit 90000', fullCredit, { creditAppliedCents: 72_000, onlineDueCents: 0 });
const edgePlain = edgeBooking('stone_timber', 1_200_000, { referralRateApplies: true, availableCreditCents: 50_000 });
if (edgePlain.partnerFeeCents !== 36_000 || edgePlain.onlineDueCents !== 22_000) {
  throw new Error('the edge fee helper drifted from the app helper');
}
if (POLICY_VERSION !== '2026-12-02' || edgePolicyVersion !== POLICY_VERSION || edgePolicyText !== POLICY_TEXT) {
  throw new Error('the deposit policy text or version drifted');
}
if (POLICY_APPROVAL !== 'owner-approval-pending') throw new Error('the deposit policy must stay marked owner-approval-pending');
if (POLICY_TEXT.toLowerCase().includes('refundable')) throw new Error('the policy must not call the deposit refundable');
if (assertPolicyAccepted(false, POLICY_VERSION) === null || assertPolicyAccepted(true, 'old') === null) {
  throw new Error('checkout must reject a deposit until the current policy is accepted');
}
if (assertPolicyAccepted(true, POLICY_VERSION) !== null) throw new Error('a matching acceptance should be allowed');
const hashed = await hashIp('203.0.113.8', 'salt');
const hashedAgain = await hashIp('203.0.113.9', 'salt');
if (!/^[0-9a-f]{64}$/.test(hashed) || hashed === hashedAgain || hashed === await hashIp('203.0.113.8', 'other')) {
  throw new Error('ip hashes must be salted sha-256 and must not store the raw address');
}
const row = policyAcceptanceRow('lead-1', hashed, 'Mozilla');
if (row.lead_id !== 'lead-1' || row.policy_version !== POLICY_VERSION || row.ip_hash !== hashed || row.user_agent !== 'Mozilla') {
  throw new Error('an acceptance row was not shaped for storage');
}
const workflowSource = readFileSync(new URL('../supabase/functions/lead-workflow/index.ts', import.meta.url), 'utf8');
const acceptAt = workflowSource.indexOf('assertPolicyAccepted');
const insertAt = workflowSource.indexOf('policy_acceptances');
if (acceptAt < 0 || insertAt < acceptAt || !workflowSource.includes('policyAcceptanceRow')) {
  throw new Error('checkout must store a policy acceptance before charging');
}
const migration = readFileSync(new URL('../supabase/migrations/20261202193000_sources_partners_policy.sql', import.meta.url), 'utf8');
for (const table of ['policy_acceptances', 'partners']) {
  if (!new RegExp(`alter table public\\.${table} enable row level security`, 'i').test(migration)) {
    throw new Error(`${table} must enable row level security`);
  }
  if (!new RegExp(`revoke all on table public\\.${table} from anon`, 'i').test(migration)) {
    throw new Error(`anon must not be able to read ${table}`);
  }
}
if (/create policy[\s\S]*to anon/i.test(migration)) throw new Error('anon must not receive a policy on the new tables');
const memory: Record<string, string> = {};
const store: AttributionStore = {
  get: (key) => memory[key] ?? null,
  set: (key, value) => { memory[key] = value; },
  remove: (key) => { delete memory[key]; },
};
const first = captureLeadSource('?src=yard&placement=card-stoneyard-01&utm_source=ig&utm_medium=social&utm_campaign=spring', store, 1_000);
if (first?.src !== 'yard' || first.placement !== 'card-stoneyard-01' || first.utm_campaign !== 'spring') {
  throw new Error('the first landing should capture source fields');
}
const keptSource = captureLeadSource('?src=other', store, 1_000 + ATTRIBUTION_MAX_AGE_MS - 1);
if (keptSource?.src !== 'yard') throw new Error('source attribution must stay for 30 days');
const replaced = captureLeadSource('?src=later', store, 1_000 + ATTRIBUTION_MAX_AGE_MS + 1);
if (replaced?.src !== 'later') throw new Error('source attribution should refresh after 30 days');
rememberReferral('11111111-1111-4111-8111-111111111111', store, 5_000);
if (readReferralId(store, 5_000 + ATTRIBUTION_MAX_AGE_MS - 1) !== '11111111-1111-4111-8111-111111111111') {
  throw new Error('a referral should be remembered for 30 days');
}
if (readReferralId(store, 5_000 + ATTRIBUTION_MAX_AGE_MS + 1) !== null) {
  throw new Error('a referral should expire after 30 days');
}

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
assertEqual('basalt patio stone low', patio.stoneLow, patio.low);
assertEqual('basalt patio stone high', patio.stoneHigh, patio.high);
assertEqual('basalt patio timber', patio.timberHigh, 0);

const estate = priceJob('patio', 600, 'Haddington Island Flagstone', ['gazebo']);
if (estate.high < 50_000) throw new Error(`large patio plus gazebo high was ${estate.high}, expected at least $50,000`);
if (!estate.lineItems.some((item) => item.label.toLowerCase().includes('gazebo'))) {
  throw new Error('gazebo accent missing from the estimate');
}
if (estate.stoneLow + estate.timberLow !== estate.low || estate.stoneHigh + estate.timberHigh !== estate.high) {
  throw new Error('stone and timber subtotals must add up to the total');
}
assertEqual('gazebo timber low', estate.timberLow, 12_000);
assertEqual('gazebo timber high', estate.timberHigh, 25_000);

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
for (const phrase of ['250', 'only a 250 sq ft patio', 'fence', 'chair', 'concrete', 'Do not pave', 'rest of the yard', 'This project is stone only', 'dark charcoal', '16 by 16', 'neatly mown', 'COLOUR LOCK', 'almost black']) {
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

const seated = buildConceptPrompt({
  craftMode: 'harmony',
  projects: [
    { label: 'patio', sqft: 120, stoneLabel: 'Haddington Island Flagstone', colour: 'heritage grey' },
    { label: 'pathway', sqft: 40, stoneLabel: 'Haddington Island Flagstone', colour: 'heritage grey' },
    { label: 'fire pit', sqft: 40, stoneLabel: 'Haddington Island Flagstone', colour: 'heritage grey' },
  ],
  timberAccents: ['timber_bench'],
  timberType: 'Live-Edge Western Red Cedar',
  timberTone: 'Natural Cedar',
  privacyScreenLf: 16,
  timberStepCount: 4,
  estimateLow: 12_000,
  estimateHigh: 22_000,
  notes: '',
});
if (/build one stone fire pit and a stone apron/i.test(seated)) throw new Error('a fire pit on a patio must not ask for a stone apron');
if (!/do not add a separate stone apron/i.test(seated)) throw new Error('the prompt should say the patio is the fire pit base');
if (!/do not add a stone plinth/i.test(seated)) throw new Error('a timber bench must not gain a stone base in the render');
if (!/do not add extra stone along the patio edge/i.test(seated)) throw new Error('a path and a patio must not grow an extra paved edge');
const lonePit = buildConceptPrompt({
  craftMode: 'stone',
  projects: [{ label: 'fire pit', sqft: 40, stoneLabel: 'BC Basalt Flagstone', colour: 'dark charcoal, nearly black' }],
  timberAccents: [],
  timberType: 'Live-Edge Western Red Cedar',
  timberTone: 'Natural Cedar',
  privacyScreenLf: 16,
  timberStepCount: 4,
  estimateLow: 4_000,
  estimateHigh: 8_000,
  notes: '',
});
if (!/there is no patio/i.test(lonePit) || !/surround pad/i.test(lonePit)) {
  throw new Error('a fire pit without a patio should include a surround pad and say why');
}
if (authRedirect('/admin', { configured: 'https://stone.example', pageOrigin: 'http://localhost:5173' }) !== 'https://stone.example/admin') {
  throw new Error('admin magic link must prefer the published origin over localhost');
}
if (authRedirect('/admin', { configured: '', pageOrigin: 'https://stone.example' }) !== 'https://stone.example/admin') {
  throw new Error('admin magic link must use the page origin when no published origin is set');
}

const indoorPrompt = buildConceptPrompt({
  setting: 'indoor',
  craftMode: 'harmony',
  projects: [
    { label: 'fireplace reface', sqft: 65, stoneLabel: 'Basalt Thin Veneer', colour: 'dark charcoal stacked ledges' },
    { label: 'stone hearth', sqft: 18, stoneLabel: 'Granite Hearth Slab', colour: 'salt-and-pepper speckled grey slab' },
  ],
  timberAccents: ['timber_mantel'],
  timberType: 'Live-Edge Western Red Cedar',
  timberTone: 'Natural Cedar',
  privacyScreenLf: 16,
  timberStepCount: 4,
  estimateLow: 6_000,
  estimateHigh: 13_000,
  notes: '',
});
if (!indoorPrompt.includes('same size and position') || !indoorPrompt.toLowerCase().includes('timber mantel')) {
  throw new Error('indoor prompt must reface the fireplace and add the mantel');
}
if (/neatly mown|LAWN/i.test(indoorPrompt)) throw new Error('indoor prompt must not tidy a lawn');
const indoorStone = buildConceptPrompt({ ...indoorPrompt && {}, setting: 'indoor', craftMode: 'stone', projects: [{ label: 'fireplace reface', sqft: 40, stoneLabel: 'Basalt Thin Veneer', colour: 'dark charcoal stacked ledges' }], timberAccents: [], timberType: 'Live-Edge Western Red Cedar', timberTone: 'Natural Cedar', privacyScreenLf: 16, timberStepCount: 4, estimateLow: 2_000, estimateHigh: 6_000, notes: '' });
if (!indoorStone.includes('Do not add a mantel')) throw new Error('stone-only indoor prompt must leave the mantel off');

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
const pergolaPlan: EstimateInput = { ...overPlan, selectedJobs: ['patio', 'firepit', 'pergola'], timberAccents: ['pergola'] };
const kept = shrinkToBudget(pergolaPlan, 'dark', 'to50');
if (!kept.timberAccents.includes('pergola')) throw new Error('shrinking a plan must keep the pergola the client chose');
if (kept.changes.some((change) => change.includes('leaving off'))) throw new Error('shrinking must not drop a timber piece');
if (kept.timberAccents.length === 0) throw new Error('a harmonized plan must not become stone only while the pergola remains');
const heritageStone = 'Haddington Island Flagstone' as StoneType;
const ownerMix = calculateEstimate({
  ...overPlan,
  selectedJobs: ['patio', 'pathway', 'firepit', 'timber_bench'],
  stone: heritageStone,
  pavingType: heritageStone,
  projectSqft: 200,
  projects: [
    { ...scopeFromBand('patio', 's', heritageStone), stone: heritageStone },
    { ...scopeFromBand('pathway', 's', heritageStone), stone: heritageStone },
    { ...scopeFromBand('firepit', 's', heritageStone), stone: heritageStone },
  ],
  timberAccents: ['timber_bench'],
});
if (ownerMix.lineItems.some((item) => /surround pad/i.test(item.label))) {
  throw new Error('a fire pit on a patio must not add a surround pad');
}
const benchLine = ownerMix.lineItems.find((item) => /bench/i.test(item.label));
if (!benchLine || !/no separate stone base/i.test(benchLine.detail ?? '') || !/cedar bench/i.test(benchLine.label)) {
  throw new Error('a timber bench must stay timber, without a stone base');
}
if (ownerMix.lineItems.some((item) => /plinth|bench base/i.test(item.label))) {
  throw new Error('the estimate must not add a stone base for the bench');
}
if ((ownerMix.timberHigh ?? 0) <= 0) throw new Error('the bench price should be in the timber total');
const pitOnly = calculateEstimate({
  ...overPlan,
  selectedJobs: ['firepit'],
  projects: [{ ...scopeFromBand('firepit', 's', heritageStone), stone: heritageStone }],
  timberAccents: [],
});
const padLine = pitOnly.lineItems.find((item) => /surround pad/i.test(item.label));
if (!padLine || !/no patio/i.test(padLine.detail ?? '')) {
  throw new Error('a fire pit without a patio should price a pad and say there is no patio');
}
const versusKept = changesVersus(
  { projects: kept.projects, timberAccents: kept.timberAccents },
  fitToBudget(pergolaPlan, 'dark', 'to50'),
);
if (versusKept.some((line) => /small|medium|large|instead of a/.test(line))) {
  throw new Error(`fit versus the current design must not restate a size change: ${versusKept.join('; ')}`);
}
const smallPatio = { ...scopeFromBand('patio', 's', 'BC Basalt Flagstone'), stone: 'BC Basalt Flagstone' as const };
const mediumPatio = { ...scopeFromBand('patio', 'm', 'BC Basalt Flagstone'), stone: 'BC Basalt Flagstone' as const };
const atMinimum = changesVersus(
  { projects: [smallPatio], timberAccents: ['pergola'] },
  { projects: [smallPatio], timberAccents: [] },
);
if (atMinimum.join(' ') !== 'Leave off the pergola') {
  throw new Error(`a minimum size must not be described as a further cut: ${atMinimum.join('; ')}`);
}
const smaller = changesVersus(
  { projects: [mediumPatio], timberAccents: ['pergola'] },
  { projects: [smallPatio], timberAccents: ['pergola'] },
);
if (!smaller.some((line) => line.includes('instead of a medium'))) {
  throw new Error(`a real size cut versus the current design should be listed: ${smaller.join('; ')}`);
}
if (quoteRequestHeading(['Patio', 'Fire pit', 'Pergola']) !== 'Quote request: Patio, fire pit & pergola') {
  throw new Error(`quote heading: ${quoteRequestHeading(['Patio', 'Fire pit', 'Pergola'])}`);
}
if (quoteRequestHeading(['Patio', 'Fire pit']) !== 'Quote request: Patio & fire pit') throw new Error('two projects should join with &');
if (quoteRequestHeading(['Patio']) !== 'Quote request: Patio') throw new Error('one project should stand alone');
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
if (prefs['Gazebo'] !== 'Cedar gazebo, Live-Edge Western Red Cedar, Natural Cedar tone') {
  throw new Error(`gazebo line missing: ${prefText}`);
}
if (prefs['Timber'] || prefs['Timber tone']) throw new Error(`timber should sit on the accent line: ${prefText}`);
if (prefs['Palette'] !== 'Dark charcoal') throw new Error(`palette label: ${prefText}`);
if (prefs['Budget'] !== '$30k – $50k') throw new Error(`budget label: ${prefText}`);
if (prefs['Project size'] !== '330 sq ft') throw new Error(`size label: ${prefText}`);
if (prefs['Stone work'] || prefs['Timber work']) throw new Error('trade lines need an estimate');

const traded = materialPrefsForLead({
  jobs: ['patio', 'gazebo'],
  craft: 'harmony',
  projects: [{ job: 'patio', sqft: 250, stone: 'BC Basalt Flagstone' }],
  timberType: 'Live-Edge Western Red Cedar',
  timberTone: 'Natural Cedar',
  estimate: { stoneLow: 14500, stoneHigh: 20500, timberLow: 12000, timberHigh: 25000 },
});
if (traded['Stone work'] !== '$14,500 – $20,500') throw new Error(`stone work label: ${JSON.stringify(traded)}`);
if (traded['Timber work'] !== '$12,000 – $25,000') throw new Error(`timber work label: ${JSON.stringify(traded)}`);
if (traded['Gazebo'] !== 'Cedar gazebo, Live-Edge Western Red Cedar, Natural Cedar tone') throw new Error(`gazebo with trades: ${JSON.stringify(traded)}`);

const indoor = priceJob('indoor_fireplace', 65, 'Basalt Thin Veneer');
assertEqual('indoor reface low', indoor.low, 3_900);
assertEqual('indoor reface high', indoor.high, 7_550);
assertEqual('indoor reface is stone', indoor.timberHigh, 0);
const surroundIds = stonesForJob('indoor_fireplace').map((stone) => stone.id);
for (const id of ['Basalt Thin Veneer', 'Slate Ledger Veneer', 'BC Fieldstone Veneer', 'Rundle Thin Veneer']) {
  if (!surroundIds.includes(id as StoneType)) throw new Error(`indoor veneer missing ${id}`);
}
if (surroundIds.includes('Cultured Stone Veneer')) throw new Error('cultured veneer is not an indoor surround stone');
if (stonesForJob('indoor_hearth').map((stone) => stone.id).join(',') !== 'Granite Hearth Slab') {
  throw new Error('the indoor hearth is a granite slab');
}
if (stonesForJob('patio').some((stone) => stone.id === 'Granite Hearth Slab' || stone.id === 'BC Fieldstone Veneer')) {
  throw new Error('indoor stones must stay off the patio list');
}
const indoorPlan: EstimateInput = {
  craft: 'stone',
  projectType: 'indoor_fireplace',
  selectedJobs: ['indoor_fireplace', 'indoor_hearth', 'timber_mantel'],
  stone: 'Basalt Thin Veneer',
  pavingType: 'Basalt Thin Veneer',
  kitchenLayout: '8ft Straight Stone Island with Built-in Grill',
  countertopType: 'Flamed Black Granite',
  mantel: 'Full Stone / No Mantel',
  hearth: 'None / Flush Floor',
  timberType: 'Live-Edge Western Red Cedar',
  budget: 'tier2',
  crossCraftAddOn: 'none',
  projectSqft: 65,
  projects: [
    { ...scopeFromBand('indoor_fireplace', 'm', 'Basalt Thin Veneer'), stone: 'Basalt Thin Veneer' },
    { ...scopeFromBand('indoor_hearth', 'm', 'Granite Hearth Slab'), stone: 'Granite Hearth Slab' },
  ],
  timberAccents: ['timber_mantel'],
  privacyScreenLf: 16,
  timberStepCount: 4,
};
const indoorFull = calculateEstimate(indoorPlan);
if (indoorFull.stoneLow + indoorFull.timberLow !== indoorFull.low || indoorFull.stoneHigh + indoorFull.timberHigh !== indoorFull.high) {
  throw new Error('indoor trade subtotals must add up to the total');
}
if (indoorFull.high <= 10_000) throw new Error(`indoor package should start above $10k, high was ${indoorFull.high}`);
const indoorFit = fitToBudget(indoorPlan, 'dark', 'to10');
if (!indoorFit.fits || indoorFit.estimate.high > 10_000) {
  throw new Error(`indoor plan did not fit under $10k (${indoorFit.estimate.high})`);
}
const indoorBrief = briefForLead({
  projects: indoorPlan.projects,
  timberType: 'Live-Edge Western Red Cedar',
  timberTone: 'Natural Cedar',
  privacyScreenLf: 16,
  timberStepCount: 4,
  estimate: indoorFull,
}, { jobs: ['indoor_fireplace', 'indoor_hearth', 'timber_mantel'], craft: 'harmony', setting: 'indoor' });
if (indoorBrief.place !== 'Indoor fireplace' || indoorBrief.craft !== 'harmony') {
  throw new Error(`indoor brief: ${JSON.stringify(indoorBrief)}`);
}
if ('privacyScreenLf' in indoorBrief || 'timberStepCount' in indoorBrief) {
  throw new Error('indoor brief kept outdoor accent defaults');
}

const brief = briefForLead({
  designMode: 'auto',
  projectType: 'patio',
  craft: 'stone',
  projectSqft: 330,
  projects: [
    { job: 'patio', sqft: 250, stone: 'BC Basalt Flagstone' },
    { job: 'firepit', sqft: 80, stone: 'BC Basalt Flagstone' },
  ],
  timberAccents: ['gazebo'],
  timberType: 'Live-Edge Western Red Cedar',
  timberTone: 'Natural Cedar',
  privacyScreenLf: 16,
  timberStepCount: 4,
  kitchenLayout: '8ft Straight Stone Island with Built-in Grill',
  mantelType: 'Live-Edge Western Red Cedar',
  palette: 'dark',
  comfortBudget: 'to50',
  estimate: { low: 34350, high: 50000 },
}, { jobs: ['patio', 'firepit', 'gazebo'], craft: 'harmony' });
const briefText = JSON.stringify(brief);
if (brief.craft !== 'harmony') throw new Error(`brief craft should match the selection: ${briefText}`);
for (const leftover of ['privacyScreenLf', 'timberStepCount', 'kitchenLayout', 'mantelType']) {
  if (leftover in brief) throw new Error(`brief still includes ${leftover}: ${briefText}`);
}
if (!Array.isArray(brief.timberAccents) || brief.timberAccents.join(',') !== 'gazebo') {
  throw new Error(`brief accents: ${briefText}`);
}
if (brief.timberType !== 'Live-Edge Western Red Cedar' || brief.timberTone !== 'Natural Cedar') {
  throw new Error(`brief timber: ${briefText}`);
}

const screenBrief = briefForLead({
  privacyScreenLf: 16,
  timberStepCount: 4,
  timberType: 'Live-Edge Western Red Cedar',
  timberTone: 'Natural Cedar',
}, { jobs: ['patio', 'privacy_screen'], craft: 'harmony' });
if (screenBrief.privacyScreenLf !== 16) throw new Error('a selected privacy screen should keep its length');
if ('timberStepCount' in screenBrief) throw new Error('unselected timber steps should stay off the brief');

if (projectTypeLabel('fireplace') !== 'Outdoor fireplace') throw new Error('the yard fireplace must be labelled Outdoor fireplace');
const leakedProjects = projectsForSetting([
  { ...scopeFromBand('patio', 's', 'BC Basalt Flagstone'), stone: 'BC Basalt Flagstone' },
  { ...scopeFromBand('indoor_fireplace', 'm', 'Basalt Thin Veneer'), stone: 'Basalt Thin Veneer' },
], 'indoor');
if (leakedProjects.some((project) => project.job === 'patio') || leakedProjects.length !== 1) {
  throw new Error('indoor pricing must drop an outdoor patio');
}
const leakedAccents = accentsForSetting(['gazebo', 'timber_mantel'], 'indoor');
if (leakedAccents.includes('gazebo') || !leakedAccents.includes('timber_mantel')) {
  throw new Error('indoor accents must drop a gazebo and keep the mantel');
}
const indoorOnly = calculateEstimate({
  craft: 'stone',
  projectType: 'indoor_fireplace',
  selectedJobs: ['indoor_fireplace', 'timber_mantel'],
  stone: 'Basalt Thin Veneer',
  pavingType: 'Basalt Thin Veneer',
  kitchenLayout: '8ft Straight Stone Island with Built-in Grill',
  countertopType: 'Flamed Black Granite',
  mantel: 'Full Stone / No Mantel',
  hearth: 'None / Flush Floor',
  timberType: 'Live-Edge Western Red Cedar',
  budget: 'tier2',
  crossCraftAddOn: 'none',
  projectSqft: leakedProjects[0].sqft,
  projects: leakedProjects,
  timberAccents: leakedAccents,
  privacyScreenLf: 16,
  timberStepCount: 4,
  indoorStyle: 'stacked',
  hearthKind: 'none',
  mantelStyle: 'live_edge',
});
if (indoorOnly.lineItems.some((item) => /patio/i.test(item.label))) {
  throw new Error(`indoor estimate still includes a patio: ${indoorOnly.lineItems.map((item) => item.label).join(', ')}`);
}
if (projectsForSetting(leakedProjects, 'outdoor').length !== 0) throw new Error('outdoor pricing must drop an indoor fireplace');
if (ceilingSqft('8') !== 90 || ceilingSqft('vaulted') !== 150) throw new Error('ceiling height should change the floor-to-ceiling area');
const mantelPrefs = materialPrefsForLead({
  jobs: ['indoor_fireplace', 'timber_mantel', 'timber_shelves'],
  setting: 'indoor',
  craft: 'harmony',
  projects: [{ job: 'indoor_fireplace', sqft: 35, stone: 'Basalt Thin Veneer' }],
  timberType: 'Live-Edge Western Red Cedar',
  timberTone: 'Natural Cedar',
  mantelStyle: 'live_edge',
  coverage: 'surround',
  indoorStyle: 'stacked',
  hearthKind: 'flush',
  firebox: 'gas',
  existingFire: true,
});
if (mantelPrefs['timber_mantel'] || mantelPrefs['timber_shelves']) throw new Error(`raw accent keys leaked: ${JSON.stringify(mantelPrefs)}`);
if (mantelPrefs['Timber mantel'] !== 'Live-edge slab, Western Red Cedar, Natural Cedar tone') {
  throw new Error(`mantel label: ${JSON.stringify(mantelPrefs)}`);
}
if (mantelPrefs['Floating shelves'] !== 'Floating timber shelves, Western Red Cedar, Natural Cedar tone' && !String(mantelPrefs['Floating shelves']).startsWith('Floating timber shelves')) {
  throw new Error(`shelf label: ${JSON.stringify(mantelPrefs)}`);
}
if (mantelPrefs['Coverage'] !== 'Surround only' || mantelPrefs['Hearth'] !== 'Flush hearth' || mantelPrefs['Firebox'] !== 'Gas insert') {
  throw new Error(`indoor choices: ${JSON.stringify(mantelPrefs)}`);
}

for (const step of [['new', 'assigned'], ['assigned', 'quoted'], ['quoted', 'approved'], ['approved', 'booked']] as const) {
  if (!canTransition(step[0], step[1])) throw new Error(`missing transition ${step[0]} -> ${step[1]}`);
}
if (canTransition('new', 'booked') || canTransition('quoted', 'booked')) throw new Error('a deposit cannot skip approval');
const bookedDeposit = depositForQuote(1_200_000);
if (bookedDeposit.depositCents !== 72_000 || bookedDeposit.partnerFeeCents !== 72_000) {
  throw new Error(`deposit math ${bookedDeposit.depositCents}/${bookedDeposit.partnerFeeCents}`);
}
if (bookedDeposit.depositCents !== Math.round(1_200_000 * 0.06)) throw new Error('deposit must be 6% in integer cents');
const closed = checkoutOffer(false);
if (closed.available || !closed.message?.includes("opening soon")) throw new Error('missing Stripe keys should offer a calm fallback');

if (JSON.stringify(JOB_LABEL) !== JSON.stringify(workflowJobLabels)) {
  throw new Error('job labels in submit-lead and lead-workflow have drifted');
}
if (labelForJob('timber_mantel') !== 'Timber mantel' || labelForJob('indoor_fireplace') !== 'Fireplace reface') {
  throw new Error('lead-workflow job labels are not human readable');
}
for (const status of ['new', 'pending_mason', 'assigned', 'quoted']) {
  if (clientCanSeeQuote(status) || edgeCanSeeQuote(status)) throw new Error(`${status} must hide the mason's quote`);
}
if (leadStatusLabel('new') !== 'New' || leadStatusLabel('assigned') !== 'Mason assigned' || leadStatusLabel('quoted') !== 'Quote received' || leadStatusLabel('approved') !== 'Approved' || leadStatusLabel('booked') !== 'Deposit paid') {
  throw new Error('lead status labels are not plain');
}
if (MANUAL_EMAIL_NOTE !== 'Email not sent automatically - copy the link and send it yourself') {
  throw new Error('manual email note changed');
}
if (SUPPORT_EMAIL !== 'stoneandtimbermarketplace@gmail.com') throw new Error('support email changed');
for (const status of ['approved', 'booked', 'deposit_paid']) {
  if (!clientCanSeeQuote(status) || !edgeCanSeeQuote(status)) throw new Error(`${status} must show the confirmed quote`);
}
const functionsRoot = join(dirname(fileURLToPath(import.meta.url)), '../supabase/functions');
for (const folder of readdirSync(functionsRoot)) {
  const dir = join(functionsRoot, folder);
  if (!statSync(dir).isDirectory()) continue;
  for (const file of readdirSync(dir)) {
    if (!file.endsWith('.ts')) continue;
    const source = readFileSync(join(dir, file), 'utf8');
    if (/from\s+["']\.\.\//.test(source)) {
      throw new Error(`${folder}/${file} imports another function folder, which Bolt cannot bundle`);
    }
  }
}

console.log(`pricing+prompt: 250 sq ft basalt patio ${patio.low}-${patio.high}; estate high ${estate.high}; scope prompt OK`);
