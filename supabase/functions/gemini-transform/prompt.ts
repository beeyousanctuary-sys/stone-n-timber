// Server-built design prompt. The edge function owns this text.
// The browser sends the same fields and may attach a copy for a function
// that has not been redeployed yet.

import { paletteIsWarm, paletteLook, resolveStoneColour } from "./stoneColour.ts";
import { notesSpecifyStepPlacement } from "./stepPlacement.ts";

export type PromptCraftMode = "stone" | "harmony" | "timber";
export type PromptDesignMode = "auto" | "custom";

export interface PromptPiece {
  label: string;
  sqft: number;
  stoneLabel: string;
  colour: string;
  stepCount?: number;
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
  coverage?: string;
  ceiling?: string;
  indoorStyle?: string;
  hearthKind?: string;
  mantelStyle?: string;
  firebox?: string;
  existingFire?: boolean;
}

const ACCENT_LABEL: Record<string, string> = {
  pergola: "pergola",
  gazebo: "gazebo",
  privacy_screen: "cedar privacy screen",
  timber_steps: "timber steps",
  timber_bench: "timber bench",
  timber_mantel: "timber mantel",
};

function dollars(n: number): string {
  const rounded = Math.round(n).toString();
  return `$${rounded.replace(/\B(?=(\d{3})+(?!\d))/g, ",")}`;
}

function footprintSentence(sqft: number, label: string): string {
  if (/path/i.test(label)) {
    const length = Math.max(6, Math.round(Math.max(1, sqft) / 4));
    return `${sqft} square feet is a separate walk 4 feet wide and ${length} feet long, within 3 to 4 feet wide. Lawn or planting shows on both long sides. It starts at the house, deck, or entry and stops at the patio or the fire pit. It is not a line to the back fence.`;
  }
  const side = Math.max(4, Math.round(Math.sqrt(Math.max(sqft, 1))));
  return `${sqft} square feet is about ${side} by ${side} feet. That is a portion of the yard, not the whole enclosure.`;
}

function outdoorWood(input: ConceptPromptInput): string {
  const species = (input.timberType || "Western red cedar").replace(/live-edge\s+/gi, "").replace(/\s+/g, " ").trim() || "Western red cedar";
  return `${species}, finished ${input.timberTone || "natural cedar"}`;
}

function sizeOf(input: ConceptPromptInput, accent: string): { widthFt?: number; lengthFt?: number; heightFt?: number; count?: number } | undefined {
  return input.timberSizes?.[accent];
}

function areaPhrase(size: { widthFt?: number; lengthFt?: number } | undefined): string {
  if (!size?.widthFt || !size.lengthFt) return "";
  return `approximately ${size.widthFt} by ${size.lengthFt} feet`;
}

function accentLines(input: ConceptPromptInput): string {
  const wood = outdoorWood(input);
  const lines: string[] = [];
  for (const accent of input.timberAccents) {
    const size = sizeOf(input, accent);
    if (accent === "pergola") {
      const phrase = areaPhrase(size);
      const named = phrase ? `cedar pergola, ${phrase}` : "pergola";
      lines.push(
        `A ${named} in ${wood}: posts, beams, and an open slatted roof. Sky must show between the rafters. It is not a gazebo and it has no solid roof. The posts stand on the new stone, not on bare soil. It has to be obvious in the frame. Do not roof the whole yard.`,
      );
    } else if (accent === "gazebo") {
      const phrase = areaPhrase(size);
      const named = phrase ? `cedar gazebo, ${phrase}` : "gazebo";
      lines.push(
        `A modest ${named} in ${wood}: a pavilion with a solid roof you cannot see the sky through. It is not a pergola and it does not have an open slatted roof. It sits on the new stone, not on bare soil. It has to be clearly visible, at a normal backyard size.`,
      );
    } else if (accent === "privacy_screen") {
      const phrase = size?.lengthFt
        ? (size.heightFt
          ? `approximately ${size.lengthFt} feet long and ${size.heightFt} feet tall`
          : `approximately ${size.lengthFt} feet long`)
        : `about ${input.privacyScreenLf} feet long and about 6 feet tall`;
      lines.push(
        `A cedar privacy screen, ${phrase}, in ${wood}, along one edge of the stone. It has to be clearly visible. Leave the existing fence in place unless the notes say to replace it.`,
      );
    } else if (accent === "timber_steps") {
      const count = size?.count || input.timberStepCount;
      const named = size?.count ? `cedar steps, approximately ${count} steps` : `${count} steps`;
      lines.push(
        `A short run of ${named} in ${wood}, only at a real grade change or a logical entry, connecting to the stone. Never place them on top of or in the middle of the patio. If no sensible spot is visible and the notes do not say where they go, omit them from the picture. Do not build a grand staircase.`,
      );
    } else if (accent === "timber_bench") {
      const named = size?.lengthFt ? `cedar bench, approximately ${size.lengthFt} feet long` : "bench";
      lines.push(
        `A ${named} in ${wood}, clearly visible, facing the fire pit when there is one, otherwise facing the view. If a patio is listed, set the bench on that patio. If not, set it on the existing ground. Do not block a door or a gate. Do not add a stone plinth, knee wall, paved pad, or any other stone structure under or around the bench. Any footing is hidden and is not new stonework.`,
      );
    } else {
      lines.push(`A clearly visible ${ACCENT_LABEL[accent] ?? accent} in ${wood}, built with the stone.`);
    }
  }
  return lines.map((line) => `- ${line}`).join("\n");
}

