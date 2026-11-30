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
  VerificationResult,
} from '@/lib/pricing';

export interface TransformResult {
  transformedImageBase64: string;
  engineeredPrompt: string;
  verification: VerificationResult;
}

export interface TransformParams {
  originalImageBase64: string;
  designMode: DesignMode;
  craftMode: CraftMode;
  craftBalance: string;
  craft: Craft;
  projectType: ProjectType;
  selectedJobs: JobType[];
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
}

function fireplaceScopePrompt(tier: BudgetTier, stoneType: StoneType, mantelType: MantelType, hearthType: HearthType): string {
  switch (tier) {
    case 'tier1':
      return `STONE SCOPE: Tier 1 Essential — inpaint stone ONLY around the firebox up to mantel height. The upper wall and any drywall above the mantel MUST stay completely untouched and original. Apply ${stoneType} stone veneer to the lower surround only. ${mantelType !== 'Full Stone / No Mantel' ? `Install a ${mantelType} timber mantel at the transition line.` : 'No mantel — clean stone edge at the top of the wrap.'} Do NOT modify the ceiling, upper wall, or any furniture.`;
    case 'tier2':
      return `STONE SCOPE: Tier 2 Signature — inpaint stone floor-to-ceiling on the center fireplace chase in ${stoneType} stone veneer, covering the full chimney breast from floor to ceiling. ${mantelType !== 'Full Stone / No Mantel' ? `Install a heavy 6x8 ${mantelType} wood mantel across the center with realistic drop shadows and corbels.` : 'No wooden mantel — full continuous stone from floor to ceiling.'} ${hearthType !== 'None / Flush Floor' ? `Add a ${hearthType} hearth base at floor level.` : ''} Do NOT modify side walls, windows, or furniture.`;
    case 'tier3':
      return `STONE SCOPE: Tier 3 Luxury — wrap the ENTIRE focal wall floor-to-ceiling with ${stoneType} stone veneer, including full corner returns wrapping onto the adjacent side walls for a dimensional monumental look. ${mantelType !== 'Full Stone / No Mantel' ? `Install a heavy ${mantelType} timber mantel with corbels.` : 'No mantel — full monumental stone wall.'} ${hearthType !== 'None / Flush Floor' ? `Include a flush ${hearthType} hearth base at floor level. Do not add a bench or seat-wall.` : ''} Apply realistic mortar joints, texture depth, and dimensional shadow mapping.`;
  }
}

function tierScopeText(tier: BudgetTier): string {
  switch (tier) {
    case 'tier1': return 'Tier 1 Essential — build only a SINGLE COMPACT element. Do not overscope.';
    case 'tier2': return 'Tier 2 Signature — build the FULL project at proper scale.';
    case 'tier3': return 'Tier 3 Luxury — build a COMPLETE ESTATE transformation with multiple integrated features.';
  }
}

function jobPromptFragment(job: JobType, params: TransformParams): string {
  const { stoneType, pavingType, kitchenLayout, countertopType, mantelType, hearthType, timberType, budgetTier, crossCraftAddOn } = params;

  switch (job) {
    case 'fireplace':
      return `[FIREPLACE] ${fireplaceScopePrompt(budgetTier, stoneType, mantelType, hearthType)}`;
    case 'patio': {
      let p = `[PATIO] Replace ONLY the ground surface with natural stone ${pavingType} flagstone pavers with subtle polymeric sand joints. DO NOT place fireplaces or stone walls in the yard.`;
      if (crossCraftAddOn === 'timber_pergola') p += ` Erect a heavy timber ${timberType} pergola overhead with clean black structural hardware.`;
      return p;
    }
    case 'outdoor_kitchen': {
      let p = `[OUTDOOR KITCHEN] Do NOT place kitchens in the middle of walking paths. ANCHOR the stone island flush against the perimeter house wall or patio edge. Remove old patio clutter and lawn chairs from the render zone. CONSTRUCT a luxury outdoor stone kitchen island wrapped in ${stoneType} stone veneer, with an integrated ${budgetTier === 'tier3' ? '36-inch' : '32-inch'} stainless BBQ grill with smoke hood, stainless double drawers, and a polished ${countertopType} bar top. Layout: ${kitchenLayout}.`;
      if (crossCraftAddOn === 'timber_pergola') p += ` Erect a heavy timber ${timberType} pergola pavilion overhead.`;
      return p;
    }
    case 'pergola':
      return `[PERGOLA] Build an architectural heavy timber ${timberType} pergola overhead with clean black structural hardware.${crossCraftAddOn === 'stone_wraps' ? ` Wrap the post bases with ${stoneType} stone veneer.` : ''} Do not add fireplaces or stone walls.`;
    case 'retaining_wall':
      return `[CURVED STONE SEAT-WALL / RETAINING WALL] Build ONLY a curved low stone seat-wall or retaining wall using ${stoneType}, anchored along the existing slope, patio edge, or property line. ${tierScopeText(budgetTier)} Do not block walkways. Do not add fireplaces, benches, pergolas, or indoor elements.`;
    case 'garden_beds':
      return `[RAISED GARDEN BEDS] Build raised stone garden beds using ${stoneType} anchored flush along perimeter fence lines or property borders. ${tierScopeText(budgetTier)} Do not block walkways. Remove old clutter from the build zone.`;
    default:
      return '';
  }
}

