/**
 * Free-text only. Option names such as "Retaining wall" or "Custom" are not scanned.
 * "2 ft" does not match a longer measurement such as "12 ft" or "20 ft".
 */
const HIGHER_COST_NOTE_PATTERN = /\b(raised|elevated|tiered|retaining|slope|steep|drainage|custom)\b|(?:^|[^0-9])2\s*ft\b/i;

export const HIGHER_COST_NOTE = 'Your budget range and render assume a basic ground-level layout. Raised areas, grade changes and custom add-ons are not included in the budget range or the image, and may cost more. Your connected tradesperson can discuss and price them with you.';

export const BUILDER_CONFIRMS_PRICE = 'Your builder confirms the final price after a site visit.';

export const CONCEPT_RENDER_NOTE = 'This image is a basic concept render for inspiration. Dimensions, materials, colours and details are approximate and will be refined with your builder. It is not a design drawing or a quote.';

/** Email shown in the concept disclaimer for a personal concept. */
export const CONCEPT_EMAIL = 'stoneandtimbermarketplace@gmail.com';

/** The one disclaimer under every concept image. The email at the end renders as a mailto link. */
export const CONCEPT_DISCLAIMER = `This preview shows the general layout and style. It's a basic concept for inspiration, not a design drawing or a quote, and renders aren't always perfect. Your local mason will fine-tune placement and sizing with you at the site walkthrough, keeping roughly the same square footage. If the design isn't quite what you're envisioning, send us an email at ${CONCEPT_EMAIL} for a more personalized concept.`;

/** Shown when the picture could not be fully checked against the selections. */
export const ROUGH_CONCEPT_NOTE = 'Some details in this concept may not match your selections exactly. Your mason will go over every piece with you at the walkthrough.';

export const SPECIAL_MATERIAL_NOTE = "Want a special stone or timber that isn't listed? Arrange it with your builder at the site walkthrough — it may adjust the estimate.";

export const NOTES_LABEL = 'Notes for your builder (optional)';

export const NOTES_HELPER = "Tell us where things go, for example 'path along the right side of the yard' or 'garden beds by the back fence'.";

export function notesNeedCustomReview(notes: string | undefined | null): boolean {
  return HIGHER_COST_NOTE_PATTERN.test(String(notes ?? ''));
}
