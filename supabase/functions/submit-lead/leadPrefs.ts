// Shared by the browser and the submit-lead function.
// Only the jobs the homeowner actually chose are written into the email and the stored prefs.

const TIMBER = new Set(["pergola", "gazebo", "privacy_screen", "timber_steps", "timber_bench", "timber_mantel", "timber_shelves", "timber_nooks", "deck", "portico"]);
const PAVING = new Set(["patio", "pathway", "firepit"]);
export const JOB_LABEL: Record<string, string> = {
  patio: "Patio",
  pathway: "Pathway",
  firepit: "Fire pit",
  retaining_wall: "Retaining wall",
  stone_steps: "Stone steps",
  garden_beds: "Garden beds",
  outdoor_kitchen: "Outdoor kitchen",
  fireplace: "Outdoor fireplace",
  indoor_fireplace: "Fireplace reface",
  indoor_hearth: "Hearth",
  house_veneer: "House stone veneer",
  pergola: "Pergola",
  gazebo: "Gazebo",
  privacy_screen: "Privacy screen",
  timber_steps: "Timber steps",
  timber_bench: "Timber bench",
  timber_mantel: "Timber mantel",
  timber_shelves: "Floating shelves",
  timber_nooks: "Built-in nooks",
  deck: "Deck",
  portico: "Portico",
};

const PALETTE_LABEL: Record<string, string> = {
  dark: "Dark charcoal",
  warm: "Warm buff",
  cool: "Cool grey",
  coastal: "Mixed coastal",
  heritage: "Heritage grey",
};

const BUDGET_LABEL: Record<string, string> = {
  to10: "Under $10k",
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
  band?: string;
  veneerArea?: string;
}

const ACCENT_LEAD: Record<string, string> = {
  pergola: "Cedar pergola",
  gazebo: "Cedar gazebo",
  privacy_screen: "Cedar privacy screen",
  timber_steps: "Cedar steps",
  timber_bench: "Cedar bench",
  timber_mantel: "Live-edge slab",
  timber_shelves: "Floating timber shelves",
  timber_nooks: "Built-in wood nooks",
};

const COVERAGE_LABEL: Record<string, string> = {
  s: "Surround only",
  surround: "Surround only",
  m: "Half wall",
  half: "Half wall",
  l: "Floor to ceiling",
  full: "Floor to ceiling",
  custom: "Custom",
};
const STYLE_LABEL: Record<string, string> = {
  stacked: "Stacked ledgestone",
  fieldstone: "Natural fieldstone",
  ashlar: "Cut / ashlar",
  fullbed: "Full-bed stone",
};
const HEARTH_KIND_LABEL: Record<string, string> = {
  flush: "Flush hearth",
  raised: "Raised hearth",
};
const MANTEL_STYLE_LABEL: Record<string, string> = {
  live_edge: "Live-edge slab",
  rustic: "Rustic beam",
  squared: "Clean squared beam",
};
const FIREBOX_LABEL: Record<string, string> = {
  wood: "Wood-burning",
  gas: "Gas insert",
  electric: "Electric",
  unsure: "Not sure",
};
const CEILING_LABEL: Record<string, string> = {
  "8": "8 ft",
  "9": "9 ft",
  "10": "10+ ft",
  vaulted: "Vaulted",
};