export function buildContextualPrompt(params: TransformParams): string {
  const { designMode, craftMode, selectedJobs, stoneType, timberType, colorPalette, stoneProfile, timberTone, budgetTier, notes } = params;

  const autoPrefix = designMode === 'auto'
    ? `AUTOMATIC DESIGN MODE: The user selected "${craftMode === 'stone' ? 'Just Stone' : craftMode === 'timber' ? 'Just Timber' : 'Harmonized Mix'}" at "${budgetTier === 'tier1' ? 'Essential Refresh' : budgetTier === 'tier2' ? 'Signature Transformation' : 'Luxury Estate Build'}" tier. Analyze the photo, identify whether this is an indoor living room or outdoor yard/patio, and select the most appropriate project type automatically. `
    : '';

  const scopeText = tierScopeText(budgetTier);
  const strictFeatureRule = `STRICT FEATURE CONTROL: Render ONLY the explicitly selected feature blocks below. Do not invent, add, imply, or place any unselected patio, BBQ kitchen, fireplace, pergola, curved seat-wall, retaining wall, stone bench, garden bed, or other construction anywhere in the image. If the curved stone seat-wall / retaining wall feature is not selected, the background must contain no stone bench, seat-wall, or retaining wall.`;

  const jobFragments = (selectedJobs.length > 0 ? selectedJobs : [params.projectType as unknown as JobType])
    .map((j) => jobPromptFragment(j, params))
    .filter((f) => f.length > 0);

  const spatialRules = `SPATIAL ANCHOR RULES: Kitchens, retaining walls, and garden beds MUST be anchored flush along perimeter lines, exterior house walls, or fence borders. Never block center walking paths. Digitally remove scattered clutter, old chairs, or cushions in the active build zone. ${scopeText}`;

  return `${autoPrefix}Inpaint this photo. Keep the existing walls, floor, ceiling, furniture, and landscape identical outside the build zone. ${strictFeatureRule} ${spatialRules}

${jobFragments.join('\n\n')}

Color profile: ${colorPalette}. STONE PROFILE PREFERENCE: ${stoneProfile}. TIMBER TONE PREFERENCE: ${timberTone}. Apply the selected stone profile and timber tone wherever those selected features appear. ${notes ? `\n\nPRIMARY CLIENT GUIDANCE — follow these notes and dimensions exactly where physically compatible: ${notes}` : ''} Apply realistic mortar joints, texture depth, wood grain, and dimensional shadow mapping.`;
}

export async function transformRoomImage(params: TransformParams): Promise<TransformResult> {
  const apiUrl = `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/gemini-transform`;
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY;
  if (anonKey) {
    headers['Authorization'] = `Bearer ${anonKey}`;
  }

  const contextualPrompt = buildContextualPrompt(params);

  const response = await fetch(apiUrl, {
    method: 'POST',
    headers,
    body: JSON.stringify({ ...params, contextualPrompt }),
  });

  if (!response.ok) {
    let detail = '';
    try {
      const errBody = await response.json();
      detail = errBody?.error ?? errBody?.detail ?? '';
    } catch {
      detail = await response.text().catch(() => '');
    }
    throw new Error(detail || `Transform request failed (${response.status})`);
  }

  const data = await response.json();

  if (!data.transformedImageBase64) {
    throw new Error(data.error || 'No transformed image returned from Gemini');
  }

  const verification: VerificationResult = data.verification ?? {
    passed: true,
    critique: 'Verification skipped',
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
  };
}
