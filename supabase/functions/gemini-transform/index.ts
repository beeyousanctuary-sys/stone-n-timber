import { buildConceptPrompt, buildScopeCritiquePrompt, type ConceptPromptInput } from "./prompt.ts";

// In-memory per-IP rate limit. This map lives on a single isolate and resets
// on cold start, so it blunts casual abuse but is not a shared store.
const RATE_LIMIT_MAX = 8;
const RATE_LIMIT_WINDOW_MS = 60 * 60 * 1000;
const requestHits = new Map<string, { count: number; windowStart: number }>();

function clientIp(req: Request): string {
  const forwarded = req.headers.get("x-forwarded-for");
  if (forwarded) return forwarded.split(",")[0].trim();
  return req.headers.get("cf-connecting-ip") ?? req.headers.get("x-real-ip") ?? "unknown";
}

function isRateLimited(ip: string): boolean {
  const now = Date.now();
  const rec = requestHits.get(ip);
  if (!rec || now - rec.windowStart >= RATE_LIMIT_WINDOW_MS) {
    requestHits.set(ip, { count: 1, windowStart: now });
    return false;
  }
  rec.count += 1;
  return rec.count > RATE_LIMIT_MAX;
}

function asStringArray(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.map((item) => String(item)).filter((item) => item.length > 0);
}

