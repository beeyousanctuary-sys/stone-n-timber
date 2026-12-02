// Shared by the browser and the submit-lead function.
// Only the jobs the homeowner actually chose are written into the email and the stored prefs.

const TIMBER = new Set(["pergola", "gazebo", "privacy_screen", "timber_steps", "timber_bench", "deck", "portico"]);
const PAVING = new Set(["patio", "pathway", "firepit"]);
const JOB_LABEL: Record<string, string> = {
  patio: "Patio",
  pathway: "Pathway",
  firepit: "Fire pit",
  retaining_wall: "Retaining wall",
  stone_steps: "Stone steps",
  garden_beds: "Garden beds",
  outdoor_kitchen: "Outdoor kitchen",
  fireplace: "Fireplace",
  pergola: "Pergola",
  gazebo: "Gazebo",
  privacy_screen: "Privacy screen",
  timber_steps: "Timber steps",
  timber_bench: "Timber bench",
};

const PALETTE_LABEL: Record<string, string> = {
  dark: "Dark charcoal",
  warm: "Warm buff",
  cool: "Cool grey",
  coastal: "Mixed coastal",
  heritage: "Heritage grey",
};

const BUDGET_LABEL: Record<string, string> = {
  to15: "Under $15k",
  to30: "$15k – $30k",
  to50: "$30k – $50k",
  over50: "$50k+",
  tier1: "Under $8k",
  tier2: "$8k – $15k",
  tier3: "$15k – $30k",
  tier4: "$30k – $50k",
  custom: "$50k+",
};

export interface PrefProject {
  job?: string;
  sqft?: number;
  stone?: string;
}

export interface PrefSource {
  jobs?: string[];
  craft?: string | null;
  projects?: PrefProject[];
  stoneStyle?: unknown;
  pavingType?: unknown;
  timberType?: unknown;
  timberTone?: unknown;
  palette?: unknown;
  comfortBudget?: unknown;
  budgetTier?: unknown;
  colorProfile?: unknown;
  stoneProfile?: unknown;
  projectSqft?: unknown;
  kitchenLayout?: unknown;
  countertopType?: unknown;
  mantelType?: unknown;
  hearthType?: unknown;
  privacyScreenLf?: unknown;
  timberStepCount?: unknown;
  crossCraftAddOn?: unknown;
}

function text(value: unknown): string {
  if (value == null) return "";
  if (Array.isArray(value)) return value.map((item) => text(item)).filter(Boolean).join(", ");
  return String(value).trim();
}

function blank(value: unknown): boolean {
  const raw = text(value).toLowerCase();
  return raw.length === 0 || raw === "none" || raw === "null" || raw === "undefined" || raw === "n/a";
}

function has(jobs: Set<string>, ...ids: string[]): boolean {
  return ids.some((id) => jobs.has(id));
}

function labelOf(job: string): string {
  return JOB_LABEL[job] ?? job;
}

export function materialPrefsForLead(source: PrefSource): Record<string, string> {
  const jobs = new Set((source.jobs ?? []).map((job) => String(job)));
  const projects = (source.projects ?? []).filter((project) => project && project.job);
  for (const project of projects) {
    if (project.job) jobs.add(String(project.job));
  }
  const timber = [...jobs].some((job) => TIMBER.has(job)) || source.craft === "timber";
  const paving = [...jobs].some((job) => PAVING.has(job));
  const lines: Record<string, string> = {};
  const stone = text(source.stoneStyle);
  const pavingStone = text(source.pavingType);

  if (projects.length > 0) {
    const total = projects.reduce((sum, project) => sum + (Number(project.sqft) || 0), 0) || Number(source.projectSqft) || 0;
    if (total > 0) lines["Project size"] = `${Math.round(total)} sq ft`;
    for (const project of projects) {
      const job = String(project.job);
      if (TIMBER.has(job)) continue;
      const bits = [];
      if (project.sqft) bits.push(`${Math.round(Number(project.sqft))} sq ft`);
      if (!blank(project.stone)) bits.push(text(project.stone));
      if (bits.length > 0) lines[labelOf(job)] = bits.join(", ");
    }
  } else if (!blank(source.projectSqft) && Number(source.projectSqft) > 0) {
    lines["Project size"] = `${Math.round(Number(source.projectSqft))} sq ft`;
  }

  if (!blank(stone) && !Object.values(lines).some((value) => value.includes(stone))) {
    lines["Stone"] = stone;
  } else if (!blank(stone) && projects.length === 0) {
    lines["Stone"] = stone;
  }
  if (paving && !blank(pavingStone) && pavingStone !== stone) {
    lines["Paving"] = pavingStone;
  }

  if (timber && !blank(source.timberType)) lines["Timber"] = text(source.timberType);
  if (timber && !blank(source.timberTone)) lines["Timber tone"] = text(source.timberTone);

  if (jobs.has("outdoor_kitchen")) {
    if (!blank(source.kitchenLayout)) lines["Kitchen"] = text(source.kitchenLayout);
    if (!blank(source.countertopType)) lines["Countertop"] = text(source.countertopType);
  }
  if (jobs.has("fireplace")) {
    if (!blank(source.mantelType)) lines["Mantel"] = text(source.mantelType);
    if (!blank(source.hearthType) && !text(source.hearthType).toLowerCase().startsWith("none")) {
      lines["Hearth"] = text(source.hearthType);
    }
  }
  if (jobs.has("privacy_screen") && Number(source.privacyScreenLf) > 0) {
    lines["Privacy screen"] = `${Math.round(Number(source.privacyScreenLf))} ft`;
  }
  if (jobs.has("timber_steps") && Number(source.timberStepCount) > 0) {
    lines["Timber steps"] = String(Math.round(Number(source.timberStepCount)));
  }

  const palette = text(source.palette);
  if (!blank(palette)) lines["Palette"] = PALETTE_LABEL[palette] ?? palette;
  else if (!blank(source.colorProfile)) lines["Palette"] = text(source.colorProfile);

  const budget = text(source.comfortBudget) || text(source.budgetTier);
  if (!blank(budget)) lines["Budget"] = BUDGET_LABEL[budget] ?? budget;

  const profile = text(source.stoneProfile);
  if (!blank(profile) && profile !== stone && profile.toLowerCase() !== "open to trades recommendation") {
    lines["Stone profile"] = profile;
  }

  return lines;
}
