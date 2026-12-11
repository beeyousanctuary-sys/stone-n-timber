import { requireSupabase } from '@/lib/supabase';

const SOURCE_KEYS = ['source', 'utm_source', 'utm_medium', 'utm_campaign', 'utm_content', 'utm_term'] as const;

export interface FeedbackInput {
  message: string;
  contact: string | null;
  page: string;
  source: string | null;
}

export interface FeedbackRow {
  id: string;
  created_at: string;
  message: string;
  contact: string | null;
  page: string;
  source: string | null;
}

/** utm_* and source query values, or null when the visit has none. */
export function feedbackSource(search: string): string | null {
  const params = new URLSearchParams(search.startsWith('?') ? search.slice(1) : search);
  const parts = SOURCE_KEYS.flatMap((key) => {
    const value = params.get(key)?.trim();
    if (!value) return [];
    return [`${key}=${value.slice(0, 40)}`];
  });
  if (parts.length === 0) return null;
  return parts.join('&').slice(0, 200);
}

export function cleanFeedback(input: FeedbackInput): FeedbackInput {
  const message = input.message.trim();
  const contact = input.contact?.trim() || null;
  const page = (input.page.trim() || '/').slice(0, 300);
  const source = input.source?.trim() ? input.source.trim().slice(0, 200) : null;
  if (message.length < 1 || message.length > 1000) {
    throw new Error('Please keep your note under 1000 characters.');
  }
  if (contact && contact.length > 200) {
    throw new Error('Please shorten the name or email.');
  }
  return { message, contact, page, source };
}

export async function submitFeedback(input: FeedbackInput): Promise<void> {
  const row = cleanFeedback(input);
  const { error } = await requireSupabase().from('feedback').insert({
    message: row.message,
    contact: row.contact,
    page: row.page,
    source: row.source,
  });
  if (error) throw new Error('Could not send your note. Please try again.');
}

export async function listFeedback(): Promise<FeedbackRow[]> {
  const { data, error } = await requireSupabase()
    .from('feedback')
    .select('id, created_at, message, contact, page, source')
    .order('created_at', { ascending: false })
    .limit(100);
  if (error) throw new Error('Could not load feedback.');
  return (data ?? []) as FeedbackRow[];
}
