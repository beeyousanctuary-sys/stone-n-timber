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
    prompt: "cool blue-grey slate flagstone, silvery grey with a slight blue cast and natural cleft joints",
    family: "cool",
  },
  "Mica Sandstone Flagstone": {
    prompt: "warm golden buff, tan and brown tones with mica sparkle, irregular flagstone with natural joints",
    family: "warm",
  },
  "Haddington Island Flagstone": {
    prompt: "warm grey-beige fine-grained andesite flagstone, light heritage grey, not black, with natural joints",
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
  "Basalt Slab Treads": {
    prompt: "dark charcoal sawn basalt slab treads, nearly black-grey",
    family: "dark",
  },
  "Granite Slab Treads": {
    prompt: "salt-and-pepper speckled grey granite slab treads",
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
