const TOKEN = /^[a-z0-9][a-z0-9._-]{0,79}$/;

export interface AdVisitRow {
  event: string;
  utm_source: string | null;
  utm_campaign: string | null;
  created_at: string;
}

export interface AdLeadRow {
  utm_source: string | null;
  utm_campaign: string | null;
  created_at: string;
}

export interface AdSourceTotal {
  source: string;
  campaign: string;
  visits: number;
  started: number;
  submitted: number;
  conversion: number | null;
}

function clean(value: string | null | undefined): string | null {
  if (!value) return null;
  const cleaned = value.trim().toLowerCase().replace(/[^a-z0-9._-]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 80);
  return TOKEN.test(cleaned) ? cleaned : null;
}

export function summarizeAdSources(visits: AdVisitRow[], leads: AdLeadRow[], now: number, days: number): AdSourceTotal[] {
  const since = now - days * 24 * 60 * 60 * 1000;
  const groups = new Map<string, AdSourceTotal>();
  const bucket = (source: string | null, campaign: string | null) => {
    const name = clean(source) ?? "direct";
    if (name === "test") return null;
    const camp = clean(campaign) ?? "";
    const key = `${name}\u0000${camp}`;
    const found = groups.get(key);
    if (found) return found;
    const row: AdSourceTotal = { source: name, campaign: camp, visits: 0, started: 0, submitted: 0, conversion: null };
    groups.set(key, row);
    return row;
  };
  for (const visit of visits) {
    const at = Date.parse(visit.created_at);
    if (!Number.isFinite(at) || at < since) continue;
    const row = bucket(visit.utm_source, visit.utm_campaign);
    if (!row) continue;
    if (visit.event === "brief_started") row.started += 1;
    else if (visit.event === "visit") row.visits += 1;
  }
  for (const lead of leads) {
    const at = Date.parse(lead.created_at);
    if (!Number.isFinite(at) || at < since) continue;
    const row = bucket(lead.utm_source, lead.utm_campaign);
    if (row) row.submitted += 1;
  }
  for (const row of groups.values()) {
    row.conversion = row.visits > 0 ? row.submitted / row.visits : null;
  }
  return [...groups.values()].sort((a, b) => b.visits - a.visits || b.submitted - a.submitted || a.source.localeCompare(b.source) || a.campaign.localeCompare(b.campaign));
}

export function adSourceWindows(visits: AdVisitRow[], leads: AdLeadRow[], now = Date.now()): { days: number; rows: AdSourceTotal[] }[] {
  return [7, 14, 30].map((days) => ({ days, rows: summarizeAdSources(visits, leads, now, days) }));
}
