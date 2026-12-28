// Server-built design prompt. The edge function owns this text; the browser
// only sends the selected pieces, sizes, and palette.

import { paletteIsWarm, paletteLook, resolveStoneColour, stoneColourForPalette } from "./stoneColour.ts";
import { notesSpecifyStepPlacement } from "./stepPlacement.ts";

export type PromptCraftMode = "stone" | "harmony" | "timber";
export type PromptDesignMode = "auto" | "custom";

export interface PromptPiece {
  label: string;
  sqft: number;
  stoneLabel: string;
  colour: string;
  /** Form job id (patio, pathway, house_veneer…). Preferred over the label for matching. */
  job?: string;
  /** Size band picked on the form: s, m, l, or custom. */
  band?: string;
  stepCount?: number;
  lengthFt?: number;
  heightFt?: number;
  linearFt?: number;
}

export interface ConceptPromptInput {
  designMode?: PromptDesignMode;
  setting?: "outdoor" | "indoor";
  craftMode: PromptCraftMode;
  projectLabel?: string;
  projectSqft?: number;
  stoneLabel?: string;
  projects?: PromptPiece[];
  timberAccents: string[];
  timberType: string;
  timberTone: string;
  privacyScreenLf: number;
  timberStepCount: number;
  timberSizes?: Partial<Record<string, { widthFt?: number; lengthFt?: number; heightFt?: number; count?: number }>>;
  estimateLow: number;
  estimateHigh: number;
  notes: string;
  palette?: string;
  extraMaterials?: string;
  kitchenLayout?: string;
  coverage?: string;
  ceiling?: string;
  indoorStyle?: string;
  hearthKind?: string;
  mantelStyle?: string;
  firebox?: string;
  existingFire?: boolean;
  mantelType?: string;
  hearthType?: string;
}

const ACCENT_LABEL: Record<string, string> = {
  pergola: "pergola",
  gazebo: "gazebo",
  privacy_screen: "cedar privacy screen",
  timber_steps: "timber steps",
  timber_bench: "timber bench",
  timber_mantel: "timber mantel",
};

/** One shared shape rule for every outdoor flagstone surface. */
export const FLAGSTONE_SHAPE_RULE =
  "SHAPE: irregular, random puzzle-shaped natural flagstone pieces fitted together with varied joints; never square or rectangular tiles, pavers or a grid.";

/** The fire pit is always masonry. Round unless the homeowner asked for another shape. */
export type FirePitShape = "round" | "square";
export const DEFAULT_FIRE_PIT_SHAPE: FirePitShape = "round";

export function firePitShape(notes: string | undefined): FirePitShape {
  return /\b(square|rectangular)\b[^.]{0,30}\bfire ?pit\b|\bfire ?pit\b[^.]{0,30}\b(square|rectangular)\b/i.test(notes ?? "") ? "square" : DEFAULT_FIRE_PIT_SHAPE;
}

export function firePitRule(notes: string | undefined): string {
  const shape = firePitShape(notes);
  return `FIRE PIT: a stone-built ${shape} fire pit made by a mason: natural stone or flagstone walls about 16 inches tall and about 4 feet across the outside, with a flat stone cap on top. Never a metal, steel or wire bowl, a fire ring kit, a gas table, or a portable pit.`;
}

export const GENERIC_SCALE_RULE =
  "SCALE: Estimate real size from things already in this photo: a door is about 7 feet tall and 3 feet wide, a window about 3 to 4 feet wide, a fence board or panel about 6 feet tall, a patio chair about 2 feet wide. Size every new piece against those cues. Do not cover all the ground you can see.";

function dollars(n: number): string {
  const rounded = Math.round(n).toString();
  return `$${rounded.replace(/\B(?=(\d{3})+(?!\d))/g, ",")}`;
}

// ---------- Piece kinds: matched on the job id or a whole label, never a loose word ----------

export type PieceKind = "patio" | "path" | "wall" | "steps" | "firepit" | "beds" | "kitchen" | "fireplace" | "veneer" | "other";

const JOB_KIND: Record<string, PieceKind> = {
  patio: "patio",
  pathway: "path",
  retaining_wall: "wall",
  stone_steps: "steps",
  firepit: "firepit",
  garden_beds: "beds",
  outdoor_kitchen: "kitchen",
  fireplace: "fireplace",
  house_veneer: "veneer",
};

export function kindOf(piece: { label: string; job?: string }): PieceKind {
  if (piece.job && JOB_KIND[piece.job]) return JOB_KIND[piece.job];
  const label = piece.label.toLowerCase();
  if (/\bveneer\b/.test(label)) return "veneer";
  if (/\bfireplace\b/.test(label)) return "fireplace";
  if (/\bfire ?pit\b/.test(label)) return "firepit";
  if (/\bkitchen\b/.test(label)) return "kitchen";
  if (/\bretaining wall\b/.test(label) || /^(stone |low )?wall$/.test(label)) return "wall";
  if (/\bpath(way)?\b|\bwalkway\b/.test(label)) return "path";
  if (/\bsteps?\b|\bstairs?\b/.test(label)) return "steps";
  if (/\bgarden beds?\b|\bbeds?\b/.test(label)) return "beds";
  if (/\bpatio\b/.test(label)) return "patio";
  return "other";
}

function hasKind(pieces: { label: string; job?: string }[], kind: PieceKind): boolean {
  return pieces.some((piece) => kindOf(piece) === kind);
}

/** A gazebo, pergola, or kitchen with no patio still needs a footing. That pad is not a second patio. */
function structureNeedsOwnPad(input: ConceptPromptInput, pieces: { label: string; job?: string }[]): boolean {
  if (hasKind(pieces, "patio")) return false;
  return input.timberAccents.includes("gazebo") || input.timberAccents.includes("pergola") || hasKind(pieces, "kitchen");
}

function benchFaces(pieces: { label: string; job?: string }[]): string {
  return hasKind(pieces, "firepit") ? "the fire pit or the view" : "the view";
}

const FEATURE_NAME: Record<PieceKind, string> = {
  patio: "the stone patio",
  path: "the stone pathway",
  wall: "the low stone retaining wall",
  steps: "stone steps (a flight with visible treads and vertical risers)",
  firepit: "the stone fire pit",
  beds: "the stone garden beds",
  kitchen: "the outdoor kitchen island",
  fireplace: "the outdoor fireplace",
  veneer: "the stone veneer on the named section of the house",
  other: "the listed stone piece",
};

const UNREQUESTED_NAME: Record<Exclude<PieceKind, "other">, string> = {
  patio: "a stone patio or paved area",
  path: "a stone pathway",
  wall: "a retaining wall",
  steps: "stone steps",
  firepit: "a fire pit",
  beds: "stone garden beds",
  kitchen: "an outdoor kitchen",
  fireplace: "an outdoor fireplace",
  veneer: "stone veneer on the house",
};

const OUTDOOR_ACCENTS = ["pergola", "gazebo", "privacy_screen", "timber_steps", "timber_bench"];

// ---------- Sizes: the same dimensions the form and the estimate show ----------

type Band = "small" | "medium" | "large";

const PATIO_DIMENSIONS: Record<number, [number, number]> = { 120: [10, 12], 250: [15, 17], 450: [18, 25] };
const PATIO_USE: Record<Band, string> = {
  small: "a compact sitting area",
  medium: "a comfortable dining area",
  large: "a generous entertaining area",
};

function bandOf(piece: PromptPiece, small: number, medium: number): Band {
  if (piece.band === "s") return "small";
  if (piece.band === "m") return "medium";
  if (piece.band === "l") return "large";
  const sqft = piece.sqft || 0;
  return sqft <= small ? "small" : sqft <= medium ? "medium" : "large";
}

function patioDimensions(sqft: number): [number, number] {
  const known = PATIO_DIMENSIONS[Math.round(sqft)];
  if (known) return known;
  const width = Math.max(4, Math.round(Math.sqrt(Math.max(sqft, 16) * 0.75)));
  return [width, Math.max(width, Math.round(sqft / width))];
}

function wallDimensions(piece: PromptPiece): [number, number] {
  if (piece.lengthFt && piece.heightFt) return [Math.round(piece.lengthFt), Math.round(piece.heightFt)];
  const known: Record<number, [number, number]> = { 24: [12, 2], 60: [20, 3], 120: [30, 4] };
  const sqft = Math.round(piece.sqft || 60);
  return known[sqft] ?? [Math.max(4, Math.round(sqft / 3)), 3];
}

