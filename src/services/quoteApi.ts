import { requireSupabase } from '@/lib/supabase';

export async function quoteWorkflow<T>(action: string, body: Record<string, unknown>, auth = false): Promise<T> {
  const client = requireSupabase();
  const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY;
  let token = anonKey;
  if (auth) {
    const { data } = await client.auth.getSession();
    token = data.session?.access_token ?? anonKey;
  }
  const response = await fetch(`${import.meta.env.VITE_SUPABASE_URL}/functions/v1/lead-workflow`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      apikey: anonKey,
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({ action, ...body }),
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(payload?.error || 'The request could not be completed.');
  return payload as T;
}
