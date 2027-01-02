// ============================================================================
// META AD DOCTOR & AUTO-RULES ENGINE (Phase 1 + Phase 2)
// ----------------------------------------------------------------------------
// Pulls ad-level live metrics from Meta Graph API (Hook Rate, Hold Rate, CTR,
// CPC, Frequency, CPA, ROAS), diagnoses every ad against per-workspace KPI
// targets, and safely executes PAUSE / ACTIVATE / SCALE BUDGET actions.
// ============================================================================

import { db } from "@/lib/supabase/db";
import { loadClientResolver, type DateRange } from "./metaCampaigns";
import { autoPilotAccountIds } from "./metaBusiness";
import { round } from "./mockUtils";

const TOKEN = process.env.META_ACCESS_TOKEN;
const VERSION = process.env.META_API_VERSION || "v21.0";
const BASE = `https://graph.facebook.com/${VERSION}`;

export interface WorkspaceAdTarget {
  client_id: string;
  client_name: string;
  target_cpa_idr: number;
  min_roas: number;
  kill_spend_multiplier: number;
  max_frequency: number;
  scale_step_pct: number;
  min_hook_rate: number;
  min_ctr: number;
  monthly_budget_idr: number;
  auto_execute: boolean;
}

export const DEFAULT_AD_TARGET: Omit<WorkspaceAdTarget, "client_id" | "client_name"> = {
  target_cpa_idr: 20000,
  min_roas: 3.0,
  kill_spend_multiplier: 2.0,
  max_frequency: 3.5,
  scale_step_pct: 20,
  min_hook_rate: 25,
  min_ctr: 1.2,
  monthly_budget_idr: 0,
  auto_execute: false,
};

export type AdDiagnosis = "winner" | "bleeder" | "fatigued" | "hook_problem" | "offer_problem" | "learning" | "paused";

export interface RecommendedAction {
  type: "PAUSE_AD" | "SCALE_BUDGET";
  label: string;
  objectId: string;
  objectType: "ad" | "adset" | "campaign";
  currentBudget?: number;
  proposedBudget?: number;
  reason: string;
}

export interface DiagnosedAd {
  id: string;
  name: string;
  status: string;
  effectiveStatus: string;
  thumbnailUrl: string | null;
  accountId: string;
  campaignId: string;
  campaignName: string;
  campaignObjective: string;
  campaignDailyBudget: number;
  adsetId: string;
  adsetName: string;
  adsetDailyBudget: number;
  client: string;
  // Metrics
  spend: number;
  impressions: number;
  reach: number;
  frequency: number;
  clicks: number;
  ctr: number;
  cpc: number;
  results: number;
  resultLabel: string;
  cpa: number;
  revenue: number;
  roas: number;
  videoViews3s: number;
  thruPlays: number;
  hookRate: number | null; // %
  holdRate: number | null; // %
  // Diagnosis
  diagnosis: AdDiagnosis;
  diagnosisLabel: string;
  diagnosisNote: string;
  recommendation: RecommendedAction | null;
}

interface MetaAction {
  action_type: string;
  value: string;
}