export function kitchenLengthFt(piece: PromptPiece): number {
  if (piece.lengthFt) return Math.round(piece.lengthFt);
  if (piece.band === "s") return 6;
  if (piece.band === "m") return 8;
  if (piece.band === "l") return 12;
  // Older leads stored 5.5 sq ft per foot of island (33/44/66), then the 3 ft four-side area (51/63/108).
  const sqft = piece.sqft || 44;
  const older: Record<number, number> = { 33: 6, 44: 8, 66: 12, 51: 6, 63: 8, 108: 12 };
  if (older[sqft]) return older[sqft];
  // Current islands store the 3.5 ft four-side area: straight 7 × (L + 2.5), L-shaped (12 ft or more) 7 × (L + 6).
  const straight = sqft / 7 - 2.5;
  const length = straight < 12 ? straight : sqft / 7 - 6;
  return Math.max(4, Math.round(length));
}

function kitchenIsL(piece: PromptPiece, layout: string | undefined): boolean {
  return kitchenLengthFt(piece) >= 12 || /l-shaped|l shaped|bar seating/i.test(layout ?? "");
}

function kitchenShape(piece: PromptPiece, layout: string | undefined): string {
  const length = kitchenLengthFt(piece);
  if (kitchenIsL(piece, layout)) {
    return "an L-shaped stone kitchen: a main run about 12 feet long (about six patio chairs wide) plus a return about 6 feet long, with a grill opening and bar seating along the outside of the L";
  }
  if (length <= 6) {
    return `a compact straight stone island about ${length} feet long, about three patio chairs wide, with one grill opening and a short counter. No return, no L-shape, no bar seating`;
  }
  if (length <= 8) {
    return `a straight stone island about ${length} feet long, about four patio chairs wide, with a grill opening and counter space on both sides of the grill. No L-shape`;
  }
  return `a long straight stone island about ${length} feet long, about ${Math.round(length / 2)} patio chairs wide, with a grill opening and long counters. No L-shape`;
}

function fireplaceDimensions(sqft: number): [number, number] {
  const height = Math.max(5, Math.round(Math.sqrt(Math.max(sqft, 20) * 1.6)));
  return [Math.max(3, Math.round(sqft / height)), height];
}

function firePadAcross(sqft: number): number {
  return Math.max(5, Math.round(Math.sqrt((Math.max(sqft, 20) * 4) / Math.PI)));
}

function stepCountOf(piece: PromptPiece): number {
  if (piece.stepCount && piece.stepCount > 0) return Math.round(piece.stepCount);
  return Math.max(2, Math.round((piece.sqft || 0) / 8));
}

/** "About N" was drawn as N-1. Name the tread count and the two counts beside it. */
function flightWords(count: number, stone: boolean): string {
  const name = stone ? "stone steps" : "steps";
  const low = Math.max(0, count - 1);
  return `exactly ${count} ${name} (${count} horizontal treads and ${count} vertical risers, not a flat pad). Count the treads: ${low} or ${count + 1} is wrong`;
}

/** The tread count the order asked for, stone steps first, then timber steps. */
export function expectedStepCount(input: Pick<ConceptPromptInput, "projects" | "timberAccents" | "timberStepCount" | "timberSizes">): number | null {
  const step = (input.projects ?? []).find((piece) => kindOf(piece) === "steps");
  if (step) return stepCountOf(step);
  if (input.timberAccents.includes("timber_steps")) {
    const sized = input.timberSizes?.timber_steps?.count;
    const count = sized && sized > 0 ? Math.round(sized) : Math.round(input.timberStepCount || 0);
    return count > 0 ? count : null;
  }
  return null;
}

/** Size words for the image prompt and the matching expectation for the checker. */
function sizeOf(piece: PromptPiece, input: ConceptPromptInput, pieces: PromptPiece[]): { prompt: string; check: string } {
  const sqft = Math.max(1, Math.round(piece.sqft || 0));
  switch (kindOf(piece)) {
    case "patio": {
      const band = bandOf(piece, 150, 320);
      const [w, l] = patioDimensions(sqft);
      return {
        prompt: `${band.toUpperCase()} patio, about ${w} by ${l} feet (${sqft} sq ft), ${PATIO_USE[band]}. That is about ${Math.round(w / 2)} by ${Math.round(l / 2)} patio chairs, a portion of the yard, not the whole enclosure`,
        check: `patio about ${w} by ${l} ft (${band}, ${PATIO_USE[band]})`,
      };
    }
    case "path": {
      const length = Math.max(6, Math.round(sqft / 4));
      return {
        prompt: `one walk about 4 feet wide and ${length} feet long (${sqft} sq ft), never wider than 4 feet, with lawn or planting on both long sides`,
        check: `pathway about 4 ft wide and ${length} ft long`,
      };
    }
    case "wall": {
      const [length, height] = wallDimensions(piece);
      return {
        prompt: `one low wall about ${length} feet long and ${height} feet tall`,
        check: `retaining wall about ${length} ft long and ${height} ft tall`,
      };
    }
    case "steps": {
      const count = stepCountOf(piece);
      return {
        prompt: `about 4 feet wide, with ${flightWords(count, true)}`,
        check: `exactly ${count} steps, 4 ft wide, with treads and risers`,
      };
    }
    case "firepit": {
      if (hasKind(pieces, "patio")) {
        return { prompt: "the pit is about 4 feet across, set on the patio", check: "fire pit about 4 ft across" };
      }
      const across = firePadAcross(sqft);
      return {
        prompt: `the pit is about 4 feet across, centred on its own round flagstone pad about ${across} feet across (${sqft} sq ft)`,
        check: `fire pit about 4 ft across on a pad about ${across} ft across`,
      };
    }
    case "beds": {
      const linear = Math.round(piece.linearFt || sqft / 1.5);
      return {
        prompt: `about ${linear} linear feet of stone bed wall, about 18 inches tall`,
        check: `about ${linear} linear ft of low bed wall`,
      };
    }
    case "kitchen": {
      return {
        prompt: kitchenShape(piece, input.kitchenLayout),
        check: kitchenIsL(piece, input.kitchenLayout) ? "L-shaped kitchen, main run about 12 ft" : `straight island about ${kitchenLengthFt(piece)} ft long, no L-shape`,
      };
    }
    case "fireplace": {
      const [w, h] = fireplaceDimensions(sqft);
      return { prompt: `one fireplace about ${w} feet wide and ${h} feet tall`, check: `fireplace about ${w} ft wide and ${h} ft tall` };
    }
    case "veneer":
      return { prompt: `about ${sqft} square feet of thin stone veneer`, check: `about ${sqft} sq ft of veneer` };
    default:
      return { prompt: `about ${sqft} square feet`, check: `about ${sqft} sq ft` };
  }
}

function isFlagstoneSurface(piece: PromptPiece, pieces: PromptPiece[]): boolean {
  const kind = kindOf(piece);
  if (kind === "patio" || kind === "path") return true;
  if (kind === "firepit") return !hasKind(pieces, "patio");
  if (kind === "steps") return /flagstone/i.test(piece.stoneLabel);
  return false;
}

// ---------- Timber ----------

function outdoorWood(input: ConceptPromptInput): string {
  const species = (input.timberType || "Western red cedar").replace(/live-edge\s+/gi, "").replace(/\s+/g, " ").trim() || "Western red cedar";
  return `${species}, finished ${input.timberTone || "natural cedar"}`;
}

function sizeOfAccent(input: ConceptPromptInput, accent: string): { widthFt?: number; lengthFt?: number; heightFt?: number; count?: number } | undefined {
  return input.timberSizes?.[accent];
}

function areaPhrase(size: { widthFt?: number; lengthFt?: number } | undefined): string {
  if (!size?.widthFt || !size.lengthFt) return "";
  return `approximately ${size.widthFt} by ${size.lengthFt} feet`;
}

const STEP_SPOT = "at the most logical entry or grade change in the photo, such as down from a door, deck, porch, or stoop, or across a slope";

