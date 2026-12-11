export const INTERNAL_STORAGE_KEY = 'st_internal';

/** `?internal=1` flags this browser. The value is kept in localStorage. */
export function searchMarksInternal(search: string): boolean {
  const raw = search.startsWith('?') ? search.slice(1) : search.replace(/^\?/, '');
  return new URLSearchParams(raw).get('internal') === '1';
}

export function markInternalVisitor(): void {
  if (typeof window === 'undefined') return;
  try { window.localStorage.setItem(INTERNAL_STORAGE_KEY, '1'); } catch { /* private mode */ }
}

/** True when this browser should not be counted in visits, steps, or drafts. */
export function isInternalVisitor(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    if (searchMarksInternal(window.location.search)) {
      markInternalVisitor();
      return true;
    }
    return window.localStorage.getItem(INTERNAL_STORAGE_KEY) === '1';
  } catch {
    return false;
  }
}

/** Remember `?internal=1` before any visit is recorded. */
export function captureInternalFlag(): void {
  if (isInternalVisitor()) markInternalVisitor();
}