function hasPiece(pieces: { label: string }[], pattern: RegExp): boolean {
  return pieces.some((piece) => pattern.test(piece.label));
}

function placement(label: string, pieces: { label: string }[], notes = ""): string {
  const key = label.toLowerCase();
  if (key.includes("veneer")) {
    if (key.includes("chimney") || key.includes("column")) {
      return "Apply thin stone veneer ONLY to the chimney, or to the columns and posts already in the photo. Do not cover the house walls, windows, doors, roof, or the rest of the siding. Do not clad the whole façade.";
    }
    if (key.includes("wainscot") || key.includes("trim") || key.includes("bottom")) {
      return "Apply thin stone veneer ONLY as a low band along the base of the house, about waist height or lower. Do not cover the windows, doors, roof, or the siding above that band. Do not clad the whole wall or façade.";
    }
    return "Apply thin stone veneer ONLY to one accent section or the entry, a single portion of the wall. Do not cover the whole house wall or façade. Leave the windows, doors, roof, and the siding elsewhere unchanged.";
  }
  if (key.includes("pathway") || key.includes("path")) {
    return "Lay a walkway about 4 feet wide, and no wider than 4 feet, with lawn or planting on both long sides so it stays separate from the patio. It MUST start at the house, the deck, the back door, the back steps, or a visible gate (the near edge of the photo, where the camera is standing) and lead to the patio and the fire pit. It never dead-ends at a fence, a property line, a blank wall, a lawn, or nothing. Do not run it straight to the neighbour's fence. A fence is a destination only when a gate is already visible there. Do not widen it into a patio, and do not add extra paving where it meets a patio.";
  }
  if (key.includes("wall")) {
    return "Build one low stone wall along the slope or the fence. Keep it under about 4 feet tall. Do not terrace the whole yard.";
  }
  if (key.includes("step")) {
    if (notesSpecifyStepPlacement(notes)) {
      return "Follow the homeowner notes for where to place this flight (treads and risers, about 4 feet wide). The flight should meet the edge of the patio or the landing, not sit on the paving. NEVER stack steps on top of the patio or in the middle of the patio surface.";
    }
    return "Place stone steps ONLY at a real grade change or a logical entry: from a house door, deck, or stoop down to the patio or yard. The flight should meet the edge of the patio or the landing, not sit on the paving. NEVER stack steps on top of the patio or in the middle of the patio surface. If the yard is flat and there is no door, deck, or other sensible change in level, omit the steps from the picture rather than inventing a flight that does not fit.";
  }
  if (key.includes("fireplace")) {
    return "Build one outdoor fireplace against the house or the fence. Do not clad an entire wall unless the square footage needs it.";
  }
  if (key.includes("fire")) {
    if (hasPiece(pieces, /patio/i)) {
      return "Build one stone fire pit on the patio, about 3 metres clear of the house, fences, and trees, and reachable from the path. Do not put it on the pathway. Do not add a separate stone apron or pad. The patio is the base.";
    }
    return "There is no patio. Build one stone fire pit and a surround pad of the requested size as its paved base. Leave the ground beyond that pad bare.";
  }
  if (key.includes("garden") || key.includes("bed")) {
    return "Build stone-edged beds along the fence or the house. Do not pave the ground between them.";
  }
  if (key.includes("kitchen")) {
    return "Build one outdoor kitchen against the house wall or the fence. Do not place it in the middle of the yard.";
  }
  return "Lay the patio against the house or the main exit, such as the back door or the back steps. Do not float it in the middle of the lawn and do not push it against the neighbour's fence. It is one pad of the named size, not wall-to-wall across the yard.";
}