interface RawAd {
  id: string;
  name: string;
  status: string;
  effective_status: string;
  campaign_id?: string;
  adset_id?: string;
  campaign?: { id: string; name: string; objective?: string; daily_budget?: string };
  adset?: { id: string; name: string; daily_budget?: string; status?: string };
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

async function graphGet<T>(path: string, params: Record<string, string>, fresh = false): Promise<T> {
  if (!TOKEN) throw new Error("Meta Ads not connected — set META_ACCESS_TOKEN.");
  const usp = new URLSearchParams({ ...params, access_token: TOKEN });
  const res = await fetch(`${BASE}/${path}?${usp.toString()}`, fresh ? { cache: "no-store" } : { next: { revalidate: 120 } });
  if (!res.ok) {
    const body = await res.text();
    throw new Error(`Meta API ${res.status}: ${body.slice(0, 220)}`);
  }
  return (await res.json()) as T;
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

function extractResults(objective: string, actions: MetaAction[] | undefined): { value: number; label: string } {
  const messaging = actionVal(actions, [
    "onsite_conversion.messaging_conversation_started_7d",
    "onsite_conversion.total_messaging_connection",
  ]);
  const leads = actionVal(actions, ["lead", "onsite_conversion.lead_grouped"]);
  const purchases = actionVal(actions, ["omni_purchase", "purchase", "offsite_conversion.fb_pixel_purchase"]);

  if (objective === "OUTCOME_SALES" || objective === "CONVERSIONS") {
    if (purchases > 0) return { value: purchases, label: "Purchases" };
    if (messaging > 0) return { value: messaging, label: "WA Chats" };
    return { value: leads, label: "Leads" };
  }
  if (messaging > 0) return { value: messaging, label: "WA Chats" };
  if (leads > 0) return { value: leads, label: "Leads" };
  if (purchases > 0) return { value: purchases, label: "Purchases" };
  return { value: actionVal(actions, ["link_click"]), label: "Link Clicks" };
}

export function diagnoseAd(
  ad: Omit<DiagnosedAd, "diagnosis" | "diagnosisLabel" | "diagnosisNote" | "recommendation">,
  target: WorkspaceAdTarget
): Pick<DiagnosedAd, "diagnosis" | "diagnosisLabel" | "diagnosisNote" | "recommendation"> {
  if (ad.status !== "ACTIVE" || ad.effectiveStatus !== "ACTIVE") {
    return {
      diagnosis: "paused",
      diagnosisLabel: "Paused / Off",
      diagnosisNote: "Not currently spending.",
      recommendation: null,
    };
  }

  const targetCpa = Math.max(1000, Number(target.target_cpa_idr) || 20000);
  const killSpend = targetCpa * Math.max(1, Number(target.kill_spend_multiplier) || 2);
  const maxFreq = Math.max(1.5, Number(target.max_frequency) || 3.5);
  const minHook = Math.max(5, Number(target.min_hook_rate) || 25);
  const minCtr = Math.max(0.2, Number(target.min_ctr) || 1.2);
  const scalePct = Math.min(30, Math.max(5, Number(target.scale_step_pct) || 20));
  const isSales = ad.campaignObjective === "OUTCOME_SALES" || ad.campaignObjective === "CONVERSIONS";

  // 1. BLEEDER: Spent >= killSpend with 0 results, OR CPA > 1.35x target after meaningful spend
  if (ad.results === 0 && ad.spend >= killSpend) {
    return {
      diagnosis: "bleeder",
      diagnosisLabel: "Bleeder (Kill)",
      diagnosisNote: `Spent Rp ${ad.spend.toLocaleString("id-ID")} (≥ ${target.kill_spend_multiplier}× target CPA) with 0 results.`,
      recommendation: {
        type: "PAUSE_AD",
        label: "Pause Ad",
        objectId: ad.id,
        objectType: "ad",
        reason: `Spent Rp ${ad.spend.toLocaleString("id-ID")} with 0 results (limit Rp ${Math.round(killSpend).toLocaleString("id-ID")}).`,
      },
    };
  }

  if (ad.results > 0 && ad.spend >= targetCpa * 1.5 && ad.cpa > targetCpa * 1.35 && !(isSales && ad.roas >= target.min_roas)) {
    return {
      diagnosis: "bleeder",
      diagnosisLabel: "High CPA (Kill)",
      diagnosisNote: `CPA Rp ${ad.cpa.toLocaleString("id-ID")} is ${Math.round((ad.cpa / targetCpa) * 100)}% of your Rp ${targetCpa.toLocaleString("id-ID")} target.`,
      recommendation: {
        type: "PAUSE_AD",
        label: "Pause Ad",
        objectId: ad.id,
        objectType: "ad",
        reason: `CPA Rp ${ad.cpa.toLocaleString("id-ID")} exceeds 135% of target CPA (Rp ${targetCpa.toLocaleString("id-ID")}).`,
      },
    };
  }

  // 2. FATIGUED: High frequency + above-target CPA
  if (ad.frequency >= maxFreq && (ad.results === 0 || ad.cpa > targetCpa)) {
    return {
      diagnosis: "fatigued",
      diagnosisLabel: "Ad Fatigue",
      diagnosisNote: `Frequency ${ad.frequency.toFixed(1)}× (≥ ${maxFreq}×) — audience has seen this creative too many times.`,
      recommendation: {
        type: "PAUSE_AD",
        label: "Pause Fatigued Ad",
        objectId: ad.id,
        objectType: "ad",
        reason: `Ad fatigue: frequency ${ad.frequency.toFixed(1)}× with CPA above target.`,
      },
    };
  }

  // 3. WINNER: Good CPA (or ROAS) + healthy frequency + enough volume
  const beatsCpa = ad.results >= 2 && ad.cpa > 0 && ad.cpa <= targetCpa;
  const beatsRoas = isSales && ad.revenue > 0 && ad.roas >= target.min_roas;
  if ((beatsCpa || beatsRoas) && ad.frequency < maxFreq) {
    // Budget lives on either Ad Set (ABO) or Campaign (CBO)
    const budgetTarget =
      ad.adsetDailyBudget > 0
        ? { id: ad.adsetId, type: "adset" as const, budget: ad.adsetDailyBudget }
        : ad.campaignDailyBudget > 0
          ? { id: ad.campaignId, type: "campaign" as const, budget: ad.campaignDailyBudget }
          : null;

    const proposed = budgetTarget ? Math.round(budgetTarget.budget * (1 + scalePct / 100)) : undefined;

    return {
      diagnosis: "winner",
      diagnosisLabel: "Winner (Scale)",
      diagnosisNote: beatsRoas
        ? `Strong ${ad.roas.toFixed(2)}× ROAS (target ${target.min_roas}×) with ${ad.results} ${ad.resultLabel}.`
        : `${ad.results} ${ad.resultLabel} at Rp ${ad.cpa.toLocaleString("id-ID")} CPA (under Rp ${targetCpa.toLocaleString("id-ID")} target).`,
      recommendation: budgetTarget
        ? {
            type: "SCALE_BUDGET",
            label: `Scale +${scalePct}%`,
            objectId: budgetTarget.id,
            objectType: budgetTarget.type,
            currentBudget: budgetTarget.budget,
            proposedBudget: proposed,
            reason: `Winner performing below target CPA — safe +${scalePct}% scale preserves Learning Phase.`,
          }
        : null,
    };
  }

  // 4. HOOK PROBLEM: Video ad with low 3-sec hook rate
  if (ad.impressions >= 1000 && ad.hookRate !== null && ad.hookRate < minHook) {
    return {
      diagnosis: "hook_problem",
      diagnosisLabel: "Weak Hook (<3s)",
      diagnosisNote: `Hook Rate ${ad.hookRate.toFixed(1)}% is below ${minHook}% — replace the first 3 seconds with a stronger visual/pain hook.`,
      recommendation: null,
    };
  }

  // 5. OFFER / LANDING PAGE PROBLEM: Good CTR, but not converting
  if (ad.clicks >= 25 && ad.ctr >= minCtr && (ad.results === 0 || ad.cpa > targetCpa * 1.15)) {
    return {
      diagnosis: "offer_problem",
      diagnosisLabel: "Offer / LP Leak",
      diagnosisNote: `Strong CTR (${ad.ctr.toFixed(2)}%), people click — fix the offer, landing page, or WhatsApp reply script.`,
      recommendation: null,
    };
  }

  return {
    diagnosis: "learning",
    diagnosisLabel: "Learning",
    diagnosisNote: ad.spend < targetCpa ? "Still gathering initial data — let Meta finish learning." : "Stable — keep monitoring.",
    recommendation: null,
  };
}

export async function fetchAdDiagnosticsForWorkspace(opts: {
  accountIds: string[];
  clientName?: string | null;
  range?: DateRange;
  target: WorkspaceAdTarget;
}): Promise<DiagnosedAd[]> {
  if (!TOKEN) throw new Error("Meta Ads not connected — set META_ACCESS_TOKEN.");

  const perAccount = await Promise.all(
    opts.accountIds.map(async (accountId) => {
      try {
        const [adsRes, insRes, clientOf] = await Promise.all([
          graphGet<{ data?: RawAd[] }>(
            `act_${accountId}/ads`,
            {
              fields: "id,name,status,effective_status,campaign_id,adset_id,campaign{id,name,objective,daily_budget},adset{id,name,daily_budget,status},creative{thumbnail_url}",
              filtering: JSON.stringify([{ field: "effective_status", operator: "IN", value: ["ACTIVE", "PAUSED", "CAMPAIGN_PAUSED", "ADSET_PAUSED"] }]),
              limit: "150",
            },
            true
          ),
          graphGet<{ data?: RawAdInsight[] }>(`act_${accountId}/insights`, {
            fields: "ad_id,spend,impressions,reach,frequency,clicks,ctr,cpc,actions,action_values,video_thruplay_watched_actions",
            level: "ad",
            limit: "250",
            ...dateParams(opts.range),
          }),
          loadClientResolver(accountId),
        ]);

        const insightMap = new Map<string, RawAdInsight>();
        for (const r of insRes.data ?? []) {
          if (r.ad_id) insightMap.set(r.ad_id, r);
        }

        const out: DiagnosedAd[] = [];
        for (const a of adsRes.data ?? []) {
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
          const resObj = extractResults(objective, m?.actions);
          const cpa = resObj.value > 0 ? round(spend / resObj.value, 0) : 0;
          const revenue = round(actionVal(m?.action_values, ["omni_purchase", "purchase"]), 0);
          const roas = spend > 0 && revenue > 0 ? round(revenue / spend, 2) : 0;

          const videoViews3s = actionVal(m?.actions, ["video_view"]);
          const thruPlays = actionVal(m?.video_thruplay_watched_actions, ["video_view"]);
          const hookRate = impressions > 0 && videoViews3s > 0 ? round((videoViews3s / impressions) * 100, 1) : null;
          const holdRate = videoViews3s > 0 && thruPlays > 0 ? round((thruPlays / videoViews3s) * 100, 1) : null;

          const base = {
            id: a.id,
            name: a.name,
            status: a.status,
            effectiveStatus: a.effective_status,
            thumbnailUrl: a.creative?.thumbnail_url ?? null,
            accountId,
            campaignId: campId,
            campaignName: campName,
            campaignObjective: objective,
            campaignDailyBudget: round(Number(a.campaign?.daily_budget) || 0, 0),
            adsetId: a.adset?.id || a.adset_id || "",
            adsetName: a.adset?.name || "",
            adsetDailyBudget: round(Number(a.adset?.daily_budget) || 0, 0),
            client,
            spend,
            impressions,
            reach,
            frequency,
            clicks,
            ctr,
            cpc,
            results: resObj.value,
            resultLabel: resObj.label,
            cpa,
            revenue,
            roas,
            videoViews3s,
            thruPlays,
            hookRate,
            holdRate,
          };

          const diag = diagnoseAd(base, opts.target);
          out.push({ ...base, ...diag });
        }
        return out;
      } catch {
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
    learning: 5,
    paused: 6,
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

// Runs inside the daily cron ONLY for workspaces that explicitly switched Auto-Pilot ON.
export async function runMetaAutoRulesCron(): Promise<{ client: string; executed: number; actions: string[] }[]> {
  if (!db || !TOKEN) return [];
  const { data: targets, error } = await db.from("meta_ad_targets").select("*").eq("auto_execute", true);
  if (error || !targets || targets.length === 0) return [];

  const accountIds = await autoPilotAccountIds();
  const summary: { client: string; executed: number; actions: string[] }[] = [];

  for (const t of targets as WorkspaceAdTarget[]) {
    const actions: string[] = [];
    if (!t.client_name) continue; // without a name it would act on every client's ads
    try {
      const ads = await fetchAdDiagnosticsForWorkspace({
        accountIds,
        clientName: t.client_name,
        range: { preset: "last_3d" },
        target: t,
      });

      const scaledBudgetIds = new Set<string>();
      for (const ad of ads) {
        if (!ad.recommendation) continue;
        if (ad.recommendation.type === "PAUSE_AD") {
          await setMetaAdStatus(ad.id, "PAUSED");
          actions.push(`PAUSED "${ad.name}" (${ad.recommendation.reason})`);
          await db.from("meta_rule_actions_log").insert({
            client_id: t.client_id,
            client_name: t.client_name,
            ad_account_id: ad.accountId,
            object_id: ad.id,
            object_name: ad.name,
            action_type: "PAUSE_AD",
            reason: ad.recommendation.reason,
            mode: "auto",
            acted_by: "autopilot",
            details: { spend: ad.spend, results: ad.results, cpa: ad.cpa, frequency: ad.frequency },
          });
        } else if (ad.recommendation.type === "SCALE_BUDGET" && ad.recommendation.proposedBudget && !scaledBudgetIds.has(ad.recommendation.objectId)) {
          scaledBudgetIds.add(ad.recommendation.objectId);
          await setMetaDailyBudget(ad.recommendation.objectId, ad.recommendation.proposedBudget);
          actions.push(`SCALED "${ad.adsetName || ad.campaignName}" -> Rp ${ad.recommendation.proposedBudget.toLocaleString("id-ID")}`);
          await db.from("meta_rule_actions_log").insert({
            client_id: t.client_id,
            client_name: t.client_name,
            ad_account_id: ad.accountId,
            object_id: ad.recommendation.objectId,
            object_name: ad.adsetName || ad.campaignName,
            action_type: "SCALE_BUDGET",
            reason: ad.recommendation.reason,
            mode: "auto",
            acted_by: "autopilot",
            details: { from: ad.recommendation.currentBudget, to: ad.recommendation.proposedBudget, cpa: ad.cpa, roas: ad.roas },
          });
        }
      }
    } catch (e) {
      actions.push(`Error: ${(e as Error).message}`);
    }
    summary.push({ client: t.client_name || t.client_id, executed: actions.length, actions });
  }

  return summary;
}
