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
import { projectTypeLabel, stoneRate } from '@/lib/pricing';
import { DESIGN_REQUEST_TIMEOUT_MS, DESIGN_TIMEOUT_COPY } from '@/lib/designLimit';
import { buildConceptPrompt, type ConceptPromptInput } from '../../supabase/functions/gemini-transform/prompt';

export interface TransformResult {
  transformedImageBase64: string;
  engineeredPrompt: string;
  verification: VerificationResult;
  stepsOmitted?: boolean;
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

export function toConceptPromptInput(params: TransformParams): ConceptPromptInput {
  const extra: string[] = [];
  if (params.projectType === 'fireplace') {
    extra.push(`Mantel: ${params.mantelType}. Hearth: ${params.hearthType}.`);
  }
  if (params.projectType === 'outdoor_kitchen') {
    extra.push(`Kitchen layout: ${params.kitchenLayout}. Counter: ${params.countertopType}.`);
  }
  const projects = (params.projects ?? []).map((project) => ({
    label: project.job === 'house_veneer'
      ? `house stone veneer, ${project.veneerArea === 'accent' ? 'accent wall or entry' : project.veneerArea === 'chimney' ? 'chimney or columns' : 'bottom trim wainscot band'}`
      : projectTypeLabel(project.job).toLowerCase(),
    sqft: project.sqft,
    stoneLabel: project.stone,
    colour: stoneRate(project.stone).colour,
  }));
  return {
    designMode: 'auto',
    setting: params.setting === 'indoor' ? 'indoor' : 'outdoor',
    craftMode: params.craftMode === 'harmony' ? 'harmony' : 'stone',
    projectLabel: projectTypeLabel(params.projectType).toLowerCase(),
    projectSqft: params.projectSqft,
    stoneLabel: params.stoneType,
    projects,
    timberAccents: params.craftMode === 'harmony' ? params.timberAccents : [],
    timberType: params.timberType,
    timberTone: params.timberTone,
    privacyScreenLf: params.privacyScreenLf,
    timberStepCount: params.timberStepCount,
    timberSizes: params.timberSizes,
    estimateLow: params.estimateLow,
    estimateHigh: params.estimateHigh,
    notes: params.notes,
    palette: params.palette,
    extraMaterials: extra.join(' '),
    coverage: params.coverage,
    ceiling: params.ceiling,
    indoorStyle: params.indoorStyle,
    hearthKind: params.hearthKind,
    mantelStyle: params.mantelStyle,
    firebox: params.firebox,
    existingFire: params.existingFire,
  };
}

export function buildContextualPrompt(params: TransformParams): string {
  return buildConceptPrompt(toConceptPromptInput(params));
}

export async function transformRoomImage(params: TransformParams): Promise<TransformResult> {
  const apiUrl = `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/gemini-transform`;
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY;
  if (anonKey) headers['Authorization'] = `Bearer ${anonKey}`;

  const contextualPrompt = buildContextualPrompt(params);
  const projects = (params.projects ?? []).map((project) => ({
    ...project,
    colour: stoneRate(project.stone).colour,
  }));
  let response: Response;
  try {
    response = await fetch(apiUrl, {
      method: 'POST',
      headers,
      body: JSON.stringify({ ...params, projects, palette: params.palette, contextualPrompt }),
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
    try {
      const errBody = await response.json();
      detail = errBody?.error ?? errBody?.detail ?? '';
    } catch {
      detail = await response.text().catch(() => '');
    }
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
    engineeredPrompt: data.engineeredPrompt ?? contextualPrompt,
    verification,
    stepsOmitted: data.stepsOmitted === true || data.verification?.stepsOmitted === true,
  };
}