function accentLines(input: ConceptPromptInput): string {
  const wood = outdoorWood(input);
  const lines: string[] = [];
  for (const accent of input.timberAccents) {
    const size = sizeOfAccent(input, accent);
    if (accent === "pergola") {
      const phrase = areaPhrase(size);
      const named = phrase ? `cedar pergola, ${phrase}` : "pergola";
      const pad = structureNeedsOwnPad(input, piecesOf(input)) ? " A small pad or footing under the posts is part of the pergola, not a separate patio." : "";
      lines.push(`A ${named} in ${wood}: posts, beams, and an open slatted roof with sky showing between the rafters. No solid roof. The posts stand on the new stone, not on bare soil.${pad}`);
    } else if (accent === "gazebo") {
      const phrase = areaPhrase(size);
      const named = phrase ? `cedar gazebo, ${phrase}` : "gazebo";
      const pad = structureNeedsOwnPad(input, piecesOf(input)) ? " A small pad or footing directly under it is part of the gazebo, not a separate patio." : "";
      lines.push(`A modest ${named} in ${wood}: a pavilion with a solid roof you cannot see the sky through, not an open slatted roof like a pergola. It sits on the new stone, not on bare soil, at a normal backyard size.${pad}`);
    } else if (accent === "privacy_screen") {
      const phrase = size?.lengthFt
        ? (size.heightFt
          ? `approximately ${size.lengthFt} feet long and ${size.heightFt} feet tall`
          : `approximately ${size.lengthFt} feet long`)
        : `about ${input.privacyScreenLf} feet long and about 6 feet tall`;
      lines.push(`A freestanding cedar privacy screen, ${phrase}, in ${wood}: horizontal cedar slats between posts, standing upright beside the new stone and fully inside the frame so it is easy to see. It is new, separate from the existing fence, which stays as it is.`);
    } else if (accent === "timber_steps") {
      const count = Math.round(size?.count || input.timberStepCount || 0);
      const low = Math.max(0, count - 1);
      const exact = count > 0
        ? ` Draw exactly ${count} horizontal treads and ${count} vertical risers. Count the treads: ${low} or ${count + 1} is wrong.`
        : "";
      lines.push(`A short run of cedar steps, approximately ${count} steps, in ${wood}, with visible treads and risers, ${STEP_SPOT}, connecting to the stone.${exact} Never on top of or in the middle of the patio. Existing steps in the photo do not count: still draw this new run of cedar, for example down from the patio edge to the lawn or beside the door. Leave them out only when the photo has no door, deck, porch, stoop, or slope at all. Not a grand staircase.`);
    } else if (accent === "timber_bench") {
      const named = size?.lengthFt ? `cedar bench, approximately ${size.lengthFt} feet long` : "bench";
      lines.push(`A ${named} in ${wood}, facing ${benchFaces(piecesOf(input))}. It sits on the listed patio, or on the existing ground when there is no patio. No stone plinth, knee wall, or paved pad under or around it.`);
    } else {
      lines.push(`A ${ACCENT_LABEL[accent] ?? accent} in ${wood}, built with the stone.`);
    }
  }
  return lines.map((line) => `- ${line}`).join("\n");
}

// ---------- Layout ----------

/** What a pathway may lead to: only pieces the homeowner actually picked. */
export function pathDestinations(input: ConceptPromptInput, pieces: PromptPiece[]): string[] {
  const found: string[] = [];
  if (hasKind(pieces, "patio")) found.push("the patio");
  if (hasKind(pieces, "firepit")) found.push("the fire pit");
  if (hasKind(pieces, "kitchen")) found.push("the outdoor kitchen");
  if (hasKind(pieces, "fireplace")) found.push("the outdoor fireplace");
  if (input.timberAccents.includes("gazebo") && !hasKind(pieces, "patio")) found.push("the gazebo");
  return found;
}

function joinList(items: string[], word = "and"): string {
  if (items.length <= 1) return items.join("");
  return `${items.slice(0, -1).join(", ")} ${word} ${items[items.length - 1]}`;
}

/**
 * True when the notes tell the path where to go: a start, an end, a replacement,
 * or a destination such as the shed. Colour-only mentions keep the default route.
 */
export function notesSpecifyPathLayout(notes: string | undefined | null): boolean {
  const text = (notes ?? "").trim();
  if (!text) return false;
  const aboutPath = /\b(path(way)?s?|walkways?)\b/i.test(text) || /\b(stone|the|a|existing|new) walk\b/i.test(text);
  const runIt = /\brun (it|this|the path|the walk|the walkway)\b/i.test(text);
  if (!aboutPath && !runIt) return false;
  if (!aboutPath && runIt) return true;
  return /\b(where|place|placed|put|replace|run|from|to the|toward|towards|start|end|along|beside|between|connect|lead|around|curve|gate|shed|fence|door|patio|outbuilding|yard|left|right|front|back|existing)\b/i.test(text);
}

