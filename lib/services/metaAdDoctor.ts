// ============================================================================
// META AD DOCTOR & AUTO-RULES ENGINE (Phase 1 + Phase 2)
// ----------------------------------------------------------------------------
// Pulls ad-level live metrics from Meta Graph API (Hook Rate, Hold Rate, CTR,
// CPC, Frequency, CPA, ROAS), diagnoses every ad against per-workspace KPI
// targets, and safely executes PAUSE / ACTIVATE / SCALE BUDGET actions.
// ============================================================================

import { db } from "@/lib/supabase/db";
import {
  adResult, diagnoseAd, planAutoPilot,
  type AdDiagnosis, type AutoPlan, type BudgetStatus, type DiagnosedAd, type PastAction, type WorkspaceAdTarget,
} from "@/lib/meta/adRules";
import { briefForCampaign, targetForAd, type ProductBrief } from "@/lib/meta/productBrief";
import { isFromAd, type PipelineDeal } from "@/lib/waSales/pipeline";
import { graphAll } from "./instagram";
import { loadClientResolver, type DateRange } from "./metaCampaigns";
import { autoPilotAccountIds } from "./metaBusiness";
import { loadBriefs } from "./productBriefs";
import { round } from "./mockUtils";

const TOKEN = process.env.META_ACCESS_TOKEN;
const VERSION = process.env.META_API_VERSION || "v21.0";
const BASE = `https://graph.facebook.com/${VERSION}`;

interface MetaAction {
  action_type: string;
  value: string;
}

interface RawAd {
  id: string;
  name: string;
  status: string;
  effective_status: string;
  created_time?: string;
  campaign_id?: string;
  adset_id?: string;
  campaign?: { id: string; name: string; objective?: string; daily_budget?: string };
  adset?: { id: string; name: string; daily_budget?: string; optimization_goal?: string; promoted_object?: { custom_event_type?: string } };
  creative?: { thumbnail_url?: string };
}

interface RawAdInsight {
  ad_id?: string;
  spend?: string;
  impressions?: string;
  reach?: string;
  frequency?: string;
  clicks?: string;
  ctr?: string;
  cpc?: string;
  actions?: MetaAction[];
  action_values?: MetaAction[];
  video_thruplay_watched_actions?: MetaAction[];
}

function actionVal(actions: MetaAction[] | undefined, types: string[]): number {
  if (!actions) return 0;
  for (const t of types) {
    const hit = actions.find((a) => a.action_type === t);
    if (hit) return Number(hit.value) || 0;
  }
  return 0;
}

function dateParams(range?: DateRange): Record<string, string> {
  if (range?.since && range?.until) {
    return { time_range: JSON.stringify({ since: range.since, until: range.until }) };
  }
  return { date_preset: range?.preset || "last_7d" };
}

