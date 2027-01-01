import { deliverClientMail, preparingLetter } from "./clientMail.ts";
import { briefForLead, labelForBudget, labelForCraft, labelForJob, materialPrefsForLead } from "./leadPrefs.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization, X-Client-Info, Apikey",
};

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });

function stripDataUrl(input: string): { bytes: Uint8Array; contentType: string } {
  const match = input.match(/^data:(image\/[a-zA-Z0-9+.-]+);base64,(.+)$/);
  const contentType = match?.[1] ?? "image/jpeg";
  const b64 = match?.[2] ?? input.replace(/^data:image\/[a-zA-Z0-9+.-]+;base64,/, "");
  const binary = atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return { bytes, contentType };
}

function cleanAdToken(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const cleaned = value.trim().toLowerCase().replace(/[^a-z0-9._-]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 80);
  return /^[a-z0-9][a-z0-9._-]{0,79}$/.test(cleaned) ? cleaned : null;
}

function extFor(contentType: string): string {
  if (contentType.includes("png")) return "png";
  if (contentType.includes("webp")) return "webp";
  return "jpg";
}

function cleanOrigin(value: string): string {
  const trimmed = value.trim();
  if (!trimmed) return "";
  try {
    return new URL(trimmed).origin;
  } catch {
    return trimmed.replace(/\/$/, "");
  }
}

function isPreviewOrigin(value: string): boolean {
  return /webcontainer|local-credentialless|bolt\.new|stackblitz|localhost|127\.0\.0\.1/i.test(value);
}

const PUBLISHED_SITE_ORIGIN = "https://stoneandtimbermarketplace.bolt.host";
const RETIRED_HOST = /beeyousanctuary-sys-m4h6\.bolt\.host/i;

function usableConfigured(value: string): string {
  const clean = cleanOrigin(value);
  if (!clean || RETIRED_HOST.test(clean) || isPreviewOrigin(clean)) return "";
  return clean;
}

function reviewOrigin(req: Request): string {
  const configured = usableConfigured(Deno.env.get("APP_ORIGIN") || "");
  const requestOrigin = cleanOrigin(req.headers.get("origin") || req.headers.get("referer") || "");
  const requestUsable = requestOrigin && !RETIRED_HOST.test(requestOrigin) ? requestOrigin : "";
  const site = usableConfigured(Deno.env.get("SITE_URL") || "");
  if (configured) return configured;
  if (requestUsable) return requestUsable;
  if (site) return site;
  return PUBLISHED_SITE_ORIGIN;
}

