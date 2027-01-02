// ============================================================================
// META CAMPAIGNS  — live campaign table data for the Meta Ads page
// ============================================================================

import type { MetaAccount, CampaignTableRow } from "./types";
import { resolveClient } from "../clientMap";
import { round } from "./mockUtils";
import { db } from "../supabase/db";
import { campaignClient } from "../meta/adAccounts";
import { loadAccountLinks, usableAccountIds, usableAdAccounts } from "./metaBusiness";

// Load manual campaign->client overrides from Supabase (if configured).
async function loadClientOverrides(accountId: string): Promise<Map<string, string>> {
  const map = new Map<string, string>();
  if (!db) return map;
  try {
    const { data } = await db
      .from("campaign_clients")
      .select("campaign_id,client_name")
      .eq("ad_account_id", accountId);
    for (const row of data ?? []) map.set(row.campaign_id, row.client_name);
  } catch {
    // table may not exist yet — fall back to keyword inference
  }
  return map;
}

// Answers "whose campaign is this?" for one ad account.
export async function loadClientResolver(accountId: string): Promise<(campaignId: string, campaignName: string) => string> {
  const [overrides, { links }] = await Promise.all([loadClientOverrides(accountId), loadAccountLinks()]);
  const link = links.get(accountId);
  return (campaignId, campaignName) => campaignClient({ campaignId, campaignName, overrides, link, byName: resolveClient });
}

const TOKEN = process.env.META_ACCESS_TOKEN;
const VERSION = process.env.META_API_VERSION || "v21.0";
const BASE = `https://graph.facebook.com/${VERSION}`;

export const META_CONNECTED = Boolean(TOKEN);

interface MetaAction {
  action_type: string;
  value: string;
}

function actionValue(actions: MetaAction[] | undefined, types: string[]): number {
  if (!actions) return 0;
  for (const t of types) {
    const hit = actions.find((a) => a.action_type === t);
    if (hit) return Number(hit.value) || 0;
  }
  return 0;
}

async function graph<T>(path: string, params: Record<string, string>, fresh = false): Promise<T> {
  const usp = new URLSearchParams({ ...params, access_token: TOKEN! });
  const res = await fetch(`${BASE}/${path}?${usp.toString()}`, fresh ? { cache: "no-store" } : { next: { revalidate: 120 } });
  if (!res.ok) {
    const body = await res.text();
    throw new Error(`Meta API ${res.status}: ${body.slice(0, 200)}`);
  }
  return (await res.json()) as T;
}

// --- Accounts (for the Ad Account / Business filters) ----------------------
export async function fetchMetaAccounts(): Promise<MetaAccount[]> {
  if (!TOKEN) throw new Error("Meta Ads not connected — set META_ACCESS_TOKEN.");
  return (await usableAdAccounts()).map(({ id, name, business }) => ({ id, name, business }));
}

// --- Result label + value based on objective -------------------------------
function computeResult(objective: string, actions: MetaAction[] | undefined): { value: number; label: string } {
  const get = (t: string) => actionValue(actions, [t]);
  const messaging =
    get("onsite_conversion.messaging_conversation_started_7d") ||
    get("onsite_conversion.total_messaging_connection");

  switch (objective) {
    case "OUTCOME_LEADS": {
      if (messaging) return { value: messaging, label: "Messaging conversations" };
      const lead = get("lead");
      return { value: lead, label: "Leads" };
    }
    case "OUTCOME_ENGAGEMENT": {
      if (messaging) return { value: messaging, label: "Messaging conversations" };
      return { value: get("post_engagement"), label: "Post engagements" };
    }
    case "OUTCOME_TRAFFIC": {
      const lpv = get("landing_page_view") || get("omni_landing_page_view");
      if (lpv) return { value: lpv, label: "Landing page views" };
      return { value: get("link_click"), label: "Link clicks" };
    }
    case "OUTCOME_SALES":
      return { value: get("omni_purchase") || get("purchase"), label: "Purchases" };
    default: {
      if (messaging) return { value: messaging, label: "Messaging conversations" };
      return { value: get("link_click"), label: "Link clicks" };
    }
  }
}

function deliveryLabel(effectiveStatus: string): string {
  switch (effectiveStatus) {
    case "ACTIVE":
      return "Active";
    case "IN_PROCESS":
    case "PENDING_REVIEW":
      return "In review";
    case "WITH_ISSUES":
      return "Issues";
    case "PAUSED":
    case "CAMPAIGN_PAUSED":
    case "ADSET_PAUSED":
      return "Off";
    default:
      return effectiveStatus.charAt(0) + effectiveStatus.slice(1).toLowerCase().replace(/_/g, " ");
  }
}

