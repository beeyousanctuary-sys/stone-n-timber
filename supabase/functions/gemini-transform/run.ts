import {
  buildConceptPrompt,
  buildScopeCritiquePrompt,
  expectedStepCount,
  firePitShape,
  keepsInnerFireboxFrame,
  kindOf,
  notesAskPathTowardFenceOrGate,
  notesSpecifyPathLayout,
  orderedStepFlight,
  orderedIndoorHearth,
  pathDestinations,
  type ConceptPromptInput,
} from "./prompt.ts";
import { notesSpecifyStepPlacement, requestIncludesSteps } from "./stepPlacement.ts";
import { resolveStoneColour } from "./stoneColour.ts";

const IMAGE_MODEL = "gemini-3.1-flash-image";
const CRITIC_MODEL = "gemini-3.6-flash";
const CHECK_RETRIES = 2;
/** Leave enough room for the client 120s cap and the edge-function wall clock. */
export const TRANSFORM_DEADLINE_MS = 110_000;
const IMAGE_FETCH_MS = 45_000;
const CRITIC_FETCH_MS = 20_000;
/** One extra checker try after the JSON and non-JSON attempts, only when this much time remains. */
export const CRITIC_EXTRA_RETRY_MIN_MS = 8_000;
const CRITIC_EXTRA_BACKOFF_MS = 2_000;

