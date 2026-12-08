// Explicit colour words for every catalogue stone. The image prompt uses these
// even when the browser omits a colour field.

export type ColourFamily = "warm" | "dark" | "cool" | "mixed";

export interface StoneColour {
  prompt: string;
  family: ColourFamily;
}

export const STONE_COLOURS: Record<string, StoneColour> = {
  "BC Basalt Flagstone": {
    prompt: "dark charcoal, nearly black-grey irregular flagstone with visible natural joints",
    family: "dark",
  },
  "Rundle Flagstone": {
    prompt: "warm buff and tan sandstone flagstone, soft gold and beige tones, irregular pieces with natural joints",
    family: "warm",
  },
  "San Juan Slate Flagstone": {
    prompt: "cool blue-grey slate flagstone, silvery grey with a slight blue cast, irregular natural pieces with cleft faces and varied joints",
    family: "cool",
  },
  "Mica Sandstone Flagstone": {
    prompt: "warm golden buff, tan and brown tones with mica sparkle, irregular flagstone with natural joints",
    family: "warm",
  },
  "Haddington Island Flagstone": {
    prompt: "warm grey-beige fine-grained andesite flagstone, light heritage grey, not black, irregular natural pieces with varied joints",
    family: "cool",
  },
  "BC Basalt Wall Rock": {
    prompt: "split basalt wall rock, grey faces with brown and golden weathering, not a black patio",
    family: "mixed",
  },
  "Coastal Granite": {
    prompt: "salt-and-pepper speckled grey granite boulders",
    family: "cool",
  },
  "BC Fieldstone & River Rock": {
    prompt: "rounded mixed grey, tan, and rust river stones and fieldstone",
    family: "mixed",
  },
  "Haddington Island Ashlar": {
    prompt: "warm grey-beige cut andesite blocks, fine grained, not black",
    family: "cool",
  },
  "Basalt Thin Veneer": {
    prompt: "dark charcoal stacked ledgestone, nearly black-grey thin veneer",
    family: "dark",
  },
  "Slate Ledger Veneer": {
    prompt: "cool grey-green thin slate ledges",
    family: "cool",
  },
  "Granite Thin Veneer": {
    prompt: "salt-and-pepper speckled grey thin granite veneer",
    family: "cool",
  },
  "Cultured Stone Veneer": {
    prompt: "uniform tan and light grey manufactured split face, not charcoal",
    family: "warm",
  },
  "Match the flagstone": {
    prompt: "steps cut from the same flagstone as the patio, same colour and texture as the paving",
    family: "mixed",
  },
  "Concrete": {
    prompt: "light grey broom-finished concrete steps with clean edges",
    family: "cool",
  },
  "BC Fieldstone Veneer": {
    prompt: "rounded mixed grey, tan, and rust fieldstone veneer",
    family: "mixed",
  },
  "Rundle Thin Veneer": {
    prompt: "warm buff and tan thin sandstone ledges",
    family: "warm",
  },
  "Granite Hearth Slab": {
    prompt: "salt-and-pepper speckled grey sawn granite hearth slab",
    family: "cool",
  },
};

const GENERIC_COLOUR = /natural colour of that stone/i;

export function resolveStoneColour(stoneLabel: string, supplied?: unknown): StoneColour {
  const known = STONE_COLOURS[stoneLabel];
  if (known) return known;
  const text = String(supplied ?? "").trim();
  if (text && !GENERIC_COLOUR.test(text)) return { prompt: text, family: familyFromWords(text) };
  return { prompt: "the natural colour of that stone", family: "mixed" };
}

/**
 * Wall rock carries brown and golden weathering in the catalogue. On a dark or cool
 * palette that weathering fights the palette, so the colour follows the palette.
 */
const WALL_ROCK_BY_PALETTE: Record<string, StoneColour> = {
  dark: { prompt: "split basalt wall rock in dark charcoal-grey faces with natural split texture, no brown or golden weathering", family: "dark" },
  cool: { prompt: "split basalt wall rock in cool mid-grey faces with natural split texture, no brown or golden weathering", family: "cool" },
};

