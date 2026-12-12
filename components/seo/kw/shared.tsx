"use client";

import { ArrowDown, ArrowUp, Minus } from "lucide-react";

export interface Saved {
  id: string; keyword: string; volume: number | null; difficulty: number | null; cpc_usd: number | null; position: number | null;
  source: string; status?: string; draft_title?: string | null; context: string | null; created_at: string; focus?: boolean; target_url?: string | null; group_id?: string | null; tier?: 1 | 2 | 3 | null;
}
export interface Group { id: string; name: string; target_url: string | null }
export interface Point { date: string; position: number; impressions: number; clicks: number }
export interface Rank {
  id: string; keyword: string; position: number | null; positionBasis: "7d" | "28d" | null; change: number | null; best: number | null;
  clicks28: number; impressions28: number; topPage: string | null; targetUrl: string | null; targetMatch: boolean | null;
  pages: { url: string; impressions: number; clicks: number; position: number }[]; series: Point[];
}
export interface Metric { keyword: string; volume: number; difficulty: number; cpcUsd: number; intent: string | null }

export interface SuggestedGroup { name: string; page: string | null; keywords: (Metric & { tier: 1 | 2 | 3 })[] }

export const norm =(s: string) => s.toLowerCase().trim();
export const pos = (p: number | null) => (p == null ? "—" : p.toLocaleString("id-ID", { maximumFractionDigits: 1 }));
export const tone = (p: number | null) => (p == null ? "text-slate-500" : p <= 3 ? "text-emerald-300" : p <= 10 ? "text-cyan-300" : p <= 20 ? "text-amber-300" : "text-rose-300");
export const lineColor = (p: number | null) => (p == null ? "#64748b" : p <= 3 ? "#34d399" : p <= 10 ? "#22d3ee" : p <= 20 ? "#fbbf24" : "#fb7185");
export const kdColor = (d: number) => (d <= 30 ? "#34d399" : d <= 60 ? "#fbbf24" : "#fb7185");
export const shortUrl = (u: string) => { try { const x = new URL(u); return (x.pathname === "/" ? x.hostname : x.pathname).replace(/\/$/, "") || u; } catch { return u; } };
export const dLabel = (d: string) => new Date(d + "T00:00:00Z").toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });
export const TIER_LABEL: Record<number, string> = { 1: "Priority 1", 2: "Priority 2", 3: "Priority 3" };
export const TIER_CLS: Record<number, string> = { 1: "bg-amber-400 text-slate-900", 2: "bg-cyan-500/25 text-cyan-200", 3: "bg-white/10 text-slate-300" };

export const inputCls = "w-full rounded-lg border border-white/[0.12] bg-[#0b0e14] px-3 py-2 text-xs text-slate-100 placeholder:text-slate-600 focus:border-cyan-500/50 focus:outline-none";
export const btnPrimary = "flex items-center gap-2 rounded-lg bg-cyan-500/20 px-4 py-2 text-xs font-bold text-cyan-200 hover:bg-cyan-500/30 disabled:opacity-40";
export const btnGhost = "flex items-center gap-1.5 rounded-lg border border-white/[0.08] px-3 py-2 text-xs font-semibold text-slate-300 hover:bg-white/[0.06] disabled:opacity-40";

export function Change({ v }: { v: number | null }) {
  if (v == null) return <span className="text-slate-600">—</span>;
  if (Math.abs(v) < 0.5) return <span className="inline-flex items-center gap-0.5 text-slate-500"><Minus size={11} />0</span>;
  return v > 0 ? <span className="inline-flex items-center gap-0.5 text-emerald-300"><ArrowUp size={11} />{pos(v)}</span> : <span className="inline-flex items-center gap-0.5 text-rose-300"><ArrowDown size={11} />{pos(-v)}</span>;
}

export function Difficulty({ d }: { d: number }) {
  return (
    <span className="inline-flex items-center gap-1.5">
      <span className="h-1.5 w-8 overflow-hidden rounded-full bg-white/[0.08]"><span className="block h-full rounded-full" style={{ width: `${d}%`, background: kdColor(d) }} /></span>
      <span className="w-5 text-right font-semibold" style={{ color: kdColor(d) }}>{d}</span>
    </span>
  );
}

export async function api<T = { ok: boolean; error?: string }>(url: string, method: string, body?: unknown): Promise<T & { ok: boolean; error?: string }> {
  return fetch(url, { method, headers: { "Content-Type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) })
    .then((r) => r.json())
    .catch(() => ({ ok: false, error: "Network error" })) as Promise<T & { ok: boolean; error?: string }>;
}

export function Empty({ title, children }: { title: string; children?: React.ReactNode }) {
  return (
    <div className="glass-panel p-10 text-center">
      <div className="text-sm font-semibold text-slate-300">{title}</div>
      {children && <div className="mx-auto mt-1 max-w-lg text-xs text-slate-500">{children}</div>}
    </div>
  );
}
