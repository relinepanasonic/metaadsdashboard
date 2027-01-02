// The Campaign Brief: one instruction, written in a chat, that the app turns into a paused Meta campaign.
// Pure: reading the template, the checks before creating, and exactly what is sent to Meta. Tested in campaignBrief.test.ts.

import { formatIDR } from "../format";
import { projectedMonth, type BudgetStatus } from "./adRules";
import { campaignName, clamp, cleanPlan, obj, str, tidy, type AdPlan, type BriefNumbers, type PlanAd, type ProductBrief } from "./productBrief";

export const TEMPLATE = `{
  "campaign_brief": 1,
  "client": "workspace name in the app",
  "name": "short campaign name, e.g. Workshop 21 Jan",
  "price_idr": 99000,
  "margin_pct": 80,
  "closing_rate_pct": 10,
  "target_cost_idr": 5000,
  "daily_budget_idr": 50000,
  "start": "2027-01-11",
  "end": "2027-01-21",
  "locations": ["Indonesia"],
  "audience": { "summary": "who should see it", "age_min": 21, "age_max": 55 },
  "facts": "every true fact and number the ads may use",
  "never_claim": "what the ads must not say",
  "ads": [
    {
      "name": "1 Problem",
      "angle": "the problem",
      "reuse_ad": "",
      "hook_say": "first 3 seconds, spoken",
      "hook_screen": "first 3 seconds, on screen",
      "filming": "what to film",
      "script": "rest of the video",
      "primary_text": "text above the ad",
      "headline": "headline"
    }
  ],
  "whatsapp": {
    "greeting": "what the customer sees when the chat opens",
    "ready_message": "what the customer sends",
    "first_reply": "your first answer",
    "follow_up": "message for the next day"
  }
}`;

/** For any AI chat, a small model included: how to fill in the template. */
export const GUIDE = `Help me write a Campaign Brief for a Meta (Facebook and Instagram) ad that opens a WhatsApp chat. First ask me for anything that is missing, at most 5 short questions at a time. When you have everything, answer with the filled-in JSON below in one code block, and nothing else.

What you need from me: client, product or offer, price, profit margin, how many of 100 chats buy, daily budget, start and end date, area, who it is for, true facts and proof, and which existing ad to reuse (if any).

Rules
- Write everything the customer sees in natural, everyday Bahasa Indonesia ("kamu").
- Use only facts I gave you, and put every one of them in "facts". Never invent a number, result, review, discount, guarantee or date.
- No promise of income or certain results, and nothing personal about the reader (health, money problems, religion, age).
- 3 or 4 ads with clearly different angles, each with its own name. Headline: at most 40 characters. Video: 15 to 25 seconds.
- target_cost_idr = price x margin x closing rate x 0.6, unless I give my own target.
- "reuse_ad": the exact name of an existing ad whose video or image you want to use again. Otherwise "".
- "locations": ["Indonesia"], or names of cities and provinces.
- "start" and "end": YYYY-MM-DD. Use "" for "end" if the campaign has no end.
- greeting: at most 300 characters. ready_message: at most 80 characters.
- Leave no placeholders such as [tanggal].

${TEMPLATE}`;

// ---------------------------------------------------------------- reading

export interface ParsedBrief {
  client: string;
  row: BriefNumbers & { name: string; audience: string; offer: string; avoid: string };
  setup: { locations: string[]; start: string; end: string };
  plan: AdPlan;
}

const money = (v: unknown) => Math.max(0, Math.round(Number(typeof v === "string" ? v.replace(/\D/g, "") : v) || 0));
const pct = (v: unknown) => Number(typeof v === "string" ? v.replace(",", ".").replace(/[^\d.]/g, "") : v);
const realDay = (d: string) => /^\d{4}-\d{2}-\d{2}$/.test(d) && new Date(`${d}T00:00:00Z`).toISOString().startsWith(d);
const isDay = (d: string) => { try { return realDay(d); } catch { return false; } };

/** Finds the template in pasted text, also inside a code block or between other words. */
export function findTemplate(text: string): Record<string, unknown> | null {
  const from = text.indexOf("{");
  const to = text.lastIndexOf("}");
  if (from < 0 || to <= from) return null;
  try {
    const j = obj(JSON.parse(text.slice(from, to + 1)));
    return Array.isArray(j.ads) ? j : null;
  } catch {
    return null;
  }
}

