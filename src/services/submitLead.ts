import { requireSupabase } from '@/lib/supabase';
import type { Lead } from '@/lib/pricing';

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
      materialPrefs: {
        stoneStyle: lead.stoneStyle,
        pavingType: lead.pavingType,
        kitchenLayout: lead.kitchenLayout,
        countertopType: lead.countertopType,
        mantelType: lead.mantelType,
        hearthType: lead.hearthType,
        timberType: lead.timberType,
        colorProfile: lead.colorProfile,
        stoneProfile: lead.stoneProfile,
        timberTone: lead.timberTone,
        crossCraftAddOn: lead.crossCraftAddOn,
        projectSqft: lead.projectSqft,
        timberAccents: lead.timberAccents,
        privacyScreenLf: lead.privacyScreenLf,
        timberStepCount: lead.timberStepCount,
        palette: lead.palette,
        comfortBudget: lead.comfortBudget,
      },
      estimateLowCents,
      estimateHighCents,
      brief: {
        designMode: lead.designMode,
        projectType: lead.projectType,
        craft: lead.craft,
        projectSqft: lead.projectSqft,
        projects: lead.projects,
        timberAccents: lead.timberAccents,
        privacyScreenLf: lead.privacyScreenLf,
        timberStepCount: lead.timberStepCount,
        palette: lead.palette,
        comfortBudget: lead.comfortBudget,
        verification: lead.verification ?? null,
        estimate: lead.estimate,
      },
      beforeImageBase64,
      conceptImageBase64,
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
