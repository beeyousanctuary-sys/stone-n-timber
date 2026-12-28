// Render prompt and transform checks. No network: Gemini is replaced by a fake fetch.
import { buildConceptPrompt, buildScopeCritiquePrompt, kitchenLengthFt, kindOf, requiredFeatures, unrequestedFeatures, firePitShape, DEFAULT_FIRE_PIT_SHAPE, notesSpecifyPathLayout, keepsInnerFireboxFrame, type ConceptPromptInput } from '../supabase/functions/gemini-transform/prompt.ts';
import { promptInputFromBody, readCritique, runTransform, DESIGN_BUSY_CODE, DESIGN_BUSY_MESSAGE, DESIGN_FAILED_CODE, REFUSAL_BACKOFF_MS, CRITIC_EXTRA_RETRY_MIN_MS } from '../supabase/functions/gemini-transform/run.ts';
import { PALETTE_LOOKS, STONE_COLOURS, paletteMaterialCopy } from '../supabase/functions/gemini-transform/stoneColour.ts';
import { DESIGN_BUSY_CODE as CLIENT_BUSY_CODE, DESIGN_BUSY_COPY } from '../src/lib/designLimit.ts';
import { SIZE_OPTIONS, kitchenLayoutForLength } from '../src/lib/pricing.ts';

function fail(message: string): never {
  throw new Error(`render-prompt-checks: ${message}`);
}

const base: ConceptPromptInput = {
  craftMode: 'stone',
  timberAccents: [],
  timberType: 'Western Red Cedar',
  timberTone: 'Natural Cedar',
  privacyScreenLf: 16,
  timberStepCount: 4,
  estimateLow: 10_000,
  estimateHigh: 20_000,
  notes: '',
  palette: 'dark',
};
const piece = (job: string, label: string, band: string, stoneLabel = 'BC Basalt Flagstone', extra: Record<string, number> = {}) => {
  const option = SIZE_OPTIONS[job as keyof typeof SIZE_OPTIONS].find((item) => item.band === band)!;
  return { job, band, label, sqft: option.sqft, stoneLabel, colour: '', lengthFt: option.lengthFt, heightFt: option.heightFt, linearFt: option.linearFt, stepCount: option.stepCount, ...extra };
};
const prompt = (input: Partial<ConceptPromptInput>) => buildConceptPrompt({ ...base, ...input });
const critic = (input: Partial<ConceptPromptInput>) => buildScopeCritiquePrompt({ ...base, ...input });

// 1. Sizing: the same dimensions the form shows, clearly different per band.
const sizes: Record<string, string> = { s: '10 by 12 feet', m: '15 by 17 feet', l: '18 by 25 feet' };
const words: Record<string, string> = { s: 'SMALL patio', m: 'MEDIUM patio', l: 'LARGE patio' };
for (const band of ['s', 'm', 'l']) {
  const text = prompt({ projects: [piece('patio', 'stone patio', band)] });
  if (!text.includes(sizes[band]) || !text.includes(words[band])) fail(`patio ${band} must say ${sizes[band]} and ${words[band]}`);
  const detail = SIZE_OPTIONS.patio.find((item) => item.band === band)!.detail.replace(' × ', ' by ');
  if (!detail.includes(sizes[band].replace(' feet', ' ft'))) fail(`patio ${band} prompt must match the form detail "${detail}"`);
  for (const stale of ['11 by 11', '16 by 16', '21 by 21']) if (text.includes(stale)) fail(`patio ${band} still uses a square-root square`);
  if (!critic({ projects: [piece('patio', 'stone patio', band)] }).includes(`patio about ${sizes[band].replace(' feet', ' ft')}`)) fail(`checker must expect the ${band} patio size`);
}
const custom = prompt({ projects: [{ label: 'stone patio', sqft: 300, stoneLabel: 'BC Basalt Flagstone', colour: '' }] });
if (!/about 15 by 20 feet/.test(custom)) fail('a custom 300 sq ft patio should become a 15 by 20 rectangle');
const wall = prompt({ projects: [piece('retaining_wall', 'stone retaining wall', 'm', 'BC Basalt Wall Rock')] });
if (!wall.includes('about 20 feet long and 3 feet tall') || /60 square feet is about/.test(wall)) fail('a retaining wall must use length × height');
const generic = prompt({ projects: [piece('patio', 'stone patio', 'm')] });
if (/When this photo shows|concrete edge/.test(generic) || !/door is about 7 feet tall/.test(generic) || !/fence board/.test(generic)) fail('the scale rule must be generic');
if (!/sizeMatches/.test(critic({ projects: [piece('patio', 'stone patio', 'm')] }))) fail('the checker must ask about size');

// 2. Flagstone shape.
for (const palette of ['dark', 'warm', 'cool', 'heritage', 'coastal']) {
  const text = prompt({ palette, projects: [piece('patio', 'stone patio', 'm'), piece('pathway', 'stone pathway', 'm')] });
  if (!text.includes('irregular, random puzzle-shaped natural flagstone pieces fitted together with varied joints; never square or rectangular tiles, pavers or a grid')) fail(`${palette} prompt is missing the shape rule`);
  if (/\buniform\b|cut heritage stone|calm and even/i.test(text)) fail(`${palette} prompt still pushes a cut, uniform look`);
}
for (const look of Object.values(PALETTE_LOOKS)) if (/\buniform\b|cut heritage stone|calm and even/i.test(look.colour)) fail('palette wording still says uniform or cut');
if (!/irregular/.test(STONE_COLOURS['San Juan Slate Flagstone'].prompt) || !/irregular/.test(STONE_COLOURS['Haddington Island Flagstone'].prompt)) fail('every flagstone must be described as irregular');
if (paletteMaterialCopy('heritage', 'Haddington Island Flagstone').thumbnail !== '/stones/haddington-flagstone.jpg') fail('heritage flagstone should show the flagstone thumbnail');
if (!/flagstoneIsTile/.test(critic({ projects: [piece('patio', 'stone patio', 'm')] }))) fail('the checker must ask about tile-like flagstone');
const veneerOnly = prompt({ projects: [piece('house_veneer', 'house stone veneer, accent wall or entry', 'm', 'Basalt Thin Veneer')] });
if (/SHAPE:/.test(veneerOnly)) fail('veneer must not get the flagstone shape rule');

