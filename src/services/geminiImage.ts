import type {
  StoneType,
  PavingType,
  KitchenLayout,
  CountertopType,
  MantelType,
  HearthType,
  TimberType,
  ColorProfile,
  StoneProfilePreference,
  TimberTone,
  BudgetTier,
  Craft,
  CraftMode,
  DesignMode,
  JobType,
  ProjectType,
  CrossCraftAddOn,
  TimberAccent,
  ProjectScope,
  ProjectSetting,
  VerificationResult,
} from '@/lib/pricing';
import type { TimberItemId, TimberSizeChoice } from '@/lib/timberSizes';
import { stoneRate } from '@/lib/pricing';
import { DESIGN_BUSY_CODE, DESIGN_BUSY_COPY, DESIGN_REQUEST_TIMEOUT_MS, DESIGN_TIMEOUT_COPY } from '@/lib/designLimit';

export interface TransformResult {
  transformedImageBase64: string;
  engineeredPrompt: string;
  verification: VerificationResult;
  stepsOmitted?: boolean;
  /** The picture could not be fully checked against the selections; show the gentle concept note. */
  roughConcept?: boolean;
}

export interface TransformParams {
  originalImageBase64: string;
  designMode: DesignMode;
  craftMode: CraftMode;
  setting?: ProjectSetting;
  craftBalance: string;
  craft: Craft;
  projectType: ProjectType;
  selectedJobs: JobType[];
  projectSqft: number;
  projects: ProjectScope[];
  timberAccents: TimberAccent[];
  privacyScreenLf: number;
  timberStepCount: number;
  timberSizes?: Partial<Record<TimberItemId, TimberSizeChoice>>;
  estimateLow: number;
  estimateHigh: number;
  stoneType: StoneType;
  pavingType: PavingType;
  kitchenLayout: KitchenLayout;
  countertopType: CountertopType;
  mantelType: MantelType;
  hearthType: HearthType;
  timberType: TimberType;
  colorPalette: ColorProfile;
  stoneProfile: StoneProfilePreference;
  timberTone: TimberTone;
  budgetTier: BudgetTier;
  crossCraftAddOn: CrossCraftAddOn;
  notes: string;
  palette?: string;
  coverage?: string;
  ceiling?: string;
  indoorStyle?: string;
  hearthKind?: string;
  mantelStyle?: string;
  firebox?: string;
  existingFire?: boolean;
}

export async function transformRoomImage(params: TransformParams): Promise<TransformResult> {
  const apiUrl = `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/gemini-transform`;
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY;
  if (anonKey) headers['Authorization'] = `Bearer ${anonKey}`;

  const projects = (params.projects ?? []).map((project) => ({
    ...project,
    colour: stoneRate(project.stone).colour,
  }));
  let response: Response;
  try {
    response = await fetch(apiUrl, {
      method: 'POST',
      headers,
      body: JSON.stringify({ ...params, projects, palette: params.palette }),
      signal: AbortSignal.timeout(DESIGN_REQUEST_TIMEOUT_MS),
    });
  } catch (err) {
    const name = err && typeof err === 'object' && 'name' in err ? String((err as { name: unknown }).name) : '';
    if (name === 'TimeoutError' || name === 'AbortError') {
      throw new Error(DESIGN_TIMEOUT_COPY);
    }
    throw new Error('The design could not be prepared. Please try again.');
  }

  if (!response.ok) {
    let detail = '';
    let code = '';
    try {
      const errBody = await response.json();
      detail = errBody?.error ?? errBody?.detail ?? '';
      code = typeof errBody?.code === 'string' ? errBody.code : '';
    } catch {
      detail = await response.text().catch(() => '');
    }
    if (code === DESIGN_BUSY_CODE) throw new Error(DESIGN_BUSY_COPY);
    throw new Error(detail || (response.status === 429 ? "You've explored a lot of designs today. Send your favourite for a free builder quote, or come back tomorrow for more." : `The design could not be prepared (${response.status}). Please try again.`));
  }

  const data = await response.json();
  if (!data.transformedImageBase64) {
    throw new Error(data.error || 'No design concept was returned.');
  }

  const verification: VerificationResult = data.verification ?? {
    passed: true,
    critique: 'Scope check skipped',
    regenerated: false,
    lineItems: [],
    materialsTotal: 0,
    laborTotal: 0,
    prepTotal: 0,
    grandTotal: 0,
  };

  return {
    transformedImageBase64: data.transformedImageBase64,
    engineeredPrompt: data.engineeredPrompt ?? '',
    verification,
    stepsOmitted: data.stepsOmitted === true || data.verification?.stepsOmitted === true,
    roughConcept: data.roughConcept === true || data.verification?.checked === false,
  };
}
