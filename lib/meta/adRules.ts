// The rules Ad Doctor and Auto-Pilot use to judge ads, and the limits Auto-Pilot must stay inside.
// Pure: no Meta, no database. Tested in adRules.test.ts.

import { formatIDR } from "../format";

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
  monthly_budget_idr: number; // 0 = no limit set; Auto-Pilot then never raises a budget
  max_daily_budget_idr?: number; // per ad set or campaign, 0 = no limit; missing until migration 0052 is run
  auto_execute: boolean;
}

export const DEFAULT_AD_TARGET: Omit<WorkspaceAdTarget, "client_id" | "client_name"> = {
  target_cpa_idr: 20000,
  min_roas: 3.0,
  kill_spend_multiplier: 3.0, // at 2x, a good ad still shows zero by bad luck about 14% of the time; at 3x about 5%
  max_frequency: 3.5,
  scale_step_pct: 20,
  min_hook_rate: 25,
  min_ctr: 1.2,
  monthly_budget_idr: 0,
  max_daily_budget_idr: 0,
  auto_execute: false,
};

export const MIN_RESULTS_TO_KILL = 5;
export const MIN_RESULTS_TO_WIN = 10;
export const MIN_SALES_TO_WIN = 5; // purchases, when the ad is judged on ROAS
export const MIN_DAYS_TO_WIN = 3;
export const SCALE_EVERY_DAYS = 3;
export const REPAUSE_AFTER_DAYS = 7;
const DAY = 86_400_000;

export type AdDiagnosis = "winner" | "bleeder" | "fatigued" | "hook_problem" | "offer_problem" | "learning" | "clicks_only" | "paused";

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
  createdAt: string | null;
  accountId: string;
  campaignId: string;
  campaignName: string;
  campaignObjective: string;
  campaignDailyBudget: number;
  adsetId: string;
  adsetName: string;
  adsetDailyBudget: number;
  client: string;
  product: string | null; // the product brief this campaign sells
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
  judged: boolean; // false = Meta only reports clicks or views, which say nothing about customers
  cpa: number;
  revenue: number;
  roas: number;
  videoViews3s: number;
  thruPlays: number;
  hookRate: number | null; // %
  holdRate: number | null; // %
  // Diagnosis, and the target it was judged on
  targetCpa: number;
  minRoas: number;
  diagnosis: AdDiagnosis;
  diagnosisLabel: string;
  diagnosisNote: string;
  recommendation: RecommendedAction | null;
}

export type AdFacts = Omit<DiagnosedAd, "diagnosis" | "diagnosisLabel" | "diagnosisNote" | "recommendation" | "targetCpa" | "minRoas">;

/** What counts as a result for this ad. Goes by what the ad set is told to find, so a click is never mistaken for a customer. */
export function adResult(
  goal: string | undefined, // the ad set's optimization_goal
  event: string | undefined, // its promoted_object.custom_event_type
  n: { messaging: number; leads: number; purchases: number; clicks: number }
): { value: number; label: string; judged: boolean } {
  const chats = { value: n.messaging, label: "WA Chats", judged: true };
  const leads = { value: n.leads, label: "Leads", judged: true };
  const sales = { value: n.purchases, label: "Purchases", judged: true };
  if (goal === "CONVERSATIONS") return chats;
  if (goal === "LEAD_GENERATION" || goal === "QUALITY_LEAD") return n.leads > 0 || n.messaging === 0 ? leads : chats;
  if ((goal === "OFFSITE_CONVERSIONS" || goal === "VALUE") && (event === "PURCHASE" || event === "LEAD")) {
    if (event === "LEAD") return leads;
    return n.purchases > 0 ? sales : n.messaging > 0 ? chats : sales;
  }
  // Told to find clicks, views or reach. If it still brought customers, judge it on those.
  if (n.purchases > 0) return sales;
  if (n.messaging > 0) return chats;
  if (n.leads > 0) return leads;
  return { value: n.clicks, label: "Link Clicks", judged: false };
}

