export const EMAIL_RE = /^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$/;

export function isValidEmail(value: string): boolean {
  return EMAIL_RE.test(value.trim());
}

export function isValidName(value: string): boolean {
  const name = value.trim();
  return name.length >= 2 && name.length <= 120;
}

/** A design can be shown with only a valid email. The name may be blank. */
export function isContactReady(email: string): boolean {
  return isValidEmail(email);
}

/** Shown wherever a saved name is blank. The stored value can stay empty. */
export function clientDisplayName(name: string | null | undefined): string {
  const trimmed = (name ?? '').trim();
  return trimmed || 'Homeowner';
}

export function designReadinessMessage(input: {
  hasPhoto: boolean;
  hasProject: boolean;
  needsTimberAccent: boolean;
  email: string;
  planFits: boolean;
}): string | null {
  const missing: string[] = [];
  if (!input.hasPhoto) missing.push('a photo');
  if (!input.hasProject) missing.push('a project');
  if (input.needsTimberAccent) missing.push('a timber accent');
  const email = input.email.trim();
  if (!isValidEmail(email)) missing.push(email ? 'a valid email' : 'your email');
  if (!input.planFits) missing.push('a design within the approved price');
  if (missing.length === 0) return null;
  return `To see your design, add: ${missing.join(', ')}.`;
}
