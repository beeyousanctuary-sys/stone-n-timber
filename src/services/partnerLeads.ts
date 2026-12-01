import { requireSupabase, isSupabaseConfigured } from '@/lib/supabase';
import type { Lead, LeadStatus, MasonBid, JobType, CraftMode, BudgetTier, DesignMode } from '@/lib/pricing';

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
  return {
    id: row.id,
    serverId: row.id,
    clientName: row.name,
    email: row.email,
    phone: row.phone ?? '',
    location: row.location ?? '',
    designMode: (brief.designMode as DesignMode) ?? 'auto',
    craftMode: (row.craft as CraftMode) ?? 'harmony',
    craftBalance: 'harmony',
    craft: (brief.craft as Lead['craft']) ?? 'stone',
    projectType: (brief.projectType as Lead['projectType']) ?? (jobs[0] as Lead['projectType']) ?? 'patio',
    selectedJobs: jobs,
    stoneStyle: (prefs.stoneStyle as Lead['stoneStyle']) ?? 'Modern Basalt Ledgestone',
    pavingType: (prefs.pavingType as Lead['pavingType']) ?? 'Charcoal Riven Slate',
    kitchenLayout: (prefs.kitchenLayout as Lead['kitchenLayout']) ?? '8ft Straight Stone Island with Built-in Grill',
    countertopType: (prefs.countertopType as Lead['countertopType']) ?? 'Flamed Black Granite',
    mantelType: (prefs.mantelType as Lead['mantelType']) ?? 'Rough-Sawn Douglas Fir (6x8)',
    hearthType: (prefs.hearthType as Lead['hearthType']) ?? 'Flamed Black Basalt Slab',
    timberType: (prefs.timberType as Lead['timberType']) ?? 'Rough-Sawn Douglas Fir',
    colorProfile: (prefs.colorProfile as Lead['colorProfile']) ?? 'Coastal Charcoal / Basalt',
    stoneProfile: (prefs.stoneProfile as Lead['stoneProfile']) ?? 'Open to Trades Recommendation',
    timberTone: (prefs.timberTone as Lead['timberTone']) ?? 'Natural Cedar',
    budget: (row.budget_tier as BudgetTier) ?? 'tier2',
    crossCraftAddOn: (prefs.crossCraftAddOn as Lead['crossCraftAddOn']) ?? 'none',
    photo: beforeUrl,
    transformedImageBase64: conceptUrl,
    estimate: (brief.estimate as Lead['estimate']) ?? {
      lineItems: [], materials: 0, labor: 0, prep: 0,
      total: (row.estimate_low_cents ?? 0) / 100,
      sqft: 0, cornerLinearFt: 0, addOnTotal: 0,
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
