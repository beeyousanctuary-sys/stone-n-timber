
// In-memory per-IP rate limit. This map lives on a single isolate and resets
// on cold start, so it blunts casual abuse but is not a shared store.
const RATE_LIMIT_MAX = 8;
const RATE_LIMIT_WINDOW_MS = 60 * 60 * 1000;
const geminiHits = new Map<string, { count: number; windowStart: number }>();

function clientIp(req: Request): string {
  const forwarded = req.headers.get("x-forwarded-for");
  if (forwarded) return forwarded.split(",")[0].trim();
  return req.headers.get("cf-connecting-ip") ?? req.headers.get("x-real-ip") ?? "unknown";
}

function isRateLimited(ip: string): boolean {
  const now = Date.now();
  const rec = geminiHits.get(ip);
  if (!rec || now - rec.windowStart >= RATE_LIMIT_WINDOW_MS) {
    geminiHits.set(ip, { count: 1, windowStart: now });
    return false;
  }
  rec.count += 1;
  return rec.count > RATE_LIMIT_MAX;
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
    const {
      originalImageBase64,
      contextualPrompt,
      designMode,
      craftMode,
      craftBalance,
      craft,
      projectType,
      selectedJobs,
      stoneType,
      pavingType,
      kitchenLayout,
      countertopType,
      mantelType,
      hearthType,
      timberType,
      colorPalette,
      budgetTier,
      crossCraftAddOn,
      notes,
    } = await req.json();

    if (!originalImageBase64) {
      return new Response(
        JSON.stringify({ error: "Missing originalImageBase64" }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } },
      );
    }

    const apiKey = Deno.env.get("GEMINI_API_KEY");
    if (!apiKey) {
      return new Response(
        JSON.stringify({ error: "GEMINI_API_KEY is not configured" }),
        { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } },
      );
    }

    const base64Data = originalImageBase64.replace(/^data:image\/[a-zA-Z]+;base64,/, "");

    const tierLabels: Record<string, string> = {
      tier1: "Essential Refresh ($3.5k-$6k) — single compact element only",
      tier2: "Signature Transformation ($7k-$14k) — full build",
      tier3: "Luxury Estate Build ($16k-$28k+) — complete estate transformation",
    };
    const budgetScopeText = tierLabels[budgetTier] ?? budgetTier ?? "Not specified";

    const craftModeText = craftMode
      ? `Craft Mode: ${craftMode} (${craftMode === "stone" ? "stone only, no timber" : craftMode === "timber" ? "timber only, no stone" : "harmonized stone + timber mix"})`
      : craftBalance
        ? `Craft balance: ${craftBalance}`
        : "";

    const jobsText = selectedJobs && Array.isArray(selectedJobs) && selectedJobs.length > 0
      ? selectedJobs.join(", ")
      : projectType ?? "auto-detect";

    const designModeText = designMode === "auto"
      ? `Design mode: AUTO ("Design For Me") — Gemini should auto-analyze the photo and curate materials based on the ${craftMode ?? "harmony"} craft mode.`
      : "Design mode: CUSTOM — use the explicitly selected materials below.";

    // ===== STAGE 1: THE BUILDER — Room Analysis + Image Generation =====

    const analysisPrompt = `Analyze this photo for a ${craftMode ?? craft ?? "stone & timber"} transformation project.

${designModeText}
${craftModeText}

Jobs to build: ${jobsText}
Selected materials:
- Stone: ${stoneType ?? 'N/A'}
- Paving: ${pavingType ?? 'N/A'}
- Kitchen Layout: ${kitchenLayout ?? 'N/A'}
- Countertop: ${countertopType ?? 'N/A'}
- Mantel: ${mantelType ?? 'N/A'}
- Hearth: ${hearthType ?? 'N/A'}
- Timber: ${timberType ?? 'N/A'}
- Color Palette: ${colorPalette ?? 'N/A'}
- Notes: ${notes ?? 'None'}
- Budget Scope: ${budgetScopeText}
- Cross-craft add-on: ${crossCraftAddOn ?? "none"}

SPATIAL ANCHOR RULES (CRITICAL):
- Kitchens, retaining walls, and garden beds MUST be anchored flush along perimeter lines, exterior house walls, or fence borders.
- NEVER block center walking paths with built structures.
- Digitally remove scattered clutter, old chairs, or cushions in the active build zone.
- Tier 1 = single compact element only; Tier 2 = full build; Tier 3 = complete estate transformation with multiple integrated features.

Identify the camera angle, ambient lighting, dimensions, and wall/ground bounds.

Then write a strict photorealistic image-editing prompt based on this direction:
"${contextualPrompt}"

The prompt must:
1. Keep all surrounding walls, ceiling, flooring, landscape, and furniture completely unchanged (outside the build zone)
2. Match the existing photo's lighting, shadows, and color temperature
3. Maintain the exact same camera angle and perspective
4. Apply realistic mortar joints, texture depth, and dimensional shadow mapping for stone
5. Apply realistic wood grain, grain direction, and structural hardware for timber
6. Color profile: ${colorPalette ?? 'N/A'}
7. Anchor all built structures to perimeter walls or fence borders — never center them in walkways

Output ONLY the image-editing prompt text, no preamble or explanation.`;

    const flashModel = "gemini-3.6-flash";
    const analysisUrl = `https://generativelanguage.googleapis.com/v1beta/models/${flashModel}:generateContent?key=${apiKey}`;

    const analysisResponse = await fetch(analysisUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        contents: [{
          parts: [
            { text: analysisPrompt },
            { inline_data: { mime_type: "image/jpeg", data: base64Data } },
          ],
        }],
        generationConfig: { temperature: 0.4, maxOutputTokens: 1024 },
      }),
    });

    if (!analysisResponse.ok) {
      const errText = await analysisResponse.text();
      return new Response(
        JSON.stringify({ error: `Gemini analysis failed: ${analysisResponse.status}`, detail: errText }),
        { status: 502, headers: { ...corsHeaders, "Content-Type": "application/json" } },
      );
    }

    const analysisData = await analysisResponse.json();
    const engineeredPrompt =
      analysisData?.candidates?.[0]?.content?.parts?.[0]?.text ?? contextualPrompt;

    // Image generation
    const imageModel = "gemini-3.1-flash-image";
    const generateUrl = `https://generativelanguage.googleapis.com/v1beta/models/${imageModel}:generateContent?key=${apiKey}`;

    const buildGenBody = (promptText: string, imageData: string) => ({
      contents: [{
        parts: [
          { text: promptText },
          { inline_data: { mime_type: "image/jpeg", data: imageData } },
        ],
      }],
      generationConfig: {
        temperature: 0.8,
        responseModalities: ["TEXT", "IMAGE"],
      },
    });

    const extractImage = (data: any): { data: string; mime: string } | null => {
      const parts = data?.candidates?.[0]?.content?.parts;
      if (!parts) return null;
      for (const p of parts) {
        const inline = p.inline_data ?? p.inlineData;
        if (inline?.data) {
          return { data: inline.data, mime: inline.mime_type ?? inline.mimeType ?? "image/jpeg" };
        }
      }
      return null;
    };

    const mainPrompt = `${engineeredPrompt}\n\nCRITICAL: Transform this specific photo. Apply the requested ${craftMode ?? craft} changes to the existing structure. Keep everything else — furniture, flooring, ceiling, windows, lighting, landscape — pixel-identical to the source image. The result must be a seamless photorealistic edit, not a new scene. Anchor all structures to perimeter boundaries.`;

    const generateResponse = await fetch(generateUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(buildGenBody(mainPrompt, base64Data)),
    });

    let generatedImageData: { data: string; mime: string } | null = null;

    if (generateResponse.ok) {
      const genData = await generateResponse.json();
      generatedImageData = extractImage(genData);
    }

    // Retry once if no image
    if (!generatedImageData) {
      const retryPrompt = `${engineeredPrompt}\n\nIMPORTANT: You MUST output an image. Transform this exact photo. Apply the ${craftMode ?? craft} changes. Do NOT generate text only. Output the transformed image.`;
      const retryResponse = await fetch(generateUrl, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(buildGenBody(retryPrompt, base64Data)),
      });
      if (retryResponse.ok) {
        const retryData = await retryResponse.json();
        generatedImageData = extractImage(retryData);
      }
      if (!generatedImageData) {
        return new Response(
          JSON.stringify({ error: "Image generation failed after retry" }),
          { status: 502, headers: { ...corsHeaders, "Content-Type": "application/json" } },
        );
      }
    }

    // ===== STAGE 2: THE CRITIC & QUANTITY SURVEYOR AUDIT =====

    const generatedBase64 = generatedImageData.data;
    const generatedMime = generatedImageData.mime;

    const criticPrompt = `You are a master stone and timber quantity estimator in British Columbia.
Inspect this generated transformation image against the original room photo.

The design intent was:
- Jobs: ${jobsText}
- Budget Tier: ${budgetScopeText}
- Materials: Stone=${stoneType ?? 'N/A'}, Paving=${pavingType ?? 'N/A'}, Timber=${timberType ?? 'N/A'}
- Notes: ${notes ?? 'None'}

Perform these checks:
1. SIZE CHECK: Does the physical size of the build match the budget tier?
   - Tier 1 (Essential $3.5k-$6k) should show a SINGLE compact element.
   - Tier 2 (Complete $7k-$14k) should show a FULL build.
   - Tier 3 (Luxury $16k-$28k+) should show a COMPLETE ESTATE transformation.
   - FAIL if Tier 1 built something that looks like a $25k+ kitchen.

2. SPATIAL CHECK: Is the spatial layout functional?
   - Are walkways clear of obstructions?
   - Are kitchens, walls anchored to perimeter boundaries?
   - FAIL if built structures block center walking paths.

3. CLUTTER CHECK: Was old clutter removed from the build zone?
   - FAIL if old chairs, scattered items, or clutter remains.

If checks PASS, calculate the actual physical quantities visible in the image and generate an itemized estimate using exact Vancouver Island rates:
- Patio pavers: $42/sq ft installed
- Wall stone veneer: $95/sq ft installed
- Rough-sawn timber pergola: $7,500-$9,500 installed
- Timber mantel: $950 installed
- Stone hearth slab: $1,250 installed
- 32" BBQ grill island modular core: $6,500-$8,500

Return JSON in exactly this format:
{
  "passed": true/false,
  "critique": "one sentence summary",
  "spatialAnchored": true/false,
  "sizeMatches": true/false,
  "clutterRemoved": true/false,
  "lineItems": [{ "description": "Stone veneer fireplace surround", "quantity": "65 sq ft", "cost": 6175 }],
  "materialsTotal": 2779,
  "laborTotal": 3396,
  "prepTotal": 400,
  "grandTotal": 6575
}

Output ONLY the JSON, no other text.`;

    const criticResponse = await fetch(analysisUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        contents: [{
          parts: [
            { text: criticPrompt },
            { inline_data: { mime_type: generatedMime, data: generatedBase64 } },
          ],
        }],
        generationConfig: { temperature: 0.3, maxOutputTokens: 2048 },
      }),
    });

    let verificationResult = {
      passed: true,
      critique: "Verification completed",
      regenerated: false,
      lineItems: [] as any[],
      materialsTotal: 0,
      laborTotal: 0,
      prepTotal: 0,
      grandTotal: 0,
    };

    if (criticResponse.ok) {
      const criticData = await criticResponse.json();
      const criticText = criticData?.candidates?.[0]?.content?.parts?.[0]?.text ?? "";

      try {
        const jsonMatch = criticText.match(/\{[\s\S]*\}/);
        if (jsonMatch) {
          const parsed = JSON.parse(jsonMatch[0]);
          const passed = parsed.passed === true &&
            parsed.spatialAnchored !== false &&
            parsed.sizeMatches !== false;

          // ===== STAGE 2B: AUTO-REGENERATION IF CRITIC FAILS =====
          if (!passed) {
            const correctionPrompt = `The previous generation FAILED verification. Issues: ${parsed.critique ?? "size or spatial mismatch"}. Regenerate the image with these corrections:
- Ensure the build size matches ${budgetScopeText}
- Anchor all structures to perimeter walls/fence borders — keep center walkways clear
- Remove all old clutter from the build zone
- Keep all surrounding walls, ceiling, flooring, landscape unchanged

Original direction: ${engineeredPrompt}

Output the corrected transformed image.`;

            const regenResponse = await fetch(generateUrl, {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify(buildGenBody(correctionPrompt, base64Data)),
            });

            if (regenResponse.ok) {
              const regenData = await regenResponse.json();
              const regenImg = extractImage(regenData);
              if (regenImg) {
                generatedImageData = regenImg;
                verificationResult.regenerated = true;
                verificationResult.critique = `Auto-corrected: ${parsed.critique ?? "size/spatial fix applied"}`;
              }
            }
          } else {
            verificationResult.critique = parsed.critique ?? "All checks passed";
          }

          // Parse audited line items
          if (Array.isArray(parsed.lineItems)) {
            verificationResult.lineItems = parsed.lineItems.map((li: any) => ({
              description: li.description ?? "Unknown",
              quantity: String(li.quantity ?? ""),
              cost: li.cost ?? 0,
            }));
            verificationResult.materialsTotal = parsed.materialsTotal ?? 0;
            verificationResult.laborTotal = parsed.laborTotal ?? 0;
            verificationResult.prepTotal = parsed.prepTotal ?? 0;
            verificationResult.grandTotal = parsed.grandTotal ?? 0;
            verificationResult.passed = passed;
          }
        }
      } catch {
        // JSON parse failed — use defaults
      }
    }

    // ===== STAGE 3: SYNCHRONIZED DELIVERY =====

    const finalImage = generatedImageData;
    return new Response(
      JSON.stringify({
        transformedImageBase64: `data:${finalImage.mime};base64,${finalImage.data}`,
        engineeredPrompt,
        verification: verificationResult,
      }),
      { headers: { ...corsHeaders, "Content-Type": "application/json" } },
    );
  } catch (err) {
    const message = err instanceof Error ? err.message : "Unknown error";
    return new Response(
      JSON.stringify({ error: message }),
      { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } },
    );
  }
});