export function diagnoseAd(
  ad: AdFacts,
  target: WorkspaceAdTarget,
  now = new Date()
): Omit<DiagnosedAd, keyof AdFacts> {
  const targetCpa = Math.max(1000, Number(target.target_cpa_idr) || 20000);
  const say = (diagnosis: AdDiagnosis, diagnosisLabel: string, diagnosisNote: string, recommendation: RecommendedAction | null = null) => ({
    diagnosis, diagnosisLabel, diagnosisNote, recommendation, targetCpa, minRoas: Number(target.min_roas) || 0,
  });
  if (ad.status !== "ACTIVE" || ad.effectiveStatus !== "ACTIVE") return say("paused", "Paused / Off", "Not currently spending.");
  if (!ad.judged && ad.spend > 0) {
    return say("clicks_only", "Clicks only", "Meta reports no chats, leads or purchases here, so nobody can tell if it makes money. Use a campaign that aims for chats or purchases.");
  }

  const killMult = Math.max(1, Number(target.kill_spend_multiplier) || 3);
  const killSpend = targetCpa * killMult;
  const maxFreq = Math.max(1.5, Number(target.max_frequency) || 3.5);
  const minHook = Math.max(5, Number(target.min_hook_rate) || 25);
  const minCtr = Math.max(0.2, Number(target.min_ctr) || 1.2);
  const scalePct = Math.min(30, Math.max(5, Number(target.scale_step_pct) || 20));
  const maxDaily = Math.max(0, Number(target.max_daily_budget_idr) || 0);
  const soldWell = ad.resultLabel === "Purchases" && ad.revenue > 0 && ad.roas >= target.min_roas;
  const pause = (reason: string): RecommendedAction => ({ type: "PAUSE_AD", label: "Pause Ad", objectId: ad.id, objectType: "ad", reason });

  // 1. KILL: enough money spent for the bad result to be real, not bad luck
  if (ad.results === 0 && ad.spend >= killSpend) {
    return say("bleeder", "Bleeder (Kill)", `Spent ${formatIDR(ad.spend)} (≥ ${killMult}× target CPA) with 0 results.`,
      pause(`Spent ${formatIDR(ad.spend)} with 0 results (limit ${formatIDR(killSpend)}).`));
  }
  const enoughData = ad.results >= MIN_RESULTS_TO_KILL || (ad.results === 1 && ad.spend >= targetCpa * 5);
  if (ad.results > 0 && enoughData && ad.cpa > targetCpa * 1.35 && !soldWell) {
    return say("bleeder", "High CPA (Kill)", `CPA ${formatIDR(ad.cpa)} is ${Math.round((ad.cpa / targetCpa) * 100)}% of your ${formatIDR(targetCpa)} target.`,
      pause(`CPA ${formatIDR(ad.cpa)} exceeds 135% of target CPA (${formatIDR(targetCpa)}).`));
  }

  // 2. FATIGUE: needs a new version, so it is pointed out and not paused automatically
  if (ad.spend > 0 && ad.frequency >= maxFreq && (ad.results === 0 || ad.cpa > targetCpa) && !soldWell) {
    return say("fatigued", "Ad Fatigue", `People saw it ${ad.frequency.toFixed(1)}× and the cost is above target. Make a new version of this ad, then pause this one.`);
  }

  // 3. WINNER
  const ageDays = ad.createdAt ? (now.getTime() - Date.parse(ad.createdAt)) / DAY : 0;
  const cheap = ad.results > 0 && ad.cpa > 0 && ad.cpa <= targetCpa;
  const byCpa = cheap && ad.results >= MIN_RESULTS_TO_WIN;
  const bySales = soldWell && ad.results >= MIN_SALES_TO_WIN;
  if ((byCpa || bySales) && ageDays >= MIN_DAYS_TO_WIN && ad.frequency < maxFreq) {
    // The budget lives on the ad set (ABO) or on the campaign (CBO)
    const holder =
      ad.adsetDailyBudget > 0 ? { id: ad.adsetId, type: "adset" as const, budget: ad.adsetDailyBudget }
      : ad.campaignDailyBudget > 0 ? { id: ad.campaignId, type: "campaign" as const, budget: ad.campaignDailyBudget }
      : null;
    const wanted = holder ? Math.round(holder.budget * (1 + scalePct / 100)) : 0;
    const proposed = maxDaily > 0 ? Math.min(wanted, maxDaily) : wanted;
    const note = bySales
      ? `Strong ${ad.roas.toFixed(2)}× ROAS (target ${target.min_roas}×) with ${ad.results} ${ad.resultLabel}.`
      : `${ad.results} ${ad.resultLabel} at ${formatIDR(ad.cpa)} CPA (under ${formatIDR(targetCpa)} target).`;
    if (!holder || proposed <= holder.budget) {
      return say("winner", "Winner", holder ? `${note} Already at your daily limit of ${formatIDR(maxDaily)}.` : note);
    }
    return say("winner", "Winner (Scale)", note, {
      type: "SCALE_BUDGET", label: "Raise budget", objectId: holder.id, objectType: holder.type,
      currentBudget: holder.budget, proposedBudget: proposed, reason: note,
    });
  }

  // 4. WEAK HOOK: people scroll past the video
  if (ad.impressions >= 1000 && ad.hookRate !== null && ad.hookRate < minHook) {
    return say("hook_problem", "Weak Hook (<3s)", `Hook Rate ${ad.hookRate.toFixed(1)}% is below ${minHook}% — replace the first 3 seconds with a stronger visual/pain hook.`);
  }

  // 5. OFFER: people click, but do not become customers
  if (ad.clicks >= 25 && ad.ctr >= minCtr && (ad.results === 0 || ad.cpa > targetCpa * 1.15)) {
    return say("offer_problem", "Offer / LP Leak", `Strong CTR (${ad.ctr.toFixed(2)}%), people click — fix the offer, landing page, or WhatsApp reply script.`);
  }

  if (cheap || soldWell) return say("learning", "Promising", `Good so far. It needs ${MIN_RESULTS_TO_WIN} results and ${MIN_DAYS_TO_WIN} days before it counts as a winner.`);
  return say("learning", "Learning", ad.spend < killSpend ? "Still gathering data, so leave it alone." : "Near the target. Keep watching.");
}