async function graphPost(path: string, params: Record<string, string>): Promise<void> {
  if (!TOKEN) throw new Error("Meta Ads not connected — set META_ACCESS_TOKEN.");
  const res = await fetch(`${BASE}/${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ ...params, access_token: TOKEN }),
    cache: "no-store",
  });
  const json = (await res.json().catch(() => ({}))) as {
    success?: boolean;
    error?: { message?: string; code?: number; error_user_msg?: string };
  };
  if (!res.ok || json.error || json.success === false) {
    const e = json.error;
    throw new Error(e ? `${e.error_user_msg || e.message}${e.code ? ` (code ${e.code})` : ""}` : `Meta API ${res.status}`);
  }
}

export async function fetchAdDiagnosticsForWorkspace(opts: {
  accountIds: string[];
  clientName?: string | null;
  range?: DateRange;
  target: WorkspaceAdTarget;
  briefs?: ProductBrief[]; // a campaign that sells one of these is judged on that product's target
  strict?: boolean; // fail when an account cannot be read, instead of leaving its ads out
}): Promise<DiagnosedAd[]> {
  if (!TOKEN) throw new Error("Meta Ads not connected — set META_ACCESS_TOKEN.");

  const perAccount = await Promise.all(
    opts.accountIds.map(async (accountId) => {
      try {
        const [adsRes, insRes, clientOf] = await Promise.all([
          graphAll<RawAd>(`/act_${accountId}/ads`, {
            fields: "id,name,status,effective_status,created_time,campaign_id,adset_id,campaign{id,name,objective,daily_budget},adset{id,name,daily_budget,optimization_goal,promoted_object},creative{thumbnail_url}",
            filtering: JSON.stringify([{ field: "effective_status", operator: "IN", value: ["ACTIVE", "PAUSED", "CAMPAIGN_PAUSED", "ADSET_PAUSED"] }]),
          }),
          graphAll<RawAdInsight>(`/act_${accountId}/insights`, {
            fields: "ad_id,spend,impressions,reach,frequency,clicks,ctr,cpc,actions,action_values,video_thruplay_watched_actions",
            level: "ad",
            ...dateParams(opts.range),
          }),
          loadClientResolver(accountId),
        ]);

        const insightMap = new Map<string, RawAdInsight>();
        for (const r of insRes) {
          if (r.ad_id) insightMap.set(r.ad_id, r);
        }

        const out: DiagnosedAd[] = [];
        for (const a of adsRes) {
          const campId = a.campaign?.id || a.campaign_id || "";
          const campName = a.campaign?.name || "";
          const client = clientOf(campId, campName);

          if (opts.clientName && client.toLowerCase() !== opts.clientName.toLowerCase()) continue;

          const m = insightMap.get(a.id);
          const spend = round(Number(m?.spend) || 0, 0);
          const impressions = Number(m?.impressions) || 0;
          // Skip paused ads that had zero spend in the selected window to keep the view focused
          if (a.effective_status !== "ACTIVE" && spend === 0 && impressions === 0) continue;

          const reach = Number(m?.reach) || 0;
          const frequency = round(Number(m?.frequency) || (reach > 0 ? impressions / reach : 0), 2);
          const clicks = Number(m?.clicks) || 0;
          const ctr = round(Number(m?.ctr) || (impressions > 0 ? (clicks / impressions) * 100 : 0), 2);
          const cpc = round(Number(m?.cpc) || (clicks > 0 ? spend / clicks : 0), 0);

          const objective = a.campaign?.objective || "";
          const resObj = adResult(a.adset?.optimization_goal, a.adset?.promoted_object?.custom_event_type, {
            messaging: actionVal(m?.actions, ["onsite_conversion.messaging_conversation_started_7d", "onsite_conversion.total_messaging_connection"]),
            leads: actionVal(m?.actions, ["lead", "onsite_conversion.lead_grouped"]),
            purchases: actionVal(m?.actions, ["omni_purchase", "purchase", "offsite_conversion.fb_pixel_purchase"]),
            clicks: actionVal(m?.actions, ["link_click"]),
          });
          const cpa = resObj.value > 0 ? round(spend / resObj.value, 0) : 0;
          const revenue = round(actionVal(m?.action_values, ["omni_purchase", "purchase"]), 0);
          const roas = spend > 0 && revenue > 0 ? round(revenue / spend, 2) : 0;

          const videoViews3s = actionVal(m?.actions, ["video_view"]);
          const thruPlays = actionVal(m?.video_thruplay_watched_actions, ["video_view"]);
          // Meta can count a few "video views" on a picture ad: under 2% is not a real video.
          const rawHook = impressions > 0 ? round((videoViews3s / impressions) * 100, 1) : 0;
          const hookRate = rawHook >= 2 ? rawHook : null;
          const holdRate = videoViews3s > 0 && thruPlays > 0 ? round((thruPlays / videoViews3s) * 100, 1) : null;

          const brief = briefForCampaign(opts.briefs ?? [], campId, campName);
          const base = {
            id: a.id,
            name: a.name,
            status: a.status,
            effectiveStatus: a.effective_status,
            thumbnailUrl: a.creative?.thumbnail_url ?? null,
            createdAt: a.created_time ?? null,
            accountId,
            campaignId: campId,
            campaignName: campName,
            campaignObjective: objective,
            campaignDailyBudget: round(Number(a.campaign?.daily_budget) || 0, 0),
            adsetId: a.adset?.id || a.adset_id || "",
            adsetName: a.adset?.name || "",
            adsetDailyBudget: round(Number(a.adset?.daily_budget) || 0, 0),
            client,
            product: brief?.name ?? null,
            spend,
            impressions,
            reach,
            frequency,
            clicks,
            ctr,
            cpc,
            results: resObj.value,
            resultLabel: resObj.label,
            judged: resObj.judged,
            cpa,
            revenue,
            roas,
            videoViews3s,
            thruPlays,
            hookRate,
            holdRate,
          };

          const diag = diagnoseAd(base, { ...opts.target, ...(brief && targetForAd(brief, resObj.label)) });
          out.push({ ...base, ...diag });
        }
        return out;
      } catch (e) {
        if (opts.strict) throw e;
        return [] as DiagnosedAd[];
      }
    })
  );

  // Sort: actionable bleeders & winners first, then by spend desc
  const priority: Record<AdDiagnosis, number> = {
    bleeder: 0,
    fatigued: 1,
    winner: 2,
    hook_problem: 3,
    offer_problem: 4,
    clicks_only: 5,
    learning: 6,
    paused: 7,
  };
  return perAccount
    .flat()
    .sort((a, b) => priority[a.diagnosis] - priority[b.diagnosis] || b.spend - a.spend);
}

export async function setMetaAdStatus(adId: string, status: "ACTIVE" | "PAUSED"): Promise<void> {
  await graphPost(adId, { status });
}

export async function setMetaDailyBudget(objectId: string, dailyBudget: number): Promise<void> {
  const safe = Math.max(15000, Math.round(dailyBudget));
  await graphPost(objectId, { daily_budget: String(safe) });
}

// What this client spends this month and may still spend. Every account must answer: a guess here could overspend.
export async function fetchBudgetStatus(accountIds: string[], clientName: string): Promise<BudgetStatus & { spentLast30: number }> {
  const mine = (client: string) => client.toLowerCase() === clientName.toLowerCase();
  type Spend = { campaign_id?: string; campaign_name?: string; spend?: string };
  const active = { effective_status: JSON.stringify(["ACTIVE"]) };
  const per = await Promise.all(
    accountIds.map(async (id) => {
      const spend = (date_preset: string) => graphAll<Spend>(`/act_${id}/insights`, { level: "campaign", fields: "campaign_id,campaign_name,spend", date_preset });
      const [month, last30, campaigns, adsets, clientOf] = await Promise.all([
        spend("this_month"),
        spend("last_30d"),
        graphAll<{ id: string; name: string; daily_budget?: string }>(`/act_${id}/campaigns`, { fields: "id,name,daily_budget", ...active }),
        graphAll<{ id: string; daily_budget?: string; campaign?: { id: string; name: string } }>(`/act_${id}/adsets`, { fields: "id,daily_budget,campaign{id,name}", ...active }),
        loadClientResolver(id),
      ]);
      const sum = (rows: Spend[]) => rows.filter((x) => mine(clientOf(x.campaign_id ?? "", x.campaign_name ?? ""))).reduce((t, x) => t + (Number(x.spend) || 0), 0);
      const daily =
        campaigns.filter((c) => mine(clientOf(c.id, c.name))).reduce((t, c) => t + (Number(c.daily_budget) || 0), 0) +
        adsets.filter((x) => x.campaign && mine(clientOf(x.campaign.id, x.campaign.name))).reduce((t, x) => t + (Number(x.daily_budget) || 0), 0);
      return { month: sum(month), last30: sum(last30), daily };
    })
  );
  const today = new Date(Date.now() + 7 * 3_600_000); // WIB
  const daysInMonth = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth() + 1, 0)).getUTCDate();
  return {
    spentThisMonth: Math.round(per.reduce((t, p) => t + p.month, 0)),
    spentLast30: Math.round(per.reduce((t, p) => t + p.last30, 0)),
    dailyTotal: Math.round(per.reduce((t, p) => t + p.daily, 0)),
    daysLeft: daysInMonth - today.getUTCDate() + 1,
  };
}

export interface ClientCampaign {
  id: string;
  name: string;
  status: string;
}

/** This client's campaigns, running ones first. */
export async function fetchClientCampaigns(accountIds: string[], clientName: string): Promise<ClientCampaign[]> {
  const per = await Promise.all(
    accountIds.map(async (id) => {
      const [rows, clientOf] = await Promise.all([
        graphAll<{ id: string; name: string; effective_status: string }>(`/act_${id}/campaigns`, { fields: "id,name,effective_status", effective_status: JSON.stringify(["ACTIVE", "PAUSED", "IN_PROCESS", "WITH_ISSUES"]) }),
        loadClientResolver(id),
      ]);
      return rows.filter((c) => clientOf(c.id, c.name).toLowerCase() === clientName.toLowerCase()).map((c) => ({ id: c.id, name: c.name, status: c.effective_status }));
    })
  );
  return per.flat().sort((a, b) => Number(b.status === "ACTIVE") - Number(a.status === "ACTIVE") || a.name.localeCompare(b.name));
}

/** What was done to this client's ads lately. */
export async function recentActions(clientId: string): Promise<PastAction[]> {
  if (!db) throw new Error("Database not configured");
  const { data, error } = await db
    .from("meta_rule_actions_log")
    .select("object_id,action_type,mode,created_at")
    .eq("client_id", clientId)
    .gte("created_at", new Date(Date.now() - 8 * 86_400_000).toISOString())
    .order("created_at", { ascending: false })
    .limit(1000);
  if (error) throw new Error(error.message);
  return (data ?? []) as PastAction[];
}

// Paid WhatsApp deals that came from ads, against the ad spend of the same 30 days.
async function paidRoas(clientId: string, spentLast30: number): Promise<number> {
  if (!db || spentLast30 <= 0) return 0;
  const { data, error } = await db
    .from("wa_sales_deals")
    .select("status,amount_idr,ad_ref,closed_at,lead_channel")
    .eq("client_id", clientId)
    .eq("status", "closed")
    .gte("closed_at", new Date(Date.now() - 30 * 86_400_000).toISOString())
    .limit(1000);
  if (error) return 0; // not proven
  const paid = ((data ?? []) as PipelineDeal[]).filter(isFromAd).reduce((t, d) => t + (Number(d.amount_idr) || 0), 0);
  return paid / spentLast30;
}

/** What Auto-Pilot would do for this client right now. Changes nothing. */
export async function buildAutoPlan(target: WorkspaceAdTarget): Promise<AutoPlan> {
  if (!target.client_name) throw new Error("This workspace has no name."); // it would act on every client's ads
  const [accountIds, { briefs }] = await Promise.all([autoPilotAccountIds(), loadBriefs(target.client_id)]);
  const ads = (preset: string) => fetchAdDiagnosticsForWorkspace({ accountIds, clientName: target.client_name, range: { preset }, target, briefs, strict: true });
  const [week, recent, budget, log] = await Promise.all([
    ads("last_7d"),
    ads("last_3d"),
    fetchBudgetStatus(accountIds, target.client_name),
    recentActions(target.client_id),
  ]);
  return planAutoPilot({ week, recent, target, budget, log, paidRoas: briefs.length > 1 ? null : await paidRoas(target.client_id, budget.spentLast30) });
}

// Runs inside the daily cron ONLY for workspaces that explicitly switched Auto-Pilot ON.
export async function runMetaAutoRulesCron(): Promise<{ client: string; executed: number; actions: string[] }[]> {
  if (!db || !TOKEN) return [];
  const { data: targets, error } = await db.from("meta_ad_targets").select("*").eq("auto_execute", true);
  if (error || !targets || targets.length === 0) return [];

  const summary: { client: string; executed: number; actions: string[] }[] = [];
  for (const t of targets as WorkspaceAdTarget[]) {
    const actions: string[] = [];
    let executed = 0;
    const write = async (row: Record<string, unknown>) => {
      const { error: logError } = await db!.from("meta_rule_actions_log").insert({ client_id: t.client_id, client_name: t.client_name, mode: "auto", acted_by: "autopilot", ...row });
      // Without the log the 3-day and 7-day limits cannot work, so stop here.
      if (logError) throw new Error(`Could not write the log: ${logError.message}`);
    };
    try {
      if (t.max_daily_budget_idr === undefined) throw new Error("Run 0052_safe_auto_pilot.sql first.");
      const plan = await buildAutoPlan(t);
      if (plan.warning) {
        actions.push(`WARNING ${plan.warning}`);
        await write({ object_id: t.client_id, object_name: t.client_name, action_type: "WARNING", reason: plan.warning });
      }
      for (const { ad, type, reason, blocked } of plan.actions) {
        if (blocked) continue;
        const rec = ad.recommendation!;
        try {
          if (type === "PAUSE_AD") await setMetaAdStatus(ad.id, "PAUSED");
          else await setMetaDailyBudget(rec.objectId, rec.proposedBudget!);
        } catch (e) {
          actions.push(`Error on "${ad.name}": ${(e as Error).message}`); // one refused ad does not stop the rest
          continue;
        }
        executed++;
        actions.push(`${type} "${ad.name}" (${reason})`);
        await write({
          ad_account_id: ad.accountId,
          object_id: rec.objectId,
          object_name: type === "PAUSE_AD" ? ad.name : ad.adsetName || ad.campaignName,
          action_type: type,
          reason,
          details: { from: rec.currentBudget, to: rec.proposedBudget, spend: ad.spend, results: ad.results, cpa: ad.cpa, roas: ad.roas },
        });
      }
    } catch (e) {
      actions.push(`Error: ${(e as Error).message}`);
    }
    summary.push({ client: t.client_name || t.client_id, executed, actions });
  }
  return summary;
}
