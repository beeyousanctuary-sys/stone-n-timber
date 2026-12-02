// Server-built design prompt. The edge function owns this text.
// The browser sends the same fields and may attach a copy for a function
// that has not been redeployed yet.

import { paletteIsWarm, resolveStoneColour } from "./stoneColour.ts";

export type PromptCraftMode = "stone" | "harmony" | "timber";
export type PromptDesignMode = "auto" | "custom";

export interface PromptPiece {
  label: string;
  sqft: number;
  stoneLabel: string;
  colour: string;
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
    const length = Math.max(8, Math.round(sqft / 3.5));
    return `${sqft} square feet is a separate walkway strip about 3 to 4 feet wide and about ${length} feet long, with lawn or planting on both sides. It is narrower than the patio and is not a part of the patio.`;
  }
  if (/step/i.test(label)) {
    const count = Math.max(2, Math.round(sqft / 8));
    return `${sqft} square feet is a flight of about ${count} stone steps. Each step has its own thick tread and a visible riser. It is not a flat pad and not a single slab.`;
  }
  const side = Math.max(4, Math.round(Math.sqrt(Math.max(sqft, 1))));
  return `${sqft} square feet is about ${side} by ${side} feet. That is a portion of the yard, not the whole enclosure.`;
}

function accentLines(input: ConceptPromptInput): string {
  const wood = `${input.timberType || "Western red cedar"}, finished ${input.timberTone || "natural cedar"}`;
  const lines: string[] = [];
  for (const accent of input.timberAccents) {
    if (accent === "pergola") {
      lines.push(
        `A ${wood} pergola and nothing else for this accent: posts, beams, and an open slatted roof. Sky or trees must show through the gaps between the rafters. No shingles, no solid ceiling, and no closed pitched roof. This is not a gazebo. The posts stand on the new stone, not on bare soil. It has to be obvious in the frame. Do not roof the whole yard.`,
      );
    } else if (accent === "gazebo") {
      lines.push(
        `A modest ${wood} gazebo and nothing else for this accent: a freestanding shelter with a solid pitched roof, shingles or a closed ceiling, so the sky does not show through the roof. It may have low railings. This is not a pergola and must not have an open slatted roof. It sits on the new stone, not on bare soil. It has to be clearly visible, at a normal backyard size.`,
      );
    } else if (accent === "privacy_screen") {
      lines.push(
        `A ${wood} privacy screen about ${input.privacyScreenLf} feet long and about 6 feet tall, along one edge of the stone. It has to be clearly visible. Leave the existing fence in place unless the notes say to replace it.`,
      );
    } else if (accent === "timber_steps") {
      lines.push(
        `A short run of ${input.timberStepCount} ${wood} steps, clearly visible in the foreground, connecting the deck to the stone or the stone to the lawn. Each tread is wood, with open risers or wood risers. Even if the ground looks level, the steps must still be in the frame. Do not substitute a bench, and do not build a grand staircase.`,
      );
    } else if (accent === "timber_mantel") {
      lines.push(
        `One ${wood} mantel shelf on the fireplace, with visible wood grain. It is timber, not a stone lintel. Do not add a pergola or a gazebo.`,
      );
    } else if (accent === "timber_bench") {
      lines.push(
        `A ${wood} bench, clearly visible, facing the fire pit when there is one, otherwise facing the view. If a patio is listed, set the bench on that patio. If not, set it on the existing ground. Do not block a door or a gate. Do not add a stone plinth, knee wall, paved pad, or any other stone structure under or around the bench. Any footing is hidden and is not new stonework.`,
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

function placement(label: string, pieces: { label: string }[]): string {
  const key = label.toLowerCase();
  if (key.includes("pathway") || key.includes("path")) {
    return "Draw a visibly separate walkway strip about 3 to 4 feet wide, with lawn or planting on both sides for its whole length. It starts at the house, the deck, the back door, the back steps, or the concrete edge in the foreground (or a visible gate) and ends at the patio. It never dead-ends at a fence, a property line, a blank wall, a lawn, or nothing. Do not run it to the neighbour's fence. A fence is a destination only when a gate is already visible there. Do not widen it into a patio, and do not merge it into the patio.";
  }
  if (key.includes("wall")) {
    return "Build one low stone wall along the slope or the fence. Keep it under about 4 feet tall. Do not terrace the whole yard.";
  }
  if (key.includes("step")) {
    return "Build one short flight of stone steps with several visible treads and risers, dropping from the foreground deck or concrete edge down toward the lawn. Each tread is a thick slab. Do not lay a flat patio, a single slab, or a pad in place of the steps. Do not wrap a patio around them unless the notes ask for one.";
  }
  if (key.includes("fireplace")) {
    return "Build one tall outdoor masonry fireplace with a chimney breast, against the house or beside the patio. It is not a low fire-pit bowl. Do not clad an entire wall unless the square footage needs it.";
  }
  if (key.includes("fire")) {
    if (hasPiece(pieces, /patio/i)) {
      return "Build one stone fire pit on the patio, about 3 metres clear of the house, fences, and trees. Do not place the pit at the end of the path against the fence. Do not add a separate stone apron or pad. The patio is the base.";
    }
    return "There is no patio. Build one stone fire pit and a surround pad of the requested size as its paved base. Leave the ground beyond that pad bare.";
  }
  if (key.includes("garden") || key.includes("bed")) {
    return "Build stone-edged beds along the fence or the house. Do not pave the ground between them.";
  }
  if (key.includes("kitchen")) {
    return "Build one outdoor kitchen against the house wall or the fence. Do not place it in the middle of the yard.";
  }
  if (hasPiece(pieces, /path/i)) {
    return "Lay one patio pad out in the yard, at the end of the pathway. It does not touch the foreground concrete, deck, or house edge. The path is the only connection to that edge. Do not merge the path into this pad, and do not push the patio against the neighbour's fence.";
  }
  return "Lay the patio adjacent to the house or the main exit, such as the back door or the back steps. Do not float it in the middle of the lawn and do not push it against the neighbour's fence. It is one pad of the named size, not wall-to-wall across the yard.";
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
  ];
  if (hasPiece(pieces, /path/i)) {
    lines.push("A pathway must be a visibly separate, narrower walkway strip, about 3 to 4 feet wide, with lawn or planting on both sides. It starts at the house door, the deck, the back steps, the foreground concrete edge, or a visible gate, and it ends at the patio. It never dead-ends at a fence, a property line, a blank wall, a lawn, or nothing. Do not aim it at the back fence. Do not merge it into the patio.");
    lines.push("The patio sits out in the yard at the end of that path. It does not sit against the foreground edge, and it does not swallow the path.");
  } else {
    lines.push("The patio sits adjacent to the house or the main exit, in the foreground, not against the back fence and not floating in the middle of the lawn.");
  }
  if (hasPiece(pieces, /fire/i)) {
    lines.push("The fire pit sits on the patio, about 3 metres clear of the house, fences, and trees. It is not at the end of a path against the fence.");
  }
  if (input.timberAccents.includes("timber_bench")) {
    lines.push("Benches face the fire pit or the view, and they do not block a door or a gate.");
  }
  if (input.timberAccents.includes("timber_steps")) {
    lines.push("Timber steps are required and must be obvious: a short wooden stair with several treads, connecting the deck or entry to the stone. They are wood, not stone, and they are not optional.");
  }
  lines.push("Keep every piece at the square footage named below. Do not stretch a small path or patio across the whole yard, and do not extend a path to the fence to fill the frame.");
  return lines.join("\n");
}

function layoutRepeat(pieces: { label: string }[]): string {
  if (!hasPiece(pieces, /path/i)) {
    return "FINAL LAYOUT CHECK: The patio stays against the house or the main exit. Do not push the work to the back fence.";
  }
  return "FINAL LAYOUT CHECK: The pathway is a separate strip the eye can pick out, with lawn on both sides, from the foreground edge to a patio that sits out in the yard. A patio drawn against the foreground with no separate path is wrong. If the path ends at a fence, a property line, or a blank wall with no gate, the image is wrong. Do not run the path to the neighbour's fence. The fire pit sits on the patio, not against the fence.";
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
  const stoneLines = surrounds.map((piece) => {
    const sqft = Math.max(1, Math.round(piece.sqft || 0));
    const colour = resolveStoneColour(piece.stoneLabel, piece.colour).prompt;
    return `- Reface the fireplace at the same size and position, about ${sqft} square feet, in ${piece.stoneLabel}. ${coverageText} ${styleText} Colour: ${colour}.`;
  });
  const hearthPiece = pieces.find((piece) => /hearth/i.test(piece.label));
  const hearthColour = hearthPiece ? resolveStoneColour(hearthPiece.stoneLabel, hearthPiece.colour).prompt : "";
  if (input.hearthKind === "flush") {
    stoneLines.push(`- Set a flush hearth slab on the floor in front of the stone, level with the floor${hearthPiece ? `, in ${hearthPiece.stoneLabel}` : ""}. ${hearthColour ? `Colour: ${hearthColour}.` : ""} It must be a separate slab, visibly different from the wall stone. Do not build a bench.`);
  }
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
  const pieces = piecesOf(input).map((piece) => {
    const resolved = resolveStoneColour(piece.stoneLabel, piece.colour);
    return { ...piece, colour: resolved.prompt, family: resolved.family };
  });
  const warm = paletteIsWarm(input.palette) || (pieces.some((piece) => piece.family === "warm") && !pieces.some((piece) => piece.family === "dark"));
  const stoneOnly = input.timberAccents.length === 0;
  const accentBlock = stoneOnly
    ? "TIMBER: Do not add a pergola, gazebo, deck, cedar screen, timber stairs, or timber bench. This project is stone only."
    : `TIMBER ACCENTS — each of these must be clearly visible. Do not replace the listed stone with timber, and do not add stone that is not listed.\nREQUIRED TIMBER: ${input.timberAccents.map((accent) => ACCENT_LABEL[accent] ?? accent).join(", ")}.\n${accentLines(input)}`;

  const scopeLines = pieces.map((piece) => {
    const sqft = Math.max(1, Math.round(piece.sqft || 0));
    const fireOnPatio = /fire/i.test(piece.label) && hasPiece(pieces, /patio/i);
    const description = fireOnPatio
      ? `- ${piece.label}: one masonry fire pit in ${piece.stoneLabel}, set on the patio. Do not pave a separate pad around it. ${placement(piece.label, pieces)}`
      : `- ${piece.label}: about ${sqft} square feet in ${piece.stoneLabel}. ${footprintSentence(sqft, piece.label)} ${placement(piece.label, pieces)}`;
    const lock = piece.family === "dark" && !warm
      ? `If that colour is dark charcoal or nearly black, keep it dark charcoal, almost black. Do not lighten it to a medium grey or a pale grey.`
      : warm
        ? `No dark grey, charcoal, or black stone on this piece.`
        : `Do not substitute a different colour family.`;
    return [
      description,
      `  COLOUR LOCK: The ${piece.label} is ${piece.stoneLabel}. Every stone in this piece is ${piece.colour}. ${lock}`,
    ].join("\n");
  });
  const colourLine = warm
    ? "COLOUR: Warm buff palette. The patio, pathway, and fire pit are warm golden buff, tan and brown, with mica sparkle where the stone is mica sandstone. No dark grey, charcoal, or black stone."
    : pieces.some((piece) => piece.family === "dark")
      ? "COLOUR: Hold the named stone colour. A dark charcoal patio stays nearly black, not a lighter grey."
      : "COLOUR: Hold the named stone colour on every piece. Do not substitute a different colour family.";
  const overlapNote = hasPiece(pieces, /patio/i) && hasPiece(pieces, /path/i)
    ? "The pathway is its own walk, a narrow strip with lawn on both sides. Do not add extra stone along the patio edge, and do not merge the path into a larger patio."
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
    "LAWN: Where the ground outside the new stone is bare dirt, dust, or patchy worn grass, turn it into healthy, neatly mown green lawn and tidy the edges where that lawn meets the stone, concrete, and fence. Keep the lawn subtle and realistic. Do not add gardens, shrubs, or flower beds except inside a stone garden bed that was explicitly requested.",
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
    "Keep the same camera, season, and lighting of the original photo. Stone should show real joints and thickness, in the colour named above. Any timber should show grain, posts, and metal fasteners, and a pergola or gazebo stands on the new stone. A timber bench sits on the listed patio or the existing ground and does not get a stone base. The result must look like a build a mason could quote, not a full-yard renovation.",
  ].filter((line) => line !== undefined).join("\n");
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
  const pieces = piecesOf(input).map((piece) => {
    const resolved = resolveStoneColour(piece.stoneLabel, piece.colour);
    return { ...piece, colour: resolved.prompt, family: resolved.family };
  });
  const required = input.timberAccents.length > 0
    ? input.timberAccents.map((accent) => ACCENT_LABEL[accent] ?? accent).join(", ")
    : "none";
  const colours = pieces.map((piece) => `${piece.label} / ${piece.stoneLabel}: ${piece.colour}`).join("; ");
  const areas = pieces.map((piece) => `${piece.label} about ${Math.round(piece.sqft)} sq ft`).join(", ");
  const warm = paletteIsWarm(input.palette) || (pieces.some((piece) => piece.family === "warm") && !pieces.some((piece) => piece.family === "dark"));
  const colourRule = warm
    ? "The dominant hardscape colour must match the warm family: golden buff, tan, honey, or brown. Dark grey, charcoal, or black stone is a failure. Set colourMatches to false when the stone reads charcoal or black."
    : pieces.some((piece) => piece.family === "dark")
      ? "A dark charcoal stone that looks medium or light grey is a failure. Set colourMatches to false when a dark stone was lightened."
      : "The dominant hardscape colour must match the named family. Set colourMatches to false when it does not.";
  const elementNames = [
    ...pieces.map((piece) => piece.label),
    ...input.timberAccents.map((accent) => ACCENT_LABEL[accent] ?? accent),
  ];
  const pathCheck = hasPiece(pieces, /path/i)
    ? `Answer this explicitly: does the path end at a fence or boundary without a gate? If yes, set pathEndsAtFence to true and passed to false.
A pathway counts only when it is a narrower strip, about 3 to 4 feet wide, with lawn or planting on both sides, running from the house, deck, or foreground edge to a patio that sits out in the yard. If the path is missing, or it is only a wider part of the patio, or the patio simply touches the foreground edge with no separate walk, set pathSeparate to false, add "pathway" to missingElements, and set passed to false.
Fail if a pathway does not connect two features or an entry, such as a door, steps, a gate, the patio, or the fire pit, or if the path dead-ends at a fence, a lawn, or empty ground.
The fire pit must sit on the patio. A pit at the end of the path against the fence is a failure: add "fire pit" to missingElements.`
    : "There is no pathway. Set pathEndsAtFence to false and pathSeparate to true.";

  return `You are checking a backyard design concept. The first image is the original photo. The second image is the edit.
The concept was supposed to add, each as its own distinguishable piece: ${areas}.
Every required element: ${elementNames.join(", ") || "none"}.
Stone colour must match: ${colours}. ${colourRule}
The house, fence, trees, sky, and chairs should still match the original photo. A tidy green lawn on former bare dirt is expected and is not a failure.
Required timber pieces that must be visible: ${required}. A pergola must have an open slatted roof with sky showing through the rafters, and must not have a solid roof. A gazebo must have a solid pitched roof and must not be an open pergola. Either one stands on the new stone. A timber bench may sit on the listed patio or the existing ground, and must not have a new stone plinth or pad of its own. A timber mantel is a wood shelf on a fireplace, not a stone lintel.
Notes: ${input.notes.trim() || "none"}.

Check every scoped element. A piece that is merged into another piece is missing.
Pass only if every required element is present and distinguishable, the dominant hardscape colour matches the palette family, and the path does not end at a fence.
Fail if the yard was paved wall to wall, if the house, fence, trees, sky, or chairs were changed, if extra plants, paths, or structures were added, if a stone apron or pad was added around a fire pit that already sits on a patio, if a stone base was added for a timber bench, if a required piece is missing or not distinguishable, if a pergola or gazebo stands on bare soil, or if the stone colour is clearly wrong.
${pathCheck}
Set missingElements to the names of any required piece that is absent or not distinguishable. Set missingAccents to any required timber that is absent.

Return JSON only:
{"passed":false,"pathEndsAtFence":false,"pathSeparate":true,"colourMatches":true,"missingElements":[],"critique":"one sentence","missingAccents":[]}`;
}