async function timedFetch(
  fetchImpl: typeof fetch,
  url: string,
  init: RequestInit,
  timeoutMs: number,
): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetchImpl(url, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

function isAbortError(err: unknown): boolean {
  const name = err && typeof err === "object" && "name" in err ? String((err as { name: unknown }).name) : "";
  return name === "AbortError" || name === "TimeoutError";
}

export interface TransformVerification {
  passed: boolean;
  critique: string;
  regenerated: boolean;
  retries: number;
  problems: string[];
  lineItems: { description: string; quantity: string; cost: number }[];
  materialsTotal: number;
  laborTotal: number;
  prepTotal: number;
  grandTotal: number;
  stepsOmitted?: boolean;
  /** False when the scope check could not run, so the picture was not verified. */
  checked?: boolean;
}

/** Error codes the browser maps to its own copy. */
export const DESIGN_BUSY_CODE = "design_busy";
export const DESIGN_BUSY_MESSAGE = "Our design studio is busy right now. Please try again in a minute.";
export const DESIGN_FAILED_CODE = "design_failed";
export const DESIGN_FAILED_MESSAGE = "The design took too long or could not be prepared. Please try again.";

export interface TransformResponse {
  status: number;
  body: {
    transformedImageBase64?: string;
    engineeredPrompt?: string;
    verification?: TransformVerification;
    stepsOmitted?: boolean;
    /** True when the check could not confirm the picture, or it still missed after redraws. The browser shows a gentle concept note. */
    roughConcept?: boolean;
    error?: string;
    code?: string;
  };
}

function asStringArray(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.map((item) => String(item)).filter((item) => item.length > 0);
}

function optionalNumber(value: unknown): number | undefined {
  const number = Number(value);
  return Number.isFinite(number) && number > 0 ? number : undefined;
}

export function promptInputFromBody(body: Record<string, unknown>): ConceptPromptInput {
  const projectType = String(body.projectType ?? body.primaryJob ?? "patio");
  const labels: Record<string, string> = {
    patio: "stone patio",
    pathway: "stone pathway",
    retaining_wall: "stone retaining wall",
    stone_steps: "stone steps",
    firepit: "stone fire pit",
    garden_beds: "stone garden beds",
    outdoor_kitchen: "outdoor stone kitchen",
    fireplace: "outdoor stone fireplace",
    indoor_fireplace: "fireplace reface",
    indoor_hearth: "stone hearth",
    house_veneer: "house stone veneer",
  };
  const veneerPhrase: Record<string, string> = {
    wainscot: "bottom trim wainscot band",
    accent: "accent wall or entry",
    chimney: "chimney or columns",
  };
  const jobs = asStringArray(body.selectedJobs);
  const accents = asStringArray(body.timberAccents);
  const accentIds = ["pergola", "gazebo", "privacy_screen", "timber_steps", "timber_bench", "timber_mantel", "timber_shelves", "timber_nooks"];
  const timberAccents = accents.length > 0 ? accents : jobs.filter((job) => accentIds.includes(job));
  const craftMode = body.craftMode === "harmony" || body.craftMode === "timber" || body.craftMode === "stone"
    ? body.craftMode
    : timberAccents.length > 0 ? "harmony" : "stone";

  const extra: string[] = [];
  const rawProjects = Array.isArray(body.projects) ? body.projects : [];
  const projects = rawProjects.map((item) => {
    const row = item as Record<string, unknown>;
    const job = String(row.job ?? row.label ?? "patio");
    const stoneLabel = String(row.stone ?? row.stoneLabel ?? "BC Basalt Flagstone");
    const area = veneerPhrase[String(row.veneerArea ?? "")];
    const baseLabel = labels[job] ?? String(row.label ?? job);
    return {
      label: job === "house_veneer" && area ? `${baseLabel}, ${area}` : baseLabel,
      job: labels[job] ? job : undefined,
      band: typeof row.band === "string" ? row.band : undefined,
      sqft: Number(row.sqft) || 0,
      stoneLabel,
      colour: String(row.colour ?? row.color ?? ""),
      lengthFt: optionalNumber(row.lengthFt),
      heightFt: optionalNumber(row.heightFt),
      linearFt: optionalNumber(row.linearFt),
      stepCount: optionalNumber(row.stepCount),
    };
  }).filter((item) => item.sqft > 0);

  if (projects.some((item) => item.label.includes("fireplace")) || projectType === "fireplace") {
    extra.push(`Mantel: ${body.mantelType ?? "none"}. Hearth: ${body.hearthType ?? "none"}.`);
  }
  if (projects.some((item) => item.label.includes("kitchen")) || projectType === "outdoor_kitchen") {
    extra.push(`Kitchen counter: ${body.countertopType ?? "stone"}.`);
  }

  const setting = body.setting === "indoor" ? "indoor" : "outdoor";
  return {
    designMode: "auto",
    setting,
    craftMode,
    projectLabel: labels[projectType] ?? String(body.projectLabel ?? projectType),
    projectSqft: Number(body.projectSqft) || projects.reduce((sum, item) => sum + item.sqft, 0) || 250,
    stoneLabel: String(body.stoneType ?? body.pavingType ?? projects[0]?.stoneLabel ?? "BC Basalt Flagstone"),
    projects,
    timberAccents: craftMode === "stone" ? [] : timberAccents,
    timberType: String(body.timberType ?? "Live-Edge Western Red Cedar"),
    timberTone: String(body.timberTone ?? "Natural Cedar"),
    privacyScreenLf: Number(body.privacyScreenLf) || 16,
    timberStepCount: Number(body.timberStepCount) || 4,
    timberSizes: body.timberSizes && typeof body.timberSizes === "object" ? body.timberSizes as ConceptPromptInput["timberSizes"] : undefined,
    estimateLow: Number(body.estimateLow) || 0,
    estimateHigh: Number(body.estimateHigh) || 0,
    notes: String(body.notes ?? ""),
    palette: typeof body.palette === "string" ? body.palette : undefined,
    extraMaterials: extra.join(" "),
    kitchenLayout: typeof body.kitchenLayout === "string" ? body.kitchenLayout : undefined,
    coverage: body.coverage ? String(body.coverage) : undefined,
    ceiling: body.ceiling ? String(body.ceiling) : undefined,
    indoorStyle: body.indoorStyle ? String(body.indoorStyle) : undefined,
    hearthKind: body.hearthKind ? String(body.hearthKind) : undefined,
    mantelStyle: body.mantelStyle ? String(body.mantelStyle) : undefined,
    firebox: body.firebox ? String(body.firebox) : undefined,
    existingFire: body.existingFire === false ? false : body.existingFire === true ? true : undefined,
    mantelType: body.mantelType ? String(body.mantelType) : undefined,
    hearthType: body.hearthType ? String(body.hearthType) : undefined,
  };
}

function sniffMime(data: string, fallback = "image/jpeg"): string {
  if (data.startsWith("iVBOR")) return "image/png";
  if (data.startsWith("/9j/")) return "image/jpeg";
  if (data.startsWith("UklGR")) return "image/webp";
  return fallback;
}

interface GeneratedImage {
  data: string;
  mime: string;
}

function extractImage(data: unknown): GeneratedImage | null {
  const payload = data as { candidates?: { content?: { parts?: Record<string, unknown>[] } }[] };
  const parts = payload?.candidates?.[0]?.content?.parts;
  if (!parts) return null;
  for (const part of parts) {
    const inline = (part.inline_data ?? part.inlineData) as { data?: string; mime_type?: string; mimeType?: string } | undefined;
    if (inline?.data) {
      return { data: inline.data, mime: inline.mime_type ?? inline.mimeType ?? sniffMime(inline.data) };
    }
  }
  return null;
}

function textOf(data: unknown): string {
  const payload = data as { candidates?: { content?: { parts?: { text?: string }[] } }[] };
  const parts = payload?.candidates?.[0]?.content?.parts ?? [];
  return parts.map((part) => part.text ?? "").join("\n");
}

interface Critique {
  passed: boolean;
  critique: string;
  problems: string[];
  readable: boolean;
  stepsOmitted?: boolean;
  stepsOnPatio?: boolean;
}

function correctionFor(problems: string[], input?: ConceptPromptInput): string {
  const named = (problems.length > 0 ? problems : ["A scoped piece was missing or not distinguishable."])
    .map((problem) => `- ${problem}`)
    .join("\n");
  const lines = [
    "The previous edit failed a check. Redo it from this original photograph.",
    "Fix every problem named here:",
    named,
  ];
  const has = (pattern: RegExp) => problems.some((problem) => pattern.test(problem));
  const shedRoute = has(/shed|outbuilding/i) && !has(/dead-ends|dead ends|no gate|gateless/i);
  if (shedRoute) {
    lines.push("CORRECTIVE LAYOUT: A path between a shed or outbuilding door and the patio or the house entry is correct. Keep that route. Do not add a second path or a stray stone stub. Place the patio out in the yard or clearly connected, not hugging the porch steps.");
  } else if (has(/fence|boundary|gate/i)) {
    if (input && notesSpecifyPathLayout(input.notes)) {
      lines.push(`CORRECTIVE LAYOUT: The homeowner notes describe the path. Follow them exactly: ${input.notes.trim()}`);
    } else {
      const destinations = input ? pathDestinations(input, input.projects ?? []) : [];
      const end = destinations.length > 0
        ? `Connect the house entry and/or a shed or outbuilding door to ${destinations.join(" and ")}.`
        : "Draw a gentle curve from the house, deck, door, or concrete pad edge to a side gate, a shed or outbuilding door, a seating area, an existing tree or bed, or a small landing.";
      lines.push(`CORRECTIVE LAYOUT: The path dead-ended at a fence with no gate. Delete that straight run. ${end} Do not aim the path at the back fence. Do not leave a stray stone stub. Do not add a patio or a fire pit just to give the path somewhere to end.`);
    }
  }
  if (has(/stray|stub|fragment/i)) {
    lines.push("CORRECTIVE STONE: Remove every stray stone stub or fragment, including any small pad beside the porch steps. Place the patio out in the yard or clearly connected to the house, deck, or porch, not hugging the porch steps. The path meets that edge. Do not add a second scrap of stone.");
  }
  if (has(/colour|color/i) && !has(/^Surround:/)) {
    lines.push("CORRECTIVE COLOUR: The stone colour is wrong. Repaint every listed piece to its COLOUR LOCK. For the warm buff palette use warm golden buff and tan with mica sparkle and no charcoal. For the mixed coastal palette show buff or tan flagstone, rounded river-rock and charcoal pieces mixed together in the same surface. For heritage grey use soft light grey-beige andesite.");
  }
  if (has(/\btiles?\b|\bgrid\b|\bpavers?\b/i)) {
    lines.push("CORRECTIVE SHAPE: Relay the flagstone as irregular, random puzzle-shaped natural pieces fitted together with varied joints. No square or rectangular tiles, pavers, or grid.");
  }
  if (has(/^size/i)) {
    lines.push("CORRECTIVE SIZE: Resize each piece to the size stated above, judged against the doors, windows, fence boards, and chairs in this photo.");
  }
  if (input?.setting !== "indoor" && has(/metal|steel|wire|bowl|fire ring/i)) {
    lines.push(`CORRECTIVE FIRE PIT: Replace it with a stone-built ${firePitShape(input?.notes)} fire pit: natural stone walls about 16 inches tall with a flat stone cap. No metal, steel, or wire bowl.`);
  }
  if (has(/not requested/i)) {
    lines.push("CORRECTIVE SCOPE: Remove everything that was not requested. Build only the listed pieces.");
  }
  const flight = input ? orderedStepFlight(input) : null;
  const flightWords = flight ?? "a flight with visible treads and vertical risers, not a flat pad";
  const stackedOnPatio = has(/steps?OnPatio/i) || problems.some((problem) => /steps?/i.test(problem) && /patio/i.test(problem) && !/not requested/i.test(problem));
  if (stackedOnPatio) {
    lines.push(`CORRECTIVE STEPS: The steps were stacked on top of the patio. Remove them from the patio surface and place them at a door, deck, porch, stoop, or slope, meeting the edge of the paving. Draw ${flightWords}.`);
  } else if (has(/step/i)) {
    lines.push(`CORRECTIVE STEPS: Draw ${flightWords} at the most logical door, deck, porch, stoop, or slope. Never on top of the patio.`);
  }
  if (input?.setting === "indoor" && input.existingFire !== false && has(/^Firebox:/)) {
    lines.push("CORRECTIVE FIREBOX: Put back the firebox and insert from the original photograph, including its opening, interior, surround, doors, grate, screen, fender and any stove already there. Do not add, remove or swap a wood stove, insert, gas unit, doors or fender, and do not change an open fireplace into a stove or the reverse. Keep the new stone face on the wall around that firebox.");
  }
  if (input && keepsInnerFireboxFrame(input) && has(/^Surround:/)) {
    lines.push("CORRECTIVE SURROUND: Restore the inner frame immediately around the firebox opening to its original material and colour from the photograph. Do not cover, recolour, or replace that inner frame with the new stone. Keep the new stone on the outer fireplace face. Darkening the old mantel shelf is acceptable.");
  }
  if (input?.setting === "indoor" && has(/^Hearth:/)) {
    const hearth = orderedIndoorHearth(input);
    if (hearth) lines.push(`CORRECTIVE HEARTH: Remove the original hearth on the floor in front of the firebox and lay the new flush ${hearth.stoneLabel} slab, level with the floor, in ${resolveStoneColour(hearth.stoneLabel, hearth.colour).prompt}. The new slab must be clearly visible.`);
  }
  if (input?.setting === "indoor" && has(/^Stone too tall:/)) {
    lines.push("CORRECTIVE HEIGHT: The stone went too high, or the upper wall decoration was lost. Cut the stone back so it stops at mantel height, about 4.5 feet above the floor, with a clean straight horizontal top edge. Put back the wall above that line exactly as in the original photograph, including any plaster arch, moulding or ornament. Do not leave that upper wall as plain paint if the original photograph shows plaster decoration there.");
  }
  if (input?.setting === "indoor" && has(/^Stone too wide:/)) {
    lines.push("CORRECTIVE WIDTH: The stone spread sideways onto the adjacent walls. Keep the stone strictly on the existing fireplace surround and chimney breast. Remove stone from the painted walls beside the fireplace, and put those side walls back exactly as in the original photograph. The left and right edges of the stone must match the left and right edges of the existing fireplace surround.");
  }
  if (input?.setting === "indoor" && has(/^Shelves wrong:/)) {
    lines.push("CORRECTIVE SHELVES: Remove every extra shelf. Draw exactly two short horizontal floating timber shelves, never three, stacked one directly above the other and centred over the middle of the fireplace on the open painted wall above the stone. Keep both shelves below the curve of the plaster arch and clear of the plaster ornament, centre finial and moulding, stacked in the open painted gap above the finial tip, and fully inside the photograph. Do not split either shelf into two boards.");
  }
  if (input?.setting === "indoor" && has(/^Shelves cropped:/)) {
    lines.push("CORRECTIVE SHELVES: Draw exactly two short horizontal floating timber shelves, never three, stacked one directly above the other and centred over the middle of the fireplace on the open painted wall above the stone. Keep both shelves fully inside the photograph, with a wide margin of wall between each shelf and the left and right edges. Keep both shelves below the curve of the plaster arch and clear of the plaster ornament, centre finial and moulding. Do not split either shelf into two boards. Do not cut either shelf off at the edge.");
  }
  if (input?.setting === "indoor" && has(/shelf|nook|mantel|timber/i)) {
    const shelves = input.timberAccents.includes("timber_shelves");
    const nooks = input.timberAccents.includes("timber_nooks");
    const mantel = input.craftMode === "harmony" && input.timberAccents.includes("timber_mantel");
    if (shelves || nooks || mantel) {
      const draw = [
        mantel ? "one timber mantel on the fireplace" : "",
        shelves ? "a pair of floating timber shelves (exactly two short horizontal shelves, never three, stacked one above the other, centred on the open wall above the stone and over the fireplace, fully inside the frame, and clear of any plaster arch or ornament)" : "",
        nooks ? "exactly two clearly visible rectangular built-in wood nooks in the stone, one on the left and one on the right of the firebox, set beside the upper half of the firebox opening, not tiny slots near the floor" : "",
      ].filter(Boolean);
      const leave = [
        mantel ? "" : "Do not add a mantel.",
        shelves ? "" : "Do not add shelves.",
        nooks ? "" : "Do not add nooks.",
      ].filter(Boolean).join(" ");
      lines.push(`CORRECTIVE TIMBER: Draw ${draw.join(" and ")}. ${leave}`.trim());
    }
  }
  if (has(/veneer|façade|facade|whole house/i)) {
    lines.push("CORRECTIVE VENEER: Remove stone from the rest of the house. Keep thin veneer only on the named section. Leave the windows, doors, roof, and the other siding as in the original photo.");
  }
  lines.push("Keep each piece at its stated size. Leave the house, fence, trees, chairs, and camera as photographed.");
  return lines.join("\n");
}

function listOf(value: unknown, prefix: string): string[] {
  return Array.isArray(value) ? value.map((item) => String(item).trim()).filter(Boolean).map((item) => `${prefix}${item}`) : [];
}

function orderHas(input: ConceptPromptInput, kind: "steps" | "wall" | "beds" | "patio" | "kitchen"): boolean {
  return (input.projects ?? []).some((piece) => kindOf(piece) === kind);
}

function supportPadOrdered(input: ConceptPromptInput): boolean {
  return !orderHas(input, "patio") && (
    input.timberAccents.includes("gazebo")
    || input.timberAccents.includes("pergola")
    || orderHas(input, "kitchen")
  );
}

/** A literal checker calls ordered steps, a footing pad, or wall planting "not requested". Those are not failures. */
function isExcusedExtra(problem: string, critique: string, input: ConceptPromptInput): boolean {
  if (/^Missing:/i.test(problem) || /\bmissing\b/i.test(problem)) return false;
  if (/stray stone stub|fence or boundary|hug|porch step|on top of the patio|no vertical risers|no risers|flat pad|wrong count|tiles in a grid|metal bowl|does not match the selected stone|^Size:/i.test(problem)) return false;
  if (/step/i.test(problem) && /not requested/i.test(problem) && !/missing|riser|flat pad|wrong count|on the patio/i.test(problem)) {
    const timberWords = /timber|cedar|wood/i.test(problem);
    if (timberWords) return input.timberAccents.includes("timber_steps");
    if (orderHas(input, "steps")) return true;
  }
  const wall = orderHas(input, "wall");
  const beds = orderHas(input, "beds");
  if ((wall || beds) && /plant|shrub|groundcover|greenery/i.test(problem)) {
    const newBed = !beds && /\b(garden|planting|flower) beds?\b/i.test(problem) && !/wall|atop|on top/i.test(problem);
    if (!newBed && (/wall|atop|on top|retaining|bed/i.test(problem) || /^Not requested:\s*(planting|plants|shrubs|groundcover)\b/i.test(problem))) return true;
  }
  if (supportPadOrdered(input) && /patio|paved|paving|paver|pad|footing/i.test(problem) && !/hug|porch|stray|stub|separate patio|large patio|entertaining/i.test(problem)) {
    const located = /gazebo|pergola|kitchen|under|beneath|footing|base/i.test(problem)
      || /gazebo|pergola|kitchen|under the|pad under|footing|small paver|small pad|base pad/i.test(critique);
    if (located && !(/hug|porch steps|separate patio|large patio/i.test(critique) && !/under the|pad under|footing/i.test(critique))) return true;
  }
  return false;
}

function scrubFalsePositiveCritique(text: string, input: ConceptPromptInput): string {
  const sentences = text.split(/(?<=[.?!])\s+/);
  const kept = sentences.map((sentence) => sentence
    .split(/\s*,\s*|\s+\band\b\s+/i)
    .filter((clause) => clause.trim() && !isExcusedExtra(clause.trim(), text, input))
    .join(", ")).filter((sentence) => sentence.trim());
  return kept.join(" ").replace(/\s{2,}/g, " ").trim();
}

/** An existing indoor fireplace keeps its photographed insert. A new build, and every outdoor job, does not use this check. */
function keepsExistingFirebox(input?: ConceptPromptInput): boolean {
  if (!input) return true;
  if (input.setting !== "indoor") return false;
  return input.existingFire !== false;
}

export function readCritique(text: string, allowOmitSteps = false, notes = "", input?: ConceptPromptInput): Critique {
  const unreadable: Critique = { passed: false, critique: "The design check could not be read.", problems: ["The design check could not be read."], readable: false };
  const jsonMatch = text.match(/\{[\s\S]*\}/);
  if (!jsonMatch) return unreadable;
  try {
    const parsed = JSON.parse(jsonMatch[0]) as Record<string, unknown>;
    const critiqueText = typeof parsed.critique === "string" ? parsed.critique.trim() : "";
    const named = [
      ...listOf(parsed.missing, "Missing: "),
      ...listOf(parsed.missingFeatures, "Missing: "),
      ...listOf(parsed.missingAccents, "Missing: "),
      ...listOf(parsed.extraFeatures, "Not requested: "),
      ...listOf(parsed.problems, ""),
    ];
    const shedConnection = /\b(shed|outbuilding) door\b|\b(from|to|reaches|connects|at) the (shed|outbuilding)\b/i.test(critiqueText);
    const endsAtGate = /\b(side gate|at the gate|at a gate|to the gate|reaches the gate)\b/i.test(critiqueText);
    const critiqueFence = /path (ends|dead-?ends|terminates|runs|goes) (straight )?(at|to|into) (a |the )?(back )?(fence|boundary|property line)/i.test(critiqueText);
    const notesWantShed = notesSpecifyPathLayout(notes) && /\b(shed|outbuilding)\b/i.test(notes);
    const missedShed = /\b(misses|missed|ignores|instead of|not at|does not reach|doesn't reach)\b[^.]{0,40}\b(shed|outbuilding)\b/i.test(critiqueText);
    const flaggedFence = parsed.pathEndsAtFence === true || critiqueFence;
    const pathExcused = flaggedFence && (notesAskPathTowardFenceOrGate(notes) || shedConnection || endsAtGate || (notesWantShed && !missedShed && !critiqueFence));
    const colourMatches = parsed.colourMatches !== false;
    if (flaggedFence && !pathExcused) named.push("The path ends at a fence or boundary with no gate.");
    const padUnderStructure = input !== undefined && supportPadOrdered(input) && /pad|footing|under the (gazebo|pergola|kitchen)|base under/i.test(critiqueText) && !/porch|hug|stub beside/i.test(critiqueText);
    if (parsed.strayStone === true && !padUnderStructure) named.push("A stray stone stub or fragment is not part of the requested pieces.");
    if (!colourMatches) named.push("The stone colour does not match the selected stone.");
    if (parsed.flagstoneIsTile === true) named.push("The flagstone looks like square or rectangular tiles in a grid.");
    if (parsed.sizeMatches === false) {
      const note = typeof parsed.sizeNote === "string" && parsed.sizeNote.trim() ? parsed.sizeNote.trim() : "a piece is not at its stated size";
      named.push(`Size: ${note}`);
    }
    if (parsed.firePitIsMetal === true) named.push("The fire pit is a metal bowl, not stone-built.");
    if (input?.setting === "indoor") {
      if (parsed.hearthUnchanged === true && orderedIndoorHearth(input) && input.hearthKind !== "none") {
        named.push("Hearth: the ordered hearth slab is missing; the original hearth is still on the floor.");
      }
      const coverage = input.coverage || "half";
      if (parsed.stoneTooTall === true && !["surround", "s", "full", "l", "custom"].includes(coverage)) {
        named.push("Stone too tall: the half-wall stone runs well above mantel height.");
      }
      if (parsed.shelvesCropped === true && input.timberAccents.includes("timber_shelves")) {
        named.push("Shelves cropped: a floating shelf is cut off by the edge of the photo.");
      }
      if (parsed.shelvesWrong === true && input.timberAccents.includes("timber_shelves")) {
        named.push("Shelves wrong: the shelves are not exactly two short stacked shelves centred above the stone and clear of the plaster.");
      }
      if (parsed.stoneTooWide === true && !["surround", "s", "full", "l", "custom"].includes(coverage)) {
        named.push("Stone too wide: the half-wall stone spreads sideways onto the adjacent walls.");
      }
    }
    if (parsed.fireboxChanged === true && keepsExistingFirebox(input)) {
      named.push("Firebox: the insert, stove, doors or fender was replaced or added.");
    }
    if (parsed.surroundChanged === true && keepsExistingFirebox(input) && (!input || keepsInnerFireboxFrame(input))) {
      named.push("Surround: the inner frame around the firebox opening was covered, recoloured, or replaced by the new stone.");
    }
    const stepsOnPatio = parsed.stepsOnPatio === true
      || /steps? (sit|sits|are|were|stacked|placed|put) (right )?(on top of|on|in the middle of) (the )?(patio|paving)/i.test(critiqueText);
    let stepsOmitted = parsed.stepsOmitted === true;
    if (stepsOnPatio) {
      named.push("Steps sit on top of the patio.");
      stepsOmitted = false;
    }
    const stepMissing = (item: string) => /step/i.test(item) && !/^not requested/i.test(item);
    if (allowOmitSteps && !stepsOnPatio && stepsOmitted) {
      for (let i = named.length - 1; i >= 0; i -= 1) {
        if (stepMissing(named[i])) named.splice(i, 1);
      }
    }
    if (!allowOmitSteps && stepsOmitted) {
      if (!named.some(stepMissing)) named.push("Missing: stone steps");
      stepsOmitted = false;
    }
    if (input) {
      const expected = expectedStepCount(input);
      const seen = typeof parsed.treadCount === "number" && Number.isFinite(parsed.treadCount)
        ? Math.round(parsed.treadCount)
        : null;
      const leftOut = allowOmitSteps && !stepsOnPatio && parsed.stepsOmitted === true;
      if (expected != null && seen != null && seen !== expected && !(leftOut && seen === 0)) {
        named.push(`Wrong count: ${seen} treads were drawn and ${expected} were ordered.`);
      }
    }
    const shedInsteadOfHouse = /\b(shed|outbuilding|side gate|the gate)\b/i.test(critiqueText)
      && /\b(instead of|rather than|not at) the (house|deck|door|porch)\b/i.test(critiqueText)
      && !critiqueFence;
    let kept = named;
    let scrubbed = critiqueText;
    if (input) {
      const order = input;
      kept = named.filter((item) => !isExcusedExtra(item, critiqueText, order));
      scrubbed = scrubFalsePositiveCritique(critiqueText, order);
    }
    const proseFailure = /\b(missing|too (big|small)|extra|stray|stub|fragment|tile|metal|hug)\b/i.test(scrubbed);
    const excusedSome = kept.length < named.length || scrubbed.trim() !== critiqueText.trim();
    const passed = (parsed.passed === true && kept.length === 0 && (named.length === kept.length || !proseFailure))
      || (kept.length === 0 && !proseFailure && (pathExcused || shedInsteadOfHouse || excusedSome));
    const critique = critiqueText
      || (passed ? "Scoped to the requested area." : "The edit missed the layout, size, shape, or stone colour.");
    const problemText = scrubbed || critique;
    return {
      passed,
      critique,
      problems: kept.length > 0 ? kept : (passed ? [] : [problemText]),
      stepsOmitted,
      stepsOnPatio,
      readable: true,
    };
  } catch {
    return unreadable;
  }
}

export async function generateStill(
  apiKey: string,
  prompt: string,
  fetchImpl: typeof fetch = fetch,
): Promise<GeneratedImage | null> {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${IMAGE_MODEL}:generateContent?key=${apiKey}`;
  const response = await timedFetch(fetchImpl, url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      contents: [{ parts: [{ text: prompt }] }],
      generationConfig: { temperature: 0.4, responseModalities: ["TEXT", "IMAGE"] },
    }),
  }, IMAGE_FETCH_MS);
  if (!response.ok) return null;
  return extractImage(await response.json());
}

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/** Why one image call came back without a picture. */
type GenerateFailure = "refused" | "timeout" | "empty";

/** Gemini refusals worth a short wait: rate or quota limits and temporary overloads. */
export function isRefusalStatus(status: number): boolean {
  return status === 429 || status === 503 || status === 500 || status === 502 || status === 504;
}

/** A few seconds' wait before retrying a refused call, never eating into the time the retry needs. */
export const REFUSAL_BACKOFF_MS = 4_000;

export async function runTransform(
  body: Record<string, unknown>,
  apiKey: string,
  fetchImpl: typeof fetch = fetch,
  wait: (ms: number) => Promise<void> = sleep,
): Promise<TransformResponse> {
  const originalImageBase64 = String(body.originalImageBase64 ?? "");
  if (!originalImageBase64) {
    return { status: 400, body: { error: "A photo of the space is required." } };
  }
  if (!apiKey) {
    return { status: 500, body: { error: "The design service is not configured yet." } };
  }

  const base64Data = originalImageBase64.replace(/^data:image\/[a-zA-Z0-9+.-]+;base64,/, "");
  const sourceMime = sniffMime(base64Data);
  const promptInput = promptInputFromBody(body);
  // The server always builds the prompt from the selected pieces. A browser-built prompt is ignored.
  const engineeredPrompt = buildConceptPrompt(promptInput);
  const allowOmitSteps = requestIncludesSteps(promptInput.projects, promptInput.timberAccents) && !notesSpecifyStepPlacement(promptInput.notes);
  const generateUrl = `https://generativelanguage.googleapis.com/v1beta/models/${IMAGE_MODEL}:generateContent?key=${apiKey}`;
  const analysisUrl = `https://generativelanguage.googleapis.com/v1beta/models/${CRITIC_MODEL}:generateContent?key=${apiKey}`;

  const buildGenBody = (promptText: string, temperature: number) => ({
    contents: [{
      parts: [
        { text: promptText },
        { inline_data: { mime_type: sourceMime, data: base64Data } },
      ],
    }],
    generationConfig: {
      temperature,
      responseModalities: ["TEXT", "IMAGE"],
    },
  });

  const started = Date.now();
  const remaining = () => TRANSFORM_DEADLINE_MS - (Date.now() - started);
  let lastFailure = "empty" as GenerateFailure;

  const generate = async (promptText: string, temperature: number): Promise<GeneratedImage | null> => {
    if (remaining() < 8_000) {
      lastFailure = "timeout";
      return null;
    }
    try {
      const response = await timedFetch(fetchImpl, generateUrl, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(buildGenBody(promptText, temperature)),
      }, Math.min(IMAGE_FETCH_MS, Math.max(8_000, remaining() - 5_000)));
      if (!response.ok) {
        lastFailure = isRefusalStatus(response.status) ? "refused" : "empty";
        console.log(JSON.stringify({ event: "gemini-image-http", status: response.status, failure: lastFailure }));
        return null;
      }
      const image = extractImage(await response.json());
      if (!image) lastFailure = "empty";
      return image;
    } catch (err) {
      lastFailure = isAbortError(err) ? "timeout" : "refused";
      console.log(JSON.stringify({ event: "gemini-image-error", timedOut: isAbortError(err) }));
      return null;
    }
  };

  /** One short backoff after a refusal, only when the retry still fits in the deadline. */
  const backoffIfRefused = async () => {
    if (lastFailure !== "refused") return;
    const pause = Math.min(REFUSAL_BACKOFF_MS, remaining() - 20_000);
    if (pause > 0) await wait(pause);
  };

  let generated = await generate(engineeredPrompt, 0.4);
  if (!generated) {
    await backoffIfRefused();
    const retryHint = promptInput.setting === "indoor"
      ? "You must return the edited photograph. Reface only the fireplace and leave the room unchanged."
      : "You must return the edited photograph. Keep each piece at its stated size and the flagstone in irregular natural pieces.";
    generated = await generate(`${engineeredPrompt}\n\n${retryHint}`, 0.3);
  }
  if (!generated) {
    if (lastFailure === "refused") {
      console.log(JSON.stringify({ event: "design-busy" }));
      return { status: 503, body: { error: DESIGN_BUSY_MESSAGE, code: DESIGN_BUSY_CODE } };
    }
    return { status: 502, body: { error: DESIGN_FAILED_MESSAGE, code: DESIGN_FAILED_CODE } };
  }

  const verification: TransformVerification = {
    passed: true,
    critique: "",
    regenerated: false,
    retries: 0,
    problems: [],
    lineItems: [],
    materialsTotal: 0,
    laborTotal: 0,
    prepTotal: 0,
    grandTotal: 0,
    checked: true,
  };

  const notChecked: Critique = { passed: false, critique: "The design check could not run.", problems: [], readable: false, stepsOmitted: false, stepsOnPatio: false };

  const critiqueImage = async (image: GeneratedImage): Promise<Critique> => {
    const requestBody = (jsonMode: boolean) => ({
      contents: [{
        parts: [
          { text: buildScopeCritiquePrompt(promptInput) },
          { text: "Image 1, the original photograph:" },
          { inline_data: { mime_type: sourceMime, data: base64Data } },
          { text: "Image 2, the edited design:" },
          { inline_data: { mime_type: image.mime, data: image.data } },
        ],
      }],
      generationConfig: {
        temperature: 0.1,
        // The checker thinks before it answers; 1024 was cut off mid-JSON (finishReason MAX_TOKENS) and flagged good renders as unchecked.
        maxOutputTokens: 4096,
        ...(jsonMode ? { responseMimeType: "application/json" } : {}),
      },
    });
    const criticCall = async (jsonMode: boolean): Promise<Response | null> => {
      if (remaining() < 5_000) return null;
      try {
        const response = await timedFetch(fetchImpl, analysisUrl, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(requestBody(jsonMode)),
        }, Math.min(CRITIC_FETCH_MS, Math.max(5_000, remaining() - 3_000)));
        if (!response.ok) console.log(JSON.stringify({ event: "gemini-critic-http", status: response.status }));
        return response;
      } catch (err) {
        console.log(JSON.stringify({ event: "gemini-critic-error", timedOut: isAbortError(err) }));
        return null;
      }
    };
    const readCritic = async (response: Response | null): Promise<Critique | null> => {
      if (!response?.ok) return null;
      const verdict = readCritique(textOf(await response.json()), allowOmitSteps, promptInput.notes, promptInput);
      return verdict.readable ? verdict : null;
    };
    // First try, then one retry (after a short pause when the first was refused).
    let response = await criticCall(true);
    const first = await readCritic(response);
    if (first) return first;
    if (response && isRefusalStatus(response.status)) {
      const pause = Math.min(2_000, remaining() - 10_000);
      if (pause > 0) await wait(pause);
    }
    response = await criticCall(false);
    const second = await readCritic(response);
    if (second) return second;
    // Transient 503s and timeouts can burn both first attempts. Retry once more when the deadline still has room.
    if (remaining() > CRITIC_EXTRA_RETRY_MIN_MS) {
      const pause = Math.min(CRITIC_EXTRA_BACKOFF_MS, remaining() - CRITIC_EXTRA_RETRY_MIN_MS);
      if (pause > 0) await wait(pause);
      response = await criticCall(true);
      const third = await readCritic(response);
      if (third) return third;
    }
    console.log(JSON.stringify({ event: "design-check-unavailable" }));
    return notChecked;
  };

  let verdict = await critiqueImage(generated);
  for (let attempt = 0; attempt < CHECK_RETRIES && !verdict.passed && verdict.readable; attempt += 1) {
    if (remaining() < 30_000) break;
    let corrected = await generate(`${engineeredPrompt}\n\n${correctionFor(verdict.problems, promptInput)}`, 0.2);
    if (!corrected && remaining() >= 30_000) {
      corrected = await generate(`${engineeredPrompt}\n\n${correctionFor(verdict.problems, promptInput)}`, 0.2);
    }
    verification.retries = attempt + 1;
    if (!corrected) break;
    const previous = generated;
    const previousVerdict = verdict;
    generated = corrected;
    verification.regenerated = true;
    verdict = await critiqueImage(generated);
    // An unchecked redraw can be worse than the image it replaced. Keep the earlier image when the redraw cannot be checked.
    if (!verdict.readable) {
      generated = previous;
      verdict = previousVerdict;
      verification.regenerated = false;
    }
  }
  verification.checked = verdict.readable;
  verification.passed = verdict.readable && verdict.passed;
  verification.problems = verdict.problems;
  verification.critique = !verdict.readable
    ? "Scope check unavailable"
    : verdict.passed
      ? (verdict.critique || "Scoped to the requested area.")
      : verdict.problems.join(" ");
  verification.stepsOmitted = allowOmitSteps && verdict.stepsOmitted === true;

  const stepsOmitted = verification.stepsOmitted === true;

  return {
    status: 200,
    body: {
      transformedImageBase64: `data:${generated.mime};base64,${generated.data}`,
      engineeredPrompt,
      verification,
      stepsOmitted,
      roughConcept: !verification.passed,
    },
  };
}
