// The sales pipeline of Oli Fefe Chatbot (stored stage names are the ERP's) and the WA Sales numbers.
// Pure: safe on the server and in the browser. Tested in pipeline.test.ts.

export const PIPELINE = [
  "Lead", "Contacted", "Qualified", "Warm", "Meeting Offered", "Meeting Booked", "Meeting Offline", "Meeting Done",
  "Negotiation", "Invoice Requested", "Invoice", "Deal", "Finished",
] as const;

const LABEL: Record<string, string> = { Lead: "New Lead", Invoice: "Invoice Sent", Deal: "Active Client (paid)", "Cold Case": "Cold Lead" };
export const stageLabel = (stage: string) => LABEL[stage] ?? stage;

// What the "Count as success from" dropdown offers.
export const SUCCESS_STAGES: string[] = ["Qualified", "Warm", "Meeting Offered", "Meeting Booked", "Meeting Done", "Negotiation", "Invoice Requested", "Invoice", "Deal"];
export const DEFAULT_SUCCESS_STAGE = "Invoice";
export const isSuccessStage = (v: unknown): v is string => typeof v === "string" && SUCCESS_STAGES.includes(v);

const KNOWN = new Set<string>([...PIPELINE, "Cold Case", "Lost"]);
export const isStage = (v: unknown): v is string => typeof v === "string" && KNOWN.has(v);

const indexOf = (stage: string) => (PIPELINE as readonly string[]).indexOf(stage);

export type Reached = Record<string, string>;

/** Keeps only real stages with a real time. */
export function cleanReached(v: unknown): Reached {
  const out: Reached = {};
  if (!v || typeof v !== "object" || Array.isArray(v)) return out;
  for (const [stage, at] of Object.entries(v)) {
    if (indexOf(stage) >= 0 && typeof at === "string" && !Number.isNaN(Date.parse(at))) out[stage] = new Date(at).toISOString();
  }
  return out;
}

// Accounting's stages: the ERP always knows these, so its newest word replaces ours (a deleted invoice takes the success away).
const FROM_ACCOUNTING = ["Invoice Requested", "Invoice", "Deal", "Finished"];

/** The stages a deal reached: what we had plus what just arrived. The first time a sales stage was reached is kept. */
export function mergeReached(before: unknown, incoming: unknown): Reached {
  const kept = cleanReached(before);
  for (const s of FROM_ACCOUNTING) delete kept[s];
  return { ...cleanReached(incoming), ...kept };
}

export interface PipelineDeal {
  status: "lead" | "quoted" | "closed" | "lost";
  amount_idr: number | string | null;
  ad_ref: string | null;
  closed_at: string;
  stage?: string | null;
  reached?: unknown;
  lead_channel?: string | null;
}

// A deal typed in by hand has no stage: its status says how far it got.
const STATUS_STAGE: Record<PipelineDeal["status"], string | null> = { lead: "Qualified", quoted: "Negotiation", closed: "Deal", lost: null };

/** When the deal got to `stage` or further, or null when it never did. */
export function reachedAt(deal: PipelineDeal, stage: string): string | null {
  const from = indexOf(stage);
  let reached = cleanReached(deal.reached);
  if (!deal.stage && Object.keys(reached).length === 0) {
    const s = STATUS_STAGE[deal.status];
    reached = s ? { [s]: deal.closed_at } : {};
  }
  const times = Object.entries(reached).filter(([s]) => indexOf(s) >= from).map(([, at]) => at);
  return times.length ? times.reduce((a, b) => (Date.parse(a) <= Date.parse(b) ? a : b)) : null;
}

/** The lead came from a Meta ad: the chatbot recognised the ad's message, or the message carried a [REF-...] tag. */
export const isFromAd = (d: PipelineDeal) => d.lead_channel === "meta_ads" || Boolean(d.ad_ref);

export interface PipelineNumbers {
  successCount: number;
  successValue: number;      // total amount of those deals
  costPerSuccess: number;    // 0 = nothing to show yet
  successRate: number;       // % of WhatsApp chats
  invoicedValue: number;
  invoicedRoas: number;
  closedCount: number;
  revenue: number;
  roas: number;              // paid deals only, whatever counts as a success
  closingRate: number;
}

export function pipelineNumbers(deals: PipelineDeal[], o: { successStage: string; since: Date; adSpend: number; waChats: number }): PipelineNumbers {
  const inPeriod = (at: string | null) => at !== null && Date.parse(at) >= o.since.getTime();
  const sum = (list: PipelineDeal[]) => list.reduce((s, d) => s + Number(d.amount_idr || 0), 0);
  const success = deals.filter((d) => inPeriod(reachedAt(d, o.successStage)));
  const invoicedValue = sum(deals.filter((d) => inPeriod(reachedAt(d, "Invoice"))));
  const closed = deals.filter((d) => d.status === "closed" && inPeriod(d.closed_at));
  const revenue = sum(closed);
  return {
    successCount: success.length,
    successValue: sum(success),
    costPerSuccess: success.length > 0 ? o.adSpend / success.length : 0,
    successRate: o.waChats > 0 ? (success.length / o.waChats) * 100 : 0,
    invoicedValue,
    invoicedRoas: o.adSpend > 0 ? invoicedValue / o.adSpend : 0,
    closedCount: closed.length,
    revenue,
    roas: o.adSpend > 0 ? revenue / o.adSpend : 0,
    closingRate: o.waChats > 0 ? (closed.length / o.waChats) * 100 : 0,
  };
}
