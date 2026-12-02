// Server-built design prompt. The edge function owns this text.
// The browser sends the same fields and may attach a copy for a function
// that has not been redeployed yet.

export type PromptCraftMode = "stone" | "harmony" | "timber";
export type PromptDesignMode = "auto" | "custom";

export interface PromptPiece {
  label: string;
  sqft: number;
  stoneLabel: string;
  colour: string;
  lengthFt?: number;
  heightFt?: number;
  linearFt?: number;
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
  estimateLow: number;
  estimateHigh: number;
  notes: string;
  extraMaterials?: string;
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

/** Catalogue colour words. Kept here so the edge function does not import the app bundle. */
export const STONE_COLOUR: Record<string, string> = {
  "BC Basalt Flagstone": "dark charcoal, nearly black-grey",
  "Rundle Flagstone": "warm buff and tan",
  "San Juan Slate Flagstone": "cool blue-grey",
  "Mica Sandstone Flagstone": "gold, honey, and brown",
  "Haddington Island Flagstone": "warm grey-beige, fine grained, not black",
  "BC Basalt Wall Rock": "grey with brown and golden weathered faces",
  "Coastal Granite": "salt-and-pepper speckled grey",
  "BC Fieldstone & River Rock": "rounded mixed grey, tan, and rust stones",
  "Haddington Island Ashlar": "warm grey-beige cut blocks",
  "Basalt Thin Veneer": "dark charcoal stacked ledges",
  "Slate Ledger Veneer": "cool grey-green thin ledges",
  "Granite Thin Veneer": "salt-and-pepper speckled grey",
  "Cultured Stone Veneer": "uniform tan and light grey manufactured split face",
  "Basalt Slab Treads": "dark charcoal slab treads",
  "Granite Slab Treads": "salt-and-pepper speckled grey slab treads",
  "BC Fieldstone Veneer": "rounded mixed grey, tan, and rust stones",
  "Rundle Thin Veneer": "warm buff and tan thin ledges",
  "Granite Hearth Slab": "salt-and-pepper speckled grey slab",
};

export function colourForStone(stoneLabel: string, explicit?: string): string {
  const given = explicit?.trim() ?? "";
  if (given && !/natural colour of that stone/i.test(given)) return given;
  return STONE_COLOUR[stoneLabel] ?? "the natural colour of that stone";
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

function footprintSentence(sqft: number): string {
  const side = Math.max(4, Math.round(Math.sqrt(Math.max(sqft, 1))));
  return `${sqft} square feet is about ${side} by ${side} feet. That is a portion of the yard, not the whole enclosure.`;
}

function isPathLabel(label: string): boolean {
  return /path/i.test(label);
}

function isPatioLabel(label: string): boolean {
  return /patio/i.test(label);
}

function isFireplaceLabel(label: string): boolean {
  return /fireplace/i.test(label);
}

function isPitLabel(label: string): boolean {
  return /fire/i.test(label) && !isFireplaceLabel(label);
}

function pathLengthFt(sqft: number): number {
  return Math.max(6, Math.round(Math.max(1, sqft) / 4));
}

function formHint(stoneLabel: string): string {
  const name = stoneLabel.toLowerCase();
  if (name.includes("river") || name.includes("fieldstone")) return "Use rounded mixed stones, not flat flagstone slabs.";
  if (name.includes("ashlar")) return "Use rectangular cut blocks, not rounded river rock.";
  if (name.includes("cultured")) return "Use a uniform manufactured split face, not irregular natural flagstone.";
  if (name.includes("veneer") || name.includes("ledger")) return "Use thin stacked ledges on a vertical face, not a flagstone patio.";
  if (name.includes("tread")) return "Use thick sawn slab treads, not thin flagstone.";
  if (name.includes("wall rock")) return "Use split wallstone, not a flagstone patio.";
  if (name.includes("granite")) return "Use speckled granite, not a solid black or tan stone.";
  return "Use the named stone, with real joints, and do not substitute a different colour family.";
}

function accentLines(input: ConceptPromptInput): string {
  const wood = `${input.timberType || "Western red cedar"}, finished ${input.timberTone || "natural cedar"}`;
  const lines: string[] = [];
  for (const accent of input.timberAccents) {
    if (accent === "pergola") {
      lines.push(
        `A ${wood} pergola: posts, beams, and an open slatted roof. Sky must show between the rafters. It is not a gazebo. It has no solid roof, no shingles, and no ceiling. The posts stand on the new stone, not on bare soil. It has to be obvious in the frame. Do not roof the whole yard.`,
      );
    } else if (accent === "gazebo") {
      lines.push(
        `A modest ${wood} gazebo: a pavilion with a solid roof (shingles or a continuous roof) that you cannot see the sky through. It is not a pergola and it does not have an open slatted roof. It sits on the new stone, not on bare soil. It has to be clearly visible, at a normal backyard size.`,
      );
    } else if (accent === "privacy_screen") {
      lines.push(
        `A ${wood} privacy screen about ${input.privacyScreenLf} feet long and about 6 feet tall, along one edge of the stone. It has to be clearly visible. Leave the existing fence in place unless the notes say to replace it.`,
      );
    } else if (accent === "timber_steps") {
      lines.push(
        `A short run of ${input.timberStepCount} ${wood} steps, clearly visible, connecting to the stone. Do not build a grand staircase.`,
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

function placement(piece: PromptPiece, pieces: PromptPiece[]): string {
  const key = piece.label.toLowerCase();
  const path = hasPiece(pieces, /path/i);
  if (isPathLabel(key)) {
    const length = pathLengthFt(piece.sqft);
    const target = hasPiece(pieces, /patio/i)
      ? "the patio"
      : hasPiece(pieces, /fire/i) && !hasPiece(pieces, /fireplace/i)
        ? "the fire pit"
        : "a clear stopping point in the lawn, not a fence";
    return `Draw one walkway 3 to 4 feet wide, at 4 feet wide and ${length} feet long. It starts at the house, the deck, or the foreground concrete or entry edge, or at a gate if a gate is already visible. It ends at ${target}. Lawn or planting already in the photo must show on both long sides for the whole walk, so the path stays separate and does not merge into a patio or into the foreground slab. Do not widen it. Do not run it along the fence. It never dead-ends at a fence or a property line. If no gate is visible, it must not touch the fence.`;
  }
  if (key.includes("wall")) {
    const size = piece.lengthFt && piece.heightFt
      ? `about ${piece.lengthFt} feet long and ${piece.heightFt} feet tall`
      : "one low run";
    return `Build ${size} of stone wall along the slope or one side of the yard. Keep it under about 4 feet tall. Do not terrace the whole yard and do not turn the wall into a patio.`;
  }
  if (key.includes("step")) {
    const count = piece.stepCount ? `${piece.stepCount} ` : "";
    return `Build one short flight of ${count}stone steps where the ground changes. Do not wrap a patio around it unless a patio is listed.`;
  }
  if (isFireplaceLabel(key)) {
    return "Build one outdoor fireplace against the house or one side of the yard. Do not clad an entire wall unless the square footage needs it. Do not turn the fireplace into a fire pit in the lawn.";
  }
  if (isPitLabel(key)) {
    if (hasPiece(pieces, /patio/i)) {
      return "Build one stone fire pit on the patio, with open patio around it and about 3 metres clear of the house, fences, and trees. Do not put the pit on the pathway. Do not add a separate stone apron or pad. The patio is the base.";
    }
    return "There is no patio. Build one stone fire pit and a surround pad of the requested size as its paved base. Leave the ground beyond that pad bare. Do not dead-end the pad at a fence unless a gate is already visible.";
  }
  if (key.includes("garden") || key.includes("bed")) {
    const length = piece.linearFt ? `about ${piece.linearFt} feet of ` : "";
    return `Build ${length}low stone-edged garden beds along the fence or the house. Do not pave the ground between them.`;
  }
  if (key.includes("kitchen")) {
    const length = piece.lengthFt ? `about ${piece.lengthFt} feet long ` : "";
    return `Build one ${length}outdoor kitchen with a grill, against the house wall or the fence. Do not place it in the middle of the yard.`;
  }
  if (path) {
    return "Place this patio out in the yard at the far end of the pathway. It is a wider pad than the 4-foot path. It does not sit against the house, the deck, or the foreground concrete edge. The path is the only new stone that touches that edge. Lawn surrounds the patio except where the path arrives. Do not push the patio against the fence.";
  }
  return "Lay the patio against the house or the main exit, such as the back door or the back steps. Do not float it in the middle of the lawn and do not push it against the neighbour's fence. It is one pad of the named size, not wall-to-wall across the yard.";
}

function layoutRules(input: ConceptPromptInput, pieces: PromptPiece[]): string {
  const notesFirst = input.notes.trim()
    ? "If the homeowner notes ask for a different arrangement, follow the notes. Otherwise use these layout rules."
    : "Use these layout rules.";
  const hasPath = hasPiece(pieces, /path/i);
  const hasPatio = hasPiece(pieces, /patio/i);
  const lines = [
    "LAYOUT: Arrange the pieces so someone can walk through the yard naturally. Keep existing trees and features. Do not block a door or a gate.",
    notesFirst,
  ];
  if (hasPath && hasPatio) {
    lines.push("The pathway is a narrow strip from the house, deck, or foreground entry edge, or from a visible gate, to the patio. Lawn or existing planting shows on both long sides. The patio sits out in the yard at the end of the path. It does not sit against the house, the deck, or the foreground concrete edge.");
  } else if (hasPath) {
    lines.push("The pathway runs from the house, deck, or entry edge into the yard. It never dead-ends at a fence or a property line unless a gate is already visible there.");
  } else if (hasPatio) {
    lines.push("The patio sits adjacent to the house or the main exit.");
  }
  if (hasPath) {
    lines.push("Nothing dead-ends at a fence or a boundary without a gate. If the photo has no gate, do not add one, and do not let the path or the patio touch the fence.");
  }
  if (pieces.some((piece) => isPitLabel(piece.label))) {
    lines.push(hasPatio
      ? "The fire pit sits on the patio, about 3 metres clear of the house, fences, and trees, and someone can reach it from the path."
      : "The fire pit and its surround pad sit in the yard, about 3 metres clear of the house, fences, and trees.");
  }
  if (input.timberAccents.includes("timber_bench")) {
    lines.push("Benches face the fire pit or the view, and they do not block a door or a gate.");
  }
  lines.push("Keep every piece at the square footage named above. Do not stretch a small path or patio across the whole yard.");
  return lines.join(" ");
}

function pieceSentence(piece: PromptPiece, pieces: PromptPiece[]): string {
  const sqft = Math.max(1, Math.round(piece.sqft || 0));
  if (isPathLabel(piece.label)) {
    const length = pathLengthFt(sqft);
    return `- ${piece.label}: a separate walkway of about ${sqft} square feet, 4 feet wide and ${length} feet long. It is a strip, not a square pad. ${placement(piece, pieces)}`;
  }
  if (isPitLabel(piece.label) && hasPiece(pieces, /patio/i)) {
    return `- ${piece.label}: one masonry fire pit in ${piece.stoneLabel}, set on the patio. Do not pave a separate pad around it. ${placement(piece, pieces)}`;
  }
  if (piece.lengthFt && piece.heightFt && /wall/i.test(piece.label)) {
    return `- ${piece.label}: about ${sqft} square feet of face, ${piece.lengthFt} feet long and ${piece.heightFt} feet tall, in ${piece.stoneLabel}. ${placement(piece, pieces)}`;
  }
  if (piece.stepCount && /step/i.test(piece.label)) {
    return `- ${piece.label}: ${piece.stepCount} steps, about ${sqft} square feet of treads and risers, in ${piece.stoneLabel}. ${placement(piece, pieces)}`;
  }
  if (piece.linearFt && /bed|garden/i.test(piece.label)) {
    return `- ${piece.label}: about ${piece.linearFt} linear feet (${sqft} square feet of face) in ${piece.stoneLabel}. ${placement(piece, pieces)}`;
  }
  return `- ${piece.label}: about ${sqft} square feet in ${piece.stoneLabel}. ${footprintSentence(sqft)} ${placement(piece, pieces)}`;
}

function fireplaceFinish(input: ConceptPromptInput, pieces: PromptPiece[]): string {
  if (!pieces.some((piece) => isFireplaceLabel(piece.label))) return "";
  const mantel = input.mantelType?.trim() ?? "";
  const hearth = input.hearthType?.trim() ?? "";
  const lines: string[] = [];
  if (mantel && !/no mantel|full stone/i.test(mantel)) {
    lines.push(`FIREPLACE MANTEL: Add one visible timber mantel, ${mantel}. This mantel is part of the fireplace.`);
  } else {
    lines.push("FIREPLACE MANTEL: Do not add a mantel. The fireplace face is stone only.");
  }
  if (hearth && !/none|flush floor/i.test(hearth)) {
    lines.push(`FIREPLACE HEARTH: Add a visible hearth, ${hearth}.`);
  }
  return lines.join("\n");
}

function piecesOf(input: ConceptPromptInput): PromptPiece[] {
  if (input.projects && input.projects.length > 0) return input.projects;
  return [{
    label: input.projectLabel || "patio",
    sqft: input.projectSqft || 250,
    stoneLabel: input.stoneLabel || "BC Basalt Flagstone",
    colour: "the natural colour of that stone",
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
    return `- Reface the fireplace at the same size and position, about ${sqft} square feet, in ${piece.stoneLabel}. ${coverageText} ${styleText} Colour: ${piece.colour}.`;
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

function pathBlock(pieces: PromptPiece[]): string {
  const path = pieces.find((piece) => isPathLabel(piece.label));
  if (!path) return "";
  const length = pathLengthFt(path.sqft);
  const patio = pieces.find((piece) => isPatioLabel(piece.label));
  return [
    "PATHWAY — required, and it is not part of the patio:",
    `- One walkway, 3 to 4 feet wide, drawn 4 feet wide and ${length} feet long.`,
    "- It starts at the house, the deck, or the foreground concrete or entry edge. If a gate is already visible, it may start there instead.",
    patio
      ? "- It ends at the patio. The patio is a wider pad out in the yard, not against that foreground edge."
      : "- It ends in the yard at a clear stopping point, not at a fence.",
    "- Lawn or existing planting shows on both long sides for the whole walk.",
    "- Do not merge the path into the patio. They touch only where the path arrives.",
    "- It never dead-ends at a fence. If no gate is visible, the path must not touch the fence, and you must not add a gate.",
  ].join("\n");
}

export function buildConceptPrompt(input: ConceptPromptInput): string {
  if (input.setting === "indoor") return buildIndoorConceptPrompt(input);
  const pieces = piecesOf(input);
  const stoneOnly = input.craftMode !== "harmony" || input.timberAccents.length === 0;
  const woodMantel = pieces.some((piece) => isFireplaceLabel(piece.label))
    && !!input.mantelType
    && !/no mantel|full stone/i.test(input.mantelType);
  const accentBlock = stoneOnly
    ? `TIMBER: Do not add a pergola, gazebo, deck, cedar screen, timber stairs, or timber bench.${woodMantel ? ` The only wood is the fireplace mantel named below (${input.mantelType}).` : " This project is stone only."}`
    : `TIMBER ACCENTS — each of these must be clearly visible. Do not replace the listed stone with timber, and do not add stone that is not listed:\n${accentLines(input)}`;
  const beds = hasPiece(pieces, /garden|bed/i);

  const scopeLines = pieces.map((piece) => [
    pieceSentence(piece, pieces),
    `  COLOUR LOCK: The ${piece.stoneLabel} must read as ${piece.colour}. ${formHint(piece.stoneLabel)} If that colour is dark charcoal or nearly black, keep it dark charcoal, almost black. Do not lighten it to a medium grey or a pale grey. Do not substitute a different colour.`,
  ].join("\n"));
  const overlapNote = hasPiece(pieces, /patio/i) && hasPiece(pieces, /path/i)
    ? "The pathway is its own walk. Do not add extra stone along the patio edge, and do not merge the path into a larger patio."
    : "";
  const lawn = beds
    ? "LAWN: Where the ground outside the new stone and the listed garden beds is bare dirt, turn it into healthy, neatly mown green lawn. The listed garden beds are the only new planting. Do not add extra shrubs or flower beds."
    : "LAWN: Where the ground outside the new stone is bare dirt, dust, or patchy worn grass, turn it into healthy, neatly mown green lawn and tidy the edges where that lawn meets the stone, concrete, and fence. Keep the lawn subtle and realistic. Do not add gardens, shrubs, flower beds, or any other planting.";

  const notes = input.notes.trim()
    ? `HOMEOWNER NOTES — follow these where they fit the pieces above: ${input.notes.trim()}`
    : "HOMEOWNER NOTES: none.";

  return [
    "Edit this exact photograph. Produce a photorealistic design concept of the same camera view. Do not create a new scene, a new house, or a bird's-eye plan.",
    "",
    "SCALE: Judge size from objects already in the photo. A patio chair is about 2 feet wide. A fence panel is about 6 to 8 feet wide. A door is about 7 feet tall. A concrete slab edge is a hard line you can measure against. A pathway 4 feet wide is about two chairs across, no more. Do not assume the stone covers every foot of ground you can see.",
    "",
    "SCOPE: Build only the pieces listed. Do not add stone beyond those areas.",
    "COLOUR: Hold the named stone colour. A dark charcoal patio stays nearly black, not a lighter grey. A gold or buff stone stays warm, not grey.",
    ...scopeLines,
    pathBlock(pieces),
    overlapNote,
    fireplaceFinish(input, pieces),
    "Do not pave, gravel, or add paths or other hardscape on the rest of the yard.",
    hasPiece(pieces, /path/i)
      ? "Where a path is listed, lawn or planting already in the photo stays visible on both long sides of that path."
      : "",
    lawn,
    "FENCE: Keep the existing fence where it is. Do not add a gate. Nothing dead-ends at a fence or a boundary unless a gate is already visible in the photograph.",
    "Leave the house, fence, trees, sky, camera angle, and existing objects such as chairs exactly as photographed. Do not remove chairs or other objects unless they sit inside the new footprint. If one is in the way, move it to the edge of the new stone.",
    "",
    `BUDGET: This scope is estimated at ${dollars(input.estimateLow)} to ${dollars(input.estimateHigh)} CAD installed. Match that budget. Do not add extra patios, walls, kitchens, fireplaces, or structures beyond what is listed here.`,
    "",
    accentBlock,
    "",
    layoutRules(input, pieces),
    input.extraMaterials?.trim() ? `MATERIALS: ${input.extraMaterials.trim()}` : "",
    notes,
    "",
    stoneOnly
      ? "Keep the same camera, season, and lighting of the original photo. Stone should show real joints and thickness, in the colour named above. Do not add a pergola, gazebo, screen, or bench. The result must look like a build a mason could quote, not a full-yard renovation."
      : "Keep the same camera, season, and lighting of the original photo. Stone should show real joints and thickness, in the colour named above. Any timber should show grain, posts, and metal fasteners. A pergola, if listed, has an open slatted roof with sky between the rafters and is not a gazebo. A gazebo, if listed, has a solid roof you cannot see through and is not a pergola. Either one stands on the new stone. A timber bench, if listed, sits on the listed patio or the existing ground and does not get a stone base. The result must look like a build a mason could quote, not a full-yard renovation.",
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
{"passed":true,"critique":"one sentence","missing":[],"problems":[]}`;
  }
  const pieces = piecesOf(input);
  const harmony = input.craftMode === "harmony" && input.timberAccents.length > 0;
  const checks: string[] = [];
  checks.push("The house and the existing fence are still there. A tidy green lawn on former bare dirt is fine. Fail if the fence was removed, replaced, or given a new gate that the original photo does not show.");
  checks.push("Nothing dead-ends at a fence or a property boundary unless a gate is clearly visible in the original photo. If there is no gate, fail when a path, patio, or pad runs into the fence.");
  for (const piece of pieces) {
    const sqft = Math.max(1, Math.round(piece.sqft || 0));
    if (isPathLabel(piece.label)) {
      const length = pathLengthFt(sqft);
      checks.push(`A pathway is present and distinguishable: one stone walkway about 4 feet wide and about ${length} feet long, narrower than any patio, with lawn or planting on both long sides. It runs from the house, deck, or foreground entry edge (or a visible gate) to the patio or other listed destination. Fail if it is missing, merged into the patio, as wide as the patio, or sitting only as a pad against the foreground edge.`);
    } else if (isPatioLabel(piece.label)) {
      checks.push(hasPiece(pieces, /path/i)
        ? `A patio of about ${sqft} square feet is present, wider than the pathway, and sits out in the yard at the end of the path. Fail if the patio is missing or if it sits against the foreground house, deck, or concrete edge with no separate path.`
        : `A patio of about ${sqft} square feet is present beside the house or the main exit. Fail if it is missing or if it covers the whole yard.`);
    } else if (isPitLabel(piece.label)) {
      checks.push(hasPiece(pieces, /patio/i)
        ? "A stone fire pit sits on the patio, with clearance around it. Fail if the pit is missing, sits on the pathway, or has its own extra stone apron."
        : "A stone fire pit and its own surround pad are present. Fail if the pit is missing.");
    } else if (/wall/i.test(piece.label)) {
      checks.push(`A stone retaining wall in ${piece.stoneLabel} is present and distinguishable from a patio. Fail if the wall is missing.`);
    } else if (/bed|garden/i.test(piece.label)) {
      checks.push("Stone-edged garden beds are present. Fail if they are missing or if the beds were paved over.");
    } else if (/step/i.test(piece.label)) {
      checks.push(`Stone steps in ${piece.stoneLabel} are present. Fail if they are missing or drawn as a flat patio.`);
    } else if (isFireplaceLabel(piece.label)) {
      checks.push(`An outdoor fireplace faced in ${piece.stoneLabel} is present. Fail if it is missing or if it is only a round fire pit.`);
    } else if (/kitchen/i.test(piece.label)) {
      checks.push(`An outdoor kitchen with a grill, faced in ${piece.stoneLabel}, is present. Fail if it is missing.`);
    } else {
      checks.push(`${piece.label} in ${piece.stoneLabel} is present and distinguishable.`);
    }
    checks.push(`The ${piece.label} reads as ${piece.colour} (${piece.stoneLabel}). Fail if the colour is a different family. Dark charcoal that looks medium or light grey is a failure. Gold, honey, or buff that looks grey or black is a failure.`);
  }
  if (!harmony) {
    checks.push("No pergola, gazebo, cedar screen, timber stairs, or timber bench is visible. This design is stone only.");
  }
  for (const accent of harmony ? input.timberAccents : []) {
    if (accent === "pergola") {
      checks.push("A pergola is present on the new stone: posts, beams, and an open slatted roof with sky visible between the rafters. Fail if it is missing, roofed solid, or built as a gazebo.");
    } else if (accent === "gazebo") {
      checks.push("A gazebo is present on the new stone: a pavilion with a solid roof you cannot see the sky through. Fail if it is missing, open-slatted, or built as a pergola.");
    } else if (accent === "timber_bench") {
      checks.push("A timber bench is present on the patio or the existing ground, with no new stone plinth or pad of its own. Fail if the bench is missing.");
    } else if (accent === "privacy_screen") {
      checks.push("A cedar privacy screen is present along one edge. Fail if it is missing. The existing fence must still be there.");
    } else if (accent === "timber_steps") {
      checks.push("Timber steps are present and distinguishable from stone steps. Fail if they are missing.");
    } else {
      checks.push(`A ${ACCENT_LABEL[accent] ?? accent} is present and clearly visible.`);
    }
  }
  if (pieces.some((piece) => isFireplaceLabel(piece.label))) {
    const mantel = input.mantelType?.trim() ?? "";
    if (mantel && !/no mantel|full stone/i.test(mantel)) {
      checks.push(`A timber mantel (${mantel}) is visible on the fireplace. Fail if the mantel is missing.`);
    } else {
      checks.push("The fireplace has no timber mantel.");
    }
  }
  const list = checks.map((check, index) => `${index + 1}. ${check}`).join("\n");
  return `You are checking a backyard design. Image 1 is the original photograph. Image 2 is the edited design.
Pass only if EVERY check below is true. A tidy lawn is not a failure. Minor lighting change is not a failure.
Notes: ${input.notes.trim() || "none"}.

${list}

Return JSON only, with one short problem sentence for each failed check:
{"passed":false,"critique":"one sentence","missing":[],"problems":["what is visibly wrong"]}`;
}

export function correctionSuffix(problems: string[]): string {
  const named = (problems.length > 0 ? problems : ["A scoped piece was missing or not distinguishable."])
    .map((problem) => `- ${problem}`)
    .join("\n");
  return [
    "The previous edit failed a check. Redo it from this original photograph.",
    "Fix every problem named here, and change nothing else that was already right:",
    named,
    "Keep each stone piece at the square footage already stated.",
    "When a pathway is listed, draw a separate walkway about 4 feet wide with lawn or planting on both long sides, from the house, deck, or entry edge (or a visible gate) to the patio. The patio sits out in the yard at the path's end. Do not merge the path into the patio.",
    "Match the named stone colour. A pergola has an open slatted roof. A gazebo has a solid roof. Do not swap them.",
    "Do not end stone at a fence unless a gate is already visible. Do not add a gate. Leave the house and the fence as photographed.",
  ].join("\n");
}
