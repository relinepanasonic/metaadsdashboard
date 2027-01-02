// A product brief: the facts about one product or service, its numbers, and the AI's ad plan.
// Pure: no Meta, no database, no AI. Tested in productBrief.test.ts.

import { PROFIT_KEPT } from "../waSales/roasTarget";

export interface ProductBrief {
  id: string;
  client_id: string;
  client_name: string;
  name: string;
  price_idr: number;
  margin_pct: number;
  closing_rate_pct: number; // % of chats that buy
  sell_by: "whatsapp" | "website";
  custom_target_idr: number; // 0 = worked out
  daily_budget_idr: number;
  audience: string;
  problem: string;
  offer: string;
  proof: string;
  avoid: string;
  link: string;
  campaign_ids: string[];
  plan: AdPlan | null;
  plan_at: string | null;
  approved_at: string | null;
  approved_by: string | null;
  updated_at: string;
}

export interface PlanAd {
  angle: string;
  why: string;
  hook_say: string;
  hook_screen: string;
  filming: string;
  script: string;
  primary_text: string;
  headline: string;
}

export interface AdPlan {
  questions: string[]; // facts the AI missed in the brief
  audience: { summary: string; age_min: number; age_max: number; locations: string };
  ads: PlanAd[];
  whatsapp: { ready_message: string; first_reply: string; follow_up: string } | null;
}

export type BriefNumbers = Pick<ProductBrief, "price_idr" | "margin_pct" | "closing_rate_pct" | "sell_by" | "custom_target_idr" | "daily_budget_idr">;

const clamp = (n: unknown, min: number, max: number, fallback: number) => {
  const v = Number(n);
  return Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : fallback;
};

// ---------------------------------------------------------------- numbers

export const LEARNING_RESULTS = 50; // what Meta wants per ad set per week

export interface BriefTargets {
  perSale: number; // most to pay in ads for one sale
  perChat: number; // most to pay for one chat
  target: number; // the one that fits how this product is sold
  breakEven: number; // above this, the ads lose money
  roas: number;
  losesMoney: boolean;
  learningBudget: number; // a day, for 50 results a week
  budget: "none" | "low" | "slow" | "good";
  month: { results: number; sales: number; adSpend: number; revenue: number; profit: number };
}

export function briefTargets(b: BriefNumbers): BriefTargets | null {
  const price = Number(b.price_idr) || 0;
  if (price <= 0) return null;
  const profit = (price * clamp(b.margin_pct, 1, 100, 35)) / 100;
  const closing = clamp(b.closing_rate_pct, 0.5, 100, 10) / 100;
  const byChat = b.sell_by === "whatsapp";
  const custom = Number(b.custom_target_idr) || 0;
  const perSale = custom > 0 ? (byChat ? custom / closing : custom) : profit * (1 - PROFIT_KEPT);
  const perChat = perSale * closing;
  const target = byChat ? perChat : perSale;
  const daily = Number(b.daily_budget_idr) || 0;
  const learningBudget = (target * LEARNING_RESULTS) / 7;
  const results = (daily * 30) / target;
  const sales = byChat ? results * closing : results;
  return {
    perSale: Math.round(perSale),
    perChat: Math.round(perChat),
    target: Math.round(target),
    breakEven: Math.round(byChat ? profit * closing : profit),
    roas: Math.round((price / perSale) * 100) / 100,
    losesMoney: perSale > profit,
    learningBudget: Math.ceil(learningBudget / 1000) * 1000,
    budget: daily <= 0 ? "none" : daily >= learningBudget ? "good" : daily >= target * 3 ? "slow" : "low",
    month: {
      results: Math.round(results),
      sales: Math.round(sales),
      adSpend: daily * 30,
      revenue: Math.round(sales * price),
      profit: Math.round(sales * profit - daily * 30),
    },
  };
}

/** The target for one ad of this product: a purchase is worth more than a chat. */
export function targetForAd(b: BriefNumbers, resultLabel: string): { target_cpa_idr: number; min_roas: number } | null {
  const t = briefTargets(b);
  return t && { target_cpa_idr: resultLabel === "Purchases" ? t.perSale : t.perChat, min_roas: t.roas };
}

// ---------------------------------------------------------------- campaigns

const tidy = (s: string) => s.replace(/[|\s]+/g, " ").trim();
const same = (a: string, b: string) => tidy(a).toLowerCase() === tidy(b).toLowerCase();

export function campaignName(b: Pick<ProductBrief, "client_name" | "name" | "sell_by">): string {
  return `${tidy(b.client_name)} | ${tidy(b.name)} | ${b.sell_by === "whatsapp" ? "WA Chat" : "Purchase"}`;
}

/** Which product a campaign sells: chosen by hand first, then by our campaign name ("Client | Product | Goal"). */
export function briefForCampaign<T extends Pick<ProductBrief, "name" | "campaign_ids">>(briefs: T[], campaignId: string, name: string): T | null {
  const parts = name.split("|");
  return briefs.find((b) => b.campaign_ids.includes(campaignId)) ?? (parts.length > 1 ? briefs.find((b) => parts.some((p) => same(p, b.name))) : undefined) ?? null;
}

