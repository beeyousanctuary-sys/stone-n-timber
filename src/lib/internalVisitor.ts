import { isPreviewTraffic } from './statsWindow.ts';

export const INTERNAL_STORAGE_KEY = 'st_internal';
export const INTERNAL_COOKIE = 'st_internal';
const COOKIE_MAX_AGE = 60 * 60 * 24 * 400;

let memoryFlag = false;

/** `?internal=1` flags this browser. */
export function searchMarksInternal(search: string): boolean {
  const raw = search.startsWith('?') ? search.slice(1) : search.replace(/^\?/, '');
  return new URLSearchParams(raw).get('internal') === '1';
}

/** Opening /admin flags this browser, before the admin session finishes loading. */
export function pathMarksInternal(pathname: string): boolean {
  return /^\/admin(\/|$)/.test(pathname);
}

export function cookieMarksInternal(cookie: string): boolean {
  return cookie.split(';').some((part) => {
    const [name, value] = part.trim().split('=');
    return name === INTERNAL_COOKIE && value === '1';
  });
}

export function markInternalVisitor(): void {
  memoryFlag = true;
  if (typeof window === 'undefined') return;
  try { window.localStorage.setItem(INTERNAL_STORAGE_KEY, '1'); } catch { /* private mode */ }
  try {
    const secure = window.location.protocol === 'https:' ? '; Secure' : '';
    document.cookie = `${INTERNAL_COOKIE}=1; Path=/; Max-Age=${COOKIE_MAX_AGE}; SameSite=Lax${secure}`;
  } catch { /* cookies blocked */ }
}

/** True when this browser should not be counted in visits, steps, or drafts. */
export function isInternalVisitor(): boolean {
  if (memoryFlag) return true;
  if (typeof window === 'undefined') return false;
  let marked = false;
  try {
    marked = searchMarksInternal(window.location.search) || pathMarksInternal(window.location.pathname);
  } catch { /* ignore */ }
  if (!marked) {
    try { marked = cookieMarksInternal(document.cookie); } catch { /* ignore */ }
  }
  if (!marked) {
    try { marked = window.localStorage.getItem(INTERNAL_STORAGE_KEY) === '1'; } catch { /* ignore */ }
  }
  if (marked) markInternalVisitor();
  return marked;
}

/** Remember the flag before any visit is recorded. Safe to call more than once. */
export function captureInternalFlag(): void {
  if (isInternalVisitor()) markInternalVisitor();
}

/** Internal browsers and editor/preview hosts are left out of every insert. */
export function shouldSkipTracking(): boolean {
  captureInternalFlag();
  if (isInternalVisitor()) return true;
  if (typeof window === 'undefined') return true;
  try {
    return isPreviewTraffic(window.location.hostname, document.referrer || '');
  } catch {
    return false;
  }
}

if (typeof window !== 'undefined') captureInternalFlag();