function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { status: 200, headers: corsHeaders });
  }
  if (req.method !== "POST") {
    return json({ error: "Method not allowed" }, 405);
  }

  const supabaseUrl = Deno.env.get("SUPABASE_URL") ?? "";
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
  if (!supabaseUrl || !serviceKey) {
    return json({ error: "Server is not configured" }, 500);
  }

  try {
    const body = await req.json();
    const name = String(body.name ?? "").trim();
    const email = String(body.email ?? "").trim();
    const phone = body.phone ? String(body.phone).trim() : "";
    const location = String(body.location ?? "").trim();
    const craft = String(body.craft ?? "").trim();
    const jobs = Array.isArray(body.jobs) ? body.jobs.map((j: unknown) => String(j)) : [];
    const budgetTier = String(body.budgetTier ?? "").trim();
    const notes = String(body.notes ?? "").trim();
    const rawPrefs = (body.materialPrefs ?? {}) as Record<string, unknown>;
    const incomingBrief = (body.brief ?? {}) as Record<string, unknown>;
    const first = (...values: unknown[]) => values.find((value) => value != null && value !== "");
    const brief = briefForLead({
      ...incomingBrief,
      timberType: first(incomingBrief.timberType, rawPrefs.timberType, rawPrefs.Timber),
      timberTone: first(incomingBrief.timberTone, rawPrefs.timberTone, rawPrefs["Timber tone"]),
      privacyScreenLf: first(incomingBrief.privacyScreenLf, rawPrefs.privacyScreenLf),
      timberStepCount: first(incomingBrief.timberStepCount, rawPrefs.timberStepCount),
      kitchenLayout: first(incomingBrief.kitchenLayout, rawPrefs.kitchenLayout),
      countertopType: first(incomingBrief.countertopType, rawPrefs.countertopType),
      mantelType: first(incomingBrief.mantelType, rawPrefs.mantelType),
      hearthType: first(incomingBrief.hearthType, rawPrefs.hearthType),
      palette: first(incomingBrief.palette, rawPrefs.palette),
      comfortBudget: first(incomingBrief.comfortBudget, rawPrefs.comfortBudget),
      projectSqft: first(incomingBrief.projectSqft, rawPrefs.projectSqft),
    }, { jobs, craft, setting: body.setting === "indoor" ? "indoor" : undefined });
    const projects = Array.isArray(brief.projects) ? brief.projects : [];
    const materialPrefs = materialPrefsForLead({
      jobs,
      craft,
      setting: body.setting === "indoor" || brief.setting === "indoor" ? "indoor" : undefined,
      projects,
      timberAccents: Array.isArray(brief.timberAccents) ? brief.timberAccents.map((accent) => String(accent)) : [],
      stoneStyle: rawPrefs.stoneStyle ?? (projects[0] as { stone?: unknown } | undefined)?.stone,
      pavingType: rawPrefs.pavingType,
      timberType: brief.timberType,
      timberTone: brief.timberTone,
      palette: brief.palette,
      comfortBudget: brief.comfortBudget,
      budgetTier,
      colorProfile: rawPrefs.colorProfile,
      stoneProfile: rawPrefs.stoneProfile,
      projectSqft: brief.projectSqft,
      kitchenLayout: brief.kitchenLayout,
      countertopType: brief.countertopType,
      mantelType: brief.mantelType,
      hearthType: brief.hearthType,
      privacyScreenLf: brief.privacyScreenLf,
      timberStepCount: brief.timberStepCount,
      estimate: brief.estimate as { stoneLow?: unknown; stoneHigh?: unknown; timberLow?: unknown; timberHigh?: unknown },
    });
    const estimateLowCents = Number.isFinite(body.estimateLowCents) ? Math.round(body.estimateLowCents) : null;
    const estimateHighCents = Number.isFinite(body.estimateHighCents) ? Math.round(body.estimateHighCents) : null;
    const beforeImageBase64 = String(body.beforeImageBase64 ?? "");
    const conceptImageBase64 = String(body.conceptImageBase64 ?? "");

    if (name.length > 120) return json({ error: "Please shorten your name to 120 characters." }, 400);
    const shownName = name || "Homeowner";
    if (!/^[A-Za-z0-9._%+\-]+@[A-Za-z0-9.\-]+\.[A-Za-z]{2,}$/.test(email)) {
      return json({ error: "Please enter a valid email address." }, 400);
    }
    if (jobs.length < 1) return json({ error: "Select at least one job." }, 400);

    const leadId = crypto.randomUUID();
    const photoPaths: string[] = [];
    let beforePath: string | null = null;
    let conceptPath: string | null = null;

    const upload = async (path: string, bytes: Uint8Array, contentType: string) => {
      const res = await fetch(`${supabaseUrl}/storage/v1/object/lead-photos/${path}`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${serviceKey}`,
          apikey: serviceKey,
          "Content-Type": contentType,
          "x-upsert": "true",
        },
        body: bytes,
      });
      if (!res.ok) {
        const detail = await res.text();
        throw new Error(`Photo upload failed (${res.status}): ${detail.slice(0, 200)}`);
      }
    };

    if (beforeImageBase64) {
      const before = stripDataUrl(beforeImageBase64);
      if (before.bytes.byteLength < 100 || before.bytes.byteLength > 10_000_000) {
        return json({ error: "The space photo could not be read. Try a smaller JPG or PNG." }, 400);
      }
      beforePath = `${leadId}/before.${extFor(before.contentType)}`;
      photoPaths.push(beforePath);
      await upload(beforePath, before.bytes, before.contentType);
    }

    if (conceptImageBase64) {
      const concept = stripDataUrl(conceptImageBase64);
      if (concept.bytes.byteLength >= 100 && concept.bytes.byteLength <= 10_000_000) {
        conceptPath = `${leadId}/concept.${extFor(concept.contentType)}`;
        await upload(conceptPath, concept.bytes, concept.contentType);
        photoPaths.push(conceptPath);
      }
    }

    const rpcRes = await fetch(`${supabaseUrl}/rest/v1/rpc/submit_lead`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${serviceKey}`,
        apikey: serviceKey,
        "Content-Type": "application/json",
        Prefer: "return=representation",
      },
      body: JSON.stringify({
        p_name: name,
        p_email: email,
        p_phone: phone || null,
        p_location: location || null,
        p_craft: craft || null,
        p_jobs: jobs,
        p_budget_tier: budgetTier || null,
        p_notes: notes || null,
        p_material_prefs: materialPrefs,
        p_photo_paths: photoPaths,
        p_concept_image_path: conceptPath,
        p_estimate_low_cents: estimateLowCents,
        p_estimate_high_cents: estimateHighCents,
        p_brief: { ...brief, storageLeadId: leadId },
        p_id: leadId,
        p_utm_source: cleanAdToken(body.utmSource),
        p_utm_medium: cleanAdToken(body.utmMedium),
        p_utm_campaign: cleanAdToken(body.utmCampaign),
      }),
    });

    const rpcText = await rpcRes.text();
    if (!rpcRes.ok) {
      let message = "Could not save your brief. Please try again.";
      try {
        const err = JSON.parse(rpcText);
        message = err.message || err.hint || message;
      } catch {
        /* keep default */
      }
      return json({ error: message }, rpcRes.status === 409 || rpcText.includes("Too many") ? 429 : 400);
    }

    const saved = JSON.parse(rpcText) as { id: string; accessToken: string; status: string };
    await fetch(`${supabaseUrl}/rest/v1/leads?id=eq.${saved.id}`, {
      method: "PATCH",
      headers: {
        Authorization: `Bearer ${serviceKey}`,
        apikey: serviceKey,
        "Content-Type": "application/json",
        Prefer: "return=minimal",
      },
      body: JSON.stringify({ status: "new" }),
    }).catch(() => undefined);
    await fetch(`${supabaseUrl}/rest/v1/leads?id=eq.${saved.id}`, {
      method: "PATCH",
      headers: {
        Authorization: `Bearer ${serviceKey}`,
        apikey: serviceKey,
        "Content-Type": "application/json",
        Prefer: "return=minimal",
      },
      body: JSON.stringify({
        needs_custom_review: body.needsCustomReview === true,
        client_requested_changes: false,
      }),
    }).catch(() => undefined);

    const signPath = async (path: string) => {
      const res = await fetch(`${supabaseUrl}/storage/v1/object/sign/lead-photos/${path}`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${serviceKey}`,
          apikey: serviceKey,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ expiresIn: 60 * 60 * 24 * 7 }),
      });
      if (!res.ok) return null;
      const data = await res.json();
      const signed = data.signedURL || data.signedUrl;
      if (!signed) return null;
      return signed.startsWith("http") ? signed : `${supabaseUrl}/storage/v1${signed}`;
    };

    const beforeUrl = beforePath ? await signPath(beforePath) : null;
    const conceptUrl = conceptPath ? await signPath(conceptPath) : null;

    const notifyEmail = Deno.env.get("LEAD_NOTIFY_EMAIL") || "rockstarmasonryltd@gmail.com";
    const resendKey = Deno.env.get("RESEND_API_KEY");
    let emailSent = false;
    let emailError: string | undefined;

    const formatDollars = (cents: number | null) =>
      cents == null ? "—" : `$${(cents / 100).toLocaleString("en-CA", { minimumFractionDigits: 0 })}`;

    const prefRecord = materialPrefs as Record<string, unknown>;
    const tradeNames = ["Stone work", "Timber work"];
    const tradeRows = tradeNames
      .filter((name) => prefRecord[name] != null && String(prefRecord[name]).length > 0)
      .map((name) => `<li><strong>${escapeHtml(name)}:</strong> ${escapeHtml(String(prefRecord[name]))}</li>`)
      .join("");
    const prefRows = Object.entries(prefRecord)
      .filter(([k, v]) => !tradeNames.includes(k) && v != null && String(v).length > 0)
      .map(([k, v]) => `<li><strong>${escapeHtml(k)}:</strong> ${escapeHtml(String(v))}</li>`)
      .join("");
    const place = typeof brief.place === "string" ? brief.place : "";
    const locationLine = place ? `${place}${location ? ` · ${location}` : ""}` : (location || "—");

    const html = `
      <h2>New Stone &amp; Timber lead</h2>
      <p>${beforeUrl ? "A homeowner submitted a design brief. The original space photo is the reference — keep it with the file." : "A homeowner requested a free site walkthrough. No space photo was uploaded."}</p>
      <ul>
        <li><strong>Name:</strong> ${escapeHtml(shownName)}</li>
        <li><strong>Email:</strong> ${escapeHtml(email)}</li>
        <li><strong>Phone:</strong> ${escapeHtml(phone || "Not provided (optional until deposit)")}</li>
        <li><strong>Location:</strong> ${escapeHtml(locationLine)}</li>
        <li><strong>Craft:</strong> ${escapeHtml(labelForCraft(craft) || "—")}</li>
        <li><strong>Jobs:</strong> ${escapeHtml(jobs.map((job) => labelForJob(job)).join(", "))}</li>
        <li><strong>Budget:</strong> ${escapeHtml(budgetTier ? labelForBudget(budgetTier) : "—")}</li>
        <li><strong>Estimated range:</strong> ${formatDollars(estimateLowCents)} – ${formatDollars(estimateHighCents)}</li>
        <li><strong>Lead ID:</strong> ${escapeHtml(saved.id)}</li>
      </ul>
      <p><a href="${escapeHtml(`${reviewOrigin(req)}/admin`)}">Review &amp; assign</a></p>
      ${notes ? `<p><strong>Notes:</strong><br/>${escapeHtml(notes).replaceAll("\n", "<br/>")}</p>` : ""}
      ${tradeRows ? `<p><strong>Work by trade</strong></p><ul>${tradeRows}</ul>` : ""}
      ${prefRows ? `<p><strong>Material preferences</strong></p><ul>${prefRows}</ul>` : ""}
      <p>
        <strong>Before photo (homeowner's space — reference):</strong>
        ${beforeUrl ? `<a href="${beforeUrl}">Open signed link (7 days)</a>` : "not provided"}
      </p>
      <p>
        <strong>Design concept:</strong>
        ${conceptUrl ? `<a href="${conceptUrl}">Open signed link (7 days)</a>` : "not provided"}
      </p>
      ${beforeUrl ? `<p><img src="${beforeUrl}" alt="Before photo of the space" width="480" /></p>` : ""}
      ${conceptUrl ? `<p><img src="${conceptUrl}" alt="Design concept" width="480" /></p>` : ""}
    `;

    if (!resendKey) {
      emailError = "RESEND_API_KEY is not set";
    } else {
      try {
        const mailRes = await fetch("https://api.resend.com/emails", {
          method: "POST",
          headers: {
            Authorization: `Bearer ${resendKey}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            from: Deno.env.get("MAIL_FROM") || "Stone & Timber <onboarding@resend.dev>",
            to: [notifyEmail],
            reply_to: Deno.env.get("MAIL_REPLY_TO") || email,
            subject: `New lead: ${shownName} — ${jobs.map((job) => labelForJob(job)).join(", ") || "project"} (${location || "Island"})`,
            html,
          }),
        });
        if (!mailRes.ok) {
          const detail = await mailRes.text();
          emailError = `Resend ${mailRes.status}: ${detail.slice(0, 240)}`;
        } else {
          emailSent = true;
        }
      } catch (err) {
        emailError = err instanceof Error ? err.message : "Email send failed";
      }
    }

    let projectToken = "";
    const tokenRes = await fetch(`${supabaseUrl}/rest/v1/leads?id=eq.${saved.id}&select=project_token`, {
      headers: { Authorization: `Bearer ${serviceKey}`, apikey: serviceKey },
    });
    if (tokenRes.ok) {
      const tokenRows = await tokenRes.json();
      projectToken = String(tokenRows?.[0]?.project_token ?? "");
    }
    const projectUrl = projectToken ? `${reviewOrigin(req)}/project/${projectToken}` : "";
    let clientMail: { sent: boolean; mode: string; error?: string } = { sent: false, mode: "unsent", error: "Project link was not ready" };
    if (projectUrl) {
      clientMail = await deliverClientMail(preparingLetter({ email, projectUrl }));
    }

    return json({
      id: saved.id,
      accessToken: saved.accessToken,
      status: saved.status,
      emailSent,
      emailError: emailSent ? undefined : emailError,
      clientMailSent: clientMail.sent,
      clientMailMode: clientMail.mode,
      clientMailError: clientMail.sent ? undefined : clientMail.error,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Unknown error";
    return json({ error: message }, 500);
  }
});
