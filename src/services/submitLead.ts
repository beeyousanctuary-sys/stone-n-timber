import { currentBriefSource } from '@/lib/recordAdVisit';
import { requireSupabase } from '@/lib/supabase';
import type { Lead } from '@/lib/pricing';
import { briefForLead, materialPrefsForLead } from '../../supabase/functions/submit-lead/leadPrefs';

export interface SubmitLeadResult {
  id: string;
  accessToken: string;
  emailSent: boolean;
  emailError?: string;
}

export interface SubmitLeadInput {
  lead: Lead;
  clientEmail: string;
  estimateLowCents: number;
  estimateHighCents: number;
  beforeImageBase64: string;
  conceptImageBase64: string;
}

export async function submitLeadToServer(input: SubmitLeadInput): Promise<SubmitLeadResult> {
  const client = requireSupabase();
  const { data: sessionData } = await client.auth.getSession();
  const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY;
  const token = sessionData.session?.access_token ?? anonKey;
  const apiUrl = `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/submit-lead`;

  const { lead, clientEmail, estimateLowCents, estimateHighCents, beforeImageBase64, conceptImageBase64 } = input;
  const source = currentBriefSource();

  const response = await fetch(apiUrl, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      apikey: anonKey,
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({
      name: lead.clientName,
      email: clientEmail,
      phone: lead.phone || null,
      location: lead.location,
      craft: lead.craftMode,
      jobs: lead.selectedJobs,
      budgetTier: lead.budget,
      notes: lead.notes,
      needsCustomReview: lead.needsCustomReview === true,
      materialPrefs: materialPrefsForLead({
        jobs: lead.selectedJobs,
        craft: lead.craftMode,
        setting: lead.setting,
        projects: lead.projects,
        timberAccents: lead.timberAccents,
        stoneStyle: lead.stoneStyle,
        pavingType: lead.pavingType,
        timberType: lead.timberType,
        timberTone: lead.timberTone,
        palette: lead.palette,
        comfortBudget: lead.comfortBudget,
        budgetTier: lead.budget,
        colorProfile: lead.colorProfile,
        stoneProfile: lead.stoneProfile,
        projectSqft: lead.projectSqft,
        kitchenLayout: lead.kitchenLayout,
        countertopType: lead.countertopType,
        mantelType: lead.mantelType,
        hearthType: lead.hearthType,
        privacyScreenLf: lead.privacyScreenLf,
        timberStepCount: lead.timberStepCount,
        timberSizes: lead.timberSizes,
        crossCraftAddOn: lead.crossCraftAddOn,
        estimate: lead.estimate,
        coverage: lead.coverage,
        ceiling: lead.ceiling,
        indoorStyle: lead.indoorStyle,
        hearthKind: lead.hearthKind,
        firebox: lead.firebox,
        existingFire: lead.existingFire,
        mantelStyle: lead.mantelStyle,
        stepsOmitted: lead.stepsOmitted === true,
      }),
      estimateLowCents,
      estimateHighCents,
      brief: briefForLead({
        designMode: lead.designMode,
        projectType: lead.projectType,
        projectSqft: lead.projectSqft,
        projects: lead.projects,
        timberAccents: lead.timberAccents,
        timberType: lead.timberType,
        timberTone: lead.timberTone,
        privacyScreenLf: lead.privacyScreenLf,
        timberStepCount: lead.timberStepCount,
        kitchenLayout: lead.kitchenLayout,
        countertopType: lead.countertopType,
        mantelType: lead.mantelType,
        hearthType: lead.hearthType,
        palette: lead.palette,
        comfortBudget: lead.comfortBudget,
        verification: lead.verification ?? null,
        estimate: lead.estimate,
        coverage: lead.coverage,
        ceiling: lead.ceiling,
        indoorStyle: lead.indoorStyle,
        hearthKind: lead.hearthKind,
        firebox: lead.firebox,
        existingFire: lead.existingFire,
        mantelStyle: lead.mantelStyle,
        timberSizes: lead.timberSizes,
        needsCustomReview: lead.needsCustomReview === true,
        clientRequestedChanges: lead.clientRequestedChanges === true,
        stepsOmitted: lead.stepsOmitted === true,
      }, { jobs: lead.selectedJobs, craft: lead.craftMode, setting: lead.setting }),
      beforeImageBase64,
      conceptImageBase64,
      utmSource: source.utm_source,
      utmMedium: source.utm_medium,
      utmCampaign: source.utm_campaign,
    }),
  });

  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(payload?.error || `Lead submission failed (${response.status})`);
  }
  if (!payload?.id) {
    throw new Error('Lead submission did not return an id');
  }

  return {
    id: payload.id as string,
    accessToken: payload.accessToken as string,
    emailSent: Boolean(payload.emailSent),
    emailError: payload.emailError as string | undefined,
  };
}