function layoutRules(input: ConceptPromptInput, pieces: { label: string }[]): string {
  const notesFirst = input.notes.trim()
    ? "Homeowner notes may change the arrangement only when they still leave a walkable path. They never send a path into a fence, a property line, or a blank wall unless they name a gate that is visible in the photo."
    : "There are no homeowner notes to override this layout.";
  const lines = [
    "HARD LAYOUT CONSTRAINTS — follow these before any other instruction:",
    "The camera is at the house, deck, or entry. That near edge is where people enter the yard. The wood fence across the back is the neighbour's boundary, not a destination.",
    "Arrange the pieces so someone can walk through the yard naturally. Keep existing trees and features. Do not block a door or a gate.",
    notesFirst,
    hasPiece(pieces, /patio/i)
      ? "The patio sits adjacent to the house or the main exit, in the foreground, not against the back fence and not floating in the middle of the lawn."
      : "Do not add a patio unless one is listed.",
  ];
  if (hasPiece(pieces, /step/i)) {
    if (notesSpecifyStepPlacement(input.notes)) {
      lines.push("STEPS: Follow the homeowner notes for where to place the steps. Still never stack them on top of or in the middle of the patio.");
    } else {
      lines.push("STEPS: Draw 2 to 3 stone steps only where there is a real grade change or a logical entry (door, deck, or stoop down to the patio or yard). Never place them on top of or in the middle of the patio. If no sensible spot is visible in the photo, omit the steps from the picture. They remain in the estimate.");
    }
  }
  if (hasPiece(pieces, /veneer/i)) {
    lines.push("Stone veneer covers only the named section of the house. Never clad the whole wall or façade. Leave the windows, doors, roof, and the siding outside that section unchanged. Do not pave the yard for the veneer.");
  }
  if (hasPiece(pieces, /path/i)) {
    lines.push("A pathway must connect meaningful points. It is about 4 feet wide with lawn on both long sides. It starts at the house door, the deck, the back steps, or a visible gate and leads to the patio and the fire pit. It never dead-ends at a fence, a property line, a blank wall, a lawn, or nothing. Do not aim it at the back fence.");
  }
  if (pieces.some((piece) => /fire/i.test(piece.label) && !/fireplace/i.test(piece.label))) {
    lines.push("The fire pit sits on the patio, about 3 metres clear of the house, fences, and trees, and someone can reach it from the path without crossing a fence.");
  }
  if (input.timberAccents.includes("timber_bench")) {
    lines.push("Benches face the fire pit or the view, and they do not block a door or a gate.");
  }
  lines.push("Keep every piece at the square footage named below. Do not stretch a small path or patio across the whole yard, and do not extend a path to the fence to fill the frame.");
  return lines.join("\n");
}