function promptInputFromBody(body: Record<string, unknown>): ConceptPromptInput {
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
  };
  const jobs = asStringArray(body.selectedJobs);
  const accents = asStringArray(body.timberAccents);
  const timberAccents = accents.length > 0
    ? accents
    : jobs.filter((job) => ["pergola", "gazebo", "privacy_screen", "timber_steps", "timber_bench", "timber_mantel", "timber_shelves", "timber_nooks"].includes(job));
  const craftMode = body.craftMode === "harmony" || body.craftMode === "timber" || body.craftMode === "stone"
    ? body.craftMode
    : timberAccents.length > 0 ? "harmony" : "stone";

  const extra: string[] = [];
  const rawProjects = Array.isArray(body.projects) ? body.projects : [];
  const projects = rawProjects.map((item) => {
    const row = item as Record<string, unknown>;
    const job = String(row.job ?? row.label ?? "patio");
    return {
      label: labels[job] ?? String(row.label ?? job),
      sqft: Number(row.sqft) || 0,
      stoneLabel: String(row.stone ?? row.stoneLabel ?? "BC Basalt Flagstone"),
      colour: String(row.colour ?? row.color ?? ""),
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
    timberAccents,
    timberType: String(body.timberType ?? "Live-Edge Western Red Cedar"),
    timberTone: String(body.timberTone ?? "Natural Cedar"),
    privacyScreenLf: Number(body.privacyScreenLf) || 16,
    timberStepCount: Number(body.timberStepCount) || 4,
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
  };
}

Deno.serve(async (req: Request) => {
  const corsHeaders = {
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Methods": "GET, POST, PUT, DELETE, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type, Authorization, X-Client-Info, Apikey",
  };

  if (req.method === "OPTIONS") {
    return new Response(null, { status: 200, headers: corsHeaders });
  }

  if (isRateLimited(clientIp(req))) {
    return new Response(
      JSON.stringify({ error: "Too many design requests. Please try again later." }),
      { status: 429, headers: { ...corsHeaders, "Content-Type": "application/json" } },
    );
  }

  try {
    const body = await req.json();
    const originalImageBase64 = String(body.originalImageBase64 ?? "");
    const contextualPrompt = typeof body.contextualPrompt === "string" ? body.contextualPrompt : "";

    if (!originalImageBase64) {
      return new Response(
        JSON.stringify({ error: "A photo of the space is required." }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } },
      );
    }

    const apiKey = Deno.env.get("GEMINI_API_KEY");
    if (!apiKey) {
      return new Response(
        JSON.stringify({ error: "The design service is not configured yet." }),
        { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } },
      );
    }

    const base64Data = originalImageBase64.replace(/^data:image\/[a-zA-Z0-9+.-]+;base64,/, "");
    const promptInput = promptInputFromBody(body);
    const hasScope = (promptInput.projects?.length ?? 0) > 0 || Number(body.projectSqft) > 0;
    const engineeredPrompt = hasScope ? buildConceptPrompt(promptInput) : (contextualPrompt || buildConceptPrompt(promptInput));

    const imageModel = "gemini-3.1-flash-image";
    const generateUrl = `https://generativelanguage.googleapis.com/v1beta/models/${imageModel}:generateContent?key=${apiKey}`;
    const flashModel = "gemini-3.6-flash";
    const analysisUrl = `https://generativelanguage.googleapis.com/v1beta/models/${flashModel}:generateContent?key=${apiKey}`;

    const buildGenBody = (promptText: string, imageData: string) => ({
      contents: [{
        parts: [
          { text: promptText },
          { inline_data: { mime_type: "image/jpeg", data: imageData } },
        ],
      }],
      generationConfig: {
        temperature: 0.4,
        responseModalities: ["TEXT", "IMAGE"],
      },
    });

    const extractImage = (data: any): { data: string; mime: string } | null => {
      const parts = data?.candidates?.[0]?.content?.parts;
      if (!parts) return null;
      for (const part of parts) {
        const inline = part.inline_data ?? part.inlineData;
        if (inline?.data) {
          return { data: inline.data, mime: inline.mime_type ?? inline.mimeType ?? "image/jpeg" };
        }
      }
      return null;
    };

    const generateResponse = await fetch(generateUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(buildGenBody(engineeredPrompt, base64Data)),
    });

    let generatedImageData: { data: string; mime: string } | null = null;
    if (generateResponse.ok) {
      generatedImageData = extractImage(await generateResponse.json());
    }

    if (!generatedImageData) {
      const retryHint = promptInput.setting === "indoor"
        ? "You must return the edited photograph. Reface only the fireplace and leave the room unchanged."
        : "You must return the edited photograph. Keep the stonework to the stated square footage and leave the rest of the yard unchanged.";
      const retryPrompt = `${engineeredPrompt}\n\n${retryHint}`;
      const retryResponse = await fetch(generateUrl, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(buildGenBody(retryPrompt, base64Data)),
      });
      if (retryResponse.ok) {
        generatedImageData = extractImage(await retryResponse.json());
      }
      if (!generatedImageData) {
        return new Response(
          JSON.stringify({ error: "The design could not be prepared. Please try again." }),
          { status: 502, headers: { ...corsHeaders, "Content-Type": "application/json" } },
        );
      }
    }

    let verificationResult = {
      passed: true,
      critique: "Scoped to the requested area.",
      regenerated: false,
      lineItems: [] as { description: string; quantity: string; cost: number }[],
      materialsTotal: 0,
      laborTotal: 0,
      prepTotal: 0,
      grandTotal: 0,
    };

    if (hasScope) {
      const readCheck = (criticText: string) => {
        const jsonMatch = criticText.match(/\{[\s\S]*\}/);
        if (!jsonMatch) return null;
        const parsed = JSON.parse(jsonMatch[0]);
        const critique = typeof parsed.critique === "string" ? parsed.critique : "";
        const named = (value: unknown) => Array.isArray(value) ? value.map((item) => String(item)).filter((item) => item.length > 0) : [];
        const pathEndsAtFence = parsed.pathEndsAtFence === true
          || /path (ends|dead-ends|terminates|runs|goes) (straight )?(at|to|into) (a |the )?(fence|boundary|property line)/i.test(critique);
        const colourMatches = parsed.colourMatches !== false;
        const pathSeparate = parsed.pathSeparate !== false && !/merged into the patio|no separate path|pathway is missing|path is missing/i.test(critique);
        const missingElements = named(parsed.missingElements);
        const missingAccents = named(parsed.missingAccents);
        const passed = parsed.passed === true && !pathEndsAtFence && colourMatches && pathSeparate && missingElements.length === 0 && missingAccents.length === 0;
        return {
          passed,
          pathEndsAtFence,
          pathSeparate,
          colourMatches,
          missingElements,
          missingAccents,
          critique: critique || (passed ? "Scoped to the requested area." : "The edit missed a required piece, the layout, or the stone colour."),
        };
      };
      const correctivePrompt = (check: { critique: string; pathEndsAtFence: boolean; pathSeparate: boolean; colourMatches: boolean; missingElements: string[]; missingAccents: string[] }) => {
        const lines = [
          engineeredPrompt,
          "",
          `The previous edit failed a check: ${check.critique}`,
        ];
        const missing = [...check.missingElements, ...check.missingAccents];
        if (missing.length > 0 || !check.pathSeparate) {
          const names = missing.length > 0 ? missing.join(", ") : "pathway";
          lines.push(`CORRECTIVE SCOPE: These elements were missing or not distinguishable: ${names}. Draw each named piece so a client can see it on its own. If the pathway is named, draw a separate strip about 3 to 4 feet wide with lawn on both sides, from the foreground house, deck, or concrete edge to a patio that sits out in the yard. Do not merge the path into the patio. Put the fire pit on the patio, not against the fence. If steps are named, build a flight with visible treads and risers, not a flat pad. A pergola must have an open slatted roof. A gazebo must have a solid pitched roof.`);
        }
        if (check.pathEndsAtFence) {
          lines.push("CORRECTIVE LAYOUT: The path ended at a fence or boundary with no gate. Remove that dead end. Start the path at the house, deck, or entry in the foreground and end it at the patio. Do not aim the path at the back fence.");
        }
        if (!check.colourMatches) {
          lines.push("CORRECTIVE COLOUR: The stone colour is wrong. Repaint every listed piece to its COLOUR LOCK. For a warm buff or mica sandstone palette, use warm golden buff, tan and brown tones with mica sparkle. No dark grey, charcoal, or black stone.");
        }
        lines.push("Keep each piece at the stated square footage. Put any pergola or gazebo on the new stone. Leave the house, fence, trees, chairs, and camera as photographed.");
        return lines.join("\n");
      };
      for (let retry = 0; retry <= 2; retry++) {
        const criticResponse = await fetch(analysisUrl, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            contents: [{
              parts: [
                { text: "ORIGINAL PHOTO, before the edit:" },
                { inline_data: { mime_type: "image/jpeg", data: base64Data } },
                { text: "EDITED CONCEPT to check:" },
                { inline_data: { mime_type: generatedImageData.mime, data: generatedImageData.data } },
                { text: buildScopeCritiquePrompt(promptInput) },
              ],
            }],
            generationConfig: { temperature: 0.2, maxOutputTokens: 768 },
          }),
        });
        if (!criticResponse.ok) break;
        try {
          const criticData = await criticResponse.json();
          const criticText = criticData?.candidates?.[0]?.content?.parts?.map((part: { text?: string }) => part.text ?? "").join("\n") ?? "";
          const check = readCheck(criticText);
          if (!check) break;
          verificationResult.passed = check.passed;
          verificationResult.critique = check.critique;
          if (check.passed || retry === 2) break;
          const regenResponse = await fetch(generateUrl, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(buildGenBody(correctivePrompt(check), base64Data)),
          });
          if (!regenResponse.ok) break;
          const regenImg = extractImage(await regenResponse.json());
          if (!regenImg) break;
          generatedImageData = regenImg;
          verificationResult.regenerated = true;
        } catch {
          break;
        }
      }
    }

    return new Response(
      JSON.stringify({
        transformedImageBase64: `data:${generatedImageData.mime};base64,${generatedImageData.data}`,
        engineeredPrompt,
        verification: verificationResult,
      }),
      { headers: { ...corsHeaders, "Content-Type": "application/json" } },
    );
  } catch (err) {
    const message = err instanceof Error ? err.message : "The design could not be prepared.";
    return new Response(
      JSON.stringify({ error: message }),
      { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } },
    );
  }
});