/** Catalogue colour, adjusted where a stone's natural weathering would contradict the chosen palette. */
export function stoneColourForPalette(stoneLabel: string, palette: string | undefined, supplied?: unknown): StoneColour {
  const id = (palette ?? "").trim().toLowerCase();
  if (stoneLabel === "BC Basalt Wall Rock" && WALL_ROCK_BY_PALETTE[id]) return WALL_ROCK_BY_PALETTE[id];
  return resolveStoneColour(stoneLabel, supplied);
}

export function familyFromWords(text: string): ColourFamily {
  const value = text.toLowerCase();
  if (/charcoal|black|nearly black/.test(value) && !/not black|not charcoal/.test(value)) return "dark";
  if (/gold|honey|buff|tan|brown|amber|mica/.test(value)) return "warm";
  if (/blue-grey|blue grey|slate|speckled grey|cool grey/.test(value)) return "cool";
  return "mixed";
}

export function paletteIsWarm(palette: string | undefined): boolean {
  return (palette ?? "").trim().toLowerCase() === "warm";
}

export interface PaletteLook {
  /** One distinct sentence per colour palette, matched to its swatch on the form. */
  colour: string;
  /** What the render checker must see. */
  check: string;
  /** True when the palette overrides the colour of whichever stone was priced. */
  override: boolean;
}

export const PALETTE_LOOKS: Record<string, PaletteLook> = {
  dark: {
    colour: "Dark charcoal palette: near-black charcoal basalt, a consistent dark grey-black colour with fine natural texture, no brown or buff pieces.",
    check: "The stone must read dark charcoal, almost black, not a lighter grey and not buff or tan.",
    override: false,
  },
  warm: {
    colour: "Warm buff palette: golden buff, tan, honey and light brown sandstone with mica sparkle. No dark grey, charcoal, or black stone.",
    check: "The stone must read warm golden buff and tan. Dark grey, charcoal, or black stone is a failure.",
    override: false,
  },
  cool: {
    colour: "Cool grey palette: blue-grey and silvery slate with a cool cast. No warm tan, brown, gold or buff pieces.",
    check: "The stone must read cool blue-grey and silver. Warm tan, gold or brown stone is a failure.",
    override: false,
  },
  heritage: {
    colour: "Heritage grey palette: soft light grey-beige fine-grained island andesite in a calm natural tone. Not black, not blue-grey slate, not golden buff.",
    check: "The stone must read soft light grey-beige andesite. Near-black, blue-grey slate or golden buff is a failure.",
    override: true,
  },
  coastal: {
    colour: "Mixed coastal palette, visibly MIXED stone: a blended mix of buff sandstone, grey/blue river-rock tones and charcoal basalt flagstone, roughly a third each in the same surface. It must never look like one single colour.",
    check: "The stone must visibly mix three tones in the same surface: buff sandstone, grey/blue river-rock, and charcoal basalt. A single-colour surface (all buff, all grey or all black) is a failure.",
    override: true,
  },
};

/** Client-facing and prompt material line for a selected palette. */
export function paletteMaterialCopy(palette: string | undefined, stoneLabel: string): { heading: string; note: string; thumbnail?: string } {
  const look = paletteLook(palette);
  if ((palette ?? "").trim().toLowerCase() === "coastal" && look) {
    return {
      heading: "Mixed coastal stone",
      note: "A blended mix of buff sandstone, grey/blue river-rock tones and charcoal basalt flagstone.",
      thumbnail: "/stones/river-rock.jpg",
    };
  }
  if (look?.override && (palette ?? "").trim().toLowerCase() === "heritage") {
    const flagstone = /flagstone/i.test(stoneLabel);
    return {
      heading: stoneLabel,
      note: flagstone
        ? "Soft light grey-beige island andesite flagstone in a calm natural tone."
        : "Soft light grey-beige island andesite in a calm natural tone.",
      thumbnail: flagstone ? "/stones/haddington-flagstone.jpg" : "/stones/haddington-ashlar.jpg",
    };
  }
  return { heading: stoneLabel, note: "" };
}

export function paletteLook(palette: string | undefined): PaletteLook | undefined {
  return PALETTE_LOOKS[(palette ?? "").trim().toLowerCase()];
}
