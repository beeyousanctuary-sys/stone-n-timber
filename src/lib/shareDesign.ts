/** A public link to the designer. It carries no lead id, photo, name, email, or phone. */
export function designShareUrl(origin: string): string {
  const url = new URL('/', origin);
  url.searchParams.set('design', 'yours');
  return url.toString();
}

export const DESIGN_SHARE_TEXT = 'I designed my backyard with Stone & Timber Marketplace. Design yours.';