function layoutRepeat(pieces: { label: string }[]): string {
  if (hasPiece(pieces, /veneer/i) && !hasPiece(pieces, /path/i) && !hasPiece(pieces, /patio/i)) {
    return "FINAL LAYOUT CHECK: Veneer stays on the named section of the house only. The rest of the wall, the windows, doors, roof, and siding match the original photo. Do not clad the whole façade.";
  }
  if (!hasPiece(pieces, /path/i)) {
    return "FINAL LAYOUT CHECK: The patio stays against the house or the main exit. Do not push the work to the back fence.";
  }
  return "FINAL LAYOUT CHECK: The path starts at the house, deck, or entry and ends at the patio and the fire pit. If the path ends at a fence, a property line, or a blank wall with no gate, the image is wrong and must be redone. Do not run the path straight to the neighbour's fence.";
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
  const paving = base.find((piece) => /patio|path/i.test(piece.label) && !/step/i.test(piece.label));
  const look = paletteLook(input.palette);
  return base.map((piece) => {
    if (piece.stoneLabel === "Match the flagstone" && paving) {
      const resolved = resolveStoneColour(paving.stoneLabel, paving.colour);
      const colour = look?.override ? look.colour : resolved.prompt;
      const display = look?.override
        ? `${paletteMaterialName(input.palette, paving.stoneLabel)} (same stone as the ${paving.label})`
        : `${paving.stoneLabel} (same flagstone as the ${paving.label})`;
      return { ...piece, stoneLabel: display, colour, family: look?.override ? familyFromPalette(input.palette, resolved.family) : resolved.family };
    }
    const resolved = resolveStoneColour(piece.stoneLabel, piece.colour);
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
        : "Take the stone from the hearth up to mantel height. Do not run it to the ceiling.";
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
  if (input.hearthKind === "flush") stoneLines.push("- Set a flush hearth slab level with the floor. Do not build a bench.");
  if (input.hearthKind === "raised") stoneLines.push("- Build a raised stone hearth bench in front of the fireplace.");
  if (!input.hearthKind || input.hearthKind === "none") stoneLines.push("- Do not add a new hearth slab.");
  const mantelWords = input.mantelStyle === "rustic"
    ? "a rustic reclaimed beam"
    : input.mantelStyle === "squared"
      ? "a clean squared beam"
      : "a live-edge timber mantel";
  const extras = [
    shelves ? "Add a pair of floating timber shelves beside the fireplace." : "",
    nooks ? "Add small built-in wood nooks in the stone." : "",
  ].filter(Boolean).join(" ");
  const timber = mantel
    ? `TIMBER: Add one timber mantel, ${mantelWords}, in ${wood}, on the existing fireplace. ${extras || "Do not add other timber."}`
    : "TIMBER: Do not add a mantel, shelf, or any other timber. This fireplace is stone only.";
  const buildOut = input.existingFire === false
    ? "There is no fireplace yet. Place the new stone where the fireplace will be built, and keep the camera unchanged."
    : "Keep the firebox opening where it already is.";
  const notes = input.notes.trim()
    ? `HOMEOWNER NOTES — follow these where they fit the fireplace: ${input.notes.trim()}`
    : "HOMEOWNER NOTES: none.";
  return [
    "Edit this exact photograph of an indoor fireplace. Produce a photorealistic design of the same camera view. Do not create a new room.",
    "",
    "SCOPE: Reface only the fireplace area named below, at the same size and position.",
    buildOut,
    input.firebox ? `The current firebox is ${input.firebox}. Do not replace the insert itself.` : "",
    ...stoneLines,
    "Keep the room, furniture, floors, walls, lighting, and camera exactly as photographed.",
    "Do not add grass, plants, outdoor paving, or any feature that was not requested.",
    "",
    timber,
    "",
    `BUDGET: This scope is estimated at ${dollars(input.estimateLow)} to ${dollars(input.estimateHigh)} CAD installed. Do not add a new fireplace, a chimney, or extra stone beyond the area named here.`,
    notes,
    "",
    "Stone should show real joints. Any mantel should show wood grain. The result must look like work a mason could quote.",
  ].join("\n");
}

export function buildConceptPrompt(input: ConceptPromptInput): string {
  if (input.setting === "indoor") return buildIndoorConceptPrompt(input);
  const pieces = resolvedPieces(input);
  const look = paletteLook(input.palette);
  const warm = look?.override ? false : paletteIsWarm(input.palette) || (pieces.some((piece) => piece.family === "warm") && !pieces.some((piece) => piece.family === "dark"));
  const stoneOnly = input.timberAccents.length === 0;
  const accentBlock = stoneOnly
    ? "TIMBER: Do not add a pergola, gazebo, deck, cedar screen, timber stairs, or timber bench. This project is stone only."
    : `TIMBER ACCENTS — each of these must be clearly visible. Do not replace the listed stone with timber, and do not add stone that is not listed.\nREQUIRED TIMBER: ${input.timberAccents.map((accent) => ACCENT_LABEL[accent] ?? accent).join(", ")}.\n${accentLines(input)}`;

  const scopeLines = pieces.map((piece) => {
    const sqft = Math.max(1, Math.round(piece.sqft || 0));
    const fireOnPatio = /fire/i.test(piece.label) && !/fireplace/i.test(piece.label) && hasPiece(pieces, /patio/i);
    const veneer = /veneer/i.test(piece.label);
    const description = fireOnPatio
      ? `- ${piece.label}: one masonry fire pit in ${piece.stoneLabel}, set on the patio. Do not pave a separate pad around it. ${placement(piece.label, pieces, input.notes)}`
      : veneer
        ? `- ${piece.label}: about ${sqft} square feet of thin stone veneer in ${piece.stoneLabel}. This is cladding on the house, not a patio. ${placement(piece.label, pieces, input.notes)}`
        : /step/i.test(piece.label)
          ? `- ${piece.label}: a short flight of steps (about ${sqft} square feet of treads and risers is estimated) in ${piece.stoneLabel}. ${notesSpecifyStepPlacement(input.notes) ? "Show at least 2 to 3 steps clearly in the place the notes describe." : "Show 2 to 3 steps only if a sensible entry or grade change is visible."} ${placement(piece.label, pieces, input.notes)}`
          : `- ${piece.label}: about ${sqft} square feet in ${piece.stoneLabel}. ${footprintSentence(sqft, piece.label)} ${placement(piece.label, pieces, input.notes)}`;
    const lock = look?.override
      ? `COLOUR LOCK: The ${piece.label} must show ${piece.colour} Every stone in this piece follows that palette, not a single catalogue stone colour.`
      : piece.family === "dark" && !warm
      ? `COLOUR LOCK: The ${piece.label} is ${piece.stoneLabel}. Every stone in this piece is ${piece.colour}. If that colour is dark charcoal or nearly black, keep it dark charcoal, almost black. Do not lighten it to a medium grey or a pale grey.`
      : warm
        ? `COLOUR LOCK: The ${piece.label} is ${piece.stoneLabel}. Every stone in this piece is ${piece.colour}. No dark grey, charcoal, or black stone on this piece.`
        : `COLOUR LOCK: The ${piece.label} is ${piece.stoneLabel}. Every stone in this piece is ${piece.colour}. Do not substitute a different colour family.`;
    return [
      description,
      `  ${lock}`,
    ].join("\n");
  });
  const familyColourLine = warm
    ? "Warm buff palette. The patio, pathway, and fire pit are warm golden buff, tan and brown, with mica sparkle where the stone is mica sandstone. No dark grey, charcoal, or black stone."
    : pieces.some((piece) => piece.family === "dark")
      ? "Hold the named stone colour. A dark charcoal patio stays nearly black, not a lighter grey."
      : "Hold the named stone colour on every piece. Do not substitute a different colour family.";
  const colourLine = look?.override
    ? `COLOUR: ${look.colour} This applies to every stone piece, including steps, walls and veneer, whichever stone name is listed.`
    : look
      ? `COLOUR: ${look.colour} ${familyColourLine}`
      : `COLOUR: ${familyColourLine}`;
  const overlapNote = hasPiece(pieces, /patio/i) && hasPiece(pieces, /path/i)
    ? "The pathway is its own walk. Do not add extra stone along the patio edge, and do not merge the path into a larger patio."
    : "";

  const notes = input.notes.trim()
    ? `HOMEOWNER NOTES — follow these where they fit the pieces above: ${input.notes.trim()}`
    : "HOMEOWNER NOTES: none.";

  return [
    "Edit this exact photograph. Produce a photorealistic design concept of the same camera view. Do not create a new scene, a new house, or a bird's-eye plan.",
    "",
    layoutRules(input, pieces),
    "",
    "SCALE: Judge size from objects already in the photo. A patio chair is about 2 feet wide. A fence panel is about 6 to 8 feet wide. A door is about 7 feet tall. A concrete slab edge is a hard line you can measure against. When this photo shows a wood fence, chairs, and a concrete edge, use those. Do not assume the stone covers every foot of ground you can see.",
    "",
    "SCOPE: Build only the pieces listed. Do not add stone beyond those areas.",
    colourLine,
    ...scopeLines,
    overlapNote,
    "Do not pave, gravel, or add paths or other hardscape on the rest of the yard.",
    "LAWN: Where the ground outside the new stone is bare dirt, dust, or patchy worn grass, turn it into healthy, neatly mown green lawn and tidy the edges where that lawn meets the stone, concrete, and fence. Keep the lawn subtle and realistic. Do not add gardens, shrubs, flower beds, or any other planting.",
    "Leave the house, fence, trees, sky, camera angle, and existing objects such as chairs exactly as photographed. Do not remove chairs or other objects unless they sit inside the new footprint. If one is in the way, move it to the edge of the new stone.",
    "",
    `BUDGET: This scope is estimated at ${dollars(input.estimateLow)} to ${dollars(input.estimateHigh)} CAD installed. Match that budget. Do not add extra patios, walls, kitchens, fireplaces, or structures beyond what is listed here.`,
    "",
    accentBlock,
    "",
    layoutRepeat(pieces),
    input.extraMaterials?.trim() ? `MATERIALS: ${input.extraMaterials.trim()}` : "",
    notes,
    "",
    stoneOnly
      ? "Keep the same camera, season, and lighting of the original photo. Stone should show real joints and thickness, in the colour named above. Do not add a pergola, gazebo, screen, or bench. The result must look like a build a mason could quote, not a full-yard renovation."
      : "Keep the same camera, season, and lighting of the original photo. Stone should show real joints and thickness, in the colour named above. Any timber should show grain, posts, and metal fasteners. A pergola, if listed, has an open slatted roof and stands on the new stone, not on bare soil. A gazebo, if listed, has a solid roof and stands on the new stone, not on bare soil. A timber bench, if listed, sits on the listed patio or the existing ground and does not get a stone base. The result must look like a build a mason could quote, not a full-yard renovation.",
  ].filter((line) => line !== undefined).join("\n");
}

const FEATURE_WORDS: [RegExp, string][] = [
  [/step/i, "stone steps (2 to 3 visible treads and risers)"],
  [/kitchen/i, "the outdoor kitchen island"],
  [/fireplace/i, "the outdoor fireplace"],
  [/fire(?!place)/i, "the fire pit"],
  [/garden|bed/i, "the stone garden beds"],
  [/wall/i, "the low stone retaining wall"],
  [/path/i, "the stone pathway"],
  [/patio/i, "the stone patio"],
];

/** Every selected stone feature, so the checker can send back a render that left one out. */
export function requiredFeatures(input: ConceptPromptInput): string[] {
  const found: string[] = [];
  for (const piece of piecesOf(input)) {
    const hit = FEATURE_WORDS.find(([pattern]) => pattern.test(piece.label));
    if (hit && !found.includes(hit[1])) found.push(hit[1]);
  }
  for (const accent of input.timberAccents) {
    const label = ACCENT_LABEL[accent] ?? accent;
    if (!found.includes(label)) found.push(label);
  }
  return found;
}

export function buildScopeCritiquePrompt(input: ConceptPromptInput): string {
  if (input.setting === "indoor") {
    const pieces = piecesOf(input);
    const mantel = input.craftMode === "harmony" && input.timberAccents.includes("timber_mantel");
    const areas = pieces.map((piece) => `${piece.label} about ${Math.round(piece.sqft)} sq ft in ${piece.stoneLabel}`).join(", ");
    return `You are checking an indoor fireplace concept against the original photo.
The concept was supposed to reface only the existing fireplace, same size and position: ${areas}.
${mantel ? "A timber mantel must be visible on that fireplace." : "No mantel or other timber should be added."}
The room, furniture, floors, walls, lighting, and camera should still match the original photo.
Pass only if the fireplace stone matches that area and colour, and the mantel rule above is met.
Fail if the fireplace moved or grew into a new wall, if the room, furniture, floors, walls, lighting, or camera changed, if grass, plants, or outdoor paving appeared, or if the stone colour is clearly wrong.
Return JSON only:
{"passed":true,"critique":"one sentence","missingAccents":[]}`;
  }
  const pieces = resolvedPieces(input);
  const look = paletteLook(input.palette);
  const required = input.timberAccents.length > 0
    ? input.timberAccents.map((accent) => ACCENT_LABEL[accent] ?? accent).join(", ")
    : "none";
  const colours = pieces.map((piece) => `${piece.label} / ${piece.stoneLabel}: ${piece.colour}`).join("; ");
  const areas = pieces.map((piece) => `${piece.label} about ${Math.round(piece.sqft)} sq ft`).join(", ");
  const warm = look?.override ? false : paletteIsWarm(input.palette) || (pieces.some((piece) => piece.family === "warm") && !pieces.some((piece) => piece.family === "dark"));
  const colourRule = look?.override
    ? `${look.check} Set colourMatches to false when it does not.`
    : warm
    ? "The dominant hardscape colour must match the warm family: golden buff, tan, honey, or brown. Dark grey, charcoal, or black stone is a failure. Set colourMatches to false when the stone reads charcoal or black."
    : pieces.some((piece) => piece.family === "dark")
      ? "A dark charcoal stone that looks medium or light grey is a failure. Set colourMatches to false when a dark stone was lightened."
      : "The dominant hardscape colour must match the named family. Set colourMatches to false when it does not.";
  const pathCheck = hasPiece(pieces, /path/i)
    ? `Answer this explicitly: does the path end at a fence or boundary without a gate? If yes, set pathEndsAtFence to true and passed to false.
Fail if a pathway does not connect two features or an entry, such as a door, steps, a gate, the patio, or the fire pit, or if the path dead-ends at a fence, a lawn, or empty ground.
The path must start at the house, deck, or entry (the near edge of the original photo) and lead to the patio and the fire pit.
The path must be a narrow strip about 4 feet wide with lawn or planting on both long sides, not merged into the patio.`
    : "There is no pathway. Set pathEndsAtFence to false.";
  const veneerCheck = hasPiece(pieces, /veneer/i)
    ? "Stone veneer must cover only the named section: a low base band, one entry or accent section, or the chimney or columns. Fail if the whole house wall or façade is clad. Windows, doors, the roof, and the siding outside that section must still match the original photo."
    : "";
  const featureCheck = requiredFeatures(input);
  const structureCheck = [
    input.timberAccents.includes("pergola")
      ? "A pergola must be present on the new stone with an open slatted roof and sky between the rafters. Fail if it is missing or has a solid roof."
      : "",
    input.timberAccents.includes("gazebo")
      ? "A gazebo must be present on the new stone with a solid roof. Fail if it is missing or open-slatted like a pergola."
      : "",
    !input.timberAccents.length
      ? "No pergola, gazebo, cedar screen, timber stairs, or timber bench should be visible."
      : "",
  ].filter(Boolean).join("\n");

  const stepRequested = hasPiece(pieces, /step/i) || input.timberAccents.includes("timber_steps");
  const stepPlacementNamed = notesSpecifyStepPlacement(input.notes);
  const featuresWithoutSteps = featureCheck.filter((item) => !/step/i.test(item));
  const featureRule = featuresWithoutSteps.length > 0
    ? `REQUIRED FEATURES — each must be clearly visible in the edit: ${featuresWithoutSteps.join("; ")}. List every one that is not visible in missingAccents and set passed to false.`
    : "";
  const stepsRule = stepRequested
    ? (stepPlacementNamed
      ? "STEPS: The homeowner named where the steps should go. They must appear there, with 2 to 3 visible treads and risers, and must not sit on top of or in the middle of the patio. If they are missing or stacked on the patio, set passed to false, set stepsOnPatio if they are on the patio, and mention them in missingAccents. Set stepsOmitted to false."
      : "STEPS: Steps may be omitted when the photo has no real grade change and no logical entry (door, deck, or stoop down to the patio or yard). If they are omitted for that reason, set stepsOmitted to true and do not fail for missing steps. If steps are drawn, they must sit at that entry or grade change, never on top of or in the middle of the patio. If they are stacked on the patio, set stepsOnPatio to true, stepsOmitted to false, and passed to false.")
    : "STEPS were not requested. Set stepsOmitted to false and stepsOnPatio to false.";
  return `You are checking a backyard design concept. The first image is the original photo. The second image is the edit.
The concept was supposed to add: ${areas}.
Stone colour must match: ${colours}. ${colourRule}
The house, fence, trees, sky, and chairs should still match the original photo. A tidy green lawn on former bare dirt is expected and is not a failure.
Required timber pieces that must be visible: ${required}. A pergola or gazebo stands on the new stone. A timber bench may sit on the listed patio or the existing ground, and must not have a new stone plinth or pad of its own.
Notes: ${input.notes.trim() || "none"}.

Pass only if the new stone matches those areas, the dominant hardscape colour matches the palette family, the path does not end at a fence, and every required timber piece is visible.
Fail if the yard was paved wall to wall, if the whole house façade was clad in stone, if the house, fence, trees, sky, or chairs were changed, if extra plants, paths, or structures were added, if a stone apron or pad was added around a fire pit that already sits on a patio, if a stone base was added for a timber bench, if a required timber piece is missing, if a pergola or gazebo stands on bare soil, or if the stone colour is clearly wrong.
${pathCheck}
${veneerCheck}
${featureRule}
${stepsRule}
${structureCheck}

Return JSON only:
{"passed":false,"pathEndsAtFence":false,"colourMatches":true,"stepsOmitted":false,"stepsOnPatio":false,"critique":"one sentence","missingAccents":[]}`;
}