export function readTemplate(j: Record<string, unknown>): { brief: ParsedBrief } | { error: string } {
  const name = tidy(str(j.name, 80));
  const price = money(j.price_idr);
  const margin = pct(j.margin_pct);
  const closing = pct(j.closing_rate_pct);
  const start = str(j.start, 10);
  const end = str(j.end, 10);
  const plan = cleanPlan({ ...j, whatsapp: j.whatsapp, audience: { ...obj(j.audience), locations: "" } }, "whatsapp");
  const locations = (Array.isArray(j.locations) ? j.locations : []).map((l) => tidy(str(l, 80))).filter(Boolean).slice(0, 20);

  const missing = [
    !name && "name", !price && "price_idr", !(margin > 0 && margin <= 100) && "margin_pct (1 to 100)", !(closing > 0 && closing <= 100) && "closing_rate_pct (1 to 100)",
    !money(j.daily_budget_idr) && "daily_budget_idr", !plan && "ads (each needs primary_text and headline)",
  ].filter(Boolean);
  if (missing.length > 0) return { error: `The brief is missing: ${missing.join(", ")}.` };
  if (start && !isDay(start)) return { error: `"start" must be a date like 2027-01-11.` };
  if (end && !isDay(end)) return { error: `"end" must be a date like 2027-01-21.` };
  const names = plan!.ads.map((a) => a.name.toLowerCase());
  if (new Set(names).size !== names.length) return { error: "Two ads have the same name. Give each ad its own name." };

  plan!.audience.locations = (locations.length ? locations : ["Indonesia"]).join(", ");
  return {
    brief: {
      client: str(j.client, 120),
      row: {
        name, price_idr: price, margin_pct: margin, closing_rate_pct: clamp(closing, 0.5, 100, 10), sell_by: "whatsapp",
        custom_target_idr: money(j.target_cost_idr), daily_budget_idr: money(j.daily_budget_idr),
        audience: plan!.audience.summary, offer: str(j.facts, 4000), avoid: str(j.never_claim, 2000),
      },
      setup: { locations: locations.length ? locations : ["Indonesia"], start, end },
      plan: plan!,
    },
  };
}