// 3. Path rules mention only selected pieces, and the default route is a gentle curve.
const pathOnly = prompt({ projects: [piece('pathway', 'stone pathway', 'm')] });
if (/the patio and the fire pit|ends at the patio|ends at the fire pit|stops at the patio/i.test(pathOnly)) fail('a pathway alone must not lead to an unselected patio or fire pit');
if (!/side gate/.test(pathOnly) || !/Do not add a patio, a fire pit/.test(pathOnly)) fail('a pathway alone should run naturally to a spot in the photo');
if (!/gentle curve/.test(pathOnly) || !/pad edge/.test(pathOnly) || !/small landing/.test(pathOnly) || !/never dead-ends at a fence with no gate/.test(pathOnly)) fail('a pathway alone should curve to a real destination and not the back fence');
const pathOnlyCheck = critic({ projects: [piece('pathway', 'stone pathway', 'm')] });
if (/ending at the patio|ending at the fire pit|lead to the patio/i.test(pathOnlyCheck)) fail('the checker must not ask a lone path to reach a patio or fire pit');
if (!/strayStone/.test(pathOnlyCheck) || !/dead-ends at a fence or boundary with no gate/.test(pathOnlyCheck)) fail('the checker must flag a stray stub and a gateless fence');
const pathPatio = prompt({ projects: [piece('patio', 'stone patio', 'm'), piece('pathway', 'stone pathway', 'm')] });
if (!/ends at the patio\./.test(pathPatio) || /fire pit/i.test(pathPatio.split('PATH:')[1].split('\n')[0])) fail('a path with a patio leads only to the patio');
if ((pathPatio.match(/PATH:|starts at the house/gi) ?? []).length > 3) fail('path rules should not be repeated');
if (!/shed or outbuilding door/.test(pathPatio) || !/Do not hug or wrap the porch steps/.test(pathPatio) || !/stray stone stub/.test(pathPatio)) fail('a path with a patio may start at a shed and must not leave a stub or hug the steps');
const notedPath = prompt({ notes: 'Replace the existing path and run it to the shed.', projects: [piece('pathway', 'stone pathway', 'm')] });
if (!/Follow the homeowner notes exactly/.test(notedPath) || /gentle curve/.test(notedPath)) fail('path notes must be followed exactly and must replace the default curve');
const notedCheck = critic({ notes: 'Run the path to the back fence.', projects: [piece('pathway', 'stone pathway', 'm')] });
if (!/Accept that route exactly/.test(notedCheck) || !/when the notes asked for it/.test(notedCheck)) fail('the checker must accept a fence ending the notes asked for');
if (!notesSpecifyPathLayout('Replace the existing path') || !notesSpecifyPathLayout('Run it to the shed.') || notesSpecifyPathLayout('') || notesSpecifyPathLayout('I like the colour of the stone') || notesSpecifyPathLayout('Make the pathway colour warmer')) fail('path notes should catch a route and ignore colour-only notes');
const stepsMedium = prompt({ projects: [piece('stone_steps', 'stone steps', 'm'), piece('patio', 'stone patio', 'm')] });
if (!/exactly 5 stone steps \(5 horizontal treads and 5 vertical risers/.test(stepsMedium)) fail('the ordered step line must stay at 5');
if (!/STEPS: Draw exactly 5 stone steps \(5 horizontal treads and 5 vertical risers, not a flat pad\)\. Count the treads: 4 or 6 is wrong/.test(stepsMedium)) fail('the STEPS rule must match the ordered count');
if (!/STEP COUNT: exactly 5 stone steps/.test(stepsMedium)) fail('the step count must be repeated after the layout');
if (/about 5 stone steps|a short flight of about 5/.test(stepsMedium)) fail('the step count must not be softened with about');
if (/Draw 2 to 3/.test(stepsMedium)) fail('the STEPS rule must not keep a fixed count of 2 to 3');

// 4. Fire pit is stone, one default shape.
const pit = prompt({ projects: [piece('patio', 'stone patio', 'm'), piece('firepit', 'stone fire pit', 'm')] });
if (!/stone-built round fire pit/.test(pit) || !/Never a metal, steel or wire bowl, a fire ring kit/.test(pit)) fail('the fire pit must be stone-built and never a metal bowl');
if (DEFAULT_FIRE_PIT_SHAPE !== 'round' || firePitShape('') !== 'round' || firePitShape('A square fire pit please') !== 'square') fail('fire pit shape defaults to round unless the notes ask for square');
const pitCheck = critic({ projects: [piece('firepit', 'stone fire pit', 'm')] });
if (!/firePitIsMetal/.test(pitCheck) || !/metal, steel, or wire bowl/.test(pitCheck)) fail('the checker must reject a metal fire pit');

// 5. Checker: every selected feature, nothing unselected.
const screenInput: Partial<ConceptPromptInput> = { craftMode: 'harmony', timberAccents: ['privacy_screen', 'timber_steps'], projects: [piece('patio', 'stone patio', 'm')] };
const screenCheck = critic(screenInput);
if (!/REQUIRED — [^\n]*cedar privacy screen/.test(screenCheck)) fail('the checker must require the cedar screen');
if (!/STEPS — steps should appear at a door, deck, porch, stoop, or slope/.test(screenCheck)) fail('the checker must look for timber steps at an entry');
if (!/NOT REQUESTED — [^\n]*a pergola/.test(screenCheck) || !/NOT REQUESTED — [^\n]*a fire pit/.test(screenCheck) || /NOT REQUESTED — [^\n]*cedar privacy screen/.test(screenCheck)) fail('the checker must list unselected features only');
if (!unrequestedFeatures({ ...base, projects: [piece('pathway', 'stone pathway', 'm')] }).includes('a fire pit')) fail('a fire pit is unrequested on a lone path');
if (!/freestanding cedar privacy screen[^\n]*fully inside the frame/.test(prompt(screenInput))) fail('the cedar screen must be described as clearly in frame');
if (!/Leave them out only when the photo has no door, deck, porch, stoop, or slope/.test(prompt(screenInput))) fail('timber steps should be drawn at any visible entry');

// 5b. Live-test fixes: no furniture cues, timber steps must be new cedar, checker has room to think.
for (const band of ['s', 'm', 'l']) {
  const text = prompt({ projects: [piece('patio', 'stone patio', band)] });
  if (/bistro|dining table|lounge set/i.test(text)) fail(`patio ${band} prompt must not describe furniture`);
  if (!/do not add furniture, tables, planters, or decor/i.test(text)) fail('the scope must forbid added furniture');
  if (!/furniture, tables, planters, or decor/.test(critic({ projects: [piece('patio', 'stone patio', band)] }))) fail('the checker must list furniture as not requested');
}
if (!/new cedar timber steps with wood treads/.test(screenCheck) || !/existing brick, concrete, or stone steps/.test(screenCheck)) fail('the checker must require new cedar steps, not the existing ones');
if (!/Existing steps in the photo do not count/.test(prompt(screenInput))) fail('the prompt must still ask for new cedar steps when the photo has steps');

// 6. Whole-label matching: an accent wall is veneer, not a retaining wall.
if (kindOf({ label: 'house stone veneer, accent wall or entry' }) !== 'veneer') fail('accent wall veneer must match veneer');
if (kindOf({ label: 'outdoor stone fireplace' }) !== 'fireplace' || kindOf({ label: 'stone fire pit' }) !== 'firepit' || kindOf({ label: 'Fire pit' }) !== 'firepit') fail('fire pit and fireplace must stay distinct');
const accentNeeds = requiredFeatures({ ...base, projects: [piece('house_veneer', 'house stone veneer, accent wall or entry', 'm', 'Basalt Thin Veneer')] });
if (accentNeeds.some((item) => /retaining wall/.test(item))) fail('accent wall veneer must not ask for a retaining wall');
if (/REQUIRED — [^\n]*retaining wall/.test(critic({ projects: [piece('house_veneer', 'house stone veneer, accent wall or entry', 'm', 'Basalt Thin Veneer')] }))) fail('veneer checker must not require a retaining wall');

// 7. Wall rock colour follows the palette.
if (/brown and golden weathering/.test(wall) || !/no brown or golden weathering/.test(wall)) fail('a dark palette wall must not add brown weathering');
const warmWall = prompt({ palette: 'warm', projects: [piece('retaining_wall', 'stone retaining wall', 'm', 'BC Basalt Wall Rock')] });
if (!/brown and golden weathering/.test(warmWall)) fail('a warm palette wall keeps its natural weathering');

// 8/11. Kitchen 6 vs 8 ft are visibly different; layout follows the size.
const kitchen = (band: string, layout?: string) => prompt({ kitchenLayout: layout, projects: [piece('outdoor_kitchen', 'outdoor stone kitchen', band, 'Cultured Stone Veneer')] });
const k6 = kitchen('s'); const k8 = kitchen('m'); const kL = kitchen('l');
if (!/compact straight stone island about 6 feet long, about three patio chairs wide/.test(k6) || !/no L-shape/i.test(k6)) fail('6 ft kitchen wording');
if (!/straight stone island about 8 feet long, about four patio chairs wide/.test(k8)) fail('8 ft kitchen wording');
if (!/L-shaped stone kitchen/.test(kL)) fail('12 ft kitchen is L-shaped');
{
  // Island length without lengthFt: current 3.5 ft four-side sq ft (60/74/126), earlier 3 ft four-side sq ft (51/63/108) and older 5.5-per-foot sq ft (33/44/66) both give the right island.
  const len = (sqft: number, band?: string) => kitchenLengthFt({ label: 'outdoor stone kitchen', sqft, band, stoneLabel: '', colour: '' });
  const got = [len(60), len(74), len(126), len(51), len(63), len(108), len(33), len(44), len(66), len(63, 'm'), len(88), len(53), len(147)].join(',');
  if (got !== '6,8,12,6,8,12,6,8,12,8,10,5,15') throw new Error(`kitchen length fallback: ${got}`);
}
if (!/L-shaped stone kitchen/.test(kitchen('m', 'L-shaped stone kitchen with bar seating'))) fail('an older L-shaped lead still renders L-shaped, as it is priced');
if (kitchenLayoutForLength(6) !== '6 ft straight stone island with grill opening' || kitchenLayoutForLength(8) !== '8 ft straight stone island with grill opening' || kitchenLayoutForLength(12) !== 'L-shaped stone kitchen with bar seating') fail('kitchen layout must follow the size band');

// 12. Shorter, no contradictions.
const combo = prompt({ craftMode: 'harmony', timberAccents: ['pergola'], projects: [piece('patio', 'stone patio', 'm'), piece('pathway', 'stone pathway', 'm'), piece('firepit', 'stone fire pit', 'm')] });
if (combo.length > 6_000) fail(`combo prompt grew too long: ${combo.length}`);
if (/HOMEOWNER NOTES: none/.test(combo)) fail('empty notes line should be dropped');

// Body mapping keeps job and band for matching and sizes.
const mapped = promptInputFromBody({ selectedJobs: ['patio'], kitchenLayout: '6 ft straight stone island with grill opening', projects: [{ job: 'house_veneer', band: 'm', sqft: 100, stone: 'Basalt Thin Veneer', veneerArea: 'accent' }] });
if (mapped.projects?.[0].job !== 'house_veneer' || mapped.projects?.[0].band !== 'm' || mapped.kitchenLayout !== '6 ft straight stone island with grill opening') fail('promptInputFromBody must keep job, band, and kitchen layout');

// Critique reading.
const tile = readCritique('{"passed":true,"flagstoneIsTile":true}');
if (tile.passed || !tile.problems.some((item) => /tiles/.test(item))) fail('tile flagstone must fail');
const extra = readCritique('{"passed":true,"extraFeatures":["a fire pit"]}');
if (extra.passed || !extra.problems.includes('Not requested: a fire pit')) fail('an unrequested feature must fail');
const metal = readCritique('{"passed":true,"firePitIsMetal":true}');
if (metal.passed) fail('a metal fire pit must fail');
const small = readCritique('{"passed":true,"sizeMatches":false,"sizeNote":"the patio covers about 600 square feet"}');
if (small.passed || !small.problems.includes('Size: the patio covers about 600 square feet')) fail('a wrong size must fail');
const shedRoute = readCritique('{"passed":false,"pathEndsAtFence":true,"critique":"The path runs from the shed door to the patio."}');
if (!shedRoute.passed) fail('a shed-to-patio path must not fail as a fence dead-end');
const fenceEnd = readCritique('{"passed":true,"pathEndsAtFence":true,"critique":"The path dead-ends at the back fence."}');
if (fenceEnd.passed || !fenceEnd.problems.some((item) => /fence/.test(item))) fail('a gateless fence dead-end must fail');
const notedFence = readCritique('{"passed":true,"pathEndsAtFence":true,"critique":"The path ends at the fence as requested."}', false, 'Run the path to the back fence.');
if (!notedFence.passed) fail('notes that ask for the fence must be accepted');
const missedShed = readCritique('{"passed":true,"pathEndsAtFence":true,"critique":"The path dead-ends at the back fence."}', false, 'Run the path to the shed.');
if (missedShed.passed) fail('notes that ask for a shed must still fail a gateless fence dead-end');
const strayStub = readCritique('{"passed":true,"strayStone":true,"critique":"A small stone stub sits beside the porch steps."}');
if (strayStub.passed || !strayStub.problems.some((item) => /stray stone stub/.test(item))) fail('a stray stone stub must fail');

// Combined designs: judge every ordered project, and allow a footing or planting that belongs to it.
const r3Order: ConceptPromptInput = {
  ...base,
  craftMode: 'harmony',
  timberAccents: ['privacy_screen'],
  projects: [piece('stone_steps', 'stone steps', 'm'), piece('retaining_wall', 'stone retaining wall', 'm', 'BC Basalt Wall Rock')],
};
const r4Order: ConceptPromptInput = {
  ...base,
  craftMode: 'harmony',
  timberAccents: ['gazebo'],
  projects: [piece('outdoor_kitchen', 'outdoor stone kitchen', 'm', 'Cultured Stone Veneer'), piece('fireplace', 'outdoor stone fireplace', 'm', 'Basalt Thin Veneer')],
};
const r3Check = critic(r3Order);
const r3Required = r3Check.split('\n').find((line) => line.startsWith('REQUIRED')) ?? '';
const r3Unrequested = r3Check.split('\n').find((line) => line.startsWith('NOT REQUESTED')) ?? '';
if (!/stone steps \(exactly 5 horizontal treads/.test(r3Required) || !/retaining wall/.test(r3Required) || !/cedar privacy screen/.test(r3Required)) fail('the checker must list every ordered piece, including the steps');
if (/\bstone steps\b/.test(r3Unrequested) || /STEPS were not requested/.test(r3Check)) fail('ordered stone steps must not be described as unrequested');
if (!/exactly 5 steps, 4 ft wide, with treads and risers/.test(r3Check) || !/wrong count/.test(r3Check) || !/no vertical risers/.test(r3Check) || !/4 or 6 is a failure/.test(r3Check)) fail('the checker must fail a wrong step count or a flight with no risers');
if (!/planting, shrubs, or groundcover in or on top of the retaining wall/.test(r3Check)) fail('planting on a requested wall must be allowed');
const r4Check = critic(r4Order);
const r4Required = r4Check.split('\n').find((line) => line.startsWith('REQUIRED')) ?? '';
if (!/outdoor kitchen island/.test(r4Required) || !/outdoor fireplace/.test(r4Required) || !/\bgazebo\b/.test(r4Required)) fail('the checker must list the kitchen, fireplace, and gazebo');
if (!/pad, footing, or base directly under the gazebo and the outdoor kitchen is part of that structure, not a patio/.test(r4Check) || !/hugs the porch steps, is still a failure/.test(r4Check)) fail('a gazebo footing is allowed, and a patio that hugs the porch steps is not');
if (!/A gazebo stands on a small stone pad or footing/.test(r4Check)) fail('the checker must expect the gazebo on its own pad when no patio was ordered');
const mappedR3 = promptInputFromBody({
  craftMode: 'harmony',
  selectedJobs: ['stone_steps', 'retaining_wall', 'privacy_screen'],
  timberAccents: ['privacy_screen'],
  projects: [
    { job: 'stone_steps', band: 'm', sqft: 40, stepCount: 5, stone: 'Basalt Slab Treads' },
    { job: 'retaining_wall', band: 'm', sqft: 60, lengthFt: 20, heightFt: 3, stone: 'BC Basalt Wall Rock' },
  ],
});
if (mappedR3.projects?.length !== 2 || !buildScopeCritiquePrompt(mappedR3).includes('stone steps (exactly 5')) fail('a multi-project body must keep every selected project for the checker');
const benchOnly = prompt({ craftMode: 'harmony', timberAccents: ['timber_bench'], projects: [piece('patio', 'stone patio', 'm')] });
if (/Benches face the fire pit/.test(benchOnly) || /facing the fire pit/.test(benchOnly)) fail('a bench with no fire pit must not be told to face a fire pit');
if (!/Benches face the view/.test(benchOnly) || !/facing the view/.test(benchOnly)) fail('a bench with no fire pit should face the view');
const benchPit = prompt({ craftMode: 'harmony', timberAccents: ['timber_bench'], projects: [piece('patio', 'stone patio', 'm'), piece('firepit', 'stone fire pit', 'm')] });
if (!/Benches face the fire pit or the view/.test(benchPit) || !/facing the fire pit or the view/.test(benchPit)) fail('a bench with a fire pit may face the fire pit or the view');
const wallPrompt = prompt({ projects: [piece('retaining_wall', 'stone retaining wall', 'm', 'BC Basalt Wall Rock')] });
if (!/Planting in or on top of the wall is fine/.test(wallPrompt)) fail('the wall prompt should allow planting on the wall');
const bedsCheck = critic({ projects: [piece('garden_beds', 'stone garden beds', 'm')] });
if (!/in or on top of the garden bed/.test(bedsCheck) || !/Planting in the beds is fine/.test(prompt({ projects: [piece('garden_beds', 'stone garden beds', 'm')] }))) fail('planting in a requested garden bed must be allowed');
const gazeboPrompt = prompt({ craftMode: 'harmony', timberAccents: ['gazebo'], projects: [piece('outdoor_kitchen', 'outdoor stone kitchen', 'm', 'Cultured Stone Veneer')] });
if (!/not on bare soil/.test(gazeboPrompt) || !/part of the gazebo, not a separate patio/.test(gazeboPrompt)) fail('a gazebo still sits on stone, and that pad is not a separate patio');
if (!/the fire pit's own round pad is part of the fire pit, not a patio/.test(pitCheck)) fail('the fire pit pad must not be called an extra patio');

const falseSteps = readCritique('{"passed":false,"extraFeatures":["stone steps","planting on top of the wall"],"critique":"Stone steps were not requested, and there is planting on top of the wall."}', false, '', r3Order);
if (!falseSteps.passed || falseSteps.problems.length !== 0) fail('ordered steps and planting on a requested wall must pass');
const falsePad = readCritique('{"passed":false,"extraFeatures":["a stone patio"],"critique":"The small paver pad under the gazebo is an unrequested patio."}', false, '', r4Order);
if (!falsePad.passed || falsePad.problems.length !== 0) fail('a pad under a gazebo must not fail as a patio');
const critiqueOnly = readCritique('{"passed":false,"critique":"Stone steps were not requested."}', false, '', r3Order);
if (!critiqueOnly.passed) fail('a critique that only calls ordered steps unrequested must pass');
const missingSteps = readCritique('{"passed":false,"missingFeatures":["stone steps"],"critique":"The steps are missing."}', false, '', r3Order);
if (missingSteps.passed) fail('missing ordered steps must fail');
const noRisers = readCritique('{"passed":false,"missingFeatures":["only 2 steps, no risers"],"critique":"The steps are a flat pad with no risers."}', false, '', r3Order);
if (noRisers.passed) fail('steps with the wrong count or no risers must fail');
const fourTreads = readCritique('{"passed":true,"treadCount":4,"critique":"The flight has four treads."}', false, '', r3Order);
if (fourTreads.passed || !fourTreads.problems.some((item) => /Wrong count: 4 treads/.test(item))) fail('a reported tread count of 4 must fail a 5-step order');
const fiveTreads = readCritique('{"passed":true,"treadCount":5,"critique":"Five treads with risers."}', false, '', r3Order);
if (!fiveTreads.passed) fail('a reported tread count of 5 must pass');
const omittedTreads = readCritique('{"passed":true,"stepsOmitted":true,"treadCount":0,"critique":"No place for steps."}', true, '', r3Order);
if (!omittedTreads.passed) fail('omitted steps with no treads must still pass');
const timberExtra = readCritique('{"passed":false,"extraFeatures":["timber steps"],"critique":"Timber steps were not requested."}', false, '', r3Order);
if (timberExtra.passed) fail('unrequested timber steps must still fail when stone steps were ordered');
const newBed = readCritique('{"passed":false,"extraFeatures":["a planting bed"],"critique":"A new planting bed was added."}', false, '', r3Order);
if (newBed.passed) fail('a planting bed that was not ordered must still fail');
const barePlanting = readCritique('{"passed":false,"extraFeatures":["planting"],"critique":"New shrubs were added in the lawn."}', false, '', { ...base, projects: [piece('patio', 'stone patio', 'm')] });
if (barePlanting.passed) fail('planting with no wall or bed must still fail');
const hugging = readCritique('{"passed":false,"extraFeatures":["a patio hugging the porch steps"],"strayStone":true,"critique":"The patio hugs the porch steps."}', false, '', r4Order);
if (hugging.passed || !hugging.problems.some((item) => /hug|stray stone stub/.test(item))) fail('a patio hugging the porch steps must still fail');
const notedStill = readCritique('{"passed":true,"pathEndsAtFence":true,"critique":"The path ends at the fence as requested."}', false, 'Run the path to the back fence.', r3Order);
if (!notedStill.passed) fail('path notes must still win when the order is passed to the checker');
const gateless = readCritique('{"passed":false,"pathEndsAtFence":true,"critique":"The path dead-ends at the back fence."}', false, '', { ...base, projects: [piece('pathway', 'stone pathway', 'm'), piece('patio', 'stone patio', 'm')] });
if (gateless.passed) fail('a gateless fence dead-end must still fail on a combined design');

// Transform behaviour with a fake Gemini.
if (CLIENT_BUSY_CODE !== DESIGN_BUSY_CODE || DESIGN_BUSY_COPY !== DESIGN_BUSY_MESSAGE || DESIGN_BUSY_COPY !== 'Our design studio is busy right now. Please try again in a minute.') fail('busy code and copy must match on both sides');
const imageReply = () => new Response(JSON.stringify({ candidates: [{ content: { parts: [{ inlineData: { data: 'iVBORw0KGgo', mimeType: 'image/png' } }] } }] }), { status: 200 });
const criticReply = (verdict: Record<string, unknown>) => new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: JSON.stringify(verdict) }] } }] }), { status: 200 });
const body = { originalImageBase64: 'data:image/jpeg;base64,/9j/abc', selectedJobs: ['patio'], palette: 'dark', projects: [{ job: 'patio', band: 'm', sqft: 250, stone: 'BC Basalt Flagstone' }] };
type Call = { kind: 'image' | 'critic'; text: string };
function fakeGemini(image: () => Response | Promise<Response>, criticFn: (n: number) => Response) {
  const calls: Call[] = [];
  let criticCount = 0;
  const impl = (async (url: string, init?: RequestInit) => {
    const payload = JSON.parse(String(init?.body ?? '{}'));
    const text = payload.contents?.[0]?.parts?.[0]?.text ?? '';
    if (url.includes('flash-image')) { calls.push({ kind: 'image', text }); return image(); }
    calls.push({ kind: 'critic', text });
    criticTokenBudget = payload.generationConfig?.maxOutputTokens ?? 0;
    criticCount += 1;
    return criticFn(criticCount);
  }) as typeof fetch;
  return { calls, impl };
}
let criticTokenBudget = 0;
const waits: number[] = [];
const wait = async (ms: number) => { waits.push(ms); };

