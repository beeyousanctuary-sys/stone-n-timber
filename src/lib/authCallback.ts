import type { Session, SupabaseClient } from '@supabase/supabase-js';

const RETURN_KEY = 'st.auth.return';

export interface AuthCallback {
  code: string | null;
  accessToken: string | null;
  refreshToken: string | null;
}

/** Read a magic-link result from either the PKCE query or the implicit hash. */
export function readAuthCallback(href: string): AuthCallback {
  const url = new URL(href, 'https://stone.local');
  const hash = new URLSearchParams(url.hash.startsWith('#') ? url.hash.slice(1) : url.hash);
  return {
    code: url.searchParams.get('code'),
    accessToken: hash.get('access_token'),
    refreshToken: hash.get('refresh_token'),
  };
}

export function hasAuthCallback(href: string): boolean {
  const callback = readAuthCallback(href);
  return Boolean(callback.code || (callback.accessToken && callback.refreshToken));
}

export function rememberAuthReturn(path: '/admin' | '/trades'): void {
  try {
    sessionStorage.setItem(RETURN_KEY, path);
  } catch {
    /* Private mode can block storage. The hash handler still sends an admin to /admin. */
  }
}

export function peekAuthReturn(): '/admin' | '/trades' | null {
  try {
    const value = sessionStorage.getItem(RETURN_KEY);
    return value === '/admin' || value === '/trades' ? value : null;
  } catch {
    return null;
  }
}

export function clearAuthReturn(): void {
  try {
    sessionStorage.removeItem(RETURN_KEY);
  } catch {
    /* ignore */
  }
}

function clearAuthParams(): void {
  const url = new URL(window.location.href);
  url.searchParams.delete('code');
  url.hash = '';
  const next = `${url.pathname}${url.search}`;
  window.history.replaceState(window.history.state, '', next);
}

/** Turn the URL token into a stored session, then read whatever is already stored. */
export async function establishSession(client: SupabaseClient): Promise<{ session: Session | null; hadCallback: boolean }> {
  const callback = readAuthCallback(window.location.href);
  const hadCallback = Boolean(callback.code || (callback.accessToken && callback.refreshToken));
  if (callback.code) {
    const exchanged = await client.auth.exchangeCodeForSession(callback.code);
    clearAuthParams();
    if (!exchanged.error && exchanged.data.session) {
      return { session: exchanged.data.session, hadCallback };
    }
  }
  if (callback.accessToken && callback.refreshToken) {
    const restored = await client.auth.setSession({
      access_token: callback.accessToken,
      refresh_token: callback.refreshToken,
    });
    clearAuthParams();
    if (!restored.error && restored.data.session) {
      return { session: restored.data.session, hadCallback };
    }
  }
  const { data } = await client.auth.getSession();
  return { session: data.session ?? null, hadCallback };
}

/** Where a fresh magic link should finish. Root is the Site URL fallback, so an admin there goes to /admin. */
export function destinationAfterAuth(input: {
  path: string;
  hadCallback: boolean;
  isAdmin: boolean;
  isStaff: boolean;
  remembered: '/admin' | '/trades' | null;
}): '/admin' | '/trades' | null {
  if (!input.hadCallback) return null;
  if (input.path === '/admin' || input.path.startsWith('/admin/')) return null;
  if (input.path === '/trades') return null;
  if (input.remembered === '/trades') return '/trades';
  if (input.remembered === '/admin' || input.isAdmin) return '/admin';
  if (input.isStaff) return '/trades';
  return null;
}