// ---------------------------------------------------------------- limits

export interface BudgetStatus {
  spentThisMonth: number;
  dailyTotal: number; // all running daily budgets of this client together
  daysLeft: number; // in this month, today included
}

export interface PastAction {
  object_id: string;
  action_type: string;
  mode: string;
  created_at: string;
}

const within = (at: string, days: number, now: Date) => now.getTime() - Date.parse(at) < days * DAY - 3_600_000; // one hour of slack: the daily run drifts

export const projectedMonth = (b: BudgetStatus) => b.spentThisMonth + b.dailyTotal * b.daysLeft;

/** Why this budget may not go up now, or null when it may. Used for Auto-Pilot and for the button alike. */
export function scaleBlock(o: { objectId: string; from: number; to: number; target: WorkspaceAdTarget; budget: BudgetStatus; log: PastAction[]; now?: Date }): string | null {
  const now = o.now ?? new Date();
  if (o.log.some((l) => l.object_id === o.objectId && l.action_type === "SCALE_BUDGET" && within(l.created_at, SCALE_EVERY_DAYS, now))) {
    return `Its budget already went up in the last ${SCALE_EVERY_DAYS} days.`;
  }
  const maxDaily = Number(o.target.max_daily_budget_idr) || 0;
  if (maxDaily > 0 && o.to > maxDaily) return `Above your daily limit of ${formatIDR(maxDaily)}.`;
  const limit = Number(o.target.monthly_budget_idr) || 0;
  if (limit > 0) {
    const after = projectedMonth({ ...o.budget, dailyTotal: o.budget.dailyTotal + Math.max(0, o.to - o.from) });
    if (after > limit) return `This month would reach ${formatIDR(after)}, above your limit of ${formatIDR(limit)}.`;
  }
  return null;
}

