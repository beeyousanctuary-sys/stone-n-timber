import { computeCommission, STONE_TIMBER_FEE } from '../src/lib/commissionMath.ts';
import { calculateEstimate, fitToBudget, shrinkToBudget, changesVersus, scopeFromBand, kitchenLayoutForLength, STONE_JOBS, OFFERED_CRAFT_MODES, stonesForJob, stoneForPalette, stoneRate, pavingVolumeFactor, projectTypeLabel, ceilingSqft, projectsForSetting, accentsForSetting, TIMBER_OPTIONS, KITCHEN_LAYOUT_OPTIONS, normalizeKitchenLayout, type EstimateInput, type StoneJob, type StoneType, type TimberAccent, formatRange, formatClientEstimateRange, clientEstimateHigh, leadBudgetWindow } from '../src/lib/pricing.ts';
import { BUILDER_CONFIRMS_PRICE, CONCEPT_DISCLAIMER, CONCEPT_EMAIL, CONCEPT_RENDER_NOTE, ROUGH_CONCEPT_NOTE, notesNeedCustomReview } from '../src/lib/customReview.ts';
import { timberSizeFromBand, timberSizeSummary, type TimberItemId, type TimberSizeBand, type TimberSizeChoice } from '../src/lib/timberSizes.ts';
import { PUBLISHED_SITE_ORIGIN } from '../src/lib/publishedSite.ts';
import { buildConceptPrompt, buildScopeCritiquePrompt } from '../supabase/functions/gemini-transform/prompt.ts';
import { PALETTE_LOOKS, STONE_COLOURS, paletteMaterialCopy } from '../supabase/functions/gemini-transform/stoneColour.ts';
import { STEPS_OMITTED_CLIENT_NOTE, STEPS_OMITTED_TRADES_NOTE, notesSpecifyStepPlacement } from '../supabase/functions/gemini-transform/stepPlacement.ts';
import { reviewPhoto } from '../src/lib/photoCheck.ts';
import { designShareUrl } from '../src/lib/shareDesign.ts';
import { DAILY_DESIGN_LIMIT_COPY, DESIGN_REQUEST_TIMEOUT_MS, DESIGN_TIMEOUT_COPY, IP_BACKSTOP_COPY, isDailyDesignLimit, isIpBackstop } from '../src/lib/designLimit.ts';
import { briefForLead, JOB_LABEL, materialPrefsForLead } from '../supabase/functions/submit-lead/leadPrefs.ts';
import { JOB_LABEL as workflowJobLabels, labelForJob } from '../supabase/functions/lead-workflow/jobLabels.ts';
import { builderContact, builderQuote, publicBuilder } from '../supabase/functions/lead-workflow/builders.ts';
import { builderEstimate } from '../src/lib/builders.ts';
import { clientCanSeeQuote as edgeCanSeeQuote } from '../supabase/functions/lead-workflow/clientQuote.ts';
import { clientBidHeadline as edgeBidHeadline, clientPackage as edgePackage, scrubTradePayload, timberItems, packageReady } from '../supabase/functions/lead-workflow/bids.ts';
import { impliedDepositAmount } from '../src/lib/quoteFlow.ts';
import { clientDisplayName, designReadinessMessage, isContactReady } from '../src/lib/validation.ts';
import { canTransition, clientCanSeeQuote, clientBidHeadline, clientPackage, depositForQuote, checkoutOffer, leadStatusLabel, masonCanQuote, quoteClosedMessage, quoteRequestHeading, authRedirect, absoluteAppLink, isAdminEmail, parseAllowlist, PARTNER_TERMS, MANUAL_EMAIL_NOTE, SUPPORT_EMAIL, validContactEmail, validPhone, impliedDepositCopy, INITIAL_DEPOSIT_LINE, balanceHeading, PREPARING_QUOTE, PROJECT_DEPOSIT_NAME, PROJECT_DEPOSIT_LINE, TRADES_TEAM_HEADING, TRADES_TEAM_NOTE, DIRECT_PAY_NOTE, MASONRY_WAITING, CARPENTER_WAITING, BIDS_PREPARING } from '../src/lib/quoteFlow.ts';
import { designApprovedLetter, planClientMail, preparingLetter, priceReadyLetter, reminderLetter, bookedLetter, depositCentsFromQuote } from '../supabase/functions/lead-workflow/clientMail.ts';
import { parseMasonContact, tradesForClient, validContactEmail as edgeEmail, validPhone as edgePhone } from '../supabase/functions/lead-workflow/contact.ts';
import { adminConnectMail, adminRecipients } from '../supabase/functions/stripe-webhook/depositNotice.ts';
import { destinationAfterAuth, readAuthCallback } from '../src/lib/authCallback.ts';
import { commitCustomMeasure } from '../src/lib/customSize.ts';
import { conceptPath, storageSignUrl } from '../supabase/functions/lead-workflow/signedPhoto.ts';
import { anonymousSessionId, landingPath, rememberAdSource, shouldRecordLanding, sourceFromLanding, type AttributionStore } from '../src/lib/adSource.ts';
import { summarizeAdSources } from '../supabase/functions/lead-workflow/adSources.ts';
import { inStatsWindow, isIgnoredStatSource, isPreviewTraffic, parseUtcTimestamp } from '../src/lib/statsWindow.ts';
import { cookieMarksInternal, pathMarksInternal, searchMarksInternal } from '../src/lib/internalVisitor.ts';
import { FINISH_LATER_REPLY, finishLaterLetter, finishLaterUrl } from '../src/lib/finishLater.ts';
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

