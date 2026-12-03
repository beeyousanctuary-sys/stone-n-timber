import { requireSupabase, isSupabaseConfigured } from '@/lib/supabase';
import type { Lead, LeadStatus, MasonBid, JobType, CraftMode, BudgetTier, DesignMode, TimberAccent, Estimate, ProjectScope, PaletteId, ComfortBudget } from '@/lib/pricing';
import type { TimberItemId, TimberSizeChoice } from '@/lib/timberSizes';
import { isTimberAccent, normalizeKitchenLayout } from '@/lib/pricing';
import { STEPS_OMITTED_TRADES_NOTE } from '../../supabase/functions/gemini-transform/stepPlacement';

interface LeadRow {
  id: string;
  created_at: string;
  name: string;
  email: string;
  phone: string | null;
  location: string | null;
  craft: string | null;
  jobs: string[] | null;
  budget_tier: string | null;
  notes: string | null;
  material_prefs: Record<string, string> | null;
  photo_paths: string[] | null;
  concept_image_path: string | null;
  estimate_low_cents: number | null;
  estimate_high_cents: number | null;
  status: string;
  brief: Record<string, unknown> | null;
  needs_custom_review?: boolean | null;
  client_requested_changes?: boolean | null;
}

async function signedUrl(path: string | null | undefined): Promise<string> {
  if (!path) return '';
  const client = requireSupabase();
  const { data, error } = await client.storage.from('lead-photos').createSignedUrl(path, 60 * 60 * 24 * 7);
  if (error || !data?.signedUrl) return '';
  return data.signedUrl;
}