// ---------------------------------------------------------------- Auto-Pilot

export interface PlannedAction {
  ad: DiagnosedAd;
  type: "PAUSE_AD" | "SCALE_BUDGET";
  reason: string;
  blocked: string | null; // why Auto-Pilot leaves it for a person
}

export interface AutoPlan {
  actions: PlannedAction[];
  warning: string | null;
}

/** What Auto-Pilot would do. `week` judges the ads; `recent` (last 3 days) checks that they still behave that way. */
export function planAutoPilot(o: {
  week: DiagnosedAd[];
  recent: DiagnosedAd[];
  target: WorkspaceAdTarget;
  budget: BudgetStatus;
  paidRoas: number | null; // paid WhatsApp deals from ads / ad spend, last 30 days; null = several products, so nobody knows which one sold
  log: PastAction[];
  now?: Date;
}): AutoPlan {
  const now = o.now ?? new Date();
  const recent = new Map(o.recent.map((a) => [a.id, a]));
  const live = o.week.filter((a) => a.judged && a.effectiveStatus === "ACTIVE");

  // Several ads spending and not one result anywhere usually means tracking broke, not that every ad is bad.
  const spending = live.filter((a) => a.spend >= a.targetCpa);
  const warning =
    spending.length >= 3 && live.every((a) => a.results === 0)
      ? `None of ${spending.length} spending ads has a result. Check the pixel or WhatsApp number; Auto-Pilot is not pausing anything.`
      : null;

  const actions: PlannedAction[] = [];
  const raised = new Set<string>();
  let budget = o.budget;
  for (const ad of live) {
    const rec = ad.recommendation;
    if (!rec) continue;
    const now3 = recent.get(ad.id);
    if (rec.type === "PAUSE_AD") {
      const restarted = o.log.some((l) => l.object_id === ad.id && l.action_type === "PAUSE_AD" && l.mode === "auto" && within(l.created_at, REPAUSE_AFTER_DAYS, now));
      const improving = !!now3 && now3.results > 0 && now3.cpa <= ad.targetCpa;
      actions.push({
        ad, type: rec.type, reason: rec.reason,
        blocked: warning ? "Tracking may be broken." : restarted ? "You turned it back on after Auto-Pilot paused it." : improving ? "The last 3 days are back under target." : null,
      });
      continue;
    }
    if (raised.has(rec.objectId)) continue;
    const from = rec.currentBudget ?? 0;
    const to = rec.proposedBudget ?? 0;
    const proven = (ad.resultLabel === "Purchases" && ad.revenue > 0 && ad.roas >= ad.minRoas) || (o.paidRoas !== null && o.paidRoas >= ad.minRoas);
    const stillGood = !!now3 && now3.results > 0 && (now3.cpa <= ad.targetCpa || (now3.revenue > 0 && now3.roas >= ad.minRoas));
    const blocked =
      !(Number(o.target.monthly_budget_idr) > 0) ? "Set a monthly budget limit first."
      : !proven ? (o.paidRoas === null ? "WhatsApp sales are not split by product yet, so a person decides." : `No paid sales at ${ad.minRoas}× ROAS yet, so a person decides.`)
      : !stillGood ? "The last 3 days are no longer good enough."
      : scaleBlock({ objectId: rec.objectId, from, to, target: o.target, budget, log: o.log, now });
    if (!blocked) {
      raised.add(rec.objectId);
      budget = { ...budget, dailyTotal: budget.dailyTotal + (to - from) };
    }
    actions.push({ ad, type: rec.type, reason: `${formatIDR(from)} → ${formatIDR(to)} a day. ${rec.reason}`, blocked });
  }
  return { actions, warning };
}
