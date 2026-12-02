/**
 * Catalogue render matrix. Runs estimate checks locally, then the real
 * gemini-transform path (runTransform) when GEMINI_API_KEY is set, or posts
 * the same body to MATRIX_ENDPOINT when the key only exists as a function secret.
 *
 *   node --experimental-strip-types scripts/render-matrix.ts
 *   node --experimental-strip-types scripts/render-matrix.ts --only path-patio-pit
 */
import { mkdirSync, writeFileSync, readFileSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import {
  calculateEstimate,
  scopeFromBand,
  stoneForPalette,
  type ComfortBudget,
  type Estimate,
  type EstimateInput,
  type HearthType,
  type MantelType,
  type PaletteId,
  type ProjectScope,
  type StoneJob,
  type StoneType,
  type TimberAccent,
} from '../src/lib/pricing.ts';
import { runTransform, generateStill, type TransformResponse } from '../supabase/functions/gemini-transform/run.ts';

const OUT = process.env.MATRIX_OUT ?? '/tmp/snt-matrix';
const only = process.argv.includes('--only') ? process.argv[process.argv.indexOf('--only') + 1] : '';
const estimatesOnly = process.argv.includes('--estimates');

type Setting = 'outdoor' | 'indoor';

interface MatrixCase {
  id: string;
  title: string;
  setting: Setting;
  craft: 'stone' | 'harmony';
  palette: PaletteId;
  budget: ComfortBudget;
  projects: ProjectScope[];
  accents: TimberAccent[];
  mantel: MantelType;
  hearth: HearthType;
  indoorStyle?: 'stacked' | 'fieldstone' | 'ashlar' | 'fullbed';
  hearthKind?: 'none' | 'flush' | 'raised';
  mantelStyle?: 'live_edge' | 'rustic' | 'squared';
  coverage?: string;
}

function piece(job: StoneJob, band: 's' | 'm' | 'l', stone?: StoneType, palette?: PaletteId, budget?: ComfortBudget): ProjectScope {
  const picked = stone ?? stoneForPalette(job, palette ?? 'dark', budget ?? 'to30');
  return { ...scopeFromBand(job, band, picked), stone: picked };
}

const NO_MANTEL: MantelType = 'Full Stone / No Mantel';
const WOOD_MANTEL: MantelType = 'Live-Edge Western Red Cedar';
const NO_HEARTH: HearthType = 'None / Flush Floor';
const BASALT_HEARTH: HearthType = 'Flamed Black Basalt Slab';

const CASES: MatrixCase[] = [
  { id: 'path-patio-pit', title: 'Warm buff mica · patio 120 + path 40 + fire pit', setting: 'outdoor', craft: 'stone', palette: 'warm', budget: 'to30', mantel: NO_MANTEL, hearth: NO_HEARTH, accents: [], projects: [piece('patio', 's', undefined, 'warm', 'to30'), piece('pathway', 's', undefined, 'warm', 'to30'), piece('firepit', 's', undefined, 'warm', 'to30')] },
  { id: 'patio-basalt', title: 'Dark charcoal · BC Basalt patio', setting: 'outdoor', craft: 'stone', palette: 'dark', budget: 'to30', mantel: NO_MANTEL, hearth: NO_HEARTH, accents: [], projects: [piece('patio', 'm', undefined, 'dark', 'to30')] },
  { id: 'patio-rundle', title: 'Warm buff · Rundle patio', setting: 'outdoor', craft: 'stone', palette: 'warm', budget: 'to30', mantel: NO_MANTEL, hearth: NO_HEARTH, accents: [], projects: [piece('patio', 's', 'Rundle Flagstone')] },
  { id: 'patio-slate', title: 'Cool grey · San Juan slate patio', setting: 'outdoor', craft: 'stone', palette: 'cool', budget: 'to30', mantel: NO_MANTEL, hearth: NO_HEARTH, accents: [], projects: [piece('patio', 's', undefined, 'cool', 'to30')] },
  { id: 'patio-haddington', title: 'Heritage grey · Haddington flagstone patio', setting: 'outdoor', craft: 'stone', palette: 'heritage', budget: 'over50', mantel: NO_MANTEL, hearth: NO_HEARTH, accents: [], projects: [piece('patio', 's', undefined, 'heritage', 'over50')] },
  { id: 'path-only', title: 'Warm buff · mica pathway', setting: 'outdoor', craft: 'stone', palette: 'warm', budget: 'to30', mantel: NO_MANTEL, hearth: NO_HEARTH, accents: [], projects: [piece('pathway', 'm', undefined, 'warm', 'to30')] },
  { id: 'wall-basalt', title: 'Dark · basalt retaining wall', setting: 'outdoor', craft: 'stone', palette: 'dark', budget: 'to30', mantel: NO_MANTEL, hearth: NO_HEARTH, accents: [], projects: [piece('retaining_wall', 'm', undefined, 'dark', 'to15')] },
  { id: 'wall-granite', title: 'Dark premium · coastal granite wall', setting: 'outdoor', craft: 'stone', palette: 'dark', budget: 'over50', mantel: NO_MANTEL, hearth: NO_HEARTH, accents: [], projects: [piece('retaining_wall', 'm', undefined, 'dark', 'over50')] },
  { id: 'wall-river', title: 'Mixed coastal · river-rock wall', setting: 'outdoor', craft: 'stone', palette: 'coastal', budget: 'to30', mantel: NO_MANTEL, hearth: NO_HEARTH, accents: [], projects: [piece('retaining_wall', 'm', undefined, 'coastal', 'to30')] },
  { id: 'wall-ashlar', title: 'Heritage · Haddington ashlar wall', setting: 'outdoor', craft: 'stone', palette: 'heritage', budget: 'over50', mantel: NO_MANTEL, hearth: NO_HEARTH, accents: [], projects: [piece('retaining_wall', 'm', undefined, 'heritage', 'over50')] },
  { id: 'beds-river', title: 'Garden beds · river rock', setting: 'outdoor', craft: 'stone', palette: 'coastal', budget: 'to30', mantel: NO_MANTEL, hearth: NO_HEARTH, accents: [], projects: [piece('garden_beds', 'm', 'BC Fieldstone & River Rock')] },
  { id: 'steps-basalt', title: 'Basalt slab steps', setting: 'outdoor', craft: 'stone', palette: 'dark', budget: 'to30', mantel: NO_MANTEL, hearth: NO_HEARTH, accents: [], projects: [piece('stone_steps', 'm', 'Basalt Slab Treads')] },
  { id: 'steps-granite', title: 'Granite slab steps', setting: 'outdoor', craft: 'stone', palette: 'dark', budget: 'over50', mantel: NO_MANTEL, hearth: NO_HEARTH, accents: [], projects: [piece('stone_steps', 'm', 'Granite Slab Treads')] },
  { id: 'pit-only', title: 'Fire pit and surround · basalt', setting: 'outdoor', craft: 'stone', palette: 'dark', budget: 'to30', mantel: NO_MANTEL, hearth: NO_HEARTH, accents: [], projects: [piece('firepit', 'm', undefined, 'dark', 'to30')] },
  { id: 'fireplace-mantel', title: 'Fireplace · basalt veneer, mantel, hearth', setting: 'outdoor', craft: 'stone', palette: 'dark', budget: 'to30', mantel: WOOD_MANTEL, hearth: BASALT_HEARTH, accents: [], projects: [piece('fireplace', 'm', 'Basalt Thin Veneer')] },
  { id: 'fireplace-slate', title: 'Fireplace · slate ledger, no mantel', setting: 'outdoor', craft: 'stone', palette: 'cool', budget: 'to30', mantel: NO_MANTEL, hearth: NO_HEARTH, accents: [], projects: [piece('fireplace', 'm', 'Slate Ledger Veneer')] },
  { id: 'fireplace-cultured', title: 'Fireplace · cultured veneer', setting: 'outdoor', craft: 'stone', palette: 'warm', budget: 'to30', mantel: NO_MANTEL, hearth: NO_HEARTH, accents: [], projects: [piece('fireplace', 's', 'Cultured Stone Veneer')] },
  { id: 'kitchen-granite', title: 'Outdoor kitchen · granite veneer', setting: 'outdoor', craft: 'stone', palette: 'dark', budget: 'over50', mantel: NO_MANTEL, hearth: NO_HEARTH, accents: [], projects: [piece('outdoor_kitchen', 'm', 'Granite Thin Veneer')] },
  { id: 'harmony-pergola', title: 'Harmonized · basalt patio + pergola', setting: 'outdoor', craft: 'harmony', palette: 'dark', budget: 'to30', mantel: NO_MANTEL, hearth: NO_HEARTH, accents: ['pergola'], projects: [piece('patio', 's', undefined, 'dark', 'to30')] },
  { id: 'harmony-gazebo', title: 'Harmonized · Rundle patio + gazebo', setting: 'outdoor', craft: 'harmony', palette: 'warm', budget: 'to30', mantel: NO_MANTEL, hearth: NO_HEARTH, accents: ['gazebo'], projects: [piece('patio', 's', 'Rundle Flagstone')] },
  { id: 'harmony-bench', title: 'Harmonized · patio, fire pit, bench', setting: 'outdoor', craft: 'harmony', palette: 'warm', budget: 'to30', mantel: NO_MANTEL, hearth: NO_HEARTH, accents: ['timber_bench'], projects: [piece('patio', 's', undefined, 'warm', 'to30'), piece('firepit', 's', undefined, 'warm', 'to30')] },
  { id: 'harmony-screen', title: 'Harmonized · patio + cedar screen', setting: 'outdoor', craft: 'harmony', palette: 'cool', budget: 'to30', mantel: NO_MANTEL, hearth: NO_HEARTH, accents: ['privacy_screen'], projects: [piece('patio', 's', undefined, 'cool', 'to30')] },
  { id: 'harmony-tsteps', title: 'Harmonized · patio + timber steps', setting: 'outdoor', craft: 'harmony', palette: 'dark', budget: 'to30', mantel: NO_MANTEL, hearth: NO_HEARTH, accents: ['timber_steps'], projects: [piece('patio', 's', undefined, 'dark', 'to30')] },
  { id: 'combo-bench-path', title: 'Harmonized · path, patio, pit, bench', setting: 'outdoor', craft: 'harmony', palette: 'heritage', budget: 'over50', mantel: NO_MANTEL, hearth: NO_HEARTH, accents: ['timber_bench'], projects: [piece('patio', 's', undefined, 'heritage', 'over50'), piece('pathway', 's', undefined, 'heritage', 'over50'), piece('firepit', 's', undefined, 'heritage', 'over50')] },
  { id: 'indoor-mantel', title: 'Indoor · fieldstone, granite hearth, timber mantel', setting: 'indoor', craft: 'harmony', palette: 'warm', budget: 'to30', mantel: NO_MANTEL, hearth: NO_HEARTH, accents: ['timber_mantel'], indoorStyle: 'fieldstone', hearthKind: 'none', mantelStyle: 'live_edge', coverage: 'half', projects: [piece('indoor_fireplace', 'm', 'BC Fieldstone Veneer'), piece('indoor_hearth', 'm', 'Granite Hearth Slab')] },
  { id: 'indoor-rundle', title: 'Indoor · Rundle veneer, stone only', setting: 'indoor', craft: 'stone', palette: 'warm', budget: 'to30', mantel: NO_MANTEL, hearth: NO_HEARTH, accents: [], indoorStyle: 'fieldstone', hearthKind: 'none', coverage: 'half', projects: [piece('indoor_fireplace', 'm', 'Rundle Thin Veneer')] },
];

function estimateFor(item: MatrixCase): Estimate {
  const primary = item.projects[0];
  const input: EstimateInput = {
    craft: 'stone',
    projectType: primary?.job ?? 'patio',
    selectedJobs: [...item.projects.map((project) => project.job), ...item.accents],
    stone: primary?.stone ?? 'BC Basalt Flagstone',
    pavingType: primary?.stone ?? 'BC Basalt Flagstone',
    kitchenLayout: '8ft Straight Stone Island with Built-in Grill',
    countertopType: 'Flamed Black Granite',
    mantel: item.mantel,
    hearth: item.hearth,
    timberType: 'Live-Edge Western Red Cedar',
    budget: 'tier3',
    crossCraftAddOn: 'none',
    projectSqft: item.projects.reduce((sum, project) => sum + project.sqft, 0),
    projects: item.projects,
    timberAccents: item.craft === 'harmony' ? item.accents : [],
    privacyScreenLf: 16,
    timberStepCount: 4,
    indoorStyle: item.indoorStyle,
    hearthKind: item.hearthKind,
    mantelStyle: item.mantelStyle,
  };
  return calculateEstimate(input);
}

function estimateProblems(item: MatrixCase, estimate: Estimate): string[] {
  const problems: string[] = [];
  const blob = estimate.lineItems.map((line) => `${line.label} ${line.detail}`).join('\n').toLowerCase();
  const onPatio = item.projects.some((project) => project.job === 'patio');
  for (const project of item.projects) {
    if (project.job === 'firepit') {
      if (!blob.includes('fire pit')) problems.push('estimate missing fire pit');
      if (onPatio && blob.includes('surround pad')) problems.push('fire pit on a patio still charges a surround pad');
      if (!onPatio && !blob.includes('surround pad')) problems.push('fire pit without a patio is missing its surround pad');
      continue;
    }
    if (!blob.includes(project.stone.toLowerCase())) problems.push(`estimate missing ${project.stone}`);
    if ((project.job === 'patio' || project.job === 'pathway') && !blob.includes(`${project.sqft} sq ft`)) {
      problems.push(`estimate missing ${project.sqft} sq ft on the ${project.job}`);
    }
  }
  const accentWord: Record<string, string> = {
    pergola: 'pergola',
    gazebo: 'gazebo',
    privacy_screen: 'privacy screen',
    timber_steps: 'steps',
    timber_bench: 'bench',
    timber_mantel: 'mantel',
    timber_shelves: 'shelves',
    timber_nooks: 'nooks',
  };
  for (const accent of item.craft === 'harmony' ? item.accents : []) {
    const word = accentWord[accent] ?? accent;
    if (!blob.includes(word)) problems.push(`estimate missing ${accent}`);
  }
  if (item.craft === 'stone') {
    for (const word of ['pergola', 'gazebo', 'privacy screen', 'bench']) {
      if (blob.includes(word)) problems.push(`stone-only estimate includes ${word}`);
    }
  }
  const woodMantel = item.setting === 'outdoor' && item.mantel !== NO_MANTEL;
  if (item.craft === 'stone' && !woodMantel && (estimate.timberHigh ?? 0) !== 0) {
    problems.push(`stone-only timber total is ${estimate.timberHigh}`);
  }
  if (woodMantel && !blob.includes('mantel')) problems.push('fireplace mantel missing from the estimate');
  if (item.hearth !== NO_HEARTH && item.setting === 'outdoor' && !blob.includes('hearth')) problems.push('fireplace hearth missing from the estimate');
  if (!item.projects.some((project) => project.job === 'outdoor_kitchen') && blob.includes('grill')) {
    problems.push('estimate includes a kitchen that was not selected');
  }
  return problems;
}

function requestBody(item: MatrixCase, photo: string, estimate: Estimate): Record<string, unknown> {
  return {
    originalImageBase64: photo,
    setting: item.setting,
    craftMode: item.craft,
    projectType: item.projects[0]?.job ?? 'patio',
    selectedJobs: [...item.projects.map((project) => project.job), ...item.accents],
    projectSqft: estimate.sqft,
    projects: item.projects,
    timberAccents: item.craft === 'harmony' ? item.accents : [],
    privacyScreenLf: 16,
    timberStepCount: 4,
    estimateLow: estimate.low,
    estimateHigh: estimate.high,
    stoneType: item.projects[0]?.stone,
    pavingType: item.projects[0]?.stone,
    mantelType: item.mantel,
    hearthType: item.hearth,
    timberType: 'Live-Edge Western Red Cedar',
    timberTone: 'Natural Cedar',
    notes: '',
    coverage: item.coverage,
    indoorStyle: item.indoorStyle,
    hearthKind: item.hearthKind,
    mantelStyle: item.mantelStyle,
    existingFire: item.setting === 'indoor' ? true : undefined,
    kitchenLayout: '8ft Straight Stone Island with Built-in Grill',
    countertopType: 'Flamed Black Granite',
  };
}

const YARD_PLATE = `Photorealistic daylight photograph of a small residential backyard in coastal British Columbia, landscape 4:3. The camera stands on a plain grey concrete slab at the back of the house, and the straight concrete edge runs across the foreground. Beyond it is a worn lawn of patchy grass and bare dirt, not new landscaping. A tall cedar privacy fence runs across the entire back of the yard, with fence posts, and there is no gate anywhere. No people, no dog, no stone patio, no pathway, no fire pit, no pergola, no gazebo, no bench. Two simple patio chairs sit on the concrete. Soft overcast light. Leave the middle of the lawn empty.`;

const INDOOR_PLATE = `Photorealistic photograph of a living-room fireplace wall, straight on, lights on. An existing fireplace with a dark firebox opening is centered on a plain painted wall. Wood floor, a sofa edge at one side, no stone veneer yet, no mantel. Do not add outdoor paving.`;

async function callTransform(body: Record<string, unknown>): Promise<TransformResponse> {
  const key = process.env.GEMINI_API_KEY?.trim();
  if (key) return runTransform(body, key);
  const endpoint = process.env.MATRIX_ENDPOINT?.trim();
  const anon = process.env.MATRIX_ANON_KEY?.trim();
  if (!endpoint || !anon) {
    return { status: 500, body: { error: 'GEMINI_API_KEY is not set, and MATRIX_ENDPOINT is not set.' } };
  }
  const response = await fetch(endpoint, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${anon}`,
      apikey: anon,
    },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(240_000),
  });
  const json = await response.json().catch(() => ({ error: `HTTP ${response.status}` }));
  return { status: response.status, body: json };
}

function writeDataUrl(file: string, dataUrl: string) {
  const match = dataUrl.match(/^data:image\/[a-zA-Z0-9+.-]+;base64,(.+)$/s);
  const raw = match ? match[1] : dataUrl;
  writeFileSync(file, Buffer.from(raw, 'base64'));
}

async function plate(kind: 'yard' | 'indoor'): Promise<string> {
  const file = join(OUT, `${kind}-plate.jpg`);
  if (existsSync(file) && readFileSync(file).length > 10_000) {
    return `data:image/jpeg;base64,${readFileSync(file).toString('base64')}`;
  }
  const prompt = kind === 'yard' ? YARD_PLATE : INDOOR_PLATE;
  const key = process.env.GEMINI_API_KEY?.trim();
  let dataUrl = '';
  if (key) {
    const image = await generateStill(key, prompt);
    if (!image) throw new Error(`Could not create the ${kind} plate.`);
    dataUrl = `data:${image.mime};base64,${image.data}`;
  } else {
    const result = await callTransform({ op: 'plate', prompt });
    const image = (result.body as { image?: string }).image;
    if (!image) throw new Error(`Could not create the ${kind} plate: ${result.body.error ?? result.status}`);
    dataUrl = image;
  }
  writeDataUrl(file, dataUrl);
  return dataUrl;
}

interface Row {
  id: string;
  title: string;
  palette: string;
  stones: string;
  accents: string;
  estimate: string;
  lines: string;
  estimateOk: boolean;
  estimateProblems: string[];
  visualOk: boolean | null;
  critique: string;
  retries: number;
  image?: string;
}

function selected(cases: MatrixCase[]): MatrixCase[] {
  return only ? cases.filter((item) => item.id === only) : cases;
}

async function pool<T>(items: T[], limit: number, worker: (item: T) => Promise<void>) {
  const queue = [...items];
  const runners = Array.from({ length: Math.min(limit, queue.length) }, async () => {
    while (queue.length > 0) {
      const next = queue.shift();
      if (!next) return;
      await worker(next);
    }
  });
  await Promise.all(runners);
}

async function main() {
  mkdirSync(OUT, { recursive: true });
  const rows: Row[] = [];
  let estimateFailures = 0;
  for (const item of CASES) {
    const estimate = estimateFor(item);
    const problems = estimateProblems(item, estimate);
    if (problems.length > 0) estimateFailures += 1;
    rows.push({
      id: item.id,
      title: item.title,
      palette: item.palette,
      stones: item.projects.map((project) => `${project.job}:${project.stone}:${project.sqft}`).join('; '),
      accents: item.craft === 'harmony' ? item.accents.join(', ') : 'stone only',
      estimate: `$${estimate.low.toLocaleString('en-CA')} – $${estimate.high.toLocaleString('en-CA')}`,
      lines: estimate.lineItems.map((line) => `${line.label} (${line.detail})`).join(' | '),
      estimateOk: problems.length === 0,
      estimateProblems: problems,
      visualOk: null,
      critique: '',
      retries: 0,
    });
    if (problems.length > 0) console.error(`ESTIMATE FAIL ${item.id}: ${problems.join('; ')}`);
    else console.log(`estimate ok ${item.id} ${rows[rows.length - 1].estimate}`);
  }
  writeFileSync(join(OUT, 'estimates.json'), JSON.stringify(rows, null, 2));
  if (estimateFailures > 0) {
    console.error(`${estimateFailures} estimate checks failed`);
  }
  if (estimatesOnly) {
    process.exit(estimateFailures > 0 ? 1 : 0);
  }
  const key = process.env.GEMINI_API_KEY?.trim();
  const endpoint = process.env.MATRIX_ENDPOINT?.trim();
  if (!key && !endpoint) {
    console.error('MISSING: GEMINI_API_KEY is not in the environment. Supabase function secrets cannot be read back (they are write-only), and MATRIX_ENDPOINT is not set, so the render matrix cannot call gemini-transform.');
    process.exit(2);
  }
  console.log('creating plates');
  const yard = await plate('yard');
  const indoor = await plate('indoor');
  const targets = selected(CASES);
  await pool(targets, 2, async (item) => {
    const estimate = estimateFor(item);
    const started = Date.now();
    console.log(`render ${item.id}`);
    const row = rows.find((entry) => entry.id === item.id)!;
    let result: TransformResponse;
    try {
      result = await callTransform(requestBody(item, item.setting === 'indoor' ? indoor : yard, estimate));
    } catch (error) {
      row.visualOk = false;
      row.critique = error instanceof Error ? error.message : 'request failed';
      console.error(`FAIL ${item.id}: ${row.critique}`);
      writeFileSync(join(OUT, 'results.json'), JSON.stringify(rows, null, 2));
      return;
    }
    const image = result.body.transformedImageBase64;
    const prompt = result.body.engineeredPrompt ?? '';
    if (!image) {
      row.visualOk = false;
      row.critique = result.body.error ?? `HTTP ${result.status}`;
      console.error(`FAIL ${item.id}: ${row.critique}`);
      return;
    }
    const file = join(OUT, `${item.id}.jpg`);
    writeDataUrl(file, image);
    row.image = file;
    const verification = result.body.verification;
    row.retries = verification?.retries ?? 0;
    row.critique = verification?.critique ?? '';
    const promptOk = item.projects.every((project) => prompt.includes(project.stone));
    const pathOk = !item.projects.some((project) => project.job === 'pathway') || /4 feet wide/.test(prompt);
    row.visualOk = result.status === 200 && verification?.passed === true && promptOk && pathOk;
    console.log(`${row.visualOk ? 'PASS' : 'FAIL'} ${item.id} retries=${row.retries} ${Math.round((Date.now() - started) / 1000)}s ${row.critique.slice(0, 180)}`);
    writeFileSync(join(OUT, 'results.json'), JSON.stringify(rows, null, 2));
  });
  writeFileSync(join(OUT, 'results.json'), JSON.stringify(rows, null, 2));
  const here = dirname(fileURLToPath(import.meta.url));
  const sheet = spawnSync('python3', [join(here, 'contact-sheet.py'), OUT], { stdio: 'inherit' });
  if (sheet.status !== 0) console.error('contact sheet failed');
  const visualFails = rows.filter((row) => selected(CASES).some((item) => item.id === row.id) && row.visualOk === false);
  console.log(`done estimates=${estimateFailures} visualFails=${visualFails.map((row) => row.id).join(',') || 'none'}`);
  process.exit(estimateFailures > 0 || visualFails.length > 0 ? 1 : 0);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