// ---------------------------------------------------------------- checking the AI

function numbersIn(text: string): { shown: string; value: number; claim: boolean }[] {
  const out: { shown: string; value: number; claim: boolean }[] = [];
  const re = /(\d+(?:[.,]\d+)*)(?:\s*(ribu|rb|k|juta|jt|miliar)(?![a-z]))?\s*(%|persen|x(?![a-z])|×|kali lipat)?/gi;
  for (const m of text.matchAll(re)) {
    const grouped = /^\d{1,3}([.,]\d{3})+$/.test(m[1]);
    const n = grouped ? Number(m[1].replace(/[.,]/g, "")) : Number(m[1].replace(",", ".").replace(/[.,](?=.*\.)/g, ""));
    const unit = (m[2] ?? "").toLowerCase();
    const times = /^(ribu|rb|k)$/.test(unit) ? 1e3 : /^(juta|jt)$/.test(unit) ? 1e6 : unit === "miliar" ? 1e9 : 1;
    out.push({ shown: m[0].trim(), value: Math.round(n * times * 100) / 100, claim: !!m[3] });
  }
  return out;
}

/** Numbers in an ad that are not in the brief, so a person should check them. Small counts ("3 langkah") are fine. */
export function unknownNumbers(text: string, brief: Pick<ProductBrief, "name" | "price_idr" | "audience" | "problem" | "offer" | "proof" | "link">): string[] {
  const known = new Set(numbersIn([brief.name, brief.audience, brief.problem, brief.offer, brief.proof, brief.link].join("\n")).map((n) => n.value));
  known.add(Number(brief.price_idr));
  return [...new Set(numbersIn(text).filter((n) => (n.claim || n.value >= 10) && !known.has(n.value)).map((n) => n.shown))];
}

export const adCopy = (a: PlanAd) => [a.hook_say, a.hook_screen, a.script, a.primary_text, a.headline].join("\n");

const str = (v: unknown, max = 3000) => (typeof v === "string" ? v.trim().slice(0, max) : typeof v === "number" ? String(v) : "");
const obj = (v: unknown) => (v && typeof v === "object" ? (v as Record<string, unknown>) : {});

/** Reads an AI answer or an edited plan from the screen into a safe shape. Null = there is no usable ad in it. */
export function cleanPlan(raw: unknown, sellBy: ProductBrief["sell_by"]): AdPlan | null {
  const r = obj(raw);
  const ads = (Array.isArray(r.ads) ? r.ads : [])
    .slice(0, 6)
    .map((x) => {
      const a = obj(x);
      return {
        angle: str(a.angle, 120), why: str(a.why, 400), hook_say: str(a.hook_say, 300), hook_screen: str(a.hook_screen, 120),
        filming: str(a.filming, 500), script: str(a.script), primary_text: str(a.primary_text), headline: str(a.headline, 150),
      };
    })
    .filter((a) => a.primary_text && a.headline);
  if (ads.length === 0) return null;
  const aud = obj(r.audience);
  const wa = obj(r.whatsapp);
  const min = Math.round(clamp(aud.age_min, 18, 65, 21));
  return {
    questions: (Array.isArray(r.questions) ? r.questions : []).map((q) => str(q, 300)).filter(Boolean).slice(0, 8),
    audience: { summary: str(aud.summary, 600), age_min: min, age_max: Math.round(clamp(aud.age_max, min, 65, 55)), locations: str(aud.locations, 200) || "Indonesia" },
    ads,
    whatsapp: sellBy === "whatsapp" ? { ready_message: str(wa.ready_message, 500), first_reply: str(wa.first_reply, 1500), follow_up: str(wa.follow_up, 1000) } : null,
  };
}

// ---------------------------------------------------------------- saving

export const TEXT_FIELDS = ["audience", "problem", "offer", "proof", "avoid", "link"] as const;

/** The row to save from what the screen sent, or what is wrong with it. */
export function briefRow(body: Record<string, unknown>): { row: Omit<ProductBrief, "id" | "campaign_ids" | "plan" | "plan_at" | "approved_at" | "approved_by" | "updated_at"> } | { error: string } {
  const name = tidy(str(body.name, 120));
  const client_id = str(body.client_id, 80);
  const price = Math.round(Number(body.price_idr) || 0);
  if (!client_id) return { error: "Choose a workspace first." };
  if (!name) return { error: "Enter the product or service name." };
  if (price <= 0) return { error: "Enter the price." };
  const text = Object.fromEntries(TEXT_FIELDS.map((k) => [k, str(body[k], 4000)])) as Record<(typeof TEXT_FIELDS)[number], string>;
  return {
    row: {
      client_id, client_name: str(body.client_name, 120), name, price_idr: price,
      margin_pct: clamp(body.margin_pct, 1, 100, 35),
      closing_rate_pct: clamp(body.closing_rate_pct, 0.5, 100, 10),
      sell_by: body.sell_by === "website" ? "website" : "whatsapp",
      custom_target_idr: Math.max(0, Math.round(Number(body.custom_target_idr) || 0)),
      daily_budget_idr: Math.max(0, Math.round(Number(body.daily_budget_idr) || 0)),
      ...text,
    },
  };
}
