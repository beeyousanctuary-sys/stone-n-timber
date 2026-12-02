/** Turn a Storage sign response into a browser URL, matching the storage client. */
export function storageSignUrl(supabaseUrl: string, signed: string): string {
  const raw = signed.trim();
  if (!raw) return "";
  if (/^https?:\/\//i.test(raw)) return encodeURI(raw).replace(/\+/g, "%2B");
  const base = supabaseUrl.replace(/\/$/, "");
  const path = raw.startsWith("/storage/v1")
    ? raw
    : raw.startsWith("/")
      ? `/storage/v1${raw}`
      : `/storage/v1/${raw}`;
  return encodeURI(`${base}${path}`).replace(/\+/g, "%2B");
}

export function conceptPath(concept: string | null, photos: string[] | null): string | null {
  const named = (concept ?? "").trim();
  if (named) return named;
  const list = photos ?? [];
  return list.length > 1 ? list[1] : null;
}