/** Notes that name a fence, a gate, or "replace the existing path" must not be failed for that ending. */
export function notesAskPathTowardFenceOrGate(notes: string | undefined | null): boolean {
  if (!notesSpecifyPathLayout(notes)) return false;
  const text = (notes ?? "").trim();
  if (/\breplace\b[^.]{0,50}\b(existing )?(path|pathway|walkway)\b/i.test(text)) return true;
  if (/\b(don'?t|do not|never|avoid)\b[^.]{0,80}\b(fence|gate)\b/i.test(text)) return false;
  return /\b(fence|gate)\b/i.test(text);
}

/** The flight the order asked for, so a redraw does not collapse it to a different count. */
export function orderedStepFlight(input: Pick<ConceptPromptInput, "projects" | "timberAccents" | "timberStepCount" | "timberSizes">): string | null {
  const count = expectedStepCount(input);
  if (count == null) return null;
  const stone = (input.projects ?? []).some((piece) => kindOf(piece) === "steps");
  return flightWords(count, stone);
}

function pathRule(input: ConceptPromptInput, pieces: PromptPiece[]): string {
  if (notesSpecifyPathLayout(input.notes)) {
    return "PATH: Follow the homeowner notes exactly for where the path starts, where it runs, and where it ends. Keep one walk about 4 feet wide with lawn or planting on both long sides. Do not add a second path, a stray stone stub, or a fragment, and it is not widened into a patio.";
  }
  const destinations = pathDestinations(input, pieces);
  if (destinations.length > 0) {
    return `PATH: one walk about 4 feet wide with lawn or planting on both long sides, drawn as a gentle curve rather than a straight line to the back fence. It connects the house entry (door, deck, porch, or pad edge) and/or another real destination already in the photo, such as a shed or outbuilding door, and ends at ${joinList(destinations)}. A shed-to-patio route is correct when a patio is one of those ends. It never dead-ends at a fence with no gate, it leaves no stray stone stub or fragment, and it is not widened into a patio.`;
  }
  return "PATH: one walk about 4 feet wide with lawn or planting on both long sides. It starts at the house door, the deck, the back steps, or the concrete pad edge. Draw it as a gentle curve, not a straight line aimed at the back fence. It leads to a sensible destination already in the photo: a side gate, a shed or outbuilding door, a seating area, an existing tree or garden bed, or a small landing at the end of that curve. Do not add a patio, a fire pit, or any other feature for it to lead to. It never dead-ends at a fence with no gate, and it leaves no stray stone stub or fragment.";
}

function stepRule(notes: string, pieces: PromptPiece[]): string {
  const step = pieces.find((piece) => kindOf(piece) === "steps");
  const flight = flightWords(step ? stepCountOf(step) : 3, true);
  return notesSpecifyStepPlacement(notes)
    ? `STEPS: Follow the homeowner notes for where the steps go. Draw ${flight}. Never stack them on top of or in the middle of the patio.`
    : `STEPS: Draw ${flight}. Place them ${STEP_SPOT}${hasKind(pieces, "patio") || hasKind(pieces, "path") ? ", meeting the edge of the paving" : ", with no paved landing or patio beside them"}. Never on top of or in the middle of the patio. Leave them out only when the photo has no door, deck, porch, stoop, or slope at all; they stay in the estimate.`;
}

function stepCountLock(pieces: PromptPiece[]): string {
  const step = pieces.find((piece) => kindOf(piece) === "steps");
  if (!step) return "";
  return `STEP COUNT: ${flightWords(stepCountOf(step), true)}.`;
}

function layoutRules(input: ConceptPromptInput, pieces: PromptPiece[]): string {
  const lines = [
    "HARD LAYOUT RULES — follow these first:",
    "The camera stands at the house, deck, or entry; people enter the yard from that near edge. The fence across the back is the neighbour's boundary, not a destination.",
    "Keep existing trees and features. Do not block a door or a gate.",
    hasKind(pieces, "path") && notesSpecifyPathLayout(input.notes)
      ? "PATH NOTES: Follow the homeowner notes exactly for where the path starts, where it runs, and where it ends. A shed, fence, gate, or other place they name is the right destination."
      : hasKind(pieces, "path") && input.notes.trim()
        ? "The homeowner notes do not describe the path, so use the PATH rule below."
        : "",
    hasKind(pieces, "patio")
      ? "PATIO: Place the patio where the walk naturally arrives: out in the yard, or clearly connected to the house, deck, or porch. Do not hug or wrap the porch steps, do not leave a stray stone stub or fragment beside them, and do not push the patio against the back fence or leave it floating with no connection."
      : "Do not add a patio.",
  ];
  if (hasKind(pieces, "path")) lines.push(pathRule(input, pieces));
  if (hasKind(pieces, "steps")) lines.push(stepRule(input.notes, pieces));
  if (hasKind(pieces, "veneer")) {
    lines.push("Stone veneer covers only the named section of the house. Never clad the whole wall or façade, and do not pave the yard for it.");
  }
  if (hasKind(pieces, "firepit")) {
    lines.push(hasKind(pieces, "patio")
      ? "The fire pit sits on the patio, about 10 feet clear of the house, fences, and trees."
      : "The fire pit sits on its own round pad in the lawn, about 10 feet clear of the house, fences, and trees.");
  }
  if (input.timberAccents.includes("timber_bench")) lines.push(`Benches face ${benchFaces(pieces)} and do not block a door or a gate.`);
  lines.push("Keep every piece at the size given below. Do not stretch any piece across the whole yard or extend it to fill the frame.");
  return lines.filter(Boolean).join("\n");
}

function placement(piece: PromptPiece, pieces: PromptPiece[], input: ConceptPromptInput): string {
  const key = piece.label.toLowerCase();
  switch (kindOf(piece)) {
    case "veneer":
      if (key.includes("chimney") || key.includes("column")) {
        return "Apply thin stone veneer ONLY to the chimney, or to the columns and posts already in the photo. Leave the walls, windows, doors, roof, and other siding unchanged.";
      }
      if (key.includes("wainscot") || key.includes("trim") || key.includes("bottom")) {
        return "Apply thin stone veneer ONLY as a low band along the base of the house, about waist height or lower. Leave the windows, doors, roof, and siding above that band unchanged.";
      }
      return "Apply thin stone veneer ONLY to one accent section or the entry, a single portion of the wall. Leave the windows, doors, roof, and the siding elsewhere unchanged.";
    case "wall":
      return "Place it along a slope, a garden edge, or the side of the yard, holding back soil. One single wall, not terraces. Planting in or on top of the wall is fine.";
    case "steps":
      return "See the STEPS rule above.";
    case "firepit":
      return hasKind(pieces, "patio")
        ? `${firePitRule(input.notes)} The patio is its base; do not pave a separate pad around it.`
        : `${firePitRule(input.notes)} Leave the ground beyond its pad as lawn.`;
    case "beds":
      return "Stone-edged beds along the fence or the house. Do not pave between them. Planting in the beds is fine.";
    case "kitchen": {
      const pad = hasKind(pieces, "patio") ? "" : " It may sit on a small stone pad or footing. That pad is part of the kitchen, not a separate patio.";
      return `Against the house wall or the fence, not in the middle of the yard.${pad} Appliance openings only, no extra structures.`;
    }
    case "fireplace":
      return "One outdoor stone fireplace against the house or the fence.";
    case "path":
      return "Follow the PATH rule above.";
    default:
      return "";
  }
}

function layoutRepeat(input: ConceptPromptInput, pieces: PromptPiece[]): string {
  if (hasKind(pieces, "path")) {
    if (notesSpecifyPathLayout(input.notes)) {
      return "FINAL CHECK: The path follows the homeowner notes exactly, including where it starts and ends.";
    }
    const destinations = pathDestinations(input, pieces);
    return destinations.length
      ? `FINAL CHECK: The path reaches ${joinList(destinations)} from the house or from a shed, on a gentle curve, with no stray stone stub and no dead end at a gateless fence.`
      : "FINAL CHECK: The path starts at the house, deck, door, or pad edge, follows a gentle curve, and ends at a side gate, shed, seating area, tree, bed, or small landing, not at a gateless fence.";
  }
  if (hasKind(pieces, "veneer") && !hasKind(pieces, "patio")) {
    return "FINAL CHECK: Veneer stays on the named section of the house only. The rest of the house matches the original photo.";
  }
  if (hasKind(pieces, "patio")) return "FINAL CHECK: The patio sits out in the yard or clearly connected to the house, deck, or porch, at the size given, with no stray stone stub.";
  return "";
}

function piecesOf(input: ConceptPromptInput): PromptPiece[] {
  if (input.projects && input.projects.length > 0) return input.projects;
  return [{
    label: input.projectLabel || "patio",
    sqft: input.projectSqft || 250,
    stoneLabel: input.stoneLabel || "BC Basalt Flagstone",
    colour: resolveStoneColour(input.stoneLabel || "BC Basalt Flagstone").prompt,
  }];
}

/** Steps that "match the flagstone" take the colour of the paving they sit beside. A palette with override replaces the catalogue stone colour. */
function resolvedPieces(input: ConceptPromptInput): (PromptPiece & { family: string })[] {
  const base = piecesOf(input);
  const paving = base.find((piece) => kindOf(piece) === "patio" || kindOf(piece) === "path");
  const look = paletteLook(input.palette);
  return base.map((piece) => {
    if (piece.stoneLabel === "Match the flagstone" && paving) {
      const resolved = stoneColourForPalette(paving.stoneLabel, input.palette, paving.colour);
      const colour = look?.override ? look.colour : resolved.prompt;
      const display = look?.override
        ? `${paletteMaterialName(input.palette, paving.stoneLabel)} (same stone as the ${paving.label})`
        : `${paving.stoneLabel} (same flagstone as the ${paving.label})`;
      return { ...piece, stoneLabel: display, colour, family: look?.override ? familyFromPalette(input.palette, resolved.family) : resolved.family };
    }
    const resolved = piece.stoneLabel === "Match the flagstone"
      ? { ...stoneColourForPalette(piece.stoneLabel, input.palette, piece.colour), prompt: "flagstone steps, with the same colour and texture as natural flagstone paving" }
      : stoneColourForPalette(piece.stoneLabel, input.palette, piece.colour);
    if (look?.override) {
      return { ...piece, stoneLabel: paletteMaterialName(input.palette, piece.stoneLabel), colour: look.colour, family: familyFromPalette(input.palette, resolved.family) };
    }
    return { ...piece, colour: resolved.prompt, family: resolved.family };
  });
}

function paletteMaterialName(palette: string | undefined, stoneLabel: string): string {
  return (palette ?? "").trim().toLowerCase() === "coastal" ? "mixed coastal stone" : stoneLabel;
}

function familyFromPalette(palette: string | undefined, fallback: string): string {
  const id = (palette ?? "").trim().toLowerCase();
  if (id === "coastal") return "mixed";
  if (id === "heritage") return "cool";
  return fallback;
}

/** The hearth the homeowner picked as its own piece (indoor_hearth). Its stone and colour must reach the prompt. */
export function orderedIndoorHearth(input: ConceptPromptInput, pieces: PromptPiece[] = piecesOf(input)): PromptPiece | undefined {
  if (input.setting !== "indoor") return undefined;
  return pieces.find((piece) => piece.job === "indoor_hearth" || /^stone hearth$/i.test(piece.label.trim()));
}

function indoorHalfWall(input: ConceptPromptInput): boolean {
  const coverage = input.coverage || "half";
  return !["surround", "s", "full", "l", "custom"].includes(coverage);
}

/** Surround-only coverage stones the frame around the opening. Other indoor jobs keep that inner frame. */
function indoorSurroundOnly(input: ConceptPromptInput): boolean {
  const coverage = input.coverage || "half";
  return coverage === "surround" || coverage === "s";
}

/** Existing indoor fireboxes keep the photographed inner frame unless surround-only coverage was ordered. */
export function keepsInnerFireboxFrame(input: ConceptPromptInput): boolean {
  return input.setting === "indoor" && input.existingFire !== false && !indoorSurroundOnly(input);
}

const INNER_FRAME_RULE =
  "Preserve the inner frame immediately around the firebox opening in its original material and colour. Do not cover, recolour, or replace that inner frame with the new stone.";

const NOOKS_RULE =
  "Add exactly two clearly visible rectangular built-in wood nooks in the stone, one on the left and one on the right of the firebox, set in the stone beside the upper half of the firebox opening. Do not draw tiny slots near the floor.";

function buildIndoorConceptPrompt(input: ConceptPromptInput): string {
  const pieces = piecesOf(input);
  const surrounds = pieces.filter((piece) => !/hearth/i.test(piece.label));
  const mantel = input.craftMode === "harmony" && input.timberAccents.includes("timber_mantel");
  const shelves = input.timberAccents.includes("timber_shelves");
  const nooks = input.timberAccents.includes("timber_nooks");
  const wood = `${input.timberType || "Live-Edge Western Red Cedar"}, finished ${input.timberTone || "Natural Cedar"}`;
  const coverage = input.coverage || "half";
  const coverageText = coverage === "surround" || coverage === "s"
    ? "Stone only the surround around the firebox opening. Do not stone the wall above the opening."
    : coverage === "full" || coverage === "l"
      ? `Stone the full chimney breast from the floor to the ${input.ceiling || "9 ft"} ceiling. Do not continue onto the side walls.`
      : coverage === "custom"
        ? "Stone only the square footage named below."
        : `HALF WALL: take the stone from the hearth up to mantel height only, about 4.5 feet above the floor, and finish it with a clean, straight horizontal top edge at that height. Leave the wall above that line exactly as photographed, including any plaster arch, moulding, ornament or painted wall. Do not erase, move, paint over or redesign that upper wall decoration; it stays in place, and do not replace it with plain painted wall. Below that line, the new stone covers the outer fireplace face and mantelpiece, including any decorative plaster, carving or old mantel shelf there, so the fireplace front reads as stone up to mantel height. The old mantel shelf may darken with the stone reface; that is acceptable. ${INNER_FRAME_RULE} Do not run the stone above mantel height, and do not run it to the ceiling. Keep the new stone strictly on the existing fireplace surround and chimney breast. The left and right edges of the stone must stay at the left and right edges of the existing fireplace surround. Do not spread the stone sideways onto the adjacent painted walls beside the fireplace, and do not make the stone wider than the existing fireplace. The stone ends at the outer left edge and the outer right edge of the existing fireplace surround. The painted wall beyond those edges, including the lamps and tables beside the fireplace, stays exactly as photographed and is not covered with stone. The square footage is only an estimate of that fireplace face. Do not widen the stone to use up the square footage. The width of the stone is the width of the existing fireplace surround, and the stone stops at the outer edges of that surround.`;
  const styleText = input.indoorStyle === "fieldstone"
    ? "The stone is irregular natural fieldstone."
    : input.indoorStyle === "ashlar"
      ? "The stone is clean rectangular cut ashlar."
      : input.indoorStyle === "fullbed"
        ? "The stone is thicker full-bed stone, not a thin veneer."
        : "The stone is thin stacked ledgestone.";
  const look = paletteLook(input.palette);
  const stoneLines = surrounds.map((piece) => {
    const sqft = Math.max(1, Math.round(piece.sqft || 0));
    const colour = look?.override ? look.colour : resolveStoneColour(piece.stoneLabel, piece.colour).prompt;
    const material = look?.override && (input.palette ?? "").trim().toLowerCase() === "coastal" ? "mixed coastal stone" : piece.stoneLabel;
    return `- Reface the fireplace at the same size and position, about ${sqft} square feet, in ${material}. ${coverageText} ${styleText} Colour: ${colour}.`;
  });
  const orderedHearth = orderedIndoorHearth(input, pieces);
  if (input.hearthKind === "flush" && orderedHearth) {
    const hearthColour = look?.override ? look.colour : resolveStoneColour(orderedHearth.stoneLabel, orderedHearth.colour).prompt;
    stoneLines.push(`- HEARTH: Replace the existing hearth on the floor in front of the firebox with a new flush ${orderedHearth.stoneLabel}, one flat sawn slab level with the floor, about ${Math.max(1, Math.round(orderedHearth.sqft || 0))} square feet. Colour: ${hearthColour}. Remove the old hearth completely; the new slab must be clearly visible and must not keep the old hearth's colour or veining. The floor slab directly in front of the firebox must be the new ordered hearth, visibly different from the original hearth. Do not leave the original hearth in place. Do not build a bench.`);
  } else if (input.hearthKind === "flush") stoneLines.push("- Set a flush hearth slab level with the floor. Do not build a bench.");
  if (input.hearthKind === "raised") stoneLines.push("- Build a raised stone hearth bench in front of the fireplace.");
  if (!input.hearthKind || input.hearthKind === "none") stoneLines.push("- Do not add a new hearth slab.");
  const mantelWords = input.mantelStyle === "rustic"
    ? "a rustic reclaimed beam"
    : input.mantelStyle === "squared"
      ? "a clean squared beam"
      : "a live-edge timber mantel";
  const extras = [
    shelves ? "Add a pair of floating timber shelves beside the fireplace." : "",
    nooks ? NOOKS_RULE : "",
  ].filter(Boolean).join(" ");
  // Shelves and nooks are still timber when no mantel was selected. The stone-only line is only for a fireplace with none of them.
  const timber = mantel
    ? `TIMBER: Add one timber mantel, ${mantelWords}, in ${wood}, on the existing fireplace. ${extras || "Do not add other timber."}`
    : extras
      ? `TIMBER: Do not add a mantel. ${extras} Make them clearly visible.${shelves ? " SHELF RULE, follow it on this first drawing. Draw exactly TWO short horizontal floating shelves in the whole picture. Count the wooden boards on the wall above the fireplace: there must be exactly two, never three, never one, and never four. Each shelf is one continuous horizontal board. Do not split the lower shelf into a left board and a right board on either side of the centre plaster finial, because those two pieces plus the upper shelf make three shelves. Do not draw one shelf high inside the arch and two lower shelves beside the finial or beside the side pinnacles. Both shelves stay together, one above the other, entirely above the finial tip. Stack the two shelves one directly above the other, the same length and lined up with each other, both centred on the vertical centre line of the fireplace, on the plain painted wall above the top of the stone. Do not put the two shelves side by side, and do not put one shelf on the left of the ornament and another on the right. Place both shelves BELOW the curve of the plaster arch and CLEAR of the plaster ornament: hang them in the open painted gap that is above the tip of the tall centre plaster finial and below the plaster arch. The bottom of the lower shelf stays above the finial tip, with a visible band of plain painted wall between that shelf and the finial. The top of the upper shelf stays below the arch moulding, with plain painted wall between that shelf and the arch. Neither shelf may touch, cross, overlap, sit on, or cover the plaster arch, the centre finial, either side pinnacle, the carved plaster ornament, or any plaster moulding. Keep the plaster arch, the tall centre finial, both side pinnacles and the carved plaster ornament exactly as photographed. Do not erase, shorten, flatten, move, crop or paint over any of that plaster to make room for the shelves. Make each shelf short, about 2 to 3 feet long, so both of its ends are fully visible, with a wide stretch of clear wall between each shelf end and the left and right edges of the photograph. Never let a shelf run into or past the edge, and do not crop or cut off either shelf. If a shelf would reach an edge, shorten it instead. FINAL SHELF CHECK: the finished picture has exactly two short stacked shelves, both centred above the stone, both below the plaster arch and above the centre finial, neither overlapping plaster, and neither cut off by an edge." : ""} Do not add any other timber.`
      : "TIMBER: Do not add a mantel, shelf, or any other timber. This fireplace is stone only.";
  const buildOut = input.existingFire === false
    ? "There is no fireplace yet. Place the new stone where the fireplace will be built, and keep the camera unchanged."
    : "Keep the firebox opening where it already is.";
  // An existing opening must stay the photographed unit. A new build has nothing there to keep.
  const keepInnerFrame = keepsInnerFireboxFrame(input);
  const preserveFirebox = input.existingFire === false
    ? ""
    : keepInnerFrame
      ? `Keep the existing firebox and insert exactly as photographed, including its opening, interior, the inner frame immediately around the firebox opening, doors, grate, screen, fender and any stove already there. ${INNER_FRAME_RULE} Do not add, remove or swap a wood stove, insert, gas unit, doors or fender, and do not change an open fireplace into a stove or the reverse. The new stone face goes on the outer fireplace face around that inner frame and does not replace the firebox.`
      : "Keep the existing firebox and insert exactly as photographed, including its opening, interior, surround, doors, grate, screen, fender and any stove already there. Do not add, remove or swap a wood stove, insert, gas unit, doors or fender, and do not change an open fireplace into a stove or the reverse. The new stone face goes on the wall around that firebox and does not replace it.";
  const notes = input.notes.trim()
    ? `HOMEOWNER NOTES — follow these where they fit the fireplace: ${input.notes.trim()}`
    : "HOMEOWNER NOTES: none.";
  const orderedWood = [mantel ? "mantel" : "", shelves ? "shelves" : "", nooks ? "nooks" : ""].filter(Boolean);
  const finishBase = shelves || nooks
    ? `Stone should show real joints. The ${orderedWood.join(" and ")} should show wood grain. The result must look like work a mason could quote.`
    : "Stone should show real joints. Any mantel should show wood grain. The result must look like work a mason could quote.";
  const finish = preserveFirebox
    ? `${finishBase} Leave the firebox and insert exactly as photographed.`
    : finishBase;
  return [
    "Edit this exact photograph of an indoor fireplace. Produce a photorealistic design of the same camera view. Do not create a new room.",
    "",
    "SCOPE: Reface only the fireplace area named below, at the same size and position.",
    buildOut,
    input.firebox ? `The current firebox is ${input.firebox}. Do not replace the insert itself.` : "",
    ...(preserveFirebox ? [preserveFirebox] : []),
    ...stoneLines,
    input.hearthKind === "flush" && orderedHearth
      ? "Keep the room, furniture, floors, walls, lighting, and camera exactly as photographed, except for the new hearth slab on the floor in front of the firebox."
      : "Keep the room, furniture, floors, walls, lighting, and camera exactly as photographed.",
    "Do not add grass, plants, outdoor paving, or any feature that was not requested.",
    "",
    timber,
    "",
    `BUDGET: This scope is estimated at ${dollars(input.estimateLow)} to ${dollars(input.estimateHigh)} CAD installed. Do not add a new fireplace, a chimney, or extra stone beyond the area named here.`,
    notes,
    "",
    finish,
  ].join("\n");
}

export function buildConceptPrompt(input: ConceptPromptInput): string {
  if (input.setting === "indoor") return buildIndoorConceptPrompt(input);
  const pieces = resolvedPieces(input);
  const look = paletteLook(input.palette);
  const warm = look?.override ? false : paletteIsWarm(input.palette) || (pieces.some((piece) => piece.family === "warm") && !pieces.some((piece) => piece.family === "dark"));
  const stoneOnly = input.timberAccents.length === 0;
  const accentBlock = stoneOnly
    ? "TIMBER: None. Do not add a pergola, gazebo, deck, cedar screen, timber steps, or timber bench."
    : `TIMBER — each of these must be clearly visible. Do not replace the listed stone with timber.\nREQUIRED TIMBER: ${input.timberAccents.map((accent) => ACCENT_LABEL[accent] ?? accent).join(", ")}.\n${accentLines(input)}`;

  const anyFlagstone = pieces.some((piece) => isFlagstoneSurface(piece, pieces));
  const scopeLines = pieces.map((piece) => {
    const size = sizeOf(piece, input, pieces).prompt;
    const where = placement(piece, pieces, input);
    const shape = isFlagstoneSurface(piece, pieces) ? "Lay it to the SHAPE rule." : "";
    const lock = look?.override
      ? `COLOUR LOCK: ${piece.colour} Every stone in this piece follows that palette.`
      : piece.family === "dark" && !warm
        ? `COLOUR LOCK: every stone is ${piece.colour}. Keep it dark charcoal, almost black, not a medium or pale grey.`
        : warm
          ? `COLOUR LOCK: every stone is ${piece.colour}. No dark grey, charcoal, or black stone on this piece.`
          : `COLOUR LOCK: every stone is ${piece.colour}. Do not substitute a different colour family.`;
    const line = [`${size}.`, where, shape].filter(Boolean).join(" ");
    return `- ${piece.label} in ${piece.stoneLabel}: ${line}\n  ${lock}`;
  });
  const familyColourLine = warm
    ? "Warm buff palette: golden buff, tan and brown, with mica sparkle where the stone is mica sandstone. No dark grey, charcoal, or black stone."
    : pieces.some((piece) => piece.family === "dark")
      ? "Hold the named stone colour. A dark charcoal patio stays nearly black, not a lighter grey."
      : "Hold the named stone colour on every piece.";
  const colourLine = look?.override
    ? `COLOUR: ${look.colour} This applies to every stone piece, whichever stone name is listed.`
    : look
      ? `COLOUR: ${look.colour} ${warm ? "" : familyColourLine}`.trim()
      : `COLOUR: ${familyColourLine}`;
  const notes = input.notes.trim()
    ? `${notesSpecifyPathLayout(input.notes) ? "HOMEOWNER NOTES — follow these exactly" : "HOMEOWNER NOTES — follow these where they fit the pieces above"}: ${input.notes.trim()}`
    : "";

  return [
    "Edit this exact photograph. Produce a photorealistic design concept of the same camera view. Do not create a new scene, a new house, or a bird's-eye plan.",
    "",
    layoutRules(input, pieces),
    "",
    GENERIC_SCALE_RULE,
    anyFlagstone ? FLAGSTONE_SHAPE_RULE : "",
    "",
    structureNeedsOwnPad(input, pieces)
      ? "SCOPE: Build only the pieces listed here, at the sizes given. Do not add any other patio, path, wall, steps, fire pit, kitchen, fireplace, planting bed, gravel, or structure, and do not add furniture, tables, planters, or decor. A small pad or footing under a listed gazebo, pergola, or kitchen is part of that piece, not an extra patio."
      : "SCOPE: Build only the pieces listed here, at the sizes given. Do not add any other patio, path, wall, steps, fire pit, kitchen, fireplace, planting bed, gravel, or structure, and do not add furniture, tables, planters, or decor.",
    colourLine,
    ...scopeLines,
    hasKind(pieces, "wall") || hasKind(pieces, "beds")
      ? "LAWN: Where the ground outside the new stone is bare dirt or patchy grass, show healthy, neatly mown lawn with tidy edges. Do not add gardens or shrubs except planting in or on top of a requested retaining wall or garden bed."
      : "LAWN: Where the ground outside the new stone is bare dirt or patchy grass, show healthy, neatly mown lawn with tidy edges. Do not add gardens, shrubs, or other planting.",
    "Leave the house, fence, trees, sky, camera angle, and existing objects such as chairs exactly as photographed. Move an object only if it sits inside the new footprint, and then only to the edge of the new stone.",
    `BUDGET: about ${dollars(input.estimateLow)} to ${dollars(input.estimateHigh)} CAD installed. Match that scale of work.`,
    "",
    accentBlock,
    "",
    [layoutRepeat(input, pieces), stepCountLock(pieces)].filter(Boolean).join("\n"),
    input.extraMaterials?.trim() ? `MATERIALS: ${input.extraMaterials.trim()}` : "",
    notes,
    "",
    stoneOnly
      ? "Keep the same camera, season, and lighting. Stone shows real joints and thickness in the colour named above. The result must look like a build a mason could quote, not a full-yard renovation."
      : "Keep the same camera, season, and lighting. Stone shows real joints and thickness in the colour named above; timber shows grain, posts, and metal fasteners. The result must look like a build a mason could quote, not a full-yard renovation.",
  ].filter((line, index, all) => line !== "" || (index > 0 && all[index - 1] !== "")).join("\n").trim();
}

/** Every selected feature, stone and timber, so the checker can send back a render that left one out. */
export function requiredFeatures(input: ConceptPromptInput): string[] {
  const found: string[] = [];
  for (const piece of piecesOf(input)) {
    const kind = kindOf(piece);
    const count = stepCountOf(piece);
    const name = kind === "steps"
      ? `stone steps (exactly ${count} horizontal treads and ${count} vertical risers)`
      : FEATURE_NAME[kind];
    if (!found.includes(name)) found.push(name);
  }
  for (const accent of input.timberAccents) {
    const label = ACCENT_LABEL[accent] ?? accent;
    if (!found.includes(label)) found.push(label);
  }
  return found;
}

/** Outdoor features the homeowner did not pick, so the checker can catch extras. */
export function unrequestedFeatures(input: ConceptPromptInput): string[] {
  const pieces = piecesOf(input);
  const stone = (Object.keys(UNREQUESTED_NAME) as Exclude<PieceKind, "other">[])
    .filter((kind) => !hasKind(pieces, kind))
    .map((kind) => UNREQUESTED_NAME[kind]);
  const timberName: Record<string, string> = {
    pergola: "a pergola",
    gazebo: "a gazebo",
    privacy_screen: "a cedar privacy screen",
    timber_steps: "timber steps",
    timber_bench: "a timber bench",
  };
  const timber = OUTDOOR_ACCENTS.filter((accent) => !input.timberAccents.includes(accent)).map((accent) => timberName[accent]);
  return [...stone, ...timber, "a deck", "furniture, tables, planters, or decor"];
}

/** Normal parts of an ordered piece. The checker must not call these extras. */
function supportingAllowances(input: ConceptPromptInput, pieces: PromptPiece[]): string {
  const lines: string[] = [];
  if (structureNeedsOwnPad(input, pieces)) {
    const hosts = [
      input.timberAccents.includes("gazebo") ? "the gazebo" : "",
      input.timberAccents.includes("pergola") ? "the pergola" : "",
      hasKind(pieces, "kitchen") ? "the outdoor kitchen" : "",
    ].filter(Boolean);
    lines.push(`a small stone or paver pad, footing, or base directly under ${joinList(hosts)} is part of that structure, not a patio. A separate patio, or paving that hugs the porch steps, is still a failure`);
  }
  if (hasKind(pieces, "firepit") && !hasKind(pieces, "patio")) {
    lines.push("the fire pit's own round pad is part of the fire pit, not a patio");
  }
  if (hasKind(pieces, "wall") || hasKind(pieces, "beds")) {
    const where = [
      hasKind(pieces, "wall") ? "the retaining wall" : "",
      hasKind(pieces, "beds") ? "the garden bed" : "",
    ].filter(Boolean);
    lines.push(`planting, shrubs, or groundcover in or on top of ${joinList(where)} is expected. A new planting bed that was not ordered is still a failure`);
  }
  return lines.join(". ");
}

function indoorTimberCheck(input: ConceptPromptInput): string {
  const mantel = input.craftMode === "harmony" && input.timberAccents.includes("timber_mantel");
  const shelves = input.timberAccents.includes("timber_shelves");
  const nooks = input.timberAccents.includes("timber_nooks");
  const required: string[] = [];
  if (mantel) required.push("a timber mantel on the fireplace");
  if (shelves) required.push("a pair of floating timber shelves beside the fireplace or on the wall above it (exactly two short shelves stacked one above the other, centred on the open wall above the stone and clear of any plaster arch or ornament, count as present; three shelves, side-by-side shelves, or a shelf overlapping plaster do not)");
  if (nooks) required.push("built-in wood nooks in the stone (two clearly visible nooks, one on each side of the firebox, count as present; do not fail a render merely because a nook sits a little lower or is a little smaller than ideal)");
  if (required.length === 0) {
    return "No mantel or other timber should be added. If a mantel, shelf, nook, or other timber appears, set passed to false and list it in extraFeatures.";
  }
  const forbidden: string[] = [];
  if (!mantel) forbidden.push("a mantel");
  if (!shelves) forbidden.push("floating shelves");
  if (!nooks) forbidden.push("built-in nooks");
  const forbid = forbidden.length > 0
    ? `Do not add ${forbidden.join(" or ")}. If one of those was added, set passed to false and list it in extraFeatures.${!mantel ? " The existing mantel shelf or ledge already in the original photograph, even if the stone refacing recolours it, is part of the fireplace and is not a newly added timber mantel. Do not list that existing shelf as an extra mantel." : ""}`
    : "Do not add any other timber.";
  return `REQUIRED TIMBER — each of these was ordered and must be clearly visible: ${required.join("; ")}. If any ordered timber feature is missing, set passed to false and list that feature in missingAccents. Do not describe an ordered timber feature as extra or not requested. ${forbid}`;
}

export function buildScopeCritiquePrompt(input: ConceptPromptInput): string {
  if (input.setting === "indoor") {
    const pieces = piecesOf(input);
    const areas = pieces.map((piece) => `${piece.label} about ${Math.round(piece.sqft)} sq ft in ${piece.stoneLabel}`).join(", ");
    const keepFirebox = input.existingFire !== false;
    const keepInnerFrame = keepsInnerFireboxFrame(input);
    const fireboxCheck = keepFirebox
      ? "FIREBOX: Compare the firebox in the edited design with the original photo. Set fireboxChanged to true if the insert, stove, doors or fender was replaced or added, or if an open fireplace was changed into a stove or the reverse. A new stone face on the wall around the firebox is expected and is not a firebox change. Set fireboxChanged to false when the firebox matches the original photo."
      : "";
    const surroundCheck = keepInnerFrame
      ? "SURROUND: Compare the inner frame immediately around the firebox opening with the original photo. Set surroundChanged to true only if that inner frame is covered, recoloured, or replaced by the new stone. A new stone face on the outer fireplace wall around that inner frame is expected and is not a surround change. Darkening or recolouring the old mantel shelf is expected and is not a surround change. Set surroundChanged to false when the inner frame still matches the original photo."
      : "";
    const passExtra = keepFirebox
      ? keepInnerFrame
        ? ", the firebox still matches the original photo, and the inner frame around the firebox opening still matches the original photo"
        : ", and the firebox still matches the original photo"
      : "";
    const failExtra = keepFirebox
      ? keepInnerFrame
        ? ", or if the insert, stove, doors or fender was replaced or added, or if the inner frame around the firebox opening was covered, recoloured, or replaced by the new stone"
        : ", or if the insert, stove, doors or fender was replaced or added"
      : "";
    const shelves = input.timberAccents.includes("timber_shelves");
    const half = indoorHalfWall(input);
    const hearth = orderedIndoorHearth(input, pieces);
    const hearthCheck = hearth && input.hearthKind !== "none"
      ? `HEARTH: A new ${input.hearthKind === "raised" ? "raised" : "flush"} hearth was ordered: ${hearth.stoneLabel}, ${resolveStoneColour(hearth.stoneLabel, hearth.colour).prompt}. Compare the hearth on the floor in front of the firebox with the original photo. Set hearthUnchanged to true if the original hearth is still there, or if the floor hearth does not look like that new slab. Set hearthUnchanged to false only when a new hearth slab of the ordered stone is clearly visible.`
      : "";
    const heightCheck = half
      ? "HEIGHT: Half-wall coverage was ordered, so the stone stops at mantel height, about 4.5 feet above the floor. Set stoneTooTall to true if the stone runs well above mantel height, covers the upper wall, or covers a plaster arch, moulding or ornament above the fireplace. Also set stoneTooTall to true if the original photo shows a plaster arch, moulding or ornament above the fireplace and that decoration is missing, erased or painted over in the design, even when the stone itself stops low. Set stoneTooTall to false only when the stone stops at about mantel height and the wall above, including any plaster arch or ornament, stays as in the original photo. WIDTH: The half-wall stone must stay on the existing fireplace surround and chimney breast. Set stoneTooWide to true if the stone spreads sideways onto the adjacent painted walls beyond the left or right edge of the existing fireplace surround, or if the stone band is clearly wider than the existing fireplace. Set stoneTooWide to false when the stone stays within the width of the existing fireplace surround."
      : "";
    const frameCheck = shelves
      ? "SHELVES: Exactly two short horizontal floating shelves must be drawn, stacked one directly above the other and centred over the middle of the fireplace on the open wall above the stone. Set shelvesCropped to true if either shelf is cut off by the left or right edge of the photo. Set shelvesCropped to false when both shelves are entirely inside the frame. Set shelvesWrong to true if there are three or more shelves, including a lower shelf split into a left board and a right board, only one shelf, shelves side by side, or if a shelf touches, crosses, overlaps or covers a plaster arch, plaster ornament, centre finial or plaster moulding. Shelves that sit below the arch and above the tip of the centre finial, with painted wall between the shelf and the plaster, are clear of the plaster. Set shelvesWrong to false only when there are exactly two stacked shelves, centred above the stone, fully clear of the plaster decoration."
      : "";
    const extraFlags = [keepInnerFrame ? '"surroundChanged":false' : "", hearthCheck ? '"hearthUnchanged":false' : "", half ? '"stoneTooTall":false' : "", half ? '"stoneTooWide":false' : "", shelves ? '"shelvesCropped":false' : "", shelves ? '"shelvesWrong":false' : ""].filter(Boolean);
    const flagTail = extraFlags.length ? "," + extraFlags.join(",") : "";
    const json = keepFirebox
      ? '{"passed":false,"critique":"one sentence","missingAccents":[],"extraFeatures":[],"fireboxChanged":false' + flagTail + '}'
      : '{"passed":false,"critique":"one sentence","missingAccents":[],"extraFeatures":[]' + flagTail + '}';
    const failMore = [
      hearthCheck ? "if the ordered hearth was not replaced with the new slab" : "",
      half ? "if the half-wall stone runs well above mantel height" : "",
      half ? "if the half-wall stone spreads sideways onto the adjacent walls" : "",
      shelves ? "if a floating shelf is cut off by the edge of the photo" : "",
      shelves ? "if there are not exactly two stacked shelves, or if a shelf overlaps plaster decoration" : "",
    ].filter(Boolean);
    const failTail = failMore.length ? ", " + failMore.join(", ") : "";
    return [
      "You are checking an indoor fireplace concept against the original photo.",
      `The concept was supposed to reface only the existing fireplace, same size and position: ${areas}.`,
      indoorTimberCheck(input),
      fireboxCheck,
      surroundCheck,
      hearthCheck,
      heightCheck,
      frameCheck,
      hearth && input.hearthKind !== "none"
        ? "The room, furniture, floors, walls, lighting, and camera should still match the original photo, except for the new hearth slab."
        : "The room, furniture, floors, walls, lighting, and camera should still match the original photo.",
      `Pass only if the fireplace stone matches that area and colour, and the timber rule above is met${passExtra}.`,
      `Fail if the fireplace moved or grew into a new wall, if the room, furniture, floors, walls, lighting, or camera changed, if grass, plants, or outdoor paving appeared, if the stone colour is clearly wrong, or if ordered timber is missing or unordered timber was added${failExtra}${failTail}.`,
      "Return JSON only:",
      json,
    ].filter(Boolean).join("\n");
  }
  const pieces = resolvedPieces(input);
  const look = paletteLook(input.palette);
  const colours = pieces.map((piece) => `${piece.label} / ${piece.stoneLabel}: ${piece.colour}`).join("; ");
  const warm = look?.override ? false : paletteIsWarm(input.palette) || (pieces.some((piece) => piece.family === "warm") && !pieces.some((piece) => piece.family === "dark"));
  const colourRule = look?.override
    ? `${look.check} Set colourMatches to false when it does not.`
    : warm
    ? "The dominant hardscape colour must match the warm family: golden buff, tan, honey, or brown. Dark grey, charcoal, or black stone is a failure. Set colourMatches to false when the stone reads charcoal or black."
    : pieces.some((piece) => piece.family === "dark")
      ? "A dark charcoal stone that looks medium or light grey is a failure. Set colourMatches to false when a dark stone was lightened."
      : "The dominant hardscape colour must match the named family. Set colourMatches to false when it does not.";

  const stepRequested = hasKind(pieces, "steps") || input.timberAccents.includes("timber_steps");
  const stepPlacementNamed = notesSpecifyStepPlacement(input.notes);
  // Keep ordered stone steps in this list. Filtering every "step" also dropped them, so a combined design looked like the steps had not been ordered.
  const required = requiredFeatures(input).filter((item) => item !== "timber steps");
  // Timber steps are a hard requirement: existing brick or concrete steps in the photo must not satisfy them.
  if (input.timberAccents.includes("timber_steps") && !stepPlacementNamed) {
    required.push("new cedar timber steps with wood treads and risers (existing brick, concrete, or stone steps in the original photo do not count)");
  }
  const sizes = pieces.map((piece) => sizeOf(piece, input, pieces).check).join("; ");
  const flagstone = pieces.some((piece) => isFlagstoneSurface(piece, pieces));
  const flight = orderedStepFlight(input);
  const allowed = supportingAllowances(input, pieces);
  const treadCount = expectedStepCount(input);
  const orderedSteps = stepRequested
    ? ` These steps were ordered: do not put them in extraFeatures or say they were not requested. A clearly wrong count, or treads with no vertical risers, belongs in missingFeatures.${treadCount ? ` Count the horizontal treads and set treadCount to that integer. Exactly ${treadCount} treads were ordered, so ${Math.max(0, treadCount - 1)} or ${treadCount + 1} is a failure.` : " Set treadCount to null when no new flight was drawn."}`
    : "";

  const checks = [
    required.length > 0
      ? `REQUIRED — each of these was ordered and must be newly added and clearly visible in image 2: ${required.join("; ")}. List every one that is missing, cut off, or too small to recognise in missingFeatures. Never report an ordered item as extra or not requested.`
      : "",
    `NOT REQUESTED — none of these should be newly added: ${joinList(unrequestedFeatures(input), "or")}. Anything already in the original photo does not count. List anything else newly added in extraFeatures, including a separate patio, extra paving or gravel, a planting bed that was not ordered, or a structure that was not ordered. Do not list an ordered project${allowed ? ", and do not list a supporting element from ALLOWED" : ""}.`,
    allowed ? `ALLOWED — ${allowed}.` : "",
    `SIZE — judge real size from doors (about 7 ft tall), windows, fence boards, and chairs (about 2 ft wide). Expected: ${sizes}. Set sizeMatches to false when a piece is less than about half or more than about double its expected size, or covers most of the yard, and name it in sizeNote.`,
    flagstone
      ? "SHAPE — the new flagstone must be irregular, random puzzle-shaped pieces with varied joints. If it reads as square or rectangular tiles, pavers, or a grid, set flagstoneIsTile to true."
      : "There is no new flagstone surface. Set flagstoneIsTile to false.",
    hasKind(pieces, "firepit")
      ? "FIRE PIT — it must be built of stone: stone walls and a stone cap. A metal, steel, or wire bowl, a fire ring kit, a gas table, or a portable pit is a failure: set firePitIsMetal to true."
      : "There is no fire pit. Set firePitIsMetal to false.",
    pathCheck(input, pieces),
    hasKind(pieces, "veneer")
      ? "VENEER — stone veneer covers only the named section: a low base band, one entry or accent section, or the chimney or columns. Fail if the whole house wall or façade is clad."
      : "",
    stepRequested
      ? (stepPlacementNamed
        ? `STEPS — the homeowner named where the steps go. They must appear there${flight ? ` as ${flight}` : ""}, not on top of the patio.${orderedSteps} If missing, list them in missingFeatures. Set stepsOmitted to false.`
        : `STEPS — steps should appear at a door, deck, porch, stoop, or slope.${flight ? ` Draw ${flight}.` : ""}${orderedSteps} Only when the photo has none of those may they be left out: then set stepsOmitted to true. If such a spot is visible and the steps are missing, list them in missingFeatures. Steps stacked on top of or in the middle of the patio are a failure: set stepsOnPatio to true.`)
      : "STEPS were not requested. Set stepsOmitted and stepsOnPatio to false. Set treadCount to null. If new steps appear, list them in extraFeatures.",
    input.timberAccents.includes("pergola")
      ? (hasKind(pieces, "patio")
        ? "A pergola stands on the patio with an open slatted roof and sky between the rafters."
        : "A pergola stands on a small stone pad or footing with an open slatted roof and sky between the rafters. That pad is part of the pergola, not an extra patio, and must not be listed in extraFeatures.")
      : "",
    input.timberAccents.includes("gazebo")
      ? (hasKind(pieces, "patio")
        ? "A gazebo stands on the patio with a solid roof."
        : "A gazebo stands on a small stone pad or footing with a solid roof. That pad is part of the gazebo, not an extra patio, and must not be listed in extraFeatures.")
      : "",
    input.timberAccents.includes("timber_bench") ? "A timber bench has no new stone plinth or pad of its own." : "",
    `COLOUR — must match: ${colours}. ${colourRule}`,
    "KEEP — the house, fence, trees, sky, and chairs still match the original photo. A tidy green lawn on former bare dirt is expected and is not a failure.",
  ].filter(Boolean);

  return `You are checking a backyard design concept. The first image is the original photo. The second image is the edit.
Notes from the homeowner: ${input.notes.trim() || "none"}.
${checks.join("\n")}

Pass only if nothing required is missing, nothing unrequested was added, and the size, shape, fire pit, path, stray stone, and colour checks all pass. An allowed supporting element is not unrequested.
Return JSON only:
{"passed":false,"missingFeatures":[],"extraFeatures":[],"sizeMatches":true,"sizeNote":"","flagstoneIsTile":false,"firePitIsMetal":false,"pathEndsAtFence":false,"strayStone":false,"colourMatches":true,"stepsOmitted":false,"stepsOnPatio":false,"treadCount":null,"critique":"one sentence"}`;
}

function pathCheck(input: ConceptPromptInput, pieces: PromptPiece[]): string {
  const padNote = structureNeedsOwnPad(input, pieces)
    ? " A pad or footing directly under a gazebo, pergola, or kitchen is part of that structure, not a stray stub."
    : "";
  const stray = `A small stone stub or fragment apart from the listed patio, path, and steps is a failure, including a stub beside the porch steps: set strayStone to true.${padNote} Otherwise set strayStone to false.`;
  if (!hasKind(pieces, "path") && !hasKind(pieces, "patio")) {
    return "There is no pathway. Set pathEndsAtFence to false. Set strayStone to false.";
  }
  if (!hasKind(pieces, "path")) {
    return `There is no pathway. Set pathEndsAtFence to false. PATIO — one patio, out in the yard or clearly connected to the house, deck, or porch, not hugging the porch steps. ${stray}`;
  }
  if (notesSpecifyPathLayout(input.notes)) {
    return `PATH — the homeowner's notes say where the path goes. Accept that route exactly, including a shed, a fence, a gate, or any other place they named. Do not fail a path for ending at a shed, fence, or gate when the notes asked for it. Set pathEndsAtFence to false when the path follows the notes. Set pathEndsAtFence to true only when it dead-ends at a fence or boundary with no gate and the notes did not ask for that. ${stray}`;
  }
  const destinations = pathDestinations(input, pieces);
  const route = destinations.length
    ? `It may start at the house, deck, door, or pad edge, or at a shed or outbuilding door, and it must reach ${joinList(destinations)}. A connection from a shed to ${joinList(destinations)} is correct: do not fail it.`
    : "It starts at the house, deck, door, or pad edge and follows a gentle curve to a side gate, a shed or outbuilding door, a seating area, an existing tree or bed, or a small landing. Do not fail it for skipping a patio or a fire pit, because none was requested.";
  const patio = hasKind(pieces, "patio")
    ? " PATIO — one patio, out in the yard or clearly connected to the house, deck, or porch, not hugging the porch steps."
    : "";
  return `PATH — a strip about 4 feet wide with lawn or planting on both long sides. ${route} Set pathEndsAtFence to true only when the path dead-ends at a fence or boundary with no gate. Set pathEndsAtFence to false when it reaches a shed, a gate, or another real destination.${patio} ${stray}`;
}