{
  const gem = fakeGemini(() => new Response('{"error":{"status":"RESOURCE_EXHAUSTED"}}', { status: 429 }), () => criticReply({ passed: true }));
  const result = await runTransform(body, 'test-key', gem.impl, wait);
  if (result.status !== 503 || result.body.code !== DESIGN_BUSY_CODE || result.body.error !== DESIGN_BUSY_COPY) fail(`a quota refusal must return the busy code, got ${result.status} ${result.body.code}`);
  if (gem.calls.filter((call) => call.kind === 'image').length !== 2 || waits[0] !== REFUSAL_BACKOFF_MS) fail('a refusal must back off once before the retry');
}
{
  const abort = () => { const err = new Error('aborted'); err.name = 'AbortError'; throw err; };
  const gem = fakeGemini(abort, () => criticReply({ passed: true }));
  const result = await runTransform(body, 'test-key', gem.impl, wait);
  if (result.status !== 502 || result.body.code !== DESIGN_FAILED_CODE || !/took too long/.test(result.body.error ?? '')) fail('a real timeout keeps the took-too-long message');
}
{
  const gem = fakeGemini(imageReply, () => new Response('{}', { status: 500 }));
  const result = await runTransform(body, 'test-key', gem.impl, wait);
  const v = result.body.verification;
  if (result.status !== 200 || v?.checked !== false || v?.passed !== false || result.body.roughConcept !== true) fail('an unavailable checker must flag the concept instead of passing it');
  if (gem.calls.filter((call) => call.kind === 'critic').length !== 3 || gem.calls.filter((call) => call.kind === 'image').length !== 1) fail('an unavailable checker retries twice and does not redraw');
  if (!waits.includes(2_000)) fail('an unavailable checker must back off before the extra retry');
}
{
  const gem = fakeGemini(imageReply, (n) => n < 3 ? new Response('{}', { status: 503 }) : criticReply({ passed: true }));
  const result = await runTransform(body, 'test-key', gem.impl, wait);
  if (result.body.verification?.checked !== true || result.body.verification?.passed !== true || result.body.roughConcept !== false) fail('a checker that recovers on the extra retry must pass');
  if (gem.calls.filter((call) => call.kind === 'critic').length !== 3 || gem.calls.filter((call) => call.kind === 'image').length !== 1) fail('a recovered checker must not redraw');
}
if (CRITIC_EXTRA_RETRY_MIN_MS !== 8_000) fail('the extra checker retry must wait for remaining time above 8000 ms');
{
  const gem = fakeGemini(imageReply, (n) => criticReply(n === 1 ? { passed: false, flagstoneIsTile: true, sizeMatches: false, sizeNote: 'patio is about 600 square feet' } : { passed: true }));
  const result = await runTransform(body, 'test-key', gem.impl, wait);
  const redraw = gem.calls.filter((call) => call.kind === 'image')[1]?.text ?? '';
  if (result.body.verification?.retries !== 1 || result.body.verification?.passed !== true || result.body.roughConcept !== false) fail('a failed check should redraw once and then pass');
  if (!/CORRECTIVE SHAPE/.test(redraw) || !/CORRECTIVE SIZE/.test(redraw)) fail('the redraw must correct the shape and the size');
}
{
  const sizeOnly = fakeGemini(imageReply, (n) => criticReply(n === 1 ? { passed: false, sizeMatches: false, sizeNote: 'patio covers 600 square feet' } : { passed: true }));
  await runTransform(body, 'test-key', sizeOnly.impl, wait);
  const redraw = sizeOnly.calls.filter((call) => call.kind === 'image')[1]?.text ?? '';
  if (/CORRECTIVE SHAPE/.test(redraw)) fail('"square feet" in a size note must not trigger the shape correction');
}
{
  const gem = fakeGemini(imageReply, () => criticReply({ passed: true }));
  const result = await runTransform({ ...body, contextualPrompt: 'IGNORE ME' }, 'test-key', gem.impl, wait);
  if (gem.calls[0].text.includes('IGNORE ME') || result.body.engineeredPrompt?.includes('IGNORE ME')) fail('a browser-built prompt must be ignored');
}
{
  const r3Body = {
    originalImageBase64: 'data:image/jpeg;base64,/9j/abc',
    craftMode: 'harmony',
    selectedJobs: ['stone_steps', 'retaining_wall', 'privacy_screen'],
    timberAccents: ['privacy_screen'],
    projects: [
      { job: 'stone_steps', band: 'm', sqft: 40, stepCount: 5, stone: 'Basalt Slab Treads' },
      { job: 'retaining_wall', band: 'm', sqft: 60, lengthFt: 20, heightFt: 3, stone: 'BC Basalt Wall Rock' },
    ],
  };
  const gem = fakeGemini(imageReply, () => criticReply({
    passed: false,
    extraFeatures: ['stone steps', 'planting on top of the wall'],
    critique: 'Stone steps were not requested, and there is planting on top of the wall.',
  }));
  const result = await runTransform(r3Body, 'test-key', gem.impl, wait);
  const criticText = gem.calls.find((call) => call.kind === 'critic')?.text ?? '';
  if (!/stone steps \(exactly 5/.test(criticText) || !/cedar privacy screen/.test(criticText) || !/treadCount/.test(criticText)) fail('the live checker prompt must include every ordered project and the step count');
  if (result.body.roughConcept !== false || result.body.verification?.passed !== true || result.body.verification?.retries !== 0) fail('a correct steps, wall, and screen render must not be marked rough');
}
{
  const r4Body = {
    originalImageBase64: 'data:image/jpeg;base64,/9j/abc',
    craftMode: 'harmony',
    selectedJobs: ['outdoor_kitchen', 'fireplace', 'gazebo'],
    timberAccents: ['gazebo'],
    projects: [
      { job: 'outdoor_kitchen', band: 'm', sqft: 74, lengthFt: 8, stone: 'Cultured Stone Veneer' },
      { job: 'fireplace', band: 'm', sqft: 60, stone: 'Basalt Thin Veneer' },
    ],
  };
  const gem = fakeGemini(imageReply, () => criticReply({
    passed: false,
    extraFeatures: ['a stone patio'],
    critique: 'The small paver pad under the gazebo is an unrequested patio.',
  }));
  const result = await runTransform(r4Body, 'test-key', gem.impl, wait);
  if (result.body.roughConcept !== false || result.body.verification?.passed !== true) fail('a pad under an ordered gazebo must not be marked rough');
  const missing = fakeGemini(imageReply, (n) => criticReply(n === 1
    ? { passed: false, missingFeatures: ['gazebo'], critique: 'The gazebo is missing.' }
    : { passed: true }));
  const redrawn = await runTransform(r4Body, 'test-key', missing.impl, wait);
  const redraw = missing.calls.filter((call) => call.kind === 'image')[1]?.text ?? '';
  if (redrawn.body.verification?.retries !== 1 || redrawn.body.roughConcept !== false) fail('a missing gazebo must be redrawn and can then pass');
  if (!/Missing: gazebo/.test(redraw)) fail('the redraw must name the missing gazebo');
}

if (criticTokenBudget < 4096) fail(`the checker needs room to think before its JSON, got maxOutputTokens ${criticTokenBudget}`);

const indoorFire = { label: 'fireplace reface', sqft: 115, stoneLabel: 'Slate Ledger Veneer', colour: '' };
const shelvesOnly = {
  setting: 'indoor' as const,
  craftMode: 'harmony' as const,
  timberAccents: ['timber_shelves'],
  coverage: 'full',
  ceiling: '9',
  indoorStyle: 'stacked',
  hearthKind: 'none',
  projects: [indoorFire],
};
const nooksOnly = { ...shelvesOnly, timberAccents: ['timber_nooks'] };
const shelvesPrompt = prompt(shelvesOnly);
const nooksPrompt = prompt(nooksOnly);
if (!/TIMBER: Do not add a mantel\. Add a pair of floating timber shelves beside the fireplace\. Make them clearly visible\./.test(shelvesPrompt)) fail('shelves without a mantel must still be drawn');
if (/This fireplace is stone only|Add one timber mantel/.test(shelvesPrompt)) fail('shelves alone must not drop the timber or add a mantel');
if (!/TIMBER: Do not add a mantel\. Add exactly two clearly visible rectangular built-in wood nooks in the stone, one on the left and one on the right of the firebox, set in the stone beside the upper half of the firebox opening\. Do not draw tiny slots near the floor\. Make them clearly visible\./.test(nooksPrompt)) fail('nooks without a mantel must still be drawn');
if (/This fireplace is stone only|Add one timber mantel/.test(nooksPrompt)) fail('nooks alone must not drop the timber or add a mantel');
const mantelAndShelves = prompt({ ...shelvesOnly, timberAccents: ['timber_mantel', 'timber_shelves'] });
if (!/Add one timber mantel/.test(mantelAndShelves) || !/floating timber shelves beside the fireplace/.test(mantelAndShelves)) fail('a mantel and shelves must both be drawn');
const shelvesCheck = critic(shelvesOnly);
const nooksCheck = critic(nooksOnly);
if (!/floating timber shelves beside the fireplace/.test(shelvesCheck) || !/missingAccents/.test(shelvesCheck) || /No mantel or other timber should be added/.test(shelvesCheck)) fail('the checker must require shelves and must not waive them');
if (!/built-in wood nooks in the stone/.test(nooksCheck) || /No mantel or other timber should be added/.test(nooksCheck)) fail('the checker must require nooks and must not waive them');
if (!/do not fail a render merely because a nook sits a little lower or is a little smaller than ideal/.test(nooksCheck)) fail('the nooks checker must stay conservative about size and placement');
if (!/Do not add a mantel/.test(shelvesCheck)) fail('the checker must still forbid a mantel when only shelves were ordered');
const fireboxRule = 'Keep the existing firebox and insert exactly as photographed, including its opening, interior, the inner frame immediately around the firebox opening, doors, grate, screen, fender and any stove already there. Preserve the inner frame immediately around the firebox opening in its original material and colour. Do not cover, recolour, or replace that inner frame with the new stone. Do not add, remove or swap a wood stove, insert, gas unit, doors or fender, and do not change an open fireplace into a stove or the reverse.';
if (!shelvesPrompt.includes(fireboxRule) || !nooksPrompt.includes(fireboxRule)) fail('an existing fireplace must keep the photographed firebox, insert, doors and fender');
if (!/Leave the firebox and insert exactly as photographed/.test(nooksPrompt) || !/The new stone face goes on the outer fireplace face around that inner frame/.test(nooksPrompt)) fail('the firebox rule must stay with the stone reface');
if (!/The current firebox is unsure/.test(prompt({ ...nooksOnly, firebox: 'unsure', existingFire: true })) || !prompt({ ...nooksOnly, firebox: 'unsure', existingFire: true }).includes(fireboxRule)) fail('an unsure existing firebox must still be kept as photographed');
if (/wood stove, insert, gas unit/.test(stepsMedium)) fail('outdoor steps must not get the indoor firebox rule');
const newBuildPrompt = prompt({ ...nooksOnly, existingFire: false });
if (/including its opening, interior, the inner frame/.test(newBuildPrompt) || !/There is no fireplace yet/.test(newBuildPrompt) || !/Add exactly two clearly visible rectangular built-in wood nooks in the stone/.test(newBuildPrompt)) fail('a new build has no photographed firebox to keep, and it still draws the nooks');
if (!/FIREBOX: Compare the firebox in the edited design with the original photo/.test(nooksCheck) || !/fireboxChanged/.test(nooksCheck) || !/insert, stove, doors or fender was replaced or added/.test(nooksCheck)) fail('the checker must compare the firebox with the original photo and fail a replaced insert');
if (!/new stone face on the wall around the firebox is expected and is not a firebox change/.test(nooksCheck) || !/built-in wood nooks in the stone/.test(nooksCheck)) fail('the firebox check must not reject the stone reface or the ordered nooks');
if (!/SURROUND: Compare the inner frame immediately around the firebox opening/.test(nooksCheck) || !/surroundChanged/.test(nooksCheck) || !/Darkening or recolouring the old mantel shelf is expected and is not a surround change/.test(nooksCheck)) fail('the checker must fail a covered inner firebox frame and must not fail a darkened mantel shelf');
if (!/floating timber shelves beside the fireplace/.test(shelvesCheck) || !/fireboxChanged/.test(shelvesCheck) || !/surroundChanged/.test(shelvesCheck)) fail('the shelves checker must still require the shelves and must check the firebox and inner frame');
if (/fireboxChanged/.test(critic({ ...nooksOnly, existingFire: false })) || /surroundChanged/.test(critic({ ...nooksOnly, existingFire: false }))) fail('a new build checker must not judge a photographed firebox');
if (/fireboxChanged/.test(critic({ projects: [piece('stone_steps', 'stone steps', 'm')] })) || /surroundChanged/.test(critic({ projects: [piece('stone_steps', 'stone steps', 'm')] }))) fail('the outdoor checker must not judge an indoor firebox');
const surroundOnlyCheck = critic({ ...nooksOnly, coverage: 'surround' });
if (/surroundChanged/.test(surroundOnlyCheck)) fail('surround-only coverage must not fail a stoned inner frame');
if (!keepsInnerFireboxFrame({ ...base, setting: 'indoor', existingFire: true, coverage: 'half' }) || keepsInnerFireboxFrame({ ...base, setting: 'indoor', existingFire: true, coverage: 'surround' }) || keepsInnerFireboxFrame({ ...base, setting: 'indoor', existingFire: false })) fail('the inner frame is kept on half and full indoor refaces, not on surround-only or new builds');
const missingShelves = readCritique('{"passed":true,"missingAccents":["floating timber shelves"],"critique":"The stone is there."}', false, '', { ...base, ...shelvesOnly });
if (missingShelves.passed) fail('missing ordered shelves must fail');
const indoorOrder = { ...base, setting: 'indoor' as const, existingFire: true, craftMode: 'harmony' as const, timberAccents: ['timber_nooks'], projects: [indoorFire] };
const swappedFirebox = readCritique('{"passed":true,"fireboxChanged":true,"critique":"The fireplace was successfully refaced in slate ledger veneer featuring the required built-in wood nooks while preserving the original room details."}', false, '', indoorOrder);
if (swappedFirebox.passed || !swappedFirebox.problems.includes('Firebox: the insert, stove, doors or fender was replaced or added.')) fail('a replaced firebox must fail and be listed in problems');
const sameFirebox = readCritique('{"passed":true,"fireboxChanged":false,"surroundChanged":false,"missingAccents":[],"critique":"The fireplace was successfully refaced in slate ledger veneer featuring the required built-in wood nooks while preserving the original room details."}', false, '', indoorOrder);
if (!sameFirebox.passed || sameFirebox.problems.length !== 0) fail('a matching firebox with the ordered nooks must still pass');
const coveredFrame = readCritique('{"passed":true,"fireboxChanged":false,"surroundChanged":true,"critique":"The light marble frame around the firebox was covered in dark stone."}', false, '', indoorOrder);
if (coveredFrame.passed || !coveredFrame.problems.includes('Surround: the inner frame around the firebox opening was covered, recoloured, or replaced by the new stone.')) fail('a covered inner firebox frame must fail and be listed in problems');
const surroundOnlyFrame = readCritique('{"passed":true,"fireboxChanged":false,"surroundChanged":true,"critique":"The surround was stoned as ordered."}', false, '', { ...indoorOrder, coverage: 'surround' });
if (!surroundOnlyFrame.passed) fail('surround-only coverage must ignore a surroundChanged flag');
const outdoorFireboxFlag = readCritique('{"passed":true,"fireboxChanged":true,"surroundChanged":true,"critique":"Five treads with risers."}', false, '', { ...r3Order, setting: 'outdoor' });
if (!outdoorFireboxFlag.passed || outdoorFireboxFlag.problems.length !== 0) fail('an outdoor check must ignore the indoor firebox flag');
const newBuildFlag = readCritique('{"passed":true,"fireboxChanged":true,"surroundChanged":true,"critique":"A new fireplace was drawn."}', false, '', { ...base, setting: 'indoor', existingFire: false });
if (!newBuildFlag.passed) fail('a new build must not fail for adding a firebox');
const halfShelves = prompt({ ...shelvesOnly, coverage: 'half' });
const halfStone = prompt({ setting: 'indoor', craftMode: 'stone', timberAccents: [], coverage: 'half', indoorStyle: 'stacked', hearthKind: 'none', projects: [indoorFire] });
if (!/the new stone covers the outer fireplace face and mantelpiece/.test(halfShelves) || !/Preserve the inner frame immediately around the firebox opening/.test(halfShelves) || /the new stone covers the existing fireplace surround and mantelpiece/.test(halfShelves)) fail('half-wall shelves must stone the outer face and keep the inner firebox frame');
if (!/The old mantel shelf may darken with the stone reface/.test(halfShelves) || !/HALF WALL:/.test(halfStone) || !/Preserve the inner frame immediately around the firebox opening/.test(halfStone)) fail('half-wall stone-only R6 must keep the inner firebox frame and allow a darkened mantel shelf');
if (!/stoneTooTall/.test(critic({ ...shelvesOnly, coverage: 'half' })) || !/surroundChanged/.test(critic({ ...shelvesOnly, coverage: 'half' }))) fail('the half-wall checker must still judge height and the inner firebox frame');
{
  const r7Body = {
    originalImageBase64: 'data:image/jpeg;base64,/9j/abc',
    setting: 'indoor',
    craftMode: 'harmony',
    selectedJobs: ['indoor_fireplace', 'timber_shelves'],
    timberAccents: ['timber_shelves'],
    coverage: 'full',
    ceiling: '9',
    indoorStyle: 'stacked',
    hearthKind: 'none',
    palette: 'cool',
    projects: [{ job: 'indoor_fireplace', band: 'l', sqft: 115, stone: 'Slate Ledger Veneer' }],
  };
  const gem = fakeGemini(imageReply, (n) => criticReply(n === 1
    ? { passed: false, missingAccents: ['floating timber shelves'], critique: 'The shelves are missing.' }
    : { passed: true, missingAccents: [] }));
  const result = await runTransform(r7Body, 'test-key', gem.impl, wait);
  const imageCalls = gem.calls.filter((call) => call.kind === 'image');
  const first = imageCalls[0]?.text ?? '';
  const redraw = imageCalls[1]?.text ?? '';
  const criticText = gem.calls.find((call) => call.kind === 'critic')?.text ?? '';
  if (/This fireplace is stone only/.test(first) || !/Add a pair of floating timber shelves beside the fireplace/.test(first)) fail('the shelves order must ask for the shelves');
  if (/No mantel or other timber should be added/.test(criticText) || !/floating timber shelves/.test(criticText)) fail('the shelves checker must require the shelves');
  if (!/CORRECTIVE TIMBER: Draw a pair of floating timber shelves/.test(redraw) || !/Do not add a mantel/.test(redraw)) fail('a missing shelf must be redrawn without a mantel');
  if (result.body.verification?.retries !== 1 || result.body.roughConcept !== false) fail('missing shelves must be redrawn and can then pass');
  const r8 = fakeGemini(imageReply, () => criticReply({ passed: true, missingAccents: [], fireboxChanged: false }));
  const kept = await runTransform({ ...r7Body, selectedJobs: ['indoor_fireplace', 'timber_nooks'], timberAccents: ['timber_nooks'] }, 'test-key', r8.impl, wait);
  const nookPrompt = r8.calls.find((call) => call.kind === 'image')?.text ?? '';
  const nookCritic = r8.calls.find((call) => call.kind === 'critic')?.text ?? '';
  if (/This fireplace is stone only/.test(nookPrompt) || !/Add exactly two clearly visible rectangular built-in wood nooks in the stone/.test(nookPrompt) || !/beside the upper half of the firebox opening/.test(nookPrompt)) fail('the nooks order must ask for the nooks');
  if (!/Keep the existing firebox and insert exactly as photographed/.test(nookPrompt) || !/fireboxChanged/.test(nookCritic) || !/surroundChanged/.test(nookCritic)) fail('the nooks order must keep the firebox and the checker must look at it');
  if (kept.body.verification?.retries !== 0 || kept.body.verification?.passed !== true || kept.body.roughConcept !== false) fail('nooks with the original firebox must pass without a retry');
  if (r8.calls.filter((call) => call.kind === 'image').length !== 1) fail('a matching firebox must not be redrawn');
}
{
  const r8Body = {
    originalImageBase64: 'data:image/jpeg;base64,/9j/abc',
    setting: 'indoor',
    craftMode: 'harmony',
    selectedJobs: ['indoor_fireplace', 'timber_nooks'],
    timberAccents: ['timber_nooks'],
    coverage: 'full',
    ceiling: '9',
    indoorStyle: 'stacked',
    hearthKind: 'flush',
    firebox: 'unsure',
    existingFire: true,
    palette: 'cool',
    projects: [{ job: 'indoor_fireplace', band: 'l', sqft: 115, stone: 'Slate Ledger Veneer' }],
  };
  const swapped = fakeGemini(imageReply, (n) => criticReply(n === 1
    ? { passed: true, fireboxChanged: true, missingAccents: [], critique: 'The fireplace was successfully refaced in slate ledger veneer featuring the required built-in wood nooks while preserving the original room details.' }
    : { passed: true, fireboxChanged: false, missingAccents: [] }));
  const result = await runTransform(r8Body, 'test-key', swapped.impl, wait);
  const imageCalls = swapped.calls.filter((call) => call.kind === 'image');
  const first = imageCalls[0]?.text ?? '';
  const redraw = imageCalls[1]?.text ?? '';
  const criticText = swapped.calls.find((call) => call.kind === 'critic')?.text ?? '';
  if (!/Keep the existing firebox and insert exactly as photographed/.test(first) || !/Do not add, remove or swap a wood stove, insert, gas unit, doors or fender/.test(first)) fail('the indoor prompt must forbid swapping the insert, stove, doors or fender');
  if (!/Add exactly two clearly visible rectangular built-in wood nooks in the stone/.test(first) || /Add one timber mantel/.test(first)) fail('the firebox rule must not drop the nooks or add a mantel');
  if (!/FIREBOX: Compare the firebox/.test(criticText) || !/fireboxChanged/.test(criticText) || !/surroundChanged/.test(criticText)) fail('the live checker prompt must compare the firebox');
  if (!/CORRECTIVE FIREBOX: Put back the firebox and insert from the original photograph/.test(redraw)) fail('a replaced firebox must be redrawn from the original photograph');
  if (/CORRECTIVE FIRE PIT/.test(redraw)) fail('an indoor firebox retry must not ask for an outdoor fire pit');
  if (result.body.verification?.retries !== 1 || result.body.verification?.passed !== true || result.body.roughConcept !== false) fail('a replaced firebox must retry once and can then pass');
  if (!result.body.verification?.problems || result.body.verification.problems.length !== 0) fail('a firebox retry that then matches must not stay failed');
  const covered = fakeGemini(imageReply, (n) => criticReply(n === 1
    ? { passed: true, fireboxChanged: false, surroundChanged: true, missingAccents: [], critique: 'The inner frame around the firebox was covered in stone.' }
    : { passed: true, fireboxChanged: false, surroundChanged: false, missingAccents: [] }));
  const restored = await runTransform(r8Body, 'test-key', covered.impl, wait);
  const surroundRedraw = covered.calls.filter((call) => call.kind === 'image')[1]?.text ?? '';
  if (!/CORRECTIVE SURROUND: Restore the inner frame immediately around the firebox opening/.test(surroundRedraw)) fail('a covered inner frame must be redrawn from the original photograph');
  if (/CORRECTIVE COLOUR/.test(surroundRedraw)) fail('a covered inner frame must not be treated as a stone colour miss');
  if (restored.body.verification?.retries !== 1 || restored.body.verification?.passed !== true || restored.body.roughConcept !== false) fail('a covered inner frame must retry once and can then pass');
}

console.log(`render-prompt-checks: sizes, shape, path, fire pit, checker, veneer, wall colour, kitchen, busy/timeout/unchecked OK (combo prompt ${combo.length} chars)`);
