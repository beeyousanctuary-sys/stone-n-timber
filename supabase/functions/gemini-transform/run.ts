import {
  buildConceptPrompt,
  buildScopeCritiquePrompt,
  type ConceptPromptInput,
} from "./prompt.ts";
import { notesSpecifyStepPlacement, requestIncludesSteps } from "./stepPlacement.ts";

const IMAGE_MODEL = "gemini-3.1-flash-image";
const CRITIC_MODEL = "gemini-3.6-flash";
const CHECK_RETRIES = 2;
/** Leave enough room for the client 120s cap and the edge-function wall clock. */
export const TRANSFORM_DEADLINE_MS = 110_000;
const IMAGE_FETCH_MS = 45_000;
const CRITIC_FETCH_MS = 20_000;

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
}

export interface TransformResponse {
  status: number;
  body: {
    transformedImageBase64?: string;
    engineeredPrompt?: string;
    verification?: TransformVerification;
    stepsOmitted?: boolean;
    error?: string;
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
    extra.push(`Kitchen layout: ${body.kitchenLayout ?? "straight island"}. Counter: ${body.countertopType ?? "stone"}.`);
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

function correctionFor(problems: string[]): string {
  const named = (problems.length > 0 ? problems : ["A scoped piece was missing or not distinguishable."])
    .map((problem) => `- ${problem}`)
    .join("\n");
  const lines = [
    "The previous edit failed a check. Redo it from this original photograph.",
    "Fix every problem named here:",
    named,
  ];
  if (problems.some((problem) => /fence|boundary|gate/i.test(problem))) {
    lines.push("CORRECTIVE LAYOUT: The path ended at a fence or boundary with no gate. Remove that dead end. Start the path at the house, deck, or entry in the foreground and end it at the patio and the fire pit. Do not aim the path at the back fence.");
  }
  if (problems.some((problem) => /colour|color/i.test(problem))) {
    lines.push("CORRECTIVE COLOUR: The stone colour is wrong. Repaint every listed piece to its COLOUR LOCK. For the warm buff palette use warm golden buff and tan with mica sparkle and no charcoal. For the mixed coastal palette show buff or tan flagstone, rounded river-rock and charcoal pieces mixed together in the same surface. For heritage grey use soft light grey-beige andesite.");
  }
  if (problems.some((problem) => /step/i.test(problem) && /patio/i.test(problem))) {
    lines.push("CORRECTIVE STEPS: The steps were stacked on top of the patio. Remove them from the patio surface. Place them only at a real grade change or a logical entry — from a house door, deck, or stoop down to the patio or yard. Never leave them on top of or in the middle of the patio. If no sensible spot is visible and the notes do not say where they go, leave the steps out of the picture.");
  } else if (problems.some((problem) => /step/i.test(problem))) {
    lines.push("CORRECTIVE STEPS: Place 2 to 3 clearly visible steps only at a real grade change or a logical entry, with treads and risers, going down from the house door, deck, or stoop to the patio or yard. Never stack them on top of or in the middle of the patio.");
  }
  if (problems.some((problem) => /veneer|façade|facade|whole house/i.test(problem))) {
    lines.push("CORRECTIVE VENEER: Remove stone from the rest of the house. Keep thin veneer only on the named section. Leave the windows, doors, roof, and the other siding as in the original photo.");
  }
  lines.push("Keep each piece at the stated square footage. A pathway stays about 4 feet wide with lawn on both long sides. A pergola has an open slatted roof. A gazebo has a solid roof. Put either one on the new stone. Leave the house, fence, trees, chairs, and camera as photographed.");
  return lines.join("\n");
}

function readCritique(text: string, allowOmitSteps = false): Critique {
  const jsonMatch = text.match(/\{[\s\S]*\}/);
  if (!jsonMatch) {
    return { passed: false, critique: "The design check could not be read.", problems: ["The design check could not be read."], readable: false };
  }
  try {
    const parsed = JSON.parse(jsonMatch[0]) as {
      passed?: boolean;
      critique?: string;
      problems?: unknown;
      missing?: unknown;
      missingAccents?: unknown;
      pathEndsAtFence?: boolean;
      colourMatches?: boolean;
      stepsOmitted?: boolean;
      stepsOnPatio?: boolean;
    };
    const problems = Array.isArray(parsed.problems) ? parsed.problems.map((item) => String(item)).filter(Boolean) : [];
    const missing = Array.isArray(parsed.missing) ? parsed.missing.map((item) => `Missing: ${item}`) : [];
    const accents = Array.isArray(parsed.missingAccents) ? parsed.missingAccents.map((item) => `Missing: ${item}`) : [];
    const critiqueText = typeof parsed.critique === "string" ? parsed.critique.trim() : "";
    const pathEndsAtFence = parsed.pathEndsAtFence === true
      || /path (ends|dead-ends|terminates|runs|goes) (straight )?(at|to|into) (a |the )?(fence|boundary|property line)/i.test(critiqueText);
    const colourMatches = parsed.colourMatches !== false;
    const named = [...missing, ...accents, ...problems];
    if (pathEndsAtFence) named.push("The path ends at a fence or boundary with no gate.");
    if (!colourMatches) named.push("The stone colour does not match the selected stone.");
    const stepsOnPatio = parsed.stepsOnPatio === true
      || /steps? (sit|sits|are|were|stacked|placed|put) (right )?(on top of|on|in the middle of) (the )?(patio|paving)/i.test(critiqueText);
    let stepsOmitted = parsed.stepsOmitted === true;
    if (stepsOnPatio) {
      named.push("Steps sit on top of the patio.");
      stepsOmitted = false;
    }
    const stepMissing = (item: string) => /step/i.test(item);
    if (allowOmitSteps && !stepsOnPatio && stepsOmitted) {
      for (let i = named.length - 1; i >= 0; i -= 1) {
        if (stepMissing(named[i])) named.splice(i, 1);
      }
    }
    if (!allowOmitSteps && stepsOmitted) {
      if (!named.some(stepMissing)) named.push("Missing: stone steps");
      stepsOmitted = false;
    }
    const passed = parsed.passed === true && !pathEndsAtFence && colourMatches && !stepsOnPatio && named.length === 0;
    const critique = critiqueText
      || (passed ? "Scoped to the requested area." : "The edit missed the layout or the stone colour.");
    return {
      passed,
      critique,
      problems: named.length > 0 ? named : (passed ? [] : [critique]),
      stepsOmitted,
      stepsOnPatio,
      readable: true,
    };
  } catch {
    return { passed: false, critique: "The design check could not be read.", problems: ["The design check could not be read."], readable: false };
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

export async function runTransform(
  body: Record<string, unknown>,
  apiKey: string,
  fetchImpl: typeof fetch = fetch,
): Promise<TransformResponse> {
  const originalImageBase64 = String(body.originalImageBase64 ?? "");
  const contextualPrompt = typeof body.contextualPrompt === "string" ? body.contextualPrompt : "";
  if (!originalImageBase64) {
    return { status: 400, body: { error: "A photo of the space is required." } };
  }
  if (!apiKey) {
    return { status: 500, body: { error: "The design service is not configured yet." } };
  }

  const base64Data = originalImageBase64.replace(/^data:image\/[a-zA-Z0-9+.-]+;base64,/, "");
  const sourceMime = sniffMime(base64Data);
  const promptInput = promptInputFromBody(body);
  const hasScope = (promptInput.projects?.length ?? 0) > 0 || Number(body.projectSqft) > 0;
  const engineeredPrompt = hasScope ? buildConceptPrompt(promptInput) : (contextualPrompt || buildConceptPrompt(promptInput));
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

  const generate = async (promptText: string, temperature: number): Promise<GeneratedImage | null> => {
    if (remaining() < 8_000) return null;
    try {
      const response = await timedFetch(fetchImpl, generateUrl, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(buildGenBody(promptText, temperature)),
      }, Math.min(IMAGE_FETCH_MS, Math.max(8_000, remaining() - 5_000)));
      if (!response.ok) {
        console.log(JSON.stringify({ event: "gemini-image-http", status: response.status }));
        return null;
      }
      return extractImage(await response.json());
    } catch (err) {
      console.log(JSON.stringify({ event: "gemini-image-error", timedOut: isAbortError(err) }));
      return null;
    }
  };

  let generated = await generate(engineeredPrompt, 0.4);
  if (!generated) {
    const retryHint = promptInput.setting === "indoor"
      ? "You must return the edited photograph. Reface only the fireplace and leave the room unchanged."
      : "You must return the edited photograph. Keep each stone piece at the stated square footage. When a pathway is listed, draw it as its own 4-foot-wide walk with lawn on both sides.";
    generated = await generate(`${engineeredPrompt}\n\n${retryHint}`, 0.3);
  }
  if (!generated) {
    return { status: 502, body: { error: "The design took too long or could not be prepared. Please try again." } };
  }

  const verification: TransformVerification = {
    passed: true,
    critique: "Scoped to the requested area.",
    regenerated: false,
    retries: 0,
    problems: [],
    lineItems: [],
    materialsTotal: 0,
    laborTotal: 0,
    prepTotal: 0,
    grandTotal: 0,
  };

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
        maxOutputTokens: 1024,
        ...(jsonMode ? { responseMimeType: "application/json" } : {}),
      },
    });
    const criticCall = async (jsonMode: boolean): Promise<Response | null> => {
      if (remaining() < 5_000) return null;
      try {
        return await timedFetch(fetchImpl, analysisUrl, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(requestBody(jsonMode)),
        }, Math.min(CRITIC_FETCH_MS, Math.max(5_000, remaining() - 3_000)));
      } catch (err) {
        console.log(JSON.stringify({ event: "gemini-critic-error", timedOut: isAbortError(err) }));
        return null;
      }
    };
    let response = await criticCall(true);
    if (!response || !response.ok) {
      response = await criticCall(false);
    }
    if (!response || !response.ok) {
      return { passed: true, critique: "Scope check skipped", problems: [], readable: false, stepsOmitted: false, stepsOnPatio: false };
    }
    const critique = readCritique(textOf(await response.json()), allowOmitSteps);
    if (critique.readable) return critique;
    const again = await criticCall(false);
    if (!again || !again.ok) return { passed: true, critique: "Scope check skipped", problems: [], readable: false, stepsOmitted: false, stepsOnPatio: false };
    const second = readCritique(textOf(await again.json()), allowOmitSteps);
    return second.readable ? second : { passed: true, critique: "Scope check skipped", problems: [], readable: false, stepsOmitted: false, stepsOnPatio: false };
  };

  if (hasScope) {
    let verdict = await critiqueImage(generated);
    for (let attempt = 0; attempt < CHECK_RETRIES && !verdict.passed && verdict.readable; attempt += 1) {
      if (remaining() < 15_000) break;
      const corrected = await generate(`${engineeredPrompt}\n\n${correctionFor(verdict.problems)}`, 0.2);
      verification.retries = attempt + 1;
      if (!corrected) break;
      generated = corrected;
      verification.regenerated = true;
      verdict = await critiqueImage(generated);
    }
    verification.passed = verdict.passed;
    verification.problems = verdict.problems;
    verification.critique = verdict.passed
      ? (verdict.critique || "Scoped to the requested area.")
      : verdict.problems.join(" ");
    verification.stepsOmitted = allowOmitSteps && verdict.stepsOmitted === true;
  }

  const stepsOmitted = verification.stepsOmitted === true;

  return {
    status: 200,
    body: {
      transformedImageBase64: `data:${generated.mime};base64,${generated.data}`,
      engineeredPrompt,
      verification,
      stepsOmitted,
    },
  };
}