function asLead(row: LeadRow, beforeUrl: string, conceptUrl: string): Lead {
  const prefs = row.material_prefs ?? {};
  const brief = row.brief ?? {};
  const jobs = (row.jobs ?? []) as JobType[];
  const stored = brief.estimate as Estimate | undefined;
  const storedCraft = String(row.craft ?? brief.craft ?? '');
  const craftMode: CraftMode = storedCraft === 'stone' || storedCraft === 'harmony' || storedCraft === 'timber'
    ? storedCraft
    : 'stone';
  const timberAccents = Array.isArray(brief.timberAccents)
    ? brief.timberAccents as TimberAccent[]
    : jobs.filter((job): job is TimberAccent => isTimberAccent(job));
  const low = stored?.low ?? ((row.estimate_low_cents ?? 0) / 100);
  const high = stored?.high ?? ((row.estimate_high_cents ?? 0) / 100);
  const projectSqft = Number(brief.projectSqft ?? stored?.sqft ?? 0);
  return {
    id: row.id,
    serverId: row.id,
    clientName: row.name,
    email: row.email,
    phone: row.phone ?? '',
    location: row.location ?? '',
    designMode: (brief.designMode as DesignMode) ?? 'auto',
    setting: brief.setting === 'indoor' || brief.place === 'Indoor fireplace' ? 'indoor' : 'outdoor',
    craftMode,
    craftBalance: craftMode === 'harmony' ? 'harmony' : craftMode === 'timber' ? 'pure_timber' : 'pure_stone',
    craft: craftMode === 'timber' ? 'timber' : 'stone',
    projectType: (brief.projectType as Lead['projectType']) ?? (jobs[0] as Lead['projectType']) ?? 'patio',
    selectedJobs: jobs,
    projectSqft,
    projects: Array.isArray(brief.projects) ? brief.projects as ProjectScope[] : [],
    timberAccents,
    privacyScreenLf: timberAccents.includes('privacy_screen') ? Number(brief.privacyScreenLf ?? 16) : 0,
    timberStepCount: timberAccents.includes('timber_steps') ? Number(brief.timberStepCount ?? 4) : 0,
    timberSizes: brief.timberSizes && typeof brief.timberSizes === 'object' ? brief.timberSizes as Partial<Record<TimberItemId, TimberSizeChoice>> : undefined,
    needsCustomReview: row.needs_custom_review === true || brief.needsCustomReview === true,
    stepsOmitted: brief.stepsOmitted === true || prefs.Steps === STEPS_OMITTED_TRADES_NOTE,
    clientRequestedChanges: row.client_requested_changes === true || brief.clientRequestedChanges === true,
    stoneStyle: (prefs.stoneStyle as Lead['stoneStyle']) ?? 'BC Basalt Flagstone',
    pavingType: (prefs.pavingType as Lead['pavingType']) ?? 'BC Basalt Flagstone',
    kitchenLayout: normalizeKitchenLayout(typeof prefs.kitchenLayout === 'string' ? prefs.kitchenLayout : undefined),
    countertopType: (prefs.countertopType as Lead['countertopType']) ?? 'Flamed Black Granite',
    mantelType: (prefs.mantelType as Lead['mantelType']) ?? 'Rough-Sawn Douglas Fir (6x8)',
    hearthType: (prefs.hearthType as Lead['hearthType']) ?? 'Flamed Black Basalt Slab',
    timberType: (brief.timberType as Lead['timberType']) ?? (prefs.timberType as Lead['timberType']) ?? (prefs.Timber as Lead['timberType']) ?? 'Western Red Cedar',
    colorProfile: (prefs.colorProfile as Lead['colorProfile']) ?? 'Coastal Charcoal / Basalt',
    stoneProfile: (prefs.stoneProfile as Lead['stoneProfile']) ?? 'Open to Trades Recommendation',
    timberTone: (brief.timberTone as Lead['timberTone']) ?? (prefs.timberTone as Lead['timberTone']) ?? 'Natural Cedar',
    palette: (brief.palette as PaletteId) ?? 'dark',
    comfortBudget: (brief.comfortBudget as ComfortBudget) ?? 'to30',
    budget: (row.budget_tier as BudgetTier) ?? 'tier2',
    crossCraftAddOn: (prefs.crossCraftAddOn as Lead['crossCraftAddOn']) ?? 'none',
    photo: beforeUrl,
    transformedImageBase64: conceptUrl,
    estimate: {
      lineItems: stored?.lineItems ?? [],
      materials: stored?.materials ?? 0,
      labor: stored?.labor ?? 0,
      prep: stored?.prep ?? 0,
      total: stored?.total ?? Math.round(((low || 0) + (high || 0)) / 2),
      low,
      high,
      sqft: projectSqft,
      cornerLinearFt: stored?.cornerLinearFt ?? 0,
      addOnTotal: stored?.addOnTotal ?? 0,
      stoneLow: stored?.stoneLow ?? low,
      stoneHigh: stored?.stoneHigh ?? high,
      timberLow: stored?.timberLow ?? 0,
      timberHigh: stored?.timberHigh ?? 0,
      audited: stored?.audited,
    },
    verification: (brief.verification as Lead['verification']) ?? undefined,
    notes: row.notes ?? '',
    status: (row.status as LeadStatus) ?? 'pending_mason',
    submittedAt: new Date(row.created_at).getTime(),
    claimingMason: brief.claimingMason as Lead['claimingMason'],
    masonBid: brief.masonBid as MasonBid | undefined,
  };
}

export async function fetchPartnerLeads(): Promise<Lead[]> {
  if (!isSupabaseConfigured) return [];
  const client = requireSupabase();
  const { data, error } = await client.rpc('partner_list_leads');
  if (error) throw new Error(error.message);
  const rows = (data ?? []) as LeadRow[];
  return Promise.all(rows.map(async (row) => {
    const beforePath = row.photo_paths?.[0] ?? null;
    const conceptPath = row.concept_image_path ?? row.photo_paths?.[1] ?? null;
    const [beforeUrl, conceptUrl] = await Promise.all([signedUrl(beforePath), signedUrl(conceptPath)]);
    return asLead(row, beforeUrl, conceptUrl);
  }));
}

export async function updatePartnerLead(id: string, status: LeadStatus, brief: Record<string, unknown>) {
  const client = requireSupabase();
  const { error } = await client.rpc('partner_update_lead', {
    p_id: id,
    p_status: status,
    p_brief: brief,
  });
  if (error) throw new Error(error.message);
}