// --- Campaign table for one account ----------------------------------------
interface CampaignObj {
  id: string;
  name: string;
  status: string;
  effective_status: string;
  objective: string;
  daily_budget?: string;
  lifetime_budget?: string;
}
interface InsightObj {
  campaign_id?: string;
  spend?: string;
  impressions?: string;
  reach?: string;
  actions?: MetaAction[];
}

export interface DateRange {
  preset?: string; // Meta date_preset, e.g. "last_30d", "maximum"
  since?: string; // YYYY-MM-DD, used with `until` for a custom range
  until?: string;
}

function dateParams(range?: DateRange): Record<string, string> {
  if (range?.since && range?.until) {
    return { time_range: JSON.stringify({ since: range.since, until: range.until }) };
  }
  return { date_preset: range?.preset || "last_30d" };
}

export interface CampaignInfo {
  id: string;
  name: string;
  accountId: string; // without "act_"
  status: string; // ACTIVE | PAUSED | ARCHIVED | DELETED
  effectiveStatus: string;
}

// One campaign, read live (never cached) — used to check who owns it before changing it.
export async function fetchCampaignInfo(campaignId: string): Promise<CampaignInfo> {
  if (!TOKEN) throw new Error("Meta Ads not connected — set META_ACCESS_TOKEN.");
  const c = await graph<{ id: string; name: string; account_id: string; status: string; effective_status: string }>(
    campaignId,
    { fields: "name,account_id,status,effective_status" },
    true
  );
  return { id: c.id, name: c.name, accountId: String(c.account_id ?? "").replace(/^act_/, ""), status: c.status, effectiveStatus: c.effective_status };
}

// Turns a campaign on (ACTIVE) or off (PAUSED). Needs the ads_management permission.
export async function setCampaignStatus(campaignId: string, status: "ACTIVE" | "PAUSED"): Promise<void> {
  if (!TOKEN) throw new Error("Meta Ads not connected — set META_ACCESS_TOKEN.");
  const res = await fetch(`${BASE}/${campaignId}`, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ status, access_token: TOKEN }),
    cache: "no-store",
  });
  const json = (await res.json().catch(() => ({}))) as { success?: boolean; error?: { message?: string; code?: number; error_user_msg?: string } };
  if (!res.ok || json.error || json.success === false) {
    const e = json.error;
    throw new Error(e ? `${e.error_user_msg || e.message}${e.code ? ` (code ${e.code})` : ""}` : `Meta API ${res.status}`);
  }
}

export async function fetchMetaCampaigns(accountId: string, range?: DateRange): Promise<CampaignTableRow[]> {
  if (!TOKEN) throw new Error("Meta Ads not connected — set META_ACCESS_TOKEN.");

  const [campaignsRes, insightsRes, clientOf] = await Promise.all([
    // Status must never be a couple of minutes stale: someone may have just paused a campaign here or in Meta.
    graph<{ data: CampaignObj[] }>(`act_${accountId}/campaigns`, {
      fields: "name,status,effective_status,objective,daily_budget,lifetime_budget",
      limit: "200",
    }, true),
    graph<{ data: InsightObj[] }>(`act_${accountId}/insights`, {
      fields: "campaign_id,spend,impressions,reach,actions",
      level: "campaign",
      limit: "200",
      ...dateParams(range),
    }),
    loadClientResolver(accountId),
  ]);

  const metrics = new Map<string, InsightObj>();
  for (const row of insightsRes.data) {
    if (row.campaign_id) metrics.set(row.campaign_id, row);
  }

  return campaignsRes.data.map((c) => {
    const m = metrics.get(c.id);
    const spend = round(Number(m?.spend) || 0, 0);
    const { value: results, label: resultLabel } = computeResult(c.objective, m?.actions);
    return {
      id: c.id,
      client: clientOf(c.id, c.name),
      name: c.name,
      status: c.status,
      delivery: deliveryLabel(c.effective_status),
      objective: c.objective,
      resultLabel,
      results,
      costPerResult: results > 0 ? round(spend / results, 0) : 0,
      dailyBudget: round(Number(c.daily_budget) || 0, 0),
      lifetimeBudget: round(Number(c.lifetime_budget) || 0, 0),
      spend,
      impressions: Number(m?.impressions) || 0,
      reach: Number(m?.reach) || 0,
      accountId,
    };
  });
}

// For the Client role: campaigns matching their client name, across every
// ad account the token can read (a client's campaigns may live in more than
// one account).
export async function fetchCampaignsForClient(clientName: string, range?: DateRange): Promise<CampaignTableRow[]> {
  const results = await Promise.all(
    (await usableAccountIds()).map((id) => fetchMetaCampaigns(id, range).catch(() => [] as CampaignTableRow[]))
  );
  return results.flat().filter((c) => c.client === clientName);
}
