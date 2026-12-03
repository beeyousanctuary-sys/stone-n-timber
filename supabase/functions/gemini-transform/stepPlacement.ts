/** Shared wording and rules for when stone or timber steps are left out of the picture. */

export const STEPS_OMITTED_CLIENT_NOTE =
  "We weren't sure where steps would fit best from your photo, so they aren't shown in the picture. They're still included in your estimate, and your builder will confirm placement at the site walkthrough.";

export const STEPS_OMITTED_TRADES_NOTE = "Steps placement to confirm on site";

/** True when the homeowner's notes say where or how to place the steps. */
export function notesSpecifyStepPlacement(notes: string | undefined | null): boolean {
  const text = (notes ?? "").trim();
  if (!text) return false;
  if (!/step|stair/i.test(text)) return false;
  return /(where|place|placed|placing|put|from the|off the|at the|beside|along|against|into|onto|down from|door|deck|entry|stoop|left|right|front|back)/i.test(text);
}

export function requestIncludesSteps(projects: { label?: string; job?: string }[] | undefined, timberAccents: string[] = []): boolean {
  const inProjects = (projects ?? []).some((piece) => /step/i.test(String(piece.label ?? piece.job ?? "")));
  return inProjects || timberAccents.includes("timber_steps");
}