export interface PrefSource {
  jobs?: string[];
  craft?: string | null;
  setting?: string | null;
  projects?: PrefProject[];
  timberAccents?: string[];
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
  timberSizes?: unknown;
  crossCraftAddOn?: unknown;
  estimate?: { stoneLow?: unknown; stoneHigh?: unknown; timberLow?: unknown; timberHigh?: unknown };
  coverage?: unknown;
  ceiling?: unknown;
  indoorStyle?: unknown;
  hearthKind?: unknown;
  firebox?: unknown;
  existingFire?: unknown;
  mantelStyle?: unknown;
  stepsOmitted?: unknown;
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

export function labelForJob(job: string): string {
  return JOB_LABEL[job] ?? job;
}

export function labelForCraft(craft: string): string {
  if (craft === "harmony") return "Harmonized mix";
  if (craft === "stone") return "Stone only";
  if (craft === "timber") return "Timber";
  return craft;
}

function labelOf(job: string): string {
  return labelForJob(job);
}

function selectedJobs(source: PrefSource): Set<string> {
  const jobs = new Set((source.jobs ?? []).map((job) => String(job)));
  for (const project of source.projects ?? []) {
    if (project?.job) jobs.add(String(project.job));
  }
  for (const accent of source.timberAccents ?? []) {
    if (TIMBER.has(String(accent))) jobs.add(String(accent));
  }
  return jobs;
}

function moneyRange(low: number, high: number): string {
  const money = (value: number) => `$${Math.round(value).toLocaleString("en-CA")}`;
  return `${money(low)} – ${money(high)}`;
}

function shortWood(value: string): string {
  return value
    .replace(/^live-edge\s+/i, "")
    .replace(/^rough-sawn\s+/i, "")
    .replace(/^modern boxed\s+/i, "")
    .trim();
}

function outdoorWood(value: string): string {
  return value.replace(/live-edge\s+/gi, "").replace(/\s+/g, " ").trim();
}

const SIZED_TIMBER = new Set(["pergola", "gazebo", "privacy_screen", "timber_steps", "timber_bench"]);

function sizeRecord(source: PrefSource, job: string): { widthFt?: number; lengthFt?: number; heightFt?: number; count?: number } | null {
  const sizes = source.timberSizes;
  if (!sizes || typeof sizes !== "object") return null;
  const row = (sizes as Record<string, unknown>)[job];
  if (!row || typeof row !== "object") return null;
  const item = row as Record<string, unknown>;
  const num = (key: string) => {
    const value = Number(item[key]);
    return Number.isFinite(value) && value > 0 ? value : undefined;
  };
  return { widthFt: num("widthFt"), lengthFt: num("lengthFt"), heightFt: num("heightFt"), count: num("count") };
}

function sizeSummary(job: string, source: PrefSource): string {
  const size = sizeRecord(source, job);
  if (!size) return "Size not specified";
  if (job === "pergola" || job === "gazebo") {
    if (!size.widthFt || !size.lengthFt) return "Size not specified";
    return `${size.widthFt} by ${size.lengthFt} ft`;
  }
  if (job === "privacy_screen") {
    if (!size.lengthFt) return "Size not specified";
    return size.heightFt ? `${size.lengthFt} ft long, ${size.heightFt} ft tall` : `${size.lengthFt} ft long`;
  }
  if (job === "timber_steps") {
    if (!size.count) return "Size not specified";
    return `${size.count} steps`;
  }
  if (!size.lengthFt) return "Size not specified";
  return `${size.lengthFt} ft long`;
}

function accentDetail(job: string, source: PrefSource): string {
  if (job === "timber_mantel") {
    const style = text(source.mantelStyle);
    const phrase = style === "rustic" ? "Rustic beam" : style === "squared" ? "Clean squared beam" : "Live-edge slab";
    const bits = [phrase];
    const wood = shortWood(text(source.timberType));
    if (wood && !phrase.toLowerCase().includes(wood.toLowerCase())) bits.push(wood);
    if (!blank(source.timberTone)) bits.push(`${text(source.timberTone)} tone`);
    return bits.join(", ");
  }
  const bits = [ACCENT_LEAD[job] ?? labelOf(job)];
  if (SIZED_TIMBER.has(job)) bits.push(sizeSummary(job, source));
  const wood = SIZED_TIMBER.has(job) ? outdoorWood(text(source.timberType)) : text(source.timberType);
  if (wood) bits.push(wood);
  if (!blank(source.timberTone)) bits.push(`${text(source.timberTone)} tone`);
  return bits.join(", ");
}

export function materialPrefsForLead(source: PrefSource): Record<string, string> {
  const jobs = selectedJobs(source);
  const projects = (source.projects ?? []).filter((project) => project && project.job && !TIMBER.has(String(project.job)));
  const timber = [...jobs].some((job) => TIMBER.has(job)) || source.craft === "timber";
  const paving = [...jobs].some((job) => PAVING.has(job));
  const lines: Record<string, string> = {};
  const stone = text(source.stoneStyle);
  const pavingStone = text(source.pavingType);

  if (projects.length > 0) {
    const hasPatio = projects.some((project) => project.job === "patio");
    const total = projects.reduce((sum, project) => (
      project.job === "indoor_hearth" || (project.job === "firepit" && hasPatio) ? sum : sum + (Number(project.sqft) || 0)
    ), 0) || Number(source.projectSqft) || 0;
    if (total > 0) lines["Project size"] = `${Math.round(total)} sq ft`;
    for (const project of projects) {
      const job = String(project.job);
      if (TIMBER.has(job)) continue;
      if (job === "indoor_hearth") {
        const stoneName = text(project.stone);
        lines[labelOf(job)] = stoneName || "Stone hearth slab";
        continue;
      }
      const bits = [];
      if (project.sqft) bits.push(`${Math.round(Number(project.sqft))} sq ft`);
      if (job === "firepit" && hasPatio) bits.push("set on the patio");
      if (!blank(project.stone)) bits.push(text(project.stone));
      if (job === "house_veneer") {
        const area = project.veneerArea === "accent"
          ? "Accent wall or entry section"
          : project.veneerArea === "chimney"
            ? "Chimney or columns/posts"
            : "Bottom trim / wainscot band";
        bits.push(area);
        if (project.band === "custom") bits.push("Custom — discuss with your tradesperson");
      }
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

  if (timber) {
    const accents = [...jobs].filter((job) => TIMBER.has(job));
    if (accents.length > 0) {
      for (const accent of accents) lines[labelOf(accent)] = accentDetail(accent, source);
    } else {
      if (!blank(source.timberType)) lines["Timber"] = text(source.timberType);
      if (!blank(source.timberTone)) lines["Timber tone"] = text(source.timberTone);
    }
  }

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
  if (source.stepsOmitted === true) {
    lines["Steps"] = "Steps placement to confirm on site";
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

  const indoor = source.setting === "indoor" || [...jobs].some((job) => job === "indoor_fireplace" || job === "indoor_hearth");
  if (indoor) {
    lines["Location"] = "Indoor fireplace";
    const coverage = text(source.coverage);
    if (!blank(coverage)) lines["Coverage"] = COVERAGE_LABEL[coverage] ?? coverage;
    if ((coverage === "l" || coverage === "full") && !blank(source.ceiling)) {
      lines["Ceiling"] = CEILING_LABEL[text(source.ceiling)] ?? text(source.ceiling);
    }
    const style = text(source.indoorStyle);
    if (!blank(style)) lines["Stone style"] = STYLE_LABEL[style] ?? style;
    if (style === "fullbed") lines["Structure"] = "Full-bed stone needs structural support";
    const hearthKind = text(source.hearthKind);
    if (hearthKind === "flush" || hearthKind === "raised") lines["Hearth"] = HEARTH_KIND_LABEL[hearthKind];
    const firebox = text(source.firebox);
    if (!blank(firebox)) lines["Firebox"] = FIREBOX_LABEL[firebox] ?? firebox;
    if (source.existingFire === true || source.existingFire === false || text(source.existingFire) === "true" || text(source.existingFire) === "false") {
      lines["Existing fireplace"] = source.existingFire === true || text(source.existingFire) === "true" ? "Yes" : "No, new build-out";
    }
    if (jobs.has("timber_mantel") && !blank(source.mantelStyle)) {
      lines["Mantel style"] = MANTEL_STYLE_LABEL[text(source.mantelStyle)] ?? text(source.mantelStyle);
    }
  }

  const stoneLow = Number(source.estimate?.stoneLow);
  const stoneHigh = Number(source.estimate?.stoneHigh);
  const timberLow = Number(source.estimate?.timberLow);
  const timberHigh = Number(source.estimate?.timberHigh);
  if ((Number.isFinite(stoneLow) && stoneLow > 0) || (Number.isFinite(stoneHigh) && stoneHigh > 0)) {
    lines["Stone work"] = moneyRange(stoneLow || 0, stoneHigh || stoneLow || 0);
  }
  if ((Number.isFinite(timberLow) && timberLow > 0) || (Number.isFinite(timberHigh) && timberHigh > 0)) {
    lines["Timber work"] = moneyRange(timberLow || 0, timberHigh || timberLow || 0);
  }

  return lines;
}

function keep(value: unknown): boolean {
  return !blank(value);
}

/** Stored brief: the chosen craft, and only the fields for jobs the homeowner selected. */
export function briefForLead(
  source: Record<string, unknown>,
  selection: { jobs?: string[]; craft?: string; setting?: string },
): Record<string, unknown> {
  const jobs = new Set((selection.jobs ?? []).map((job) => String(job)));
  const craft = text(selection.craft) || text(source.craft);
  const projects = Array.isArray(source.projects)
    ? source.projects.filter((project) => {
      const job = project && typeof project === "object" ? String((project as PrefProject).job ?? "") : "";
      return job.length > 0 && jobs.has(job) && !TIMBER.has(job);
    })
    : [];
  const accents = [...jobs].filter((job) => TIMBER.has(job));
  const brief: Record<string, unknown> = {};

  if (keep(source.designMode)) brief.designMode = source.designMode;
  const projectType = text(source.projectType);
  if (projectType && jobs.has(projectType)) brief.projectType = projectType;
  if (craft) brief.craft = craft;
  const sqft = Number(source.projectSqft);
  if (Number.isFinite(sqft) && sqft > 0) brief.projectSqft = Math.round(sqft);
  if (projects.length > 0) brief.projects = projects;
  if (accents.length > 0) {
    brief.timberAccents = accents;
    if (keep(source.timberType)) brief.timberType = text(source.timberType);
    if (keep(source.timberTone)) brief.timberTone = text(source.timberTone);
  }
  if (jobs.has("privacy_screen") && Number(source.privacyScreenLf) > 0) {
    brief.privacyScreenLf = Math.round(Number(source.privacyScreenLf));
  }
  if (jobs.has("timber_steps") && Number(source.timberStepCount) > 0) {
    brief.timberStepCount = Math.round(Number(source.timberStepCount));
  }
  if (source.timberSizes && typeof source.timberSizes === "object") {
    const kept: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(source.timberSizes as Record<string, unknown>)) {
      if (jobs.has(key) && value && typeof value === "object") kept[key] = value;
    }
    if (Object.keys(kept).length > 0) brief.timberSizes = kept;
  }
  if (typeof source.needsCustomReview === "boolean") brief.needsCustomReview = source.needsCustomReview;
  if (typeof source.clientRequestedChanges === "boolean") brief.clientRequestedChanges = source.clientRequestedChanges;
  if (source.stepsOmitted === true) brief.stepsOmitted = true;
  if (jobs.has("outdoor_kitchen")) {
    if (keep(source.kitchenLayout)) brief.kitchenLayout = text(source.kitchenLayout);
    if (keep(source.countertopType)) brief.countertopType = text(source.countertopType);
  }
  if (jobs.has("fireplace")) {
    if (keep(source.mantelType)) brief.mantelType = text(source.mantelType);
    if (keep(source.hearthType) && !text(source.hearthType).toLowerCase().startsWith("none")) {
      brief.hearthType = text(source.hearthType);
    }
  }
  if (keep(source.palette)) brief.palette = source.palette;
  if (keep(source.comfortBudget)) brief.comfortBudget = source.comfortBudget;
  if (source.verification) brief.verification = source.verification;
  if (source.estimate && typeof source.estimate === "object") brief.estimate = source.estimate;
  const indoor = selection.setting === "indoor"
    || [...jobs].some((job) => job === "indoor_fireplace" || job === "indoor_hearth" || job === "timber_mantel");
  if (indoor) {
    brief.setting = "indoor";
    brief.place = "Indoor fireplace";
    for (const key of ["coverage", "ceiling", "indoorStyle", "hearthKind", "firebox", "existingFire", "mantelStyle"] as const) {
      if (source[key] != null && source[key] !== "") brief[key] = source[key];
    }
  }
  return brief;
}

export function labelForBudget(value: string): string {
  return BUDGET_LABEL[value] ?? value;
}