const plain = (s: string) => s.replace(/[\s*_`"“”]+/g, " ").trim().toLowerCase();

/** An AI that only had to copy must not have changed the ads: every text has to be in what was pasted. */
export function notCopied(plan: AdPlan, pasted: string): string[] {
  const src = plain(pasted);
  return plan.ads.filter((a) => !src.includes(plain(a.primary_text)) || !src.includes(plain(a.headline))).map((a) => a.name);
}

/** A newer version of the same brief keeps the videos and images already attached. */
export function keepMedia(next: AdPlan, before: AdPlan | null): AdPlan {
  const had = new Map((before?.ads ?? []).map((a) => [a.name.toLowerCase(), a.media ?? null]));
  return { ...next, ads: next.ads.map((a) => ({ ...a, media: had.get(a.name.toLowerCase()) ?? null })) };
}

// ---------------------------------------------------------------- checks

const DAY = 86_400_000;
const at = (day: string) => Date.parse(`${day}T00:00:00Z`);
export const todayWib = (now = new Date()) => new Date(now.getTime() + 7 * 3_600_000).toISOString().slice(0, 10);

/** How many days the campaign runs, at most 30. Without an end date: 30. */
export function runDays(start: string | undefined, end: string | undefined, today = todayWib()): number {
  if (!end) return 30;
  const from = start && start > today ? start : today;
  return Math.min(30, Math.max(1, (at(end) - at(from)) / DAY + 1));
}

/** What this campaign adds to the client's spending in its first month. */
export function firstMonthCost(daily: number, start: string, end: string, today: string): number {
  const from = start > today ? start : today;
  const [y, m] = from.split("-").map(Number);
  const monthEnd = new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10);
  const to = end && end < monthEnd ? end : monthEnd;
  return to < from ? 0 : daily * ((at(to) - at(from)) / DAY + 1);
}

export const MIN_DAILY = 15_000;

/** Everything that stops this campaign from being created. Empty = ready. */
export function createProblems(
  b: Pick<ProductBrief, "daily_budget_idr" | "sell_by" | "setup" | "plan">,
  limits: { monthly: number; maxDaily: number; budget: BudgetStatus | null },
  today = todayWib()
): string[] {
  const out: string[] = [];
  const s = b.setup ?? {};
  const daily = Number(b.daily_budget_idr) || 0;
  const ads = b.plan?.ads ?? [];
  const wa = b.plan?.whatsapp;
  if (b.sell_by !== "whatsapp") out.push("The app can only create WhatsApp campaigns for now.");
  if (!s.account_id) out.push("Choose the ad account.");
  if (!s.page_id) out.push("Choose the Facebook Page.");
  if (ads.length === 0) out.push("There are no ads.");
  for (const a of ads) {
    if (!a.media) out.push(`Add a video or image to "${a.name}".`);
    else if (s.account_id && a.media.account_id !== s.account_id) out.push(`The video or image of "${a.name}" is in another ad account. Add it again.`);
  }
  const shown = [...ads.flatMap((a) => [a.primary_text, a.headline]), wa?.greeting, wa?.ready_message].join("\n");
  const open = [...new Set(shown.match(/\[[^\]\n]{1,40}\]/g) ?? [])];
  if (open.length > 0) out.push(`Fill in ${open.join(", ")} first.`);
  if ((wa?.ready_message.length ?? 0) > 80) out.push("The customer's ready-made message is longer than 80 characters.");
  if (s.end && s.end < today) out.push("The end date has passed.");
  if (s.start && s.end && s.end < s.start) out.push("The end date is before the start date.");
  if (daily < MIN_DAILY) out.push(`The daily budget must be at least ${formatIDR(MIN_DAILY)}.`);
  if (limits.maxDaily > 0 && daily > limits.maxDaily) out.push(`The daily budget is above this client's limit of ${formatIDR(limits.maxDaily)} (Ad Doctor > Rules & Targets).`);
  if (limits.monthly > 0) {
    const sameMonth = !s.start || s.start.slice(0, 7) <= today.slice(0, 7);
    if (!limits.budget) out.push("Could not read this month's spending from Meta. Try again in a minute.");
    else {
      const total = firstMonthCost(daily, s.start ?? "", s.end ?? "", today) + (sameMonth ? projectedMonth(limits.budget) : limits.budget.dailyTotal * 30);
      if (total > limits.monthly) out.push(`With this campaign the month would reach about ${formatIDR(total)}, above this client's limit of ${formatIDR(limits.monthly)}.`);
    }
  }
  return out;
}

// ---------------------------------------------------------------- what Meta gets

export type GeoLocations = { countries?: string[]; regions?: { key: string }[]; cities?: { key: string }[] };
const WA_LINK = "https://api.whatsapp.com/send";

export const fullName = (b: Pick<ProductBrief, "client_name" | "name" | "sell_by">) => campaignName(b);

// The campaign is paused and holds everything else, so nothing can spend until a person switches it on.
export const campaignParams = (b: Pick<ProductBrief, "client_name" | "name" | "sell_by">) => ({
  name: fullName(b),
  objective: "OUTCOME_ENGAGEMENT",
  status: "PAUSED",
  buying_type: "AUCTION",
  special_ad_categories: "[]",
  is_adset_budget_sharing_enabled: "false",
});

export function adsetParams(b: Pick<ProductBrief, "name" | "daily_budget_idr" | "setup" | "plan">, campaignId: string, geo: GeoLocations, today = todayWib()): Record<string, string> {
  const aud = b.plan!.audience;
  const s = b.setup;
  return {
    name: b.name,
    campaign_id: campaignId,
    status: "ACTIVE",
    daily_budget: String(Math.round(Number(b.daily_budget_idr))),
    billing_event: "IMPRESSIONS",
    optimization_goal: "CONVERSATIONS",
    bid_strategy: "LOWEST_COST_WITHOUT_CAP",
    destination_type: "WHATSAPP",
    promoted_object: JSON.stringify({ page_id: s.page_id }),
    // Advantage+ audience: Meta starts from this age range and may go wider. Only the lowest age (at most 25) is fixed.
    targeting: JSON.stringify({
      geo_locations: geo,
      age_min: Math.min(25, aud.age_min),
      age_range: [aud.age_min, aud.age_max],
      targeting_automation: { advantage_audience: 1 },
    }),
    ...(s.start && s.start > today ? { start_time: `${s.start}T00:00:00+0700` } : {}),
    ...(s.end ? { end_time: `${s.end}T23:59:00+0700` } : {}),
  };
}

export function creativeParams(o: { ad: PlanAd; label: string; pageId: string; instagramId?: string; thumbnail?: string; whatsapp: AdPlan["whatsapp"]; withMessage: boolean }): Record<string, string> {
  const { ad } = o;
  const call_to_action = { type: "WHATSAPP_MESSAGE", value: { app_destination: "WHATSAPP", link: WA_LINK } };
  const wa = o.whatsapp;
  const welcome =
    o.withMessage && wa?.ready_message
      ? {
          page_welcome_message: JSON.stringify({
            type: "VISUAL_EDITOR", version: 2, landing_screen_type: "welcome_message", media_type: "text",
            text_format: { customer_action_type: "autofill_message", message: { autofill_message: { content: wa.ready_message }, text: wa.greeting || "Halo! Ada yang bisa kami bantu?" } },
          }),
        }
      : {};
  const media =
    ad.media!.kind === "video"
      ? { video_data: { video_id: ad.media!.id, ...(o.thumbnail ? { image_url: o.thumbnail } : {}), message: ad.primary_text, title: ad.headline, call_to_action, ...welcome } }
      : { link_data: { link: WA_LINK, image_hash: ad.media!.id, message: ad.primary_text, name: ad.headline, call_to_action, ...welcome } };
  return {
    name: `${o.label} | ${ad.name}`,
    object_story_spec: JSON.stringify({ page_id: o.pageId, ...(o.instagramId ? { instagram_user_id: o.instagramId } : {}), ...media }),
  };
}