function priceJob(job: StoneJob, sqft: number, stone: StoneType, accents: TimberAccent[] = []): ReturnType<typeof calculateEstimate> {
  const input: EstimateInput = {
    craft: 'stone',
    projectType: job,
    selectedJobs: [job, ...accents],
    stone,
    pavingType: stone,
    kitchenLayout: '8 ft straight stone island with grill opening',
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
assertEqual('basalt patio low', patio.low, 8_250);
assertEqual('basalt patio high', patio.high, 17_500);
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
if (stonesForJob('stone_steps').map((stone) => stone.id).join(',') !== 'Match the flagstone,Concrete') throw new Error('steps offer only Match the flagstone and Concrete');
if (stoneForPalette('stone_steps', 'dark', 'over50') !== 'Match the flagstone' || scopeFromBand('stone_steps', 'm').stone !== 'Match the flagstone') throw new Error('steps default to matching the flagstone');
if (stoneRate('Concrete').high >= stoneRate('Match the flagstone').high || stoneRate('Match the flagstone').low !== 90 || stoneRate('Match the flagstone').high !== 135) throw new Error('flagstone steps keep their rate and concrete is cheaper');
if (/granite|slab|salt/i.test(stonesForJob('stone_steps').map((stone) => stone.id).join(' '))) throw new Error('no granite or slab steps');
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
for (const phrase of ['250', 'only a 250 sq ft patio', 'fence', 'chair', 'door', 'Do not add any other patio', 'TIMBER: None', 'dark charcoal', '15 by 17', 'neatly mown', 'COLOUR LOCK', 'almost black', 'irregular, random puzzle-shaped natural flagstone pieces']) {
  if (!scoped.includes(phrase)) throw new Error(`scope prompt missing: ${phrase}`);
}
for (const stale of ['16 by 16', 'When this photo shows', 'concrete edge']) {
  if (scoped.includes(stale)) throw new Error(`scope prompt still has: ${stale}`);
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
if (mixed.includes('TIMBER: None')) throw new Error('harmonized prompt must not forbid timber');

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
if (!/do not pave a separate pad/i.test(seated)) throw new Error('the prompt should say the patio is the fire pit base');
if (!/no stone plinth/i.test(seated)) throw new Error('a timber bench must not gain a stone base in the render');
if (!/not widened into a patio/i.test(seated)) throw new Error('a path and a patio must not grow an extra paved edge');
if (!/never dead-ends at a fence/i.test(seated) || !/out in the yard/.test(seated) || !/clearly connected/.test(seated) || !/Do not hug or wrap the porch steps/.test(seated)) {
  throw new Error('the layout prompt must keep the path off a gateless fence and place the patio with a clear connection');
}
if (!/4 feet wide/i.test(seated) || !/10 feet long/i.test(seated) || !/both long sides/i.test(seated)) {
  throw new Error('a 40 sq ft pathway must stay a 4-foot walk with lawn on both sides');
}
if (!/open slatted roof/i.test(mixed) || !/solid roof/i.test(mixed)) {
  throw new Error('a gazebo prompt must name a solid roof and say it is not an open slatted pergola');
}
if (!/about 10 feet clear/i.test(seated) || !/benches face the fire pit or the view/i.test(seated)) {
  throw new Error('the layout prompt must place the fire pit and the bench');
}
const pathToPatioCheck = buildScopeCritiquePrompt({
  craftMode: 'harmony',
  projects: [{ label: 'pathway', sqft: 40, stoneLabel: 'BC Basalt Flagstone', colour: 'dark charcoal' }, { label: 'patio', sqft: 120, stoneLabel: 'BC Basalt Flagstone', colour: 'dark charcoal' }],
  timberAccents: [],
  timberType: 'Live-Edge Western Red Cedar',
  timberTone: 'Natural Cedar',
  privacyScreenLf: 16,
  timberStepCount: 4,
  estimateLow: 8_000,
  estimateHigh: 14_000,
  notes: '',
});
if (!/do not fail it/i.test(pathToPatioCheck) || !/dead-ends at a fence or boundary with no gate/i.test(pathToPatioCheck) || !/strayStone/.test(pathToPatioCheck)) {
  throw new Error('the checker should accept a shed connection, flag a gateless fence, and flag a stray stub');
}
if (/starting at the house, deck, or a gate and ending at the patio/i.test(pathToPatioCheck)) {
  throw new Error('the checker must not require every path to start at the house');
}
const micaPrompt = buildConceptPrompt({
  craftMode: 'harmony',
  palette: 'warm',
  projects: [
    { label: 'patio', sqft: 120, stoneLabel: 'Mica Sandstone Flagstone', colour: 'the natural colour of that stone' },
    { label: 'pathway', sqft: 40, stoneLabel: 'Mica Sandstone Flagstone', colour: '' },
    { label: 'fire pit', sqft: 40, stoneLabel: 'Mica Sandstone Flagstone', colour: '' },
    { label: 'retaining wall', sqft: 32, stoneLabel: 'BC Fieldstone & River Rock', colour: '' },
  ],
  timberAccents: ['timber_bench', 'pergola'],
  timberType: 'Live-Edge Western Red Cedar',
  timberTone: 'Natural Cedar',
  privacyScreenLf: 16,
  timberStepCount: 4,
  estimateLow: 12_000,
  estimateHigh: 22_000,
  notes: '',
});
if (micaPrompt.indexOf('HARD LAYOUT RULES') < 0 || micaPrompt.indexOf('HARD LAYOUT RULES') > micaPrompt.indexOf('SCOPE:')) {
  throw new Error('layout constraints must come before the scope list');
}
if (!micaPrompt.includes('warm golden buff') || !/no dark grey, charcoal, or black stone/i.test(micaPrompt)) {
  throw new Error('warm mica stone must be described, with a ban on charcoal');
}
if (/keep it dark charcoal/i.test(micaPrompt) || /short run along the fence/i.test(micaPrompt)) {
  throw new Error('a warm design must not ask for charcoal or a path along the fence');
}
if (!micaPrompt.includes('REQUIRED TIMBER: timber bench, pergola') || !micaPrompt.includes('retaining wall')) {
  throw new Error('timber accents and the wall must stay in the prompt');
}
const micaCheck = buildScopeCritiquePrompt({
  craftMode: 'harmony',
  palette: 'warm',
  projects: [{ label: 'pathway', sqft: 40, stoneLabel: 'Mica Sandstone Flagstone', colour: '' }],
  timberAccents: ['timber_bench'],
  timberType: 'Live-Edge Western Red Cedar',
  timberTone: 'Natural Cedar',
  privacyScreenLf: 16,
  timberStepCount: 4,
  estimateLow: 4_000,
  estimateHigh: 8_000,
  notes: '',
});
if (!/ends at a fence or boundary with no gate/i.test(micaCheck) || !/colourMatches/.test(micaCheck)) {
  throw new Error('the checker must ask whether the path ends at a fence and whether the colour matches');
}
for (const stone of ['BC Basalt Flagstone', 'Rundle Flagstone', 'San Juan Slate Flagstone', 'Mica Sandstone Flagstone', 'Haddington Island Flagstone', 'BC Basalt Wall Rock', 'Coastal Granite', 'BC Fieldstone & River Rock', 'Haddington Island Ashlar', 'Basalt Thin Veneer', 'Slate Ledger Veneer', 'Granite Thin Veneer', 'Cultured Stone Veneer', 'Match the flagstone', 'Concrete', 'BC Fieldstone Veneer', 'Rundle Thin Veneer', 'Granite Hearth Slab'] as StoneType[]) {
  const described = STONE_COLOURS[stone];
  if (!described || described.prompt.length < 20 || stoneRate(stone).colour !== described.prompt) {
    throw new Error(`stone catalogue is missing an explicit prompt colour: ${stone}`);
  }
}
if (isDailyDesignLimit('Please try again tomorrow.') !== true || isDailyDesignLimit('The design could not be prepared.') !== false) {
  throw new Error('the daily design limit should be recognized only from the existing email cap');
}
if (!DAILY_DESIGN_LIMIT_COPY.includes("You've made 3 designs today")) throw new Error('daily limit copy drifted');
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
if (!/do not add a patio/i.test(lonePit) || !/own round flagstone pad/i.test(lonePit)) {
  throw new Error('a fire pit without a patio should include a surround pad and say why');
}
if (authRedirect('/admin', { configured: 'https://stone.example', pageOrigin: 'http://localhost:5173' }) !== 'https://stone.example/admin') {
  throw new Error('admin magic link must prefer the published origin over localhost');
}
if (authRedirect('/admin', { configured: 'https://other.example', pageOrigin: 'https://stoneandtimbermarketplace.bolt.host' }) !== 'https://stoneandtimbermarketplace.bolt.host/admin') {
  throw new Error('a live page must send the magic link back to itself, not a different configured origin');
}
if (authRedirect('/admin', { configured: 'https://other.example', pageOrigin: 'https://beeyousanctuary-sys-m4h6.bolt.host' }) !== 'https://stoneandtimbermarketplace.bolt.host/admin') {
  throw new Error('the retired Bolt host must be rewritten to the published site');
}
if (authRedirect('/admin', { configured: 'https://beeyousanctuary-sys-m4h6.bolt.host', pageOrigin: 'http://localhost:5173' }) !== 'https://stoneandtimbermarketplace.bolt.host/admin') {
  throw new Error('a retired APP_ORIGIN must not be used for the magic link');
}
if (absoluteAppLink('/admin', 'https://beeyousanctuary-sys-m4h6.bolt.host/admin/leads/abc') !== 'https://stoneandtimbermarketplace.bolt.host/admin/leads/abc') {
  throw new Error('a retired host link must keep its path on the published site');
}
if (authRedirect('/admin', { configured: '', pageOrigin: 'https://stone.example' }) !== 'https://stone.example/admin') {
  throw new Error('admin magic link must use the page origin when no published origin is set');
}
const hashLink = readAuthCallback('https://stone.example/#access_token=tok&refresh_token=ref&type=magiclink');
if (hashLink.accessToken !== 'tok' || hashLink.refreshToken !== 'ref') throw new Error('the homepage must read an implicit access token from the hash');
const codeLink = readAuthCallback('https://stone.example/admin?code=abc');
if (codeLink.code !== 'abc') throw new Error('admin must read a PKCE code');
if (destinationAfterAuth({ path: '/', hadCallback: true, isAdmin: true, isStaff: true, remembered: null }) !== '/admin') {
  throw new Error('an admin who lands on the homepage with a magic-link hash must be sent to /admin');
}
if (destinationAfterAuth({ path: '/', hadCallback: true, isAdmin: false, isStaff: true, remembered: '/trades' }) !== '/trades') {
  throw new Error('a trades sign-in that lands on the homepage must be sent to /trades');
}
if (destinationAfterAuth({ path: '/admin', hadCallback: true, isAdmin: true, isStaff: true, remembered: '/admin' }) !== null) {
  throw new Error('an admin already on /admin should stay there');
}
if (destinationAfterAuth({ path: '/', hadCallback: false, isAdmin: true, isStaff: true, remembered: null }) !== null) {
  throw new Error('a stored session on the homepage must not redirect by itself');
}
if (!isAdminEmail(' BeeYouSanctuary@gmail.com ', 'other@example.com, beeyousanctuary@gmail.com', null)) {
  throw new Error('admin allowlist must ignore case and spaces');
}
if (!isAdminEmail('beeyousanctuary@gmail.com', 'beeyousanctuary@gmail.com rock@example.com', null)) {
  throw new Error('admin allowlist must accept space-separated emails');
}
if (isAdminEmail('visitor@example.com', 'beeyousanctuary@gmail.com', null)) {
  throw new Error('a signed-in visitor must not pass the admin check');
}
if (parseAllowlist(' a@b.com; c@d.com,\n e@f.com ').join('|') !== 'a@b.com|c@d.com|e@f.com') {
  throw new Error('allowlist parsing drifted');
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

const patioScope = { ...scopeFromBand('patio', 'l', 'BC Basalt Flagstone'), stone: 'BC Basalt Flagstone' as const };
const pitScope = { ...scopeFromBand('firepit', 'm', 'BC Basalt Flagstone'), stone: 'BC Basalt Flagstone' as const };
const overPlan: EstimateInput = {
  craft: 'stone',
  projectType: 'patio',
  selectedJobs: ['patio', 'firepit', 'gazebo'],
  stone: 'BC Basalt Flagstone',
  pavingType: 'BC Basalt Flagstone',
  kitchenLayout: '8 ft straight stone island with grill opening',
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
if (!benchLine || !/no separate stone base/i.test(benchLine.detail ?? '') || !/cedar bench/i.test(benchLine.label) || !/footings included/i.test(benchLine.label)) {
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
  kitchenLayout: '8 ft straight stone island with grill opening',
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
if (prefs['Gazebo'] !== 'Cedar gazebo, Size not specified, Western Red Cedar, Natural Cedar tone') {
  throw new Error(`gazebo line missing: ${prefText}`);
}
if (/live-?edge/i.test(prefs['Gazebo'] ?? '')) throw new Error('saved gazebo brief must ignore live-edge');
if (prefs['Timber'] || prefs['Timber tone']) throw new Error(`timber should sit on the accent line: ${prefText}`);
if (prefs['Palette'] !== 'Dark charcoal') throw new Error(`palette label: ${prefText}`);
if (prefs['Budget'] !== '$30k – $50k') throw new Error(`budget label: ${prefText}`);
if (prefs['Project size'] !== '250 sq ft') throw new Error(`size label: ${prefText}`);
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
if (traded['Gazebo'] !== 'Cedar gazebo, Size not specified, Western Red Cedar, Natural Cedar tone') throw new Error(`gazebo with trades: ${JSON.stringify(traded)}`);

const indoor = priceJob('indoor_fireplace', 65, 'Basalt Thin Veneer');
assertEqual('indoor reface low', indoor.low, 3_400);
assertEqual('indoor reface high', indoor.high, 9_000);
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
  kitchenLayout: '8 ft straight stone island with grill opening',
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
  kitchenLayout: '8 ft straight stone island with grill opening',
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
  kitchenLayout: '8 ft straight stone island with grill opening',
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
if (canTransition('new', 'booked') || canTransition('quoted', 'booked') || canTransition('booked', 'quoted') || canTransition('booked', 'approved')) {
  throw new Error('a deposit cannot skip a quote, and a booked lead cannot be edited');
}
if (!canTransition('new', 'approved') || !canTransition('approved', 'approved') || !masonCanQuote('new') || !masonCanQuote('assigned') || !masonCanQuote('approved')) {
  throw new Error('a mason quote is approved immediately and can be edited until the deposit is paid');
}
if (masonCanQuote('booked')) throw new Error('a booked lead is not open for a quote');
if (!PARTNER_TERMS.startsWith('I agree that, in exchange for this referred client')) throw new Error('partner terms wording drifted');
const termsMigration = readFileSync(new URL('../supabase/migrations/20261202210000_quote_terms.sql', import.meta.url), 'utf8');
if (!/add column if not exists quote_terms_accepted_at/i.test(termsMigration)) throw new Error('quote terms need an idempotent timestamp column');
const workflow = readFileSync(new URL('../supabase/functions/lead-workflow/index.ts', import.meta.url), 'utf8');
const quoteBranch = workflow.slice(workflow.indexOf('if (audience === "quote")'), workflow.indexOf('const visible = clientCanSeeQuote'));
if (!quoteBranch || /projectUrl|project_token/.test(quoteBranch) || !workflow.includes('return json(masonSafe({ ok: true, lead:')) {
  throw new Error('a mason quote response must not include the client project link');
}
if (!validContactEmail('jobs@harbourstone.example') || validContactEmail('not-an-email') || !validPhone('(250) 555-0148') || validPhone('555-0148')) {
  throw new Error('mason contact needs a real email and a phone with at least 10 digits');
}
if (validContactEmail('jobs@harbourstone.example') !== edgeEmail('jobs@harbourstone.example') || validPhone('2505550148') !== edgePhone('2505550148')) {
  throw new Error('the quote form and the server disagree on contact validation');
}
const missingCompany = parseMasonContact({ company: 'A', contactEmail: 'jobs@harbourstone.example', phone: '250-555-0148' });
const goodContact = parseMasonContact({ company: 'Harbour Stone Co.', contactEmail: 'jobs@harbourstone.example', phone: '250-555-0148', address: '12 Wharf Street' });
if (missingCompany.ok || !goodContact.ok) throw new Error('the server must require a company name, email, and phone');
const hidden = tradesForClient(false, { tradesperson_company: 'Harbour Stone Co.', tradesperson_email: 'jobs@harbourstone.example', tradesperson_phone: '250-555-0148', tradesperson_address: '12 Wharf Street' });
if (hidden.tradesCompany || hidden.tradesEmail || hidden.tradesPhone || hidden.tradesAddress) {
  throw new Error('the client must not see mason contact before the deposit is paid');
}
const shown = tradesForClient(true, { tradesperson_company: 'Harbour Stone Co.', tradesperson_email: 'jobs@harbourstone.example', tradesperson_phone: '250-555-0148', tradesperson_address: '12 Wharf Street' });
if (shown.tradesCompany !== 'Harbour Stone Co.' || shown.tradesEmail !== 'jobs@harbourstone.example' || !shown.tradesAddress.includes('Wharf')) {
  throw new Error('after the deposit the client sees the mason company, email, phone, and address');
}
const notice = adminConnectMail({ origin: 'https://example.com', token: 'connect-token', clientName: 'Alex Morgan' });
if (!notice.html.includes('https://example.com/connect/connect-token') || /\/project\//.test(notice.html)) {
  throw new Error('the admin deposit email must carry the mason connected link and not the client project link');
}
const blankNotice = adminConnectMail({ origin: 'https://example.com', token: 'connect-token', clientName: '   ' });
if (!blankNotice.subject.endsWith('for Homeowner') || !blankNotice.html.includes('Homeowner has paid')) {
  throw new Error('a blank client name should read Homeowner in the deposit email');
}
if (adminRecipients('BeeyouSanctuary@gmail.com, other@example.com', 'fallback@example.com').join(',') !== 'beeyousanctuary@gmail.com,other@example.com') {
  throw new Error('deposit mail should go to ADMIN_EMAILS');
}
const contactMigration = readFileSync(new URL('../supabase/migrations/20261202223000_mason_contact.sql', import.meta.url), 'utf8');
if (!/tradesperson_company/.test(contactMigration) || !/mason_connect_token/.test(contactMigration)) {
  throw new Error('mason contact needs an idempotent company column and a connect token');
}
if (!workflow.includes('parseMasonContact') || !workflow.includes('action === "connectGet"') || !workflow.includes('masonSafe({ lead: await present(lead, "connect"')) {
  throw new Error('the connect link must be a separate token and must not return the client project link');
}
if (PREPARING_QUOTE !== 'Our team is preparing your quote') throw new Error('the project page heading drifted');
if (balanceHeading(1) !== 'Balance paid directly to our team' || balanceHeading(2) !== 'Balance paid directly to our team') {
  throw new Error('the balance line drifted');
}
const implied = impliedDepositCopy(12_000, 20_000);
if (!implied.startsWith('Deposit to secure your spot (6%) $720 – $1,200\n') || !implied.includes('Credited in full toward your final build.') || /\bfee\b/i.test(implied)) {
  throw new Error(`the concept screen should show the 6% deposit range: ${implied}`);
}
const ready = priceReadyLetter({ email: 'alex@example.com', projectUrl: 'https://example.com/project/abc', depositCents: depositCentsFromQuote(1_200_000) });
if (!ready.subject.includes('$720') || /\bfee\b/i.test(ready.subject + ready.html) || !ready.html.includes('https://example.com/project/abc')) {
  throw new Error('the price-ready email needs the deposit in the subject and the project link');
}
const preparing = preparingLetter({ email: 'alex@example.com', projectUrl: 'https://example.com/project/abc' });
if (preparing.subject !== PREPARING_QUOTE || !preparing.html.includes(PREPARING_QUOTE)) throw new Error('the brief email should match the project page');
const reminder = reminderLetter({ email: 'alex@example.com', projectUrl: 'https://example.com/project/abc', depositCents: 72_000 });
if (/\bfee\b/i.test(reminder.html) || reminder.html.includes('mason@')) throw new Error('the reminder is for the client only');
const forward = planClientMail({
  letter: preparing,
  mailFrom: '',
  resendKey: 'test-key',
  adminEmails: 'Owner@Example.com',
  notifyFallback: 'fallback@example.com',
});
if (forward.mode !== 'forward' || forward.subject !== `Forward to client: ${PREPARING_QUOTE}` || !forward.html.startsWith('<p><strong>Forward this email to alex@example.com</strong></p>') || !forward.html.endsWith(preparing.html) || forward.to.join(',') !== 'owner@example.com') {
  throw new Error('without MAIL_FROM the admin gets a ready-to-forward copy');
}
const direct = planClientMail({
  letter: ready,
  mailFrom: 'Stone & Timber <hello@stoneandtimber.example>',
  resendKey: 'test-key',
  adminEmails: 'owner@example.com',
  notifyFallback: 'fallback@example.com',
});
if (direct.mode !== 'client' || direct.to.join(',') !== 'alex@example.com' || direct.subject !== ready.subject || direct.html !== ready.html) {
  throw new Error('a configured MAIL_FROM sends the letter straight to the client');
}
const unsent = planClientMail({ letter: ready, mailFrom: '', resendKey: '', adminEmails: '', notifyFallback: '' });
if (unsent.mode !== 'unsent') throw new Error('missing mail config should not pretend the email was sent');
const mailCopies = [
  '../supabase/functions/submit-lead/clientMail.ts',
  '../supabase/functions/stripe-webhook/clientMail.ts',
  '../supabase/functions/deposit-reminder/clientMail.ts',
].map((path) => readFileSync(new URL(path, import.meta.url), 'utf8'));
const canonicalMail = readFileSync(new URL('../supabase/functions/lead-workflow/clientMail.ts', import.meta.url), 'utf8');
if (mailCopies.some((copy) => copy !== canonicalMail)) throw new Error('client mail helper copies drifted');
const reminderMigration = readFileSync(new URL('../supabase/migrations/20261202234500_deposit_reminder.sql', import.meta.url), 'utf8');
if (!/add column if not exists deposit_reminder_sent_at/i.test(reminderMigration)) throw new Error('the reminder needs an idempotent timestamp');
const reminderCron = readFileSync(new URL('../supabase/migrations/20261203010000_deposit_reminder_cron.sql', import.meta.url), 'utf8');
if (!reminderCron.includes('https://khxlznvrdtrntyrxgxde.supabase.co/functions/v1/deposit-reminder') || !reminderCron.includes('vault.decrypted_secrets') || !reminderCron.includes("name = 'deposit_reminder_secret'") || !reminderCron.includes('x-reminder-secret') || !reminderCron.includes('cron.schedule')) {
  throw new Error('the reminder cron must call the project function with the Vault secret');
}
if (/alter database/i.test(reminderCron) || !/secret is null/.test(reminderCron)) {
  throw new Error('the reminder cron must skip when the Vault secret is missing and must not need superuser settings');
}
const reminderFn = readFileSync(new URL('../supabase/functions/deposit-reminder/index.ts', import.meta.url), 'utf8');
if (!reminderFn.includes('x-reminder-secret') || !reminderFn.includes('deposit_reminder_sent_at') || reminderFn.includes('mason_email')) {
  throw new Error('the reminder must be secret-gated, sent once, and must not email the mason');
}
if (commitCustomMeasure('120', 20, 2000) !== 120) throw new Error('a typed 120 must stay 120');
if (commitCustomMeasure('1', 20, 2000) !== 20 || commitCustomMeasure('9000', 20, 2000) !== 2000) throw new Error('custom sizes clamp only to the min and max');
if (commitCustomMeasure('', 20, 2000) !== null || commitCustomMeasure('12', 20, 2000) !== 20) throw new Error('an unfinished custom size should not invent a preset');
const signed = storageSignUrl('https://example.supabase.co', '/object/sign/lead-photos/id/concept.jpg?token=ab+cd');
if (!signed.startsWith('https://example.supabase.co/storage/v1/object/sign/') || !signed.includes('token=ab%2Bcd')) {
  throw new Error('signed photo URLs must keep the storage token');
}
if (conceptPath(null, ['a/before.jpg', 'a/concept.jpg']) !== 'a/concept.jpg') throw new Error('the design photo can live beside the before photo');
if (conceptPath('a/concept.webp', ['a/before.jpg', 'a/other.jpg']) !== 'a/concept.webp') throw new Error('the named design path wins');
if (!quoteClosedMessage('booked').includes('already booked')) {
  throw new Error('a booked quote link needs a plain message');
}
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

function round50(value: number): number {
  return Math.round(value / 50) * 50;
}

function expectScaled(label: string, low: number, high: number, baseLow: number, baseHigh: number, ratio: number) {
  const expectedLow = round50(baseLow * ratio);
  const expectedHigh = Math.max(round50(Math.max(baseHigh * ratio, baseLow * ratio)), expectedLow);
  assertEqual(`${label} low`, low, expectedLow);
  assertEqual(`${label} high`, high, expectedHigh);
}

function sizedTimber(accent: TimberItemId, band: TimberSizeBand, custom?: Partial<TimberSizeChoice>) {
  const size = { ...timberSizeFromBand(accent, band), ...custom, band };
  const input: EstimateInput = {
    craft: 'stone',
    projectType: 'patio',
    selectedJobs: ['patio', accent],
    stone: 'BC Basalt Flagstone',
    pavingType: 'BC Basalt Flagstone',
    kitchenLayout: '8 ft straight stone island with grill opening',
    countertopType: 'Flamed Black Granite',
    mantel: 'Full Stone / No Mantel',
    hearth: 'None / Flush Floor',
    timberType: 'Live-Edge Western Red Cedar',
    budget: 'tier2',
    crossCraftAddOn: 'none',
    projectSqft: 120,
    projects: [{ ...scopeFromBand('patio', 's', 'BC Basalt Flagstone'), stone: 'BC Basalt Flagstone' }],
    timberAccents: [accent],
    privacyScreenLf: size.lengthFt ?? 16,
    timberStepCount: size.count ?? 4,
    timberSizes: { [accent]: size },
  };
  return { size, estimate: calculateEstimate(input), input };
}

const flatBase: Record<TimberItemId, { low: number; high: number; ratio: (size: TimberSizeChoice) => number }> = {
  pergola: { low: 7500, high: 14000, ratio: (size) => ((size.widthFt ?? 12) * (size.lengthFt ?? 12)) / 144 },
  gazebo: { low: 12000, high: 25000, ratio: (size) => ((size.widthFt ?? 12) * (size.lengthFt ?? 12)) / 144 },
  privacy_screen: { low: 95, high: 145, ratio: (size) => size.lengthFt ?? 16 },
  timber_steps: { low: 400, high: 750, ratio: (size) => size.count ?? 5 },
  timber_bench: { low: 1400, high: 2800, ratio: (size) => (size.lengthFt ?? 6) / 6 },
};

for (const accent of ['pergola', 'gazebo', 'privacy_screen', 'timber_steps', 'timber_bench'] as TimberItemId[]) {
  for (const band of ['s', 'm', 'l', 'custom'] as TimberSizeBand[]) {
    const custom = accent === 'pergola' && band === 'custom'
      ? { widthFt: 15, lengthFt: 20 }
      : accent === 'gazebo' && band === 'custom'
        ? { widthFt: 8, lengthFt: 10 }
        : accent === 'privacy_screen' && band === 'custom'
          ? { lengthFt: 10, heightFt: 5 }
          : accent === 'timber_steps' && band === 'custom'
            ? { count: 6 }
            : accent === 'timber_bench' && band === 'custom'
              ? { lengthFt: 10 }
              : {};
    const { size, estimate, input } = sizedTimber(accent, band, custom);
    const base = flatBase[accent];
    const ratio = base.ratio(size);
    const unit = accent === 'privacy_screen' || accent === 'timber_steps';
    if (unit) {
      expectScaled(`${accent} ${band}`, estimate.timberLow, estimate.timberHigh, base.low * ratio, base.high * ratio, 1);
    } else {
      expectScaled(`${accent} ${band}`, estimate.timberLow, estimate.timberHigh, base.low, base.high, ratio);
    }
    const summary = timberSizeSummary(accent, size);
    if (summary === 'Size not specified') throw new Error(`${accent} ${band} summary missing`);
    const prefsLine = materialPrefsForLead({
      jobs: ['patio', accent],
      timberAccents: [accent],
      timberType: 'Live-Edge Western Red Cedar',
      timberTone: 'Natural Cedar',
      timberSizes: { [accent]: size },
    });
    const label = accent === 'pergola' ? 'Pergola' : accent === 'gazebo' ? 'Gazebo' : accent === 'privacy_screen' ? 'Privacy screen' : accent === 'timber_steps' ? 'Timber steps' : 'Timber bench';
    if (!prefsLine[label]?.includes(summary)) throw new Error(`${accent} ${band} brief missing size: ${prefsLine[label]}`);
    if (/live-?edge/i.test(prefsLine[label] ?? '')) throw new Error(`${accent} brief still shows live-edge`);
    const prompt = buildConceptPrompt({
      craftMode: 'harmony',
      projects: [{ label: 'patio', sqft: 120, stoneLabel: 'BC Basalt Flagstone', colour: 'dark charcoal' }],
      timberAccents: [accent],
      timberType: input.timberType,
      timberTone: 'Natural Cedar',
      privacyScreenLf: input.privacyScreenLf,
      timberStepCount: input.timberStepCount,
      timberSizes: { [accent]: size },
      estimateLow: estimate.low,
      estimateHigh: estimate.high,
      notes: '',
    });
    if (/live-?edge/i.test(prompt)) throw new Error(`${accent} render prompt still says live-edge`);
    const clause = accent === 'pergola' || accent === 'gazebo'
      ? `approximately ${size.widthFt} by ${size.lengthFt} feet`
      : accent === 'privacy_screen'
        ? `approximately ${size.lengthFt} feet long`
        : accent === 'timber_steps'
          ? `approximately ${size.count} steps`
          : `approximately ${size.lengthFt} feet long`;
    if (!prompt.includes(clause)) throw new Error(`${accent} ${band} prompt missing ${clause}`);
  }
}

const screenShort = sizedTimber('privacy_screen', 'custom', { lengthFt: 10, heightFt: 4 });
const screenTall = sizedTimber('privacy_screen', 'custom', { lengthFt: 10, heightFt: 8 });
if (screenShort.estimate.timberLow !== screenTall.estimate.timberLow || screenShort.estimate.timberHigh !== screenTall.estimate.timberHigh) {
  throw new Error('screen height must not change the length price');
}
const unsizedBench = priceJob('patio', 120, 'BC Basalt Flagstone', ['timber_bench']);
assertEqual('unsized bench stays the flat price', unsizedBench.timberLow, 1400);
assertEqual('unsized bench high stays the flat price', unsizedBench.timberHigh, 2800);

if (TIMBER_OPTIONS.some((option) => /live-?edge/i.test(option.label))) throw new Error('live-edge is still a timber option');
const oldBrief = briefForLead({
  timberType: 'Live-Edge Western Red Cedar',
  timberTone: 'Natural Cedar',
  privacyScreenLf: 16,
  projects: [{ job: 'patio', sqft: 250, stone: 'BC Basalt Flagstone' }],
}, { jobs: ['patio', 'pergola'], craft: 'harmony' });
if (oldBrief.timberType !== 'Live-Edge Western Red Cedar') throw new Error('an old live-edge brief must still open');
if ('timberSizes' in oldBrief) throw new Error('an old brief must not invent a size');
const oldShown = materialPrefsForLead({
  jobs: ['patio', 'pergola'],
  timberType: 'Live-Edge Western Red Cedar',
  timberTone: 'Natural Cedar',
});
if (!oldShown['Pergola']?.includes('Size not specified') || /live-?edge/i.test(oldShown['Pergola'] ?? '')) {
  throw new Error(`old pergola brief display: ${oldShown['Pergola']}`);
}

if (!notesNeedCustomReview('raised 2 ft patio')) throw new Error('raised 2 ft patio must be flagged');
if (notesNeedCustomReview('') || notesNeedCustomReview('a 12 ft path beside the 20 ft fence')) {
  throw new Error('empty notes and ordinary lengths must not be flagged');
}
const retainingOnly = { jobs: ['retaining_wall'], band: 'custom', notes: '' };
if (notesNeedCustomReview(retainingOnly.notes)) throw new Error('the retaining-wall option and a custom size must not flag by themselves');

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), '..');
const appSource = readFileSync(join(repoRoot, 'src/components/StoneAndTimberApp.tsx'), 'utf8');
const conceptSource = appSource.slice(appSource.indexOf('const ConceptReveal'), appSource.indexOf('const SubmittedStatusCard'));
const submittedSource = appSource.slice(appSource.indexOf('const SubmittedStatusCard'), appSource.indexOf('const BeforeAfterSlider'));
if (conceptSource.includes('lineItems') || conceptSource.includes('tradeSplitLines') || submittedSource.includes('tradeSplitLines')) {
  throw new Error('the client concept and confirmation must not show a price breakdown');
}
if (!conceptSource.includes('ESTIMATE_RANGE_NOTE}') || !conceptSource.includes('<ConceptDisclaimer />')) {
  throw new Error('the client concept is missing the price note or the render note');
}
if (BUILDER_CONFIRMS_PRICE !== 'Our team confirms the final price after a site visit.') throw new Error('builder price note drifted');
if (!CONCEPT_RENDER_NOTE.startsWith('This image is a basic concept render')) throw new Error('render note drifted');
if (CONCEPT_DISCLAIMER !== "This preview shows the general layout and style. It's a concept, not a quote, and our team will fine-tune the details with you at the site walkthrough.") {
  throw new Error('concept disclaimer drifted');
}
if (CONCEPT_EMAIL !== 'stoneandtimbermarketplace@gmail.com') throw new Error('concept email drifted');
{
  const disclaimerSource = readFileSync(join(repoRoot, 'src/components/ConceptDisclaimer.tsx'), 'utf8');
  if (!disclaimerSource.includes('mailto:${CONCEPT_EMAIL}')) throw new Error('the disclaimer email must be a mailto link');
  // One disclaimer block under the slider: the old pair of notes must be gone from the client screens.
  if (/PREVIEW_PLACEMENT_NOTE|\{CONCEPT_RENDER_NOTE\}/.test(appSource)) throw new Error('the old duplicate concept notes are still on the app screens');
  if (!conceptSource.includes('ROUGH_CONCEPT_NOTE') || /\b(AI|artificial|model|Gemini)\b/.test(ROUGH_CONCEPT_NOTE)) throw new Error('the gentle concept note must show and stay plain');
  const formSource = readFileSync(join(repoRoot, 'src/components/HomeownerForm.tsx'), 'utf8');
  if (formSource.includes('Victoria & Vancouver') || !formSource.includes('Vancouver Island')) throw new Error('the location badge must match the location list');
  if (formSource.includes('KITCHEN_LAYOUT_OPTIONS.map')) throw new Error('the kitchen layout must follow the kitchen size, not a second picker');
  if (!/const done = \[projects\.length > 0, projects\.length > 0 && Boolean\(palette\), Boolean\(photo\), canGenerate\]/.test(formSource)) {
    throw new Error('the progress bar must follow project, colour, photo, then design');
  }
  const projectAt = formSource.indexOf('Pick your project');
  const colourAt = formSource.indexOf('title="Colour"');
  const photoAt = formSource.indexOf('title="Upload your space"');
  if (projectAt < 0 || colourAt < 0 || photoAt < 0 || !(projectAt < colourAt && colourAt < photoAt)) {
    throw new Error('the form must ask for the project and colour before the photo');
  }
  if (!formSource.includes('data-testid="ballpark-range"') || !formSource.includes('formatClientEstimateRange(estimate)')) {
    throw new Error('the form must show the live ballpark from the existing estimate formatter');
  }
  if (!formSource.includes('No photo handy? Request a free site walkthrough') || !formSource.includes('Not at home? Send me a link to finish later')) {
    throw new Error('the photo step must offer a walkthrough and a finish-later button');
  }
}
const pagesSource = readFileSync(join(repoRoot, 'src/components/QuoteFlowPages.tsx'), 'utf8');
const projectSource = pagesSource.slice(pagesSource.indexOf('export const ProjectPage'), pagesSource.indexOf('export const ConnectPage'));
if (projectSource.includes('Stone work:') || projectSource.includes('Timber work:')) {
  throw new Error('the client project page still shows a category price');
}
if (!projectSource.includes("'6% booking deposit'}") || !projectSource.includes('{CLIENT_ESTIMATE_DISCLAIMER}') || /fee/i.test(projectSource.slice(projectSource.indexOf('Initial project deposit'), projectSource.indexOf('Initial project deposit') + 200)) || !projectSource.includes('depositLabel') || !PROJECT_DEPOSIT_NAME.includes('credited in full')) {
  throw new Error('the client project page must keep the deposit');
}
for (const letter of [preparing, ready, reminder]) {
  if (/Stone work|Timber work|per sq|\/sq ft|materials|labour/i.test(letter.html)) {
    throw new Error(`client email has a price breakdown: ${letter.subject}`);
  }
  if (!letter.html.includes('stoneandtimbermarketplace@gmail.com')) throw new Error('client email support address drifted');
}
if (!ready.html.includes('Credited toward your confirmed total') || !reminder.html.includes('Credited toward your confirmed total')) {
  throw new Error('client emails must keep the deposit credit wording');
}
const indexHtml = readFileSync(join(repoRoot, 'index.html'), 'utf8');
if (!indexHtml.includes('<title>Stone & Timber — Design your backyard</title>')) throw new Error('page title drifted');
if (indexHtml.includes('Stone & Timber Marketplace') || indexHtml.includes('og:site_name')) throw new Error('marketplace branding leaked into the page head');
const logoSource = readFileSync(join(repoRoot, 'src/components/BrandLogo.tsx'), 'utf8');
if (!logoSource.includes('MASONRY &amp; ARCHITECTURAL WOOD') || !logoSource.includes('logo-mark-bold.png') || logoSource.includes('MARKETPLACE')) {
  throw new Error('header logo drifted');
}
if (appSource.includes('Stone & Timber Marketplace') || pagesSource.includes('Stone & Timber Marketplace') || appSource.includes('<footer') || pagesSource.includes('<footer')) {
  throw new Error('marketplace name leaked into the app chrome');
}
if (/estimate guarantee/i.test(appSource + pagesSource + indexHtml + canonicalMail)) throw new Error('estimate guarantee language must not appear');
const flagsMigration = readFileSync(join(repoRoot, 'supabase/migrations/20261203180000_brief_review_flags.sql'), 'utf8');
if (!/add column if not exists client_requested_changes boolean/i.test(flagsMigration) || !/add column if not exists needs_custom_review boolean/i.test(flagsMigration)) {
  throw new Error('review flags need idempotent boolean columns');
}
const hostFiles = [
  'supabase/functions/lead-workflow/mail.ts',
  'supabase/functions/submit-lead/index.ts',
  'supabase/functions/stripe-webhook/index.ts',
  'supabase/functions/deposit-reminder/index.ts',
].map((path) => readFileSync(join(repoRoot, path), 'utf8'));
if (hostFiles.some((source) => !source.includes(PUBLISHED_SITE_ORIGIN))) throw new Error('email and Stripe origins must fall back to the published site');
if (PUBLISHED_SITE_ORIGIN !== 'https://stoneandtimbermarketplace.bolt.host') throw new Error('published site drifted');

const oneBid = clientPackage([{ role: 'mason', label: 'Mason', cents: 1_600_000 }]);
const twoBid = clientPackage([
  { role: 'mason', label: 'Mason', cents: 1_000_000 },
  { role: 'carpenter', label: 'Carpenter', cents: 600_000 },
]);
const referred = clientPackage([
  { role: 'mason', label: 'Mason', cents: 1_000_000 },
  { role: 'carpenter', label: 'Carpenter', cents: 600_000 },
], 600, 300);
for (const pack of [oneBid, twoBid]) {
  if (pack.quoteCents !== 1_600_000 || pack.totalCents !== 1_696_000 || pack.depositCents !== 96_000 || pack.partnerFeeCents !== 96_000) {
    throw new Error(`package math drifted: ${pack.totalCents}/${pack.depositCents}`);
  }
  if (pack.stripeCents !== pack.depositCents || pack.totalCents - pack.quoteCents !== pack.depositCents) {
    throw new Error('the Stripe charge must equal the displayed deposit, which is the project total minus the trade quotes');
  }
}
if (oneBid.balances.length !== 1 || oneBid.balances[0].cents !== 1_600_000) throw new Error('one bid keeps a single builder balance');
if (twoBid.balances.map((row) => row.cents).join(',') !== '1000000,600000') throw new Error('two bids keep a balance for each tradesperson');
if (referred.depositCents !== 96_000 || referred.partnerFeeCents !== 48_000 || referred.stripeCents !== 96_000 || referred.totalCents !== 1_696_000) {
  throw new Error('a 3% mason referral changes the partner fee only; the client deposit stays 6%');
}
const edgeOne = edgePackage([{ role: 'mason', label: 'Mason', cents: 1_600_000 }]);
const edgeTwo = edgePackage([
  { role: 'mason', label: 'Mason', cents: 1_000_000 },
  { role: 'carpenter', label: 'Carpenter', cents: 600_000 },
], 600, 300);
if (edgeOne.depositCents !== oneBid.depositCents || edgeOne.stripeCents !== oneBid.stripeCents || edgeTwo.partnerFeeCents !== 48_000 || edgeTwo.depositCents !== 96_000) {
  throw new Error('the edge package math drifted from the client package math');
}

const hiddenPrices = clientBidHeadline({ hasTimber: true, masonCoversTimber: false, masonQuoted: true, carpenterQuoted: false, status: 'quoted' });
const carpenterFirst = clientBidHeadline({ hasTimber: true, masonCoversTimber: null, masonQuoted: false, carpenterQuoted: true, status: 'quoted' });
const neitherBid = clientBidHeadline({ hasTimber: true, masonCoversTimber: null, masonQuoted: false, carpenterQuoted: false, status: 'assigned' });
const bothWaiting = clientBidHeadline({ hasTimber: true, masonCoversTimber: false, masonQuoted: true, carpenterQuoted: true, status: 'quoted' });
const bothApproved = clientBidHeadline({ hasTimber: true, masonCoversTimber: false, masonQuoted: true, carpenterQuoted: true, status: 'approved' });
const stoneOnly = clientBidHeadline({ hasTimber: false, masonCoversTimber: null, masonQuoted: false, carpenterQuoted: false, status: 'new' });
if (hiddenPrices.showPrices || hiddenPrices.headline !== MASONRY_WAITING) throw new Error('a masonry-only bid must wait on the carpenter with no price');
if (carpenterFirst.showPrices || carpenterFirst.headline !== CARPENTER_WAITING) throw new Error('a carpenter-only bid must wait on the mason with no price');
if (neitherBid.showPrices || neitherBid.headline !== BIDS_PREPARING) throw new Error('a timber job with no bids yet should say the bids are being prepared');
if (bothWaiting.showPrices) throw new Error('both bids still hide prices until an admin approves the package');
if (!bothApproved.showPrices) throw new Error('an approved package shows the price');
if (stoneOnly.showPrices || stoneOnly.headline !== PREPARING_QUOTE) throw new Error('a stone-only job keeps the single-bid waiting line');
const edgeHidden = edgeBidHeadline({ hasTimber: true, masonCoversTimber: false, masonQuoted: true, carpenterQuoted: false, status: 'quoted', canSeeQuote: clientCanSeeQuote });
if (edgeHidden.headline !== hiddenPrices.headline || edgeHidden.showPrices) throw new Error('the edge bid headline drifted');

const timberOnly = timberItems({
  jobs: ['patio', 'pergola', 'privacy_screen'],
  brief: {
    timberAccents: ['pergola', 'privacy_screen'],
    timberSizes: { pergola: { widthFt: 12, lengthFt: 12 }, privacy_screen: { lengthFt: 16, heightFt: 6 } },
  },
  material_prefs: { Patio: '250 sq ft, BC Basalt Flagstone', 'Timber work': '$7,500 – $14,000' },
});
if (timberOnly.some((item) => /patio|stone|\$/i.test(item.label + item.detail))) throw new Error(`the carpenter list must be timber only: ${JSON.stringify(timberOnly)}`);
if (!timberOnly.some((item) => item.label === 'Pergola' && item.detail.includes('12 by 12'))) throw new Error('the carpenter list must include the pergola size');
if (!timberOnly.some((item) => item.label === 'Privacy screen' && item.detail.includes('16 ft'))) throw new Error('the carpenter list must include the screen size');
if (!packageReady({ quoted_at: 't', mason_covers_timber: false, carpenter_quoted_at: null, jobs: ['pergola'] }) ) {
  /* mason quoted, carpenter missing */
}
if (packageReady({ quoted_at: 't', mason_covers_timber: false, carpenter_quoted_at: null, jobs: ['patio', 'pergola'] })) {
  throw new Error('a split package cannot be approved before the carpenter bids');
}
if (!packageReady({ quoted_at: 't', carpenter_quoted_at: 't', mason_covers_timber: false, jobs: ['patio', 'pergola'] })) {
  throw new Error('a split package can be approved once both bids are in');
}
if (!packageReady({ quoted_at: 't', jobs: ['patio'] })) throw new Error('a stone-only quote can be approved on its own');

const leaked = scrubTradePayload({
  projectUrl: 'https://example.com/project/abc',
  project_token: 'secret',
  note: 'https://example.com/project/abc',
  summary: 'Patio',
  nested: { projectToken: 'no', fine: 'yes' },
});
if (JSON.stringify(leaked).includes('/project/') || JSON.stringify(leaked).includes('secret') || 'projectUrl' in leaked) {
  throw new Error('a trade payload must not carry the client project link');
}
if (leaked.summary !== 'Patio' || (leaked.nested as { fine?: string }).fine !== 'yes') throw new Error('scrubbing must keep the timber brief');

const unpaidTeam = tradesForClient(false, {
  tradesperson_company: 'Harbour Stone Co.',
  tradesperson_email: 'jobs@harbourstone.example',
  mason_covers_timber: false,
  carpenter_quoted_at: 't',
  carpenter_company: 'Island Timber Co.',
  carpenter_contact_email: 'jobs@islandtimber.example',
});
if (unpaidTeam.trades.length || unpaidTeam.tradesEmail) throw new Error('trades stay hidden before the deposit');
const oneTeam = tradesForClient(true, { tradesperson_company: 'Harbour Stone Co.', tradesperson_email: 'jobs@harbourstone.example', tradesperson_phone: '250-555-0148' });
if (oneTeam.trades.length !== 1 || oneTeam.trades[0].role !== 'Mason') throw new Error('a single-trade job shows only the mason');
const twoTeam = tradesForClient(true, {
  tradesperson_company: 'Harbour Stone Co.',
  tradesperson_email: 'jobs@harbourstone.example',
  tradesperson_phone: '250-555-0148',
  mason_covers_timber: false,
  carpenter_quoted_at: 't',
  carpenter_company: 'Island Timber Co.',
  carpenter_contact_email: 'jobs@islandtimber.example',
  carpenter_phone: '250-555-0199',
});
if (twoTeam.trades.map((row) => row.role).join(',') !== 'Mason,Carpenter') throw new Error('a separate carpenter bid is listed after the deposit');

if (PROJECT_DEPOSIT_NAME !== 'Project deposit — credited in full toward your build') throw new Error('the project deposit name drifted');
if (PROJECT_DEPOSIT_LINE !== 'Reserves your design and your spot with our team. Credited in full toward your final build.') throw new Error('the project deposit line drifted');
if (!DIRECT_PAY_NOTE.startsWith('The client pays you your quoted price directly.')) throw new Error('the direct-pay note drifted');
if (/\bfee\b/i.test(PROJECT_DEPOSIT_NAME + PROJECT_DEPOSIT_LINE + implied + ready.html + reminder.html)) {
  throw new Error('client copy must not call the deposit a fee');
}
if (!ready.html.includes('6% booking deposit $720') || !reminder.html.includes('6% booking deposit $')) {
  throw new Error('client emails must use the project deposit name');
}
const bookedMail = bookedLetter({
  email: 'alex@example.com',
  projectUrl: 'https://example.com/project/abc',
  totalCents: 1_696_000,
  depositCents: 96_000,
  balances: [
    { label: 'Mason', cents: 1_000_000 },
    { label: 'Carpenter', cents: 600_000 },
  ],
  summary: 'patio, pergola',
  startDate: '2026-06-15',
  trades: [
    { role: 'Mason', company: 'Harbour Stone Co.', email: 'jobs@harbourstone.example', phone: '250-555-0148' },
    { role: 'Carpenter', company: 'Island Timber Co.', email: 'jobs@islandtimber.example', phone: '250-555-0199' },
  ],
});
if (!bookedMail.html.includes(TRADES_TEAM_HEADING) || !bookedMail.html.includes('Our team will confirm your build schedule. You can reach them here.') || !bookedMail.html.includes('Harbour Stone Co.') || !bookedMail.html.includes('Island Timber Co.') || !bookedMail.html.includes('$16,960') || !bookedMail.html.includes('$960') || /\bfee\b/i.test(bookedMail.html)) {
  throw new Error('the post-deposit email must show the trades team and the package numbers');
}
const singleMail = bookedLetter({
  email: 'alex@example.com',
  projectUrl: 'https://example.com/project/abc',
  totalCents: 1_696_000,
  depositCents: 96_000,
  balances: [{ label: 'Mason', cents: 1_600_000 }],
  summary: 'patio',
  startDate: '',
  trades: [{ role: 'Mason', company: 'Harbour Stone Co.', email: 'jobs@harbourstone.example', phone: '250-555-0148' }],
});
if (singleMail.html.includes('Carpenter') || !singleMail.html.includes('Balance paid directly to our team')) {
  throw new Error('a single-trade receipt shows only that tradesperson');
}
if (!projectSource.includes('Contact your team') || !projectSource.includes('Project total')) {
  throw new Error('the client project page must show the project total and the trades team');
}
if (/6% fee|design & reservation deposit/i.test(projectSource)) throw new Error('the client project page still uses the old deposit name');
const paymentsSource = readFileSync(join(repoRoot, 'supabase/functions/lead-workflow/payments.ts'), 'utf8');
if (!paymentsSource.includes('6% booking deposit — credited toward your confirmed total') || !paymentsSource.includes('Secures your build date. The remaining balance is paid directly to our team.') || !paymentsSource.includes('unit_amount')) {
  throw new Error('Stripe Checkout must name the project deposit and still charge the computed amount');
}
const splitMigration = readFileSync(join(repoRoot, 'supabase/migrations/20261203193000_split_trade_bids.sql'), 'utf8');
if (!/add column if not exists carpenter_quote_token/i.test(splitMigration) || !/add column if not exists carpenter_connect_token/i.test(splitMigration) || !/add column if not exists mason_covers_timber/i.test(splitMigration) || /drop column/i.test(splitMigration)) {
  throw new Error('the split-bid migration must be additive');
}
if (!workflow.includes('action === "carpenterGet"') || !workflow.includes('carpenter_quote_token') || !workflow.includes('scrubTradePayload')) {
  throw new Error('the carpenter quote must use its own token and the trade scrubber');
}
const carpenterSource = pagesSource.slice(pagesSource.indexOf('export const CarpenterQuotePage'), pagesSource.indexOf('const connectPreview'));
if (/\/project\/|project_token|projectUrl/.test(carpenterSource)) throw new Error('the carpenter page must not mention the client project link');
if (!carpenterSource.includes('Timber items') || !pagesSource.includes('DIRECT_PAY_NOTE') || !pagesSource.includes('PARTNER_TERMS')) {
  throw new Error('the quote pages must list timber for the carpenter and keep the partner terms');
}

const veneerEstimate = calculateEstimate({
  ...{
    craft: 'stone' as const,
    projectType: 'house_veneer' as const,
    selectedJobs: ['house_veneer' as const],
    stone: 'Basalt Thin Veneer' as const,
    pavingType: 'Basalt Thin Veneer' as const,
    kitchenLayout: '8 ft straight stone island with grill opening' as const,
    countertopType: 'Flamed Black Granite' as const,
    mantel: 'Full Stone / No Mantel' as const,
    hearth: 'None / Flush Floor' as const,
    timberType: 'Live-Edge Western Red Cedar' as const,
    budget: 'tier2' as const,
    crossCraftAddOn: 'none' as const,
    projectSqft: 100,
    privacyScreenLf: 16,
    timberStepCount: 4,
    timberAccents: [],
  },
  projects: [{ job: 'house_veneer', band: 'm', stone: 'Basalt Thin Veneer', sqft: 100, veneerArea: 'wainscot' }],
});
assertEqual('house veneer medium low', veneerEstimate.low, 3_300);
assertEqual('house veneer medium high', veneerEstimate.high, 8_200);
assertEqual('house veneer is stone work', veneerEstimate.stoneLow, veneerEstimate.low);
if (veneerEstimate.timberHigh !== 0) throw new Error('house veneer must not add a timber price');
const smallVeneer = calculateEstimate({
  craft: 'stone',
  projectType: 'house_veneer',
  selectedJobs: ['house_veneer'],
  stone: 'Cultured Stone Veneer',
  pavingType: 'Cultured Stone Veneer',
  kitchenLayout: '8 ft straight stone island with grill opening',
  countertopType: 'Flamed Black Granite',
  mantel: 'Full Stone / No Mantel',
  hearth: 'None / Flush Floor',
  timberType: 'Live-Edge Western Red Cedar',
  budget: 'tier2',
  crossCraftAddOn: 'none',
  projectSqft: 40,
  projects: [{ job: 'house_veneer', band: 's', stone: 'Cultured Stone Veneer', sqft: 40, veneerArea: 'accent' }],
  timberAccents: [],
  privacyScreenLf: 16,
  timberStepCount: 4,
});
assertEqual('cultured veneer small low', smallVeneer.low, 1_300);
assertEqual('cultured veneer small high', smallVeneer.high, 3_300);
const veneerPrefs = materialPrefsForLead({
  jobs: ['house_veneer'],
  projects: [{ job: 'house_veneer', sqft: 100, stone: 'Basalt Thin Veneer', veneerArea: 'chimney', band: 'custom' }],
});
if (!veneerPrefs['House stone veneer']?.includes('Chimney or columns/posts') || !veneerPrefs['House stone veneer']?.includes('Custom — discuss with our team')) {
  throw new Error(`veneer brief missing area: ${veneerPrefs['House stone veneer']}`);
}
const veneerPrompt = buildConceptPrompt({
  craftMode: 'stone',
  projects: [{ label: 'house stone veneer, bottom trim wainscot band', sqft: 40, stoneLabel: 'Basalt Thin Veneer', colour: 'dark charcoal, nearly black-grey' }],
  timberAccents: [],
  timberType: 'Live-Edge Western Red Cedar',
  timberTone: 'Natural Cedar',
  privacyScreenLf: 16,
  timberStepCount: 4,
  estimateLow: 1_900,
  estimateHigh: 3_100,
  notes: '',
});
if (!/low band along the base/i.test(veneerPrompt) || !/whole wall or façade/i.test(veneerPrompt) || !/windows, doors, roof/i.test(veneerPrompt)) {
  throw new Error('the veneer prompt must limit stone to the named section of the house');
}
const veneerCheck = buildScopeCritiquePrompt({
  craftMode: 'harmony',
  projects: [{ label: 'house stone veneer, chimney or columns', sqft: 100, stoneLabel: 'Basalt Thin Veneer', colour: 'dark charcoal' }],
  timberAccents: ['pergola'],
  timberType: 'Live-Edge Western Red Cedar',
  timberTone: 'Natural Cedar',
  privacyScreenLf: 16,
  timberStepCount: 4,
  estimateLow: 12_000,
  estimateHigh: 20_000,
  notes: '',
});
if (!/whole house wall or façade/i.test(veneerCheck)) throw new Error('the render check must reject a fully clad façade');
const formSource = readFileSync(join(repoRoot, 'src/components/HomeownerForm.tsx'), 'utf8');
if (!formSource.includes('VENEER_PHOTO_NOTE') || !formSource.includes("project.band === 'custom'")) {
  throw new Error('the veneer photo note and the custom-size review flag must be on the form');
}
const veneerPrepNote = 'Stone cladding only—if your wall needs prep (siding removal, moisture barrier, concrete board/lath, or flashing), expect the final price to be higher than the range shown.';
const veneerSource = readFileSync(join(repoRoot, 'src/lib/houseVeneer.ts'), 'utf8');
const pricingSource = readFileSync(join(repoRoot, 'src/lib/pricing.ts'), 'utf8');
if (!veneerSource.includes(veneerPrepNote) || !formSource.includes('VENEER_WALL_PREP_NOTE')) {
  throw new Error('the veneer wall-prep note must be on the form with the exact homeowner wording');
}
if (!pricingSource.includes('VENEER_WALL_PREP_NOTE')) {
  throw new Error('the house veneer estimate line must include the wall-prep note');
}
if (!appSource.includes('VENEER_WALL_PREP_NOTE')) {
  throw new Error('the veneer wall-prep note must sit next to the displayed estimate range');
}
const veneerLine = veneerEstimate.lineItems.find((item) => /house stone veneer/i.test(item.label));
if (!veneerLine?.detail.includes(veneerPrepNote)) {
  throw new Error(`house veneer estimate detail missing the wall-prep note: ${veneerLine?.detail ?? 'no veneer line'}`);
}
if (!appSource.includes("project.job === 'house_veneer' && project.band === 'custom'")) {
  throw new Error('a custom veneer size must set the review flag on the lead');
}


// Polish update: palettes, steps, kitchen copy, feature check.
{
  const base = {
    craftMode: 'stone' as const,
    timberAccents: [] as string[],
    timberType: 'Live-Edge Western Red Cedar',
    timberTone: 'Natural Cedar',
    privacyScreenLf: 16,
    timberStepCount: 4,
    estimateLow: 10000,
    estimateHigh: 20000,
    notes: '',
  };
  const coastalPrompt = buildConceptPrompt({
    ...base,
    palette: 'coastal',
    projects: [{ label: 'stone patio', sqft: 250, stoneLabel: 'Mica Sandstone Flagstone', colour: 'Gold and brown mica flagstone (the Cowboy Coffee, Gold Rush, and Sockeye family).' }],
  });
  if (!/MIXED/.test(coastalPrompt) || !/buff sandstone/i.test(coastalPrompt) || !/river-rock/i.test(coastalPrompt) || !/charcoal basalt/i.test(coastalPrompt) || /Cowboy Coffee|Gold Rush|Sockeye|Every stone in this piece is warm golden buff/.test(coastalPrompt) || /No dark grey, charcoal, or black stone on this piece/.test(coastalPrompt)) {
    throw new Error('mixed coastal must render as a blended mix of buff sandstone, river-rock and charcoal basalt, not mica sandstone');
  }
  const coastalCopy = paletteMaterialCopy('coastal', 'Mica Sandstone Flagstone');
  if (coastalCopy.heading !== 'Mixed coastal stone' || !/buff sandstone, grey\/blue river-rock tones and charcoal basalt flagstone/.test(coastalCopy.note) || /Cowboy Coffee/.test(coastalCopy.note)) {
    throw new Error('mixed coastal must show its own material description, not the mica sandstone catalogue note');
  }
  const requiredPaletteText: Record<string, RegExp[]> = {
    dark: [/Dark charcoal palette/, /near-black charcoal basalt/],
    warm: [/Warm buff palette/, /golden buff/, /mica sparkle/],
    cool: [/Cool grey palette/, /blue-grey and silvery slate/],
    heritage: [/Heritage grey palette/, /island andesite/],
    coastal: [/Mixed coastal palette/, /buff sandstone/, /river-rock/, /charcoal basalt/],
  };
  const paletteLines = (['dark', 'cool', 'heritage', 'warm', 'coastal'] as const).map((palette) => {
    const prompt = buildConceptPrompt({
      ...base, palette, projects: [{ label: 'stone patio', sqft: 250, stoneLabel: 'Mica Sandstone Flagstone', colour: 'Gold and brown mica flagstone (the Cowboy Coffee, Gold Rush, and Sockeye family).' }],
    });
    for (const pattern of requiredPaletteText[palette]) {
      if (!pattern.test(prompt)) throw new Error(`${palette} prompt is missing ${pattern}`);
    }
    if (palette !== 'warm' && /Cowboy Coffee|Gold Rush|Sockeye/.test(prompt)) {
      throw new Error(`${palette} prompt should not use the mica sandstone catalogue note`);
    }
    const look = PALETTE_LOOKS[palette];
    if (!look || !prompt.includes(look.colour)) throw new Error(`${palette} must use its own palette colour text`);
    return prompt.split('\n').find((line) => line.startsWith('COLOUR:')) ?? '';
  });
  if (new Set(paletteLines).size !== 5) throw new Error('each palette needs its own colour line');
  if (KITCHEN_LAYOUT_OPTIONS.some((item) => /built-in grill|built in grill/i.test(item.label)) || !KITCHEN_LAYOUT_OPTIONS.some((item) => item.label === '6 ft straight stone island with grill opening') || !KITCHEN_LAYOUT_OPTIONS.some((item) => item.label === '8 ft straight stone island with grill opening') || !KITCHEN_LAYOUT_OPTIONS.some((item) => item.label === 'L-shaped stone kitchen with bar seating')) {
    throw new Error('kitchen options must be stone/timber only, with a grill opening and no implied appliances');
  }
  if (normalizeKitchenLayout('6ft Straight Stone Island with Built-in Grill') !== '6 ft straight stone island with grill opening' || normalizeKitchenLayout('L-Shaped Kitchen with Bar Seating & Stone Veneer') !== 'L-shaped stone kitchen with bar seating') {
    throw new Error('older kitchen labels must still map to the new wording');
  }
  if (DESIGN_REQUEST_TIMEOUT_MS !== 120_000 || !/try again/i.test(DESIGN_TIMEOUT_COPY) || !isIpBackstop(IP_BACKSTOP_COPY)) {
    throw new Error('design generation must time out around 120s with a try-again message, and show the soft backstop copy');
  }
  if (!appSource.includes("Review today's designs") || !appSource.includes('Create another design') || !appSource.includes('onCreateAnother')) {
    throw new Error('the review toggle must be reachable after two designs without a full page reload');
  }
  const stepsPrompt = buildConceptPrompt({
    ...base,
    palette: 'dark',
    projects: [
      { label: 'stone patio', sqft: 250, stoneLabel: 'BC Basalt Flagstone', colour: '' },
      { label: 'stone steps', sqft: 24, stoneLabel: 'Match the flagstone', colour: '' },
    ],
  });
  if (/STEPS ARE REQUIRED/.test(stepsPrompt) || /even on flat ground/.test(stepsPrompt) || /must never be left out/.test(stepsPrompt)) {
    throw new Error('steps must no longer be forced onto a flat yard or the patio');
  }
  if (!/never/i.test(stepsPrompt) || !/on top of or in the middle of the patio/.test(stepsPrompt) || !/Leave them out only when the photo has no door/.test(stepsPrompt) || !/same flagstone as the stone patio/.test(stepsPrompt) || !/logical entry|grade change/.test(stepsPrompt)) {
    throw new Error('steps should only be drawn at a grade change or entry, never on the patio, and may be omitted');
  }
  const namedPlace = buildConceptPrompt({
    ...base,
    notes: 'Put the steps down from the back door.',
    palette: 'dark',
    projects: [
      { label: 'stone patio', sqft: 250, stoneLabel: 'BC Basalt Flagstone', colour: '' },
      { label: 'stone steps', sqft: 24, stoneLabel: 'Match the flagstone', colour: '' },
    ],
  });
  if (!/Follow the homeowner notes/.test(namedPlace) || /Leave them out only when/.test(namedPlace)) {
    throw new Error('when the client names a place for the steps, the render should follow that');
  }
  if (!notesSpecifyStepPlacement('Put the steps down from the back door.') || notesSpecifyStepPlacement('') || notesSpecifyStepPlacement('I like the colour of the stone')) {
    throw new Error('notesSpecifyStepPlacement should detect a placement request and ignore unrelated notes');
  }
  const stepsCheck = buildScopeCritiquePrompt({
    ...base,
    palette: 'dark',
    projects: [
      { label: 'stone patio', sqft: 250, stoneLabel: 'BC Basalt Flagstone', colour: '' },
      { label: 'stone steps', sqft: 24, stoneLabel: 'Match the flagstone', colour: '' },
      { label: 'outdoor stone kitchen', sqft: 44, stoneLabel: 'Cultured Stone Veneer', colour: '' },
    ],
  });
  if (!/REQUIRED —/.test(stepsCheck) || !/outdoor kitchen island/.test(stepsCheck) || !/stepsOmitted/.test(stepsCheck) || !/stepsOnPatio/.test(stepsCheck) || !/may they be left out/.test(stepsCheck) || /Steps are the most often forgotten/.test(stepsCheck)) {
    throw new Error('the render checker must allow omitting steps when no sensible spot exists, and fail if they sit on the patio');
  }
  const namedCheck = buildScopeCritiquePrompt({
    ...base,
    notes: 'Place the steps off the deck.',
    palette: 'dark',
    projects: [
      { label: 'stone patio', sqft: 250, stoneLabel: 'BC Basalt Flagstone', colour: '' },
      { label: 'stone steps', sqft: 24, stoneLabel: 'Match the flagstone', colour: '' },
    ],
  });
  if (!/homeowner named where the steps go/.test(namedCheck) || /may they be left out/.test(namedCheck)) {
    throw new Error('the checker must still require steps when the client named a placement');
  }
  const stepsStillPriced = priceJob('stone_steps', 24, 'Match the flagstone');
  if (!stepsStillPriced.lineItems.length || stepsStillPriced.high <= 0) {
    throw new Error('omitting steps from the picture must not remove them from the estimate');
  }
  if (!STEPS_OMITTED_CLIENT_NOTE.includes("aren't shown in the picture") || !STEPS_OMITTED_CLIENT_NOTE.includes('still included in your estimate') || STEPS_OMITTED_TRADES_NOTE !== 'Steps placement to confirm on site') {
    throw new Error('the client and trades step-placement notes drifted');
  }
  if (!appSource.includes('STEPS_OMITTED_CLIENT_NOTE') || !appSource.includes('STEPS_OMITTED_TRADES_NOTE') || !logoSource.includes('logo-lockup.png') || !logoSource.includes('logo-mark-bold.png')) {
    throw new Error('the concept page and header must use the new logo and show the step-placement note');
  }
  const kitchenLine = priceJob('outdoor_kitchen', 44, 'Cultured Stone Veneer').lineItems.find((line) => /frame/i.test(line.label));
  if (!kitchenLine || !kitchenLine.detail.includes('Stone/timber build only — grill, fridge and appliance inserts not included.')) {
    throw new Error('the kitchen estimate line must say inserts are not included');
  }
  // Kitchen: four-side stone area priced at Brian's outdoor kitchen base rate (65-165 per sq ft of face).
  const kitchenResults: string[] = [];
  for (const [bandName, wantSqft, wantPrice] of [['s', 60, '3900-9900'], ['m', 74, '4800-12200'], ['l', 126, '8200-20800']] as const) {
    const scope = { ...scopeFromBand('outdoor_kitchen', bandName), stone: 'Cultured Stone Veneer' as StoneType };
    const e = calculateEstimate({
      craft: 'stone', projectType: 'outdoor_kitchen', selectedJobs: ['outdoor_kitchen'], stone: 'Cultured Stone Veneer', pavingType: 'Cultured Stone Veneer',
      kitchenLayout: kitchenLayoutForLength(scope.lengthFt), countertopType: 'Flamed Black Granite', mantel: 'Full Stone / No Mantel', hearth: 'None / Flush Floor',
      timberType: 'Live-Edge Western Red Cedar', budget: 'tier2', crossCraftAddOn: 'none', projectSqft: scope.sqft, projects: [scope], timberAccents: [], privacyScreenLf: 16, timberStepCount: 4,
    });
    const got = `${e.low}-${e.high}`;
    if (scope.sqft !== wantSqft || got !== wantPrice) throw new Error(`kitchen ${bandName}: ${scope.sqft} sq ft $${got}, expected ${wantSqft} sq ft $${wantPrice}`);
    kitchenResults.push(`${scope.lengthFt}ft ${scope.sqft} sq ft $${got}`);
  }
  console.log(`kitchen (stone build only): ${kitchenResults.join('; ')}`);
}

console.log(`pricing+prompt: 250 sq ft basalt patio ${patio.low}-${patio.high}; estate high ${estate.high}; scope prompt OK`);

// Cleanup: disclaimer tail renders after the email link, results-screen deposit wording, steps hint, small-job sq ft, patio + fire pit size.
{
  const disclaimerSource = readFileSync(join(repoRoot, 'src/components/ConceptDisclaimer.tsx'), 'utf8');
  if (!disclaimerSource.includes('{after}')) throw new Error('the disclaimer must show the words after the email link');
  const appSource = readFileSync(join(repoRoot, 'src/components/StoneAndTimberApp.tsx'), 'utf8');
  if (appSource.includes('{INITIAL_DEPOSIT_LINE}') || appSource.includes('{PROJECT_DEPOSIT_LINE}</p>\n        <p className="text-xs text-stone-400 leading-relaxed">{BUILDER_CONFIRMS_PRICE}')) throw new Error('the results screen must not stack the old deposit lines');
  if (!STONE_JOBS.find((job) => job.id === 'stone_steps')?.sizeHint.includes('about five steps is 40 sq ft')) throw new Error('the steps hint must say five steps is 40 sq ft');
  const smallBeds = { ...scopeFromBand('garden_beds', 's') };
  const bedsEstimate = calculateEstimate({
    craft: 'stone', projectType: 'garden_beds', selectedJobs: ['garden_beds'], stone: smallBeds.stone, pavingType: smallBeds.stone,
    kitchenLayout: '8 ft straight stone island with grill opening', countertopType: 'Flamed Black Granite', mantel: 'Full Stone / No Mantel', hearth: 'None / Flush Floor',
    timberType: 'Live-Edge Western Red Cedar', budget: 'tier2', crossCraftAddOn: 'none', projectSqft: smallBeds.sqft, projects: [smallBeds], timberAccents: [], privacyScreenLf: 16, timberStepCount: 4,
  });
  if (bedsEstimate.sqft !== 18 || bedsEstimate.low !== 1800) throw new Error(`small garden beds should keep 18 sq ft and the $1,800 minimum, got ${bedsEstimate.sqft} sq ft $${bedsEstimate.low}`);
  const patioM = scopeFromBand('patio', 'm');
  const pitM = scopeFromBand('firepit', 'm');
  const combo = calculateEstimate({
    craft: 'stone', projectType: 'patio', selectedJobs: ['patio', 'firepit'], stone: patioM.stone, pavingType: patioM.stone,
    kitchenLayout: '8 ft straight stone island with grill opening', countertopType: 'Flamed Black Granite', mantel: 'Full Stone / No Mantel', hearth: 'None / Flush Floor',
    timberType: 'Live-Edge Western Red Cedar', budget: 'tier2', crossCraftAddOn: 'none', projectSqft: 0, projects: [patioM, pitM], timberAccents: [], privacyScreenLf: 16, timberStepCount: 4,
  });
  if (combo.sqft !== 250) throw new Error(`patio + fire pit project size should be 250 sq ft, got ${combo.sqft}`);
  console.log('cleanup checks: disclaimer tail, initial deposit line, steps hint, 18 sq ft beds, patio + fire pit 250 sq ft OK');
}

// Builder profile: the deposit is 6% of the builder's price, the total is price + deposit, and phone and email stay private.
{
  const example = builderQuote(2_000_000);
  if (example.depositCents !== 120_000 || example.totalCents !== 2_120_000) throw new Error('a $20,000 builder price must give a $1,200 deposit and a $21,200 total');
  const client = builderEstimate(20_000);
  if (client.depositCents !== 120_000 || client.totalCents !== 2_120_000) throw new Error('the portal estimate must match: $20,000, $1,200, $21,200');
  for (const cents of [0, 1, 99_999, 1_234_567, 2_000_000]) {
    const edge = builderQuote(cents);
    const stripeCents = depositForQuote(cents).depositCents;
    if (edge.depositCents !== stripeCents || edge.totalCents !== cents + stripeCents) throw new Error(`builder deposit must equal the Stripe deposit at ${cents}`);
  }
  const row = { id: 'x', business_name: 'B', contact_first_name: 'N', experience_label: 'E', logo_path: '/l.webp', photo_paths: ['/a.webp'], phone: 'PHONE-SENTINEL', email: 'EMAIL-SENTINEL', extra: 'EXTRA-SENTINEL' };
  const shown = JSON.stringify(publicBuilder(row));
  if (/SENTINEL/.test(shown)) throw new Error('the public builder profile must copy named public fields only');
  if (builderContact({ phone: 'a', email: 'b' }).phone !== 'a') throw new Error('builderContact should read the private row');
  const workflowText = readFileSync(join(repoRoot, 'supabase/functions/lead-workflow/index.ts'), 'utf8');
  const presentProject = workflowText.slice(workflowText.indexOf('const visible = clientCanSeeQuote'), workflowText.indexOf('function timberJobIdsFrom'));
  const paidGate = presentProject.indexOf('if (paid && builderRow)');
  if (paidGate < 0 || (presentProject.indexOf('loadBuilderContact') >= 0 && presentProject.indexOf('loadBuilderContact') < paidGate)) throw new Error('the client project payload may carry the builder contact only after a server-side paid status');
  if (/builderContact\b|builder_private/.test(presentProject)) throw new Error('the client project payload must not expose the private object');
  const adminPart = workflowText.slice(workflowText.indexOf('if (audience === "admin")'), workflowText.indexOf('if (audience === "connect")'));
  if (!adminPart.includes('loadBuilderContact')) throw new Error('the admin payload carries the builder contact');
  const listPart = workflowText.slice(workflowText.indexOf('action === "builderList"'), workflowText.indexOf('action === "adminList"'));
  if (!/isAdmin\(await caller\(req\)\)/.test(listPart) || !/admin \? \{ contact/.test(listPart)) throw new Error('builderList must return the private contact to an admin only');
  const migration = readFileSync(join(repoRoot, 'supabase/migrations/20261209120000_builders.sql'), 'utf8');
  if (!/alter table public\.builder_private enable row level security/i.test(migration) || !/revoke all on public\.builder_private from anon, authenticated/i.test(migration) || /create policy/i.test(migration)) {
    throw new Error('builder_private must have RLS on, no policies and no browser grants');
  }
  if (/insert into public\.builder_private/i.test(migration)) throw new Error('the migration must not seed private contact details into the public repo');
  // Anything shipped to the browser: no private table name, no contact fields from builder rows.
  const shipped: string[] = [];
  const walk = (dir: string) => { for (const name of readdirSync(dir)) { const full = join(dir, name); if (statSync(full).isDirectory()) walk(full); else if (/\.(ts|tsx)$/.test(name)) shipped.push(full); } };
  walk(join(repoRoot, 'src'));
  for (const file of shipped) {
    if (/builder_private/.test(readFileSync(file, 'utf8'))) throw new Error(`${file} must not reference the private builder table`);
  }
  // Optional: set BUILDER_PRIVATE_VALUES="phone;email" to scan the repo and dist for the real values.
  const secrets = (process.env.BUILDER_PRIVATE_VALUES ?? '').split(';').map((item) => item.trim()).filter(Boolean);
  if (secrets.length > 0) {
    const scan = (dir: string) => {
      for (const name of readdirSync(dir)) {
        if (name === 'node_modules' || name === '.git') continue;
        const full = join(dir, name);
        if (statSync(full).isDirectory()) { scan(full); continue; }
        if (!/\.(ts|tsx|js|css|html|json|md|sql|toml|svg|txt)$/.test(name)) continue;
        const text = readFileSync(full, 'utf8');
        for (const secret of secrets) if (text.includes(secret)) throw new Error(`a private builder value appears in ${full}`);
      }
    };
    scan(repoRoot);
  }
  console.log('builder profile checks: $20,000 -> $1,200 -> $21,200, matches Stripe deposit, private contact stays admin only OK');
}

// Client page part two: builder header on top, one estimate disclaimer, paid-state line, no "engineering for walls over 4 ft" in the estimate disclaimer.
{
  const order = ['<BuilderHeader builder={lead.builder}', 'Reserve your spot</h2>'].map((needle) => projectSource.indexOf(needle));
  if (order[0] < 0 || order[1] < 0 || order[0] > order[1]) throw new Error('the builder header must come above "Reserve your spot"');
  if (projectSource.includes('<BuilderProfile')) throw new Error('the builder profile must not be shown twice');
  if (!projectSource.includes('Your team&apos;s contact details are below.') || projectSource.includes('email shortly')) throw new Error('the paid-state line must say the contact details are below');
  for (const old of ['Your builder confirms the final price after a site visit.', 'step back', 'DEPOSIT_ESTIMATE_NOTE', 'INITIAL_DEPOSIT_LINE']) {
    if (projectSource.includes(old)) throw new Error(`the client project page still repeats: ${old}`);
  }
  const wanted = 'Your 6% booking deposit is credited toward your confirmed total. The remaining balance is paid directly to our team. If a cancellation happens, your deposit can be credited toward another design within 12 months, or you can contact us to request a refund, which we review.';
  const flowSource = readFileSync(join(repoRoot, 'src/lib/quoteFlow.ts'), 'utf8');
  if (!flowSource.includes(`CLIENT_ESTIMATE_DISCLAIMER = '${wanted}'`)) throw new Error('the client estimate disclaimer must match the requested text exactly');
  const pricingSource = readFileSync(join(repoRoot, 'src/lib/pricing.ts'), 'utf8');
  const disclaimer = pricingSource.slice(pricingSource.indexOf('export const ESTIMATE_DISCLAIMER ='), pricingSource.indexOf('export interface AutoSelection'));
  if (/engineering/i.test(disclaimer)) throw new Error('the estimate disclaimer must not mention engineering for walls over 4 ft');
  console.log('client page part two checks: builder header on top, one disclaimer, paid line, estimate disclaimer without engineering OK');
}

// Review round (t158u): deposit naming, paid page, contact box, results trim, lead line, portal summary, receipt contact.
{
  const appSource2 = readFileSync(join(repoRoot, 'src/components/StoneAndTimberApp.tsx'), 'utf8');
  const concept = appSource2.slice(appSource2.indexOf('<span className="text-[10px] bg-amber-500/15'), appSource2.indexOf('Share this design'));
  for (const gone of ['INITIAL_DEPOSIT_LINE', 'PROJECT_DEPOSIT_LINE', 'BUILDER_CONFIRMS_PRICE']) {
    if (concept.includes(gone)) throw new Error(`the results estimate card still stacks ${gone}`);
  }
  const rangeNote = 'Typical range before GST—varies by stone choice, building style, and site prep. Custom stone or complex builds are priced at the free site walkthrough.';
  const pricingForRange = readFileSync(join(repoRoot, 'src/lib/pricing.ts'), 'utf8');
  if (!pricingForRange.includes(`export const ESTIMATE_RANGE_NOTE =\n  '${rangeNote}';`)) {
    throw new Error('the range note must explain why the range varies and point custom work to the free site walkthrough');
  }
  if (pricingForRange.includes('The final quote is confirmed at a site visit')) {
    throw new Error('the estimate disclaimer must not repeat the site-visit price confirmation');
  }
  const headingAt = concept.indexOf('{formatClientEstimateRange(estimate)}');
  const noteAt = concept.indexOf('{ESTIMATE_RANGE_NOTE}');
  if (headingAt < 0 || noteAt < headingAt) {
    throw new Error('the estimate note must sit directly under the estimate');
  }
  if (concept.includes('{ESTIMATE_DISCLAIMER}')) {
    throw new Error('the results estimate card must not repeat the long deposit disclaimer');
  }
  const submittedCard = appSource2.slice(appSource2.indexOf('const SubmittedStatusCard'), appSource2.indexOf('const BeforeAfterSlider'));
  if (!submittedCard.includes('lead.estimate?.low ? ESTIMATE_RANGE_NOTE : BUILDER_CONFIRMS_PRICE')) {
    throw new Error('the submitted summary must use the range note under a low–high estimate');
  }
  if (concept.includes('impliedDepositAmount')) throw new Error('the results estimate card must not show the deposit line');
  if (impliedDepositAmount(12_000, 20_000) !== 'Deposit to secure your spot (6%) $720 – $1,200') throw new Error('results deposit label');
  if (appSource2.includes('Get my free quote from our team')) throw new Error('the old send button label must be gone');
  if ((appSource2.match(/'Send design to our team'/g) ?? []).length !== 1) throw new Error('the send button must say Send design to our team');
  if (appSource2.includes('A phone number is optional until a deposit is paid')) throw new Error('the confusing phone line must be removed');
  if (!appSource2.includes('Your design will be approved by email, usually within 1–4 business days.')) throw new Error('the next-step line near the send button is missing');
  if (!projectSource.includes("lead.paid ? 'Booking deposit paid' : '6% booking deposit'")) throw new Error('paid client page must say Booking deposit paid');
  if (!projectSource.includes('Pay 6% booking deposit – ${lead.depositLabel}')) throw new Error('the pay button must read "Pay 6% booking deposit – $X"');
  if (!projectSource.includes('Call or email {lead.builder?.contactName || \'our team\'} to confirm your build schedule.')) throw new Error('paid contact box text');
  const contactBox = projectSource.slice(projectSource.indexOf('Contact your team'));
  if (contactBox.indexOf('tel:${trade.phone}') > contactBox.indexOf('mailto:${trade.email}')) throw new Error('phone must come before email in the contact box');
  if (projectSource.includes('{chosenBuilder && (!lead.hasTimber || coversTimber === \'yes\')')) throw new Error('portal summary must show before the timber question');
  const webhook = readFileSync(join(repoRoot, 'supabase/functions/stripe-webhook/index.ts'), 'utf8');
  if (!webhook.includes('builder_private?builder_id=eq.') || !webhook.includes('builders?id=eq.')) throw new Error('the receipt email must read the saved builder contact');
  if (/fee/i.test(projectSource.slice(projectSource.indexOf('6% booking deposit'), projectSource.indexOf('6% booking deposit') + 300))) throw new Error('deposit must not be called a fee');
  console.log('review round checks: deposit naming, paid page, contact box, results trim, lead line, portal summary, receipt contact OK');
}

{
  const memory = () => {
    const data = new Map<string, string>();
    const store: AttributionStore = {
      get: (key) => data.get(key) ?? null,
      set: (key, value) => { data.set(key, value); },
      remove: (key) => { data.delete(key); },
    };
    return store;
  };
  const store = memory();
  const first = rememberAdSource('?utm_source=Craigslist&utm_campaign=test', '', 'stoneandtimbermarketplace.bolt.host', store, 1_000);
  if (first.visit.utm_source !== 'craigslist' || first.visit.utm_campaign !== 'test' || first.brief.utm_source !== 'craigslist') {
    throw new Error('a landing query must be stored as the brief source');
  }
  const later = rememberAdSource('', 'https://facebook.com/groups/123', 'stoneandtimbermarketplace.bolt.host', store, 1_000 + 60_000);
  if (later.visit.utm_source !== 'facebook.com' || later.brief.utm_source !== 'craigslist' || later.brief.utm_campaign !== 'test') {
    throw new Error('a later visit keeps the first source for the brief and records its own landing source');
  }
  const expired = rememberAdSource('?utm_source=nextdoor&utm_medium=post', '', 'stoneandtimbermarketplace.bolt.host', store, 1_000 + 31 * 24 * 60 * 60 * 1000);
  if (expired.brief.utm_source !== 'nextdoor' || expired.brief.utm_medium !== 'post') {
    throw new Error('a source older than 30 days must be replaced');
  }
  const direct = sourceFromLanding('', 'https://stoneandtimbermarketplace.bolt.host/admin', 'www.stoneandtimbermarketplace.bolt.host');
  if (direct.utm_source !== 'direct') throw new Error('a same-site referrer is direct');
  const referred = sourceFromLanding('', 'https://www.used.ca/listing', 'stoneandtimbermarketplace.bolt.host');
  if (referred.utm_source !== 'used.ca') throw new Error('a referrer domain is the fallback source');
  if (landingPath('/?utm_source=craigslist') !== '/' || shouldRecordLanding('/admin/sources') || !shouldRecordLanding('/')) {
    throw new Error('staff pages are not counted, and the landing path drops the query');
  }
  const session = memory();
  const id = anonymousSessionId(session);
  if (anonymousSessionId(session) !== id) throw new Error('a session id stays the same for the tab');
  const now = Date.parse('2026-12-10T00:00:00.000Z');
  const day = 24 * 60 * 60 * 1000;
  const totals = summarizeAdSources(
    [
      { event: 'visit', utm_source: 'craigslist', utm_campaign: 'test', created_at: new Date(now - 2 * day).toISOString() },
      { event: 'visit', utm_source: 'craigslist', utm_campaign: 'test', created_at: new Date(now - 10 * day).toISOString() },
      { event: 'brief_started', utm_source: 'craigslist', utm_campaign: 'test', created_at: new Date(now - 2 * day).toISOString() },
      { event: 'visit', utm_source: 'direct', utm_campaign: null, created_at: new Date(now - 20 * day).toISOString() },
    ],
    [
      { utm_source: 'craigslist', utm_campaign: 'test', created_at: new Date(now - 2 * day).toISOString() },
    ],
    now,
    7,
  );
  const craig = totals.find((row) => row.source === 'craigslist');
  if (!craig || craig.visits !== 1 || craig.started !== 1 || craig.submitted !== 1 || craig.conversion !== 1) {
    throw new Error('a 7 day window must count one visit, one start, and one submitted brief');
  }
  if (totals.some((row) => row.source === 'direct')) throw new Error('a 20 day old visit must stay out of the 7 day window');
  const month = summarizeAdSources(
    [{ event: 'visit', utm_source: 'direct', utm_campaign: null, created_at: new Date(now - 20 * day).toISOString() }],
    [],
    now,
    30,
  );
  if (month[0]?.visits !== 1 || month[0]?.conversion !== 0) throw new Error('a visit with no brief converts at 0');
  const hidden = summarizeAdSources(
    [{ event: 'visit', utm_source: 'test', utm_campaign: 'deploycheck', created_at: new Date(now - day).toISOString() }],
    [{ utm_source: 'test', utm_campaign: null, created_at: new Date(now - day).toISOString() }],
    now,
    7,
  );
  if (hidden.length !== 0) throw new Error('source test must stay out of the sources table');
  const shortOffset = new Date(now - 2 * day).toISOString().replace('.000Z', '.123456+00');
  if (!inStatsWindow(shortOffset, now, 7)) throw new Error('a 2 day old postgres timestamp must fall inside 7 days');
  const recent = summarizeAdSources(
    [{ event: 'visit', utm_source: 'craigslist', utm_campaign: 'spring', created_at: shortOffset }],
    [],
    now,
    7,
  );
  if (recent[0]?.visits !== 1) throw new Error('a postgres short-offset timestamp from 2 days ago must count in the 7 day window');
  const previewVisit = summarizeAdSources(
    [{ event: 'visit', utm_source: 'bolt.new', utm_campaign: null, created_at: new Date(now - day).toISOString() }],
    [],
    now,
    7,
  );
  if (previewVisit.length !== 0) throw new Error('bolt.new must stay out of the sources table');
  const placeholder = summarizeAdSources(
    [{ event: 'visit', utm_source: 'source', utm_campaign: 'campaign', created_at: new Date(now - day).toISOString() }],
    [],
    now,
    30,
  );
  if (placeholder.length !== 0) throw new Error('the source/campaign placeholder must stay out of the sources table');
  if (isIgnoredStatSource('stoneandtimbermarketplace.bolt.host', null)) throw new Error('the published bolt.host must still count');
  if (!isPreviewTraffic('localhost', '') || !isPreviewTraffic('stoneandtimbermarketplace.bolt.host', 'https://bolt.new/')) {
    throw new Error('preview hosts must be detected from the page or the referrer');
  }
  if (isPreviewTraffic('stoneandtimbermarketplace.bolt.host', '')) throw new Error('the published host is not preview traffic');
  if (parseUtcTimestamp('2026-12-10 18:30:00.123456+00') !== Date.parse('2026-12-10T18:30:00.123Z')) {
    throw new Error('a spaced postgres timestamp must parse as UTC');
  }
  console.log('ad source checks: 30 day first touch, referrer fallback, 7/30 day totals OK');
}
{
  const { summarizeBriefDropoff } = await import('../src/lib/briefDropoff.ts');
  const now = Date.parse('2026-12-11T00:00:00.000Z');
  const day = 24 * 60 * 60 * 1000;
  const rows = [
    { session_id: 'a', source: 'devtest', campaign: null, step_key: 'photo', step_index: 0, created_at: new Date(now - day).toISOString() },
    { session_id: 'a', source: 'devtest', campaign: null, step_key: 'project', step_index: 1, created_at: new Date(now - day).toISOString() },
    { session_id: 'b', source: 'devtest', campaign: null, step_key: 'photo', step_index: 0, created_at: new Date(now - day).toISOString() },
    { session_id: 'b', source: 'devtest', campaign: null, step_key: 'project', step_index: 1, created_at: new Date(now - day).toISOString() },
    { session_id: 'b', source: 'devtest', campaign: null, step_key: 'colour', step_index: 2, created_at: new Date(now - day).toISOString() },
    { session_id: 'b', source: 'devtest', campaign: null, step_key: 'send', step_index: 3, created_at: new Date(now - day).toISOString() },
    { session_id: 'c', source: 'other', campaign: null, step_key: 'photo', step_index: 0, created_at: new Date(now - 20 * day).toISOString() },
  ];
  const drop = summarizeBriefDropoff(rows, now, 7, 'devtest');
  const photo = drop.find((row) => row.key === 'photo');
  const project = drop.find((row) => row.key === 'project');
  const colour = drop.find((row) => row.key === 'colour');
  if (!photo || photo.reached !== 2 || photo.stopped !== 0) throw new Error('photo reach count drifted');
  if (!project || project.reached !== 2 || project.stopped !== 1) throw new Error('one session must stop at project');
  if (!colour || colour.reached !== 1 || colour.stopped !== 0) throw new Error('colour reach count drifted');
  const month = summarizeBriefDropoff(rows, now, 30, null);
  const filtered = summarizeBriefDropoff(rows, now, 30, 'devtest');
  if (month.find((row) => row.key === 'photo')?.reached !== 3) throw new Error('a 30 day window must include every source');
  if (filtered.find((row) => row.key === 'photo')?.reached !== 2) throw new Error('source filter leaked another source');
  const laterRows = [
    ...rows,
    { session_id: 'd', source: 'devtest', campaign: null, step_key: 'saved_for_later', step_index: 5, created_at: new Date(now - day).toISOString() },
    { session_id: 'e', source: 'bolt.new', campaign: null, step_key: 'photo', step_index: 0, created_at: new Date(now - day).toISOString() },
    { session_id: 'f', source: 'source', campaign: 'campaign', step_key: 'photo', step_index: 0, created_at: new Date(now - day).toISOString() },
  ];
  const withLater = summarizeBriefDropoff(laterRows, now, 7, 'devtest');
  if (withLater.find((row) => row.key === 'photo')?.stopped !== 0) throw new Error('finish later must not become the step after photo');
  if (withLater.find((row) => row.key === 'saved_for_later')?.reached !== 1) throw new Error('finish later must count on its own');
  const allWeek = summarizeBriefDropoff(laterRows, now, 7, null);
  if (allWeek.find((row) => row.key === 'photo')?.reached !== 2) throw new Error('bolt.new and the placeholder must stay out of photo reach');
  const { summarizeBriefFunnel } = await import('../src/lib/briefDropoff.ts');
  const actionRows = [
    { session_id: 'a', source: 'devtest', campaign: null, step_key: 'photo', step_index: 0, created_at: new Date(now - day).toISOString() },
    { session_id: 'a', source: 'devtest', campaign: null, step_key: 'photo_uploaded', step_index: 6, created_at: new Date(now - day).toISOString() },
    { session_id: 'a', source: 'devtest', campaign: null, step_key: 'project_picked', step_index: 7, created_at: new Date(now - day).toISOString() },
    { session_id: 'b', source: 'devtest', campaign: null, step_key: 'photo', step_index: 0, created_at: new Date(now - day).toISOString() },
    { session_id: 'b', source: 'devtest', campaign: null, step_key: 'photo_uploaded', step_index: 6, created_at: new Date(now - day).toISOString() },
    { session_id: 'b', source: 'devtest', campaign: null, step_key: 'project_picked', step_index: 7, created_at: new Date(now - day).toISOString() },
    { session_id: 'b', source: 'devtest', campaign: null, step_key: 'colour_picked', step_index: 8, created_at: new Date(now - day).toISOString() },
    { session_id: 'b', source: 'devtest', campaign: null, step_key: 'design_created', step_index: 9, created_at: new Date(now - day).toISOString() },
    { session_id: 'b', source: 'devtest', campaign: null, step_key: 'quote_requested', step_index: 10, created_at: new Date(now - day).toISOString() },
    { session_id: 'b', source: 'devtest', campaign: null, step_key: 'project', step_index: 1, created_at: new Date(now - day).toISOString() },
    { session_id: 'c', source: 'other', campaign: null, step_key: 'photo_uploaded', step_index: 6, created_at: new Date(now - 20 * day).toISOString() },
    { session_id: 'e', source: 'bolt.new', campaign: null, step_key: 'photo_uploaded', step_index: 6, created_at: new Date(now - day).toISOString() },
  ];
  const funnel = summarizeBriefFunnel(actionRows, now, 7, 'devtest', 4);
  const funnelCount = (key: string) => funnel.find((row) => row.key === key);
  if (funnelCount('visits')?.count !== 4 || funnelCount('visits')?.percent !== 1) throw new Error('funnel visits must be the visit count passed in');
  if (funnelCount('photo')?.count !== 2 || funnelCount('photo')?.percent !== 0.5) throw new Error('saw upload box must count sessions, not scroll rows');
  if (funnelCount('photo_uploaded')?.count !== 2) throw new Error('photo uploaded count drifted');
  if (funnelCount('project_picked')?.count !== 2) throw new Error('project picked count drifted');
  if (funnelCount('colour_picked')?.count !== 1 || funnelCount('colour_picked')?.percent !== 0.25) throw new Error('colour picked percent drifted');
  if (funnelCount('design_created')?.count !== 1) throw new Error('design created count drifted');
  if (funnelCount('quote_requested')?.count !== 1) throw new Error('quote requested count drifted');
  if (funnel.some((row) => row.key === 'project' || row.key === 'send' || row.key === 'design')) {
    throw new Error('old scroll steps must not appear in the action funnel');
  }
  const funnelMonth = summarizeBriefFunnel(actionRows, now, 30, null, 5);
  if (funnelMonth.find((row) => row.key === 'photo_uploaded')?.count !== 3) throw new Error('a 30 day funnel must include every source except preview traffic');
  const funnelFiltered = summarizeBriefFunnel(actionRows, now, 30, 'devtest', 4);
  if (funnelFiltered.find((row) => row.key === 'photo_uploaded')?.count !== 2) throw new Error('funnel source filter leaked another source');
  const empty = summarizeBriefFunnel([], now, 7, null, 0);
  if (empty.find((row) => row.key === 'visits')?.percent !== null) throw new Error('a window with no visits has no percent');
  const labels = funnel.map((row) => row.label);
  if (labels.join(' | ') !== 'Visits | Project picked | Colour picked | Saw upload box | Photo uploaded | Design created | Quote requested') {
    throw new Error(`funnel labels drifted: ${labels.join(' | ')}`);
  }
  const formTracking = readFileSync(join(repoRoot, 'src/components/HomeownerForm.tsx'), 'utf8');
  const appTracking = readFileSync(join(repoRoot, 'src/components/StoneAndTimberApp.tsx'), 'utf8');
  if (!formTracking.includes('step="photo"') || !formTracking.includes('[data-brief-step="photo"]') || !formTracking.includes("recordBriefStep('photo')")) {
    throw new Error('the upload box must still be recorded when it is on screen');
  }
  if (formTracking.includes('step="project"') || formTracking.includes('step="colour"') || formTracking.includes('step="send"')) {
    throw new Error('project, colour, and contact must not be recorded by scrolling');
  }
  for (const key of ['photo_uploaded', 'project_picked', 'colour_picked', 'design_created', 'quote_requested']) {
    if (!appTracking.includes(`recordBriefStep('${key}')`)) throw new Error(`missing action record for ${key}`);
  }
  if (appTracking.includes("recordBriefStep('design')")) throw new Error('showing the concept screen must not record the old design scroll step');
  console.log('brief step drop-off checks OK');
}
{
  if (!isContactReady('ada@example.com') || isContactReady('') || isContactReady('ada@') || isContactReady('not-an-email')) {
    throw new Error('sending a brief requires only a valid email');
  }
  if (clientDisplayName('') !== 'Homeowner' || clientDisplayName('   ') !== 'Homeowner' || clientDisplayName(null) !== 'Homeowner' || clientDisplayName('Ada Morgan') !== 'Ada Morgan') {
    throw new Error('a blank name should display as Homeowner');
  }
  const readyWithoutEmail = designReadinessMessage({ hasPhoto: true, hasProject: true, needsTimberAccent: false, planFits: true });
  if (readyWithoutEmail !== null) throw new Error('email must not block the design');
  const blocked = designReadinessMessage({ hasPhoto: false, hasProject: false, needsTimberAccent: true, planFits: false });
  if (blocked !== 'To see your design, add: a photo, a project, a timber accent, a design within the approved price.') {
    throw new Error(`missing list drifted: ${blocked}`);
  }
  const ready = designReadinessMessage({ hasPhoto: true, hasProject: true, needsTimberAccent: false, planFits: true });
  if (ready !== null) throw new Error('a ready design should hide the hint');
  const form = readFileSync(join(repoRoot, 'src/components/HomeownerForm.tsx'), 'utf8');
  const app = readFileSync(join(repoRoot, 'src/components/StoneAndTimberApp.tsx'), 'utf8');
  if (form.includes('Add a clear photo, a project, and your name and email.') || form.includes('Your full name')) {
    throw new Error('the old name requirement is still on the form');
  }
  if (!form.includes('data-testid="design-missing"') || !form.includes('{missingForDesign}')) {
    throw new Error('the form must list what is still missing');
  }
  if (form.includes('Where to reach you') || form.includes('step="send"') || form.includes('your email')) {
    throw new Error('the first form must not ask for email before the design');
  }
  if (form.includes('Free design preview.') || form.includes('one backyard photo') || form.includes('<Trust label=')) {
    throw new Error('the first screen must not repeat the free-design line, the example caption, or the trust chips');
  }
  if (!app.includes('Send this design to our team for a free quote') || !app.includes("recordBriefStep('quote_requested')") || !app.includes("recordBriefStep('design_created')")) {
    throw new Error('the reveal screen must collect the quote after the design, and that quote is an action');
  }
  if (!app.includes('Request a free site walkthrough') || !app.includes("step === 'walkthrough'")) {
    throw new Error('a visitor without a photo must still be able to request a walkthrough');
  }
  const walkthroughCard = app.slice(app.indexOf('const WalkthroughRequest'), app.indexOf('interface ConceptRevealProps'));
  if (!walkthroughCard.includes('{paletteLabel(palette)}') || walkthroughCard.includes('comfortBudgetLabel')) {
    throw new Error('the walkthrough ballpark card must show the stone colour without a second budget range');
  }
  const submitLeadPhoto = readFileSync(join(repoRoot, 'supabase/functions/submit-lead/index.ts'), 'utf8');
  if (submitLeadPhoto.includes('A photo of your space is required.')) {
    throw new Error('submit-lead must accept a walkthrough request without a photo');
  }
  const photoMigration = readFileSync(join(repoRoot, 'supabase/migrations/20270101220000_optional_lead_photo.sql'), 'utf8');
  if (!photoMigration.includes('drop constraint if exists leads_before_photo_required') || photoMigration.includes('A photo of your space is required.')) {
    throw new Error('the lead photo constraint must allow a walkthrough without a photo');
  }
  if (app.includes('data-brief-step="send"') || app.includes("recordBriefStep('send')") || app.includes("recordBriefStep('design')")) {
    throw new Error('scrolling the quote form or opening the concept must not be counted as an action');
  }
  if (!form.includes('Not at home right now? We can send you a link to finish later.')) {
    throw new Error('the finish-later heading must stay above the email box');
  }
  const finishLaterHeading = form.indexOf('Not at home right now? We can send you a link to finish later.');
  const finishLaterEmail = form.indexOf('placeholder="Your email"', finishLaterHeading);
  if (finishLaterHeading < 0 || finishLaterEmail < 0 || finishLaterEmail < finishLaterHeading) {
    throw new Error('the finish-later heading must sit above its email field');
  }
  if (app.includes('Your full name') || app.includes('Please enter your name and a valid email') || app.includes('Enter your name and a valid email')) {
    throw new Error('the confirm step still requires a name');
  }
  if (!app.includes('missingForDesign === null') || !app.includes('Your name (optional)')) {
    throw new Error('the design button must follow the missing list, and the confirm name stays optional');
  }
  const submitLead = readFileSync(join(repoRoot, 'supabase/functions/submit-lead/index.ts'), 'utf8');
  if (submitLead.includes('Please enter your full name') || !submitLead.includes('name.length > 120') || !submitLead.includes('const shownName = name || "Homeowner"')) {
    throw new Error('submit-lead must accept a blank name and still cap the length');
  }
  if (!submitLead.includes('p_name: name')) throw new Error('the stored lead name must stay the typed value, including blank');
  const workflow = readFileSync(join(repoRoot, 'supabase/functions/lead-workflow/index.ts'), 'utf8');
  if (!workflow.includes('function clientLabel') || workflow.includes('|| "Client"') || !workflow.includes('clientLabel(lead.name)') || !workflow.includes('clientLabel(row.name)')) {
    throw new Error('lead-workflow must show Homeowner when a lead has no name');
  }
  const nameMigration = readFileSync(join(repoRoot, 'supabase/migrations/20261214222025_optional_lead_name.sql'), 'utf8');
  if (!/char_length\(btrim\(name\)\) <= 120/.test(nameMigration) || /char_length\(v_name\) < 2/.test(nameMigration) || !/char_length\(v_name\) > 120/.test(nameMigration)) {
    throw new Error('the lead name constraint must allow a blank name and still reject a name over 120 characters');
  }
  const drafts = readFileSync(join(repoRoot, 'supabase/migrations/20261211042100_brief_drafts.sql'), 'utf8');
  if (!/name is null or char_length\(name\) between 1 and 120/.test(drafts) || !drafts.includes("nullif(btrim(coalesce(p_name, '')), '')")) {
    throw new Error('unfinished briefs must still store a blank name as null');
  }
  console.log('optional name checks: email only, missing list, Homeowner display, blank name stored OK');
}
{
  if (!searchMarksInternal('?internal=1') || searchMarksInternal('?internal=0')) throw new Error('internal query flag drifted');
  if (!pathMarksInternal('/admin') || !pathMarksInternal('/admin/sources') || pathMarksInternal('/')) throw new Error('admin path must flag the browser');
  if (!cookieMarksInternal('theme=dark; st_internal=1') || cookieMarksInternal('st_internal=0')) throw new Error('internal cookie drifted');
  const link = finishLaterUrl('https://stoneandtimbermarketplace.bolt.host', { utm_source: 'craigslist', utm_medium: 'post', utm_campaign: 'spring' });
  if (link !== 'https://stoneandtimbermarketplace.bolt.host/?utm_source=craigslist&utm_medium=post&utm_campaign=spring') {
    throw new Error(`finish-later link drifted: ${link}`);
  }
  const letter = finishLaterLetter(link);
  const blob = `${letter.subject}\n${letter.text}\n${letter.html}\n${letter.from}`;
  if (letter.replyTo !== FINISH_LATER_REPLY || letter.replyTo !== 'stoneandtimbermarketplace@gmail.com') throw new Error('finish-later reply address drifted');
  if (!letter.from.includes('stoneandtimbermarketplace@gmail.com')) throw new Error('finish-later from address drifted');
  if (/brian/i.test(blob)) throw new Error('finish-later mail must not name Brian');
  if (!letter.text.includes(link) || !letter.html.includes('utm_source=craigslist') || !letter.html.includes('utm_campaign=spring')) {
    throw new Error('finish-later mail must include the link');
  }
  console.log('internal flag and finish-later mail checks OK');
}

// Post-walkthrough 6% booking deposit flow.
{
  const mig = readFileSync(join(repoRoot, 'supabase/migrations/20261218200000_post_walkthrough_deposit_flow.sql'), 'utf8');
  for (const col of ['design_approved_at timestamptz', 'confirmed_price_sent_at timestamptz']) {
    if (!mig.includes('add column if not exists ' + col)) throw new Error('migration must add ' + col + ' idempotently');
  }
  if (/drop constraint|drop policy|revoke|grant |create policy/i.test(mig)) throw new Error('the deposit flow migration must not change constraints, policies or grants');

  const wf = readFileSync(join(repoRoot, 'supabase/functions/lead-workflow/index.ts'), 'utf8');
  const masonBlock = wf.slice(wf.indexOf('if (action === "quoteGet" || action === "quoteSubmit")'), wf.indexOf('if (action === "carpenterGet"'));
  const carpenterBlock = wf.slice(wf.indexOf('if (action === "carpenterGet"'), wf.indexOf('if (action === "projectGet"'));
  if (masonBlock.includes('deliverClientMail') || carpenterBlock.includes('deliverClientMail')) throw new Error('trade quote submissions must not email the client');
  if (masonBlock.includes('status: "approved"')) throw new Error('a mason quote must not auto-approve the lead');
  if (!wf.includes('if (action === "approveDesign" || action === "sendBookingDeposit")')) throw new Error('admin booking actions missing');

  // All-in math: confirmed total 33,920 -> deposit 6% = 2,035.20 rounds to 2,035; balance 31,885.
  const total = Math.round(33920 * 100);
  const deposit = Math.round((total * 6) / 100);
  if (deposit !== 203_520 && deposit !== 203520) throw new Error('booking deposit math');
  if (total - deposit !== 3_188_480) throw new Error('booking balance math');
  if (Math.round(Math.round(1000.10 * 100) * 0.06) !== 6001) throw new Error('booking deposit rounding');
  if (!wf.includes('Math.round((Math.max(0, totalCents) * 6) / 100)')) throw new Error('server booking deposit must be 6% of the all-in total');
  if (!wf.includes("quote_total_cents: total,\n        deposit_cents: deposit,")) throw new Error('sendBookingDeposit must store the all-in total and its 6% deposit');

  const reminderSrc = readFileSync(join(repoRoot, 'supabase/functions/deposit-reminder/index.ts'), 'utf8');
  if (!reminderSrc.includes('confirmed_price_sent_at.lt.') || !reminderSrc.includes('and(confirmed_price_sent_at.is.null,approved_at.lt.')) {
    throw new Error('the reminder must run 48h after the deposit link, falling back to approved_at for legacy leads');
  }
  const webhookSrc = readFileSync(join(repoRoot, 'supabase/functions/stripe-webhook/index.ts'), 'utf8');
  if (!webhookSrc.includes('confirmedFlow ? quote : quote + deposit')) throw new Error('the paid email must treat the confirmed total as all-in');

  const approved = designApprovedLetter({ email: 'alex@example.com', projectUrl: 'https://example.com/project/abc' });
  if (approved.subject !== 'Your design is approved' || !approved.html.includes('free site walkthrough') || !approved.html.includes('6% booking deposit secures your build date')) {
    throw new Error('design approved email copy');
  }
  const confirmedMail = priceReadyLetter({ email: 'alex@example.com', projectUrl: 'https://example.com/project/abc', depositCents: 203_520, totalCents: 3_392_000, balances: [] });
  if (!confirmedMail.html.includes('$33,920') || !confirmedMail.html.includes('$2,035') || !confirmedMail.html.includes('$31,885')) throw new Error('confirmed price email must show total, 6% deposit and 94% balance');
  if (/estimate|walkthrough/i.test(confirmedMail.html) || /walkthrough/i.test(bookedMail.html)) throw new Error('confirmed and paid emails must not call the price an estimate confirmed at the walkthrough');

  const pages = readFileSync(join(repoRoot, 'src/components/QuoteFlowPages.tsx'), 'utf8');
  for (const text of ['Approve design & arrange walkthrough', 'Confirmed final price (all-in CAD total)', 'Send booking deposit link', 'Design approved — arranging your free site walkthrough', 'Once your deposit is paid, our team will confirm your build schedule.']) {
    if (!pages.includes(text)) throw new Error('missing booking flow copy: ' + text);
  }
  if (pages.includes('>Approve quote<')) throw new Error('the old Approve quote button must be replaced');
  const disclaimerLine = readFileSync(join(repoRoot, 'src/lib/quoteFlow.ts'), 'utf8').split('export const CLIENT_ESTIMATE_DISCLAIMER = ')[1].split('\n')[0];
  if (/is an estimate/i.test(disclaimerLine)) throw new Error('the client disclaimer must not call the confirmed price an estimate');
  console.log('post-walkthrough booking deposit flow checks OK');
}

// Homeowner estimate shows low to mid; stored low/high stay full for leads, admin and trades.
{
  const baseInput = (projects: ReturnType<typeof scopeFromBand>[], jobs: StoneJob[]): EstimateInput => ({
    craft: 'stone', projectType: jobs[0], selectedJobs: jobs, stone: 'BC Basalt Flagstone', pavingType: 'BC Basalt Flagstone',
    kitchenLayout: '8 ft straight stone island with grill opening', countertopType: 'Flamed Black Granite', mantel: 'Full Stone / No Mantel',
    hearth: 'None / Flush Floor', timberType: 'Live-Edge Western Red Cedar', budget: 'tier2', crossCraftAddOn: 'none', projectSqft: 0,
    projects, timberAccents: [], privacyScreenLf: 16, timberStepCount: 4,
  });
  const samples: [string, EstimateInput][] = [
    ['medium patio', baseInput([scopeFromBand('patio', 'm', 'BC Basalt Flagstone')], ['patio'])],
    ['indoor fireplace reface', baseInput([scopeFromBand('indoor_fireplace', 'm')], ['indoor_fireplace'])],
  ];
  for (const [name, input] of samples) {
    const e = calculateEstimate(input);
    const top = clientEstimateHigh(e);
    if (!(e.low <= top && top <= e.high)) throw new Error(`${name}: client top must sit between low and high`);
    if (top % 50 !== 0) throw new Error(`${name}: client top must be rounded to $50 like the bands`);
    if (Math.abs(top - (e.low + e.high) / 2) > 25) throw new Error(`${name}: client top must be the midpoint`);
    const [wl, wh] = leadBudgetWindow({ estimate: e, budget: 'tier2' });
    if (wl !== e.low || wh !== e.high) throw new Error(`${name}: lead budget window must keep the full low to high`);
    console.log(`${name}: before ${formatRange(e.low, e.high)} -> homeowner ${formatClientEstimateRange(e)} (stored ${e.low}-${e.high})`);
  }
  const appSrc = readFileSync(join(repoRoot, 'src/components/StoneAndTimberApp.tsx'), 'utf8');
  const masonCard = appSrc.slice(appSrc.indexOf('const MasonLeadCard'));
  if (!masonCard.includes('formatRange(lead.estimate.low, lead.estimate.high)')) throw new Error('the trade card must keep the full low to high estimate');
  if (masonCard.includes('formatClientEstimateRange')) throw new Error('the trade card must not use the homeowner low-to-mid range');
  console.log('homeowner low-to-mid estimate checks OK');
}
