"use client";

import { Fragment, useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { ResponsiveContainer, LineChart, Line, ComposedChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip } from "recharts";
import { AlertTriangle, ArrowDown, ArrowUp, ArrowUpDown, CheckCircle2, ChevronDown, ChevronRight, Globe2, Minus, Plus, RefreshCw, Search, Sparkles, Star, X } from "lucide-react";
import { formatNumber } from "@/lib/format";
import { useSeoSite } from "@/components/seo/SeoSiteProvider";
import KeywordFinder from "@/components/seo/KeywordFinder";

// ONE screen for keywords: find -> star the ones to push -> watch their Google position. All in one table.

interface Saved {
  id: string; keyword: string; volume: number | null; difficulty: number | null; cpc_usd: number | null; position: number | null;
  source: string; context: string | null; created_at: string; focus?: boolean; target_url?: string | null;
}
interface Point { date: string; position: number; impressions: number; clicks: number }
interface Rank {
  id: string; keyword: string; position: number | null; positionBasis: "7d" | "28d" | null; change: number | null; best: number | null;
  clicks28: number; impressions28: number; topPage: string | null; targetUrl: string | null; targetMatch: boolean | null;
  pages: { url: string; impressions: number; clicks: number; position: number }[]; series: Point[];
}
type SortKey = "keyword" | "volume" | "difficulty" | "position" | "clicks";
type Filter = "all" | "focus" | "other";

const norm = (s: string) => s.toLowerCase().trim();
const pos = (p: number | null) => (p == null ? "—" : p.toLocaleString("id-ID", { maximumFractionDigits: 1 }));
const tone = (p: number | null) => (p == null ? "text-slate-500" : p <= 3 ? "text-emerald-300" : p <= 10 ? "text-cyan-300" : p <= 20 ? "text-amber-300" : "text-rose-300");
const lineColor = (p: number | null) => (p == null ? "#64748b" : p <= 3 ? "#34d399" : p <= 10 ? "#22d3ee" : p <= 20 ? "#fbbf24" : "#fb7185");
const shortUrl = (u: string) => { try { const x = new URL(u); return (x.pathname === "/" ? x.hostname : x.pathname).replace(/\/$/, "") || u; } catch { return u; } };
const dLabel = (d: string) => new Date(d + "T00:00:00Z").toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });
const TICK = { fill: "#7c8bb0", fontSize: 11 };

function Change({ v }: { v: number | null }) {
  if (v == null) return <span className="text-slate-600">—</span>;
  if (Math.abs(v) < 0.5) return <span className="inline-flex items-center gap-0.5 text-slate-500"><Minus size={11} />0</span>;
  return v > 0 ? <span className="inline-flex items-center gap-0.5 text-emerald-300"><ArrowUp size={11} />{pos(v)}</span> : <span className="inline-flex items-center gap-0.5 text-rose-300"><ArrowDown size={11} />{pos(-v)}</span>;
}

export default function KeywordsPage() {
  const { sites, selected, selectedSite, loading: loadingSites, isClient } = useSeoSite();
  const [keywords, setKeywords] = useState<Saved[]>([]);
  const [ranks, setRanks] = useState<Map<string, Rank>>(new Map());
  const [rankNote, setRankNote] = useState("");
  const [loading, setLoading] = useState(true);
  const [loadingRanks, setLoadingRanks] = useState(false);
  const [needsMigration, setNeedsMigration] = useState(false);
  const [error, setError] = useState("");
  const [mounted, setMounted] = useState(false);

  const [filter, setFilter] = useState("");
  const [view, setView] = useState<Filter>("all");
  const [sortKey, setSortKey] = useState<SortKey>("position");
  const [asc, setAsc] = useState(true);
  const [open, setOpen] = useState<string>("");

  const [panel, setPanel] = useState<"" | "find" | "add">("");
  const [newKeyword, setNewKeyword] = useState("");
  const [newVolume, setNewVolume] = useState("");
  const [addFocus, setAddFocus] = useState(true);
  const [adding, setAdding] = useState(false);

  useEffect(() => setMounted(true), []);

  const loadKeywords = useCallback(async () => {
    if (!selected) { setKeywords([]); setLoading(false); return; }
    const j = await fetch(`/api/seo/keywords/saved?siteId=${selected}`, { cache: "no-store" }).then((r) => r.json()).catch(() => null);
    if (j?.ok) { setKeywords(j.keywords); setNeedsMigration(Boolean(j.needsMigration)); }
    setLoading(false);
  }, [selected]);

  const loadRanks = useCallback(async () => {
    if (!selected) return;
    setLoadingRanks(true); setRankNote("");
    const j = await fetch(`/api/seo/rankings?siteId=${selected}`, { cache: "no-store" }).then((r) => r.json()).catch(() => ({ ok: false }));
    if (j.ok) setRanks(new Map((j.keywords as Rank[]).map((r) => [norm(r.keyword), r])));
    else { setRanks(new Map()); setRankNote(j.error || ""); }
    setLoadingRanks(false);
  }, [selected]);

  useEffect(() => { setLoading(true); setOpen(""); setPanel(""); loadKeywords(); loadRanks(); }, [loadKeywords, loadRanks]);

  async function patch(id: string, body: { focus?: boolean; targetUrl?: string | null }) {
    const res = await fetch(`/api/seo/keywords/saved/${id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }).then((r) => r.json()).catch(() => ({ ok: false, error: "Network error" }));
    if (!res.ok) { setError(res.error || "Could not save."); if (res.needsMigration) setNeedsMigration(true); } else setError("");
    return Boolean(res.ok);
  }

  async function toggleFocus(k: Saved) {
    const same = keywords.filter((x) => norm(x.keyword) === norm(k.keyword));
    const next = !k.focus;
    setKeywords((p) => p.map((x) => (same.some((y) => y.id === x.id) ? { ...x, focus: next } : x)));
    const ok = (await Promise.all(same.map((x) => patch(x.id, { focus: next })))).every(Boolean);
    if (!ok) setKeywords((p) => p.map((x) => (same.some((y) => y.id === x.id) ? { ...x, focus: !next } : x)));
    else if (next) loadRanks();
  }

  async function saveTarget(k: Saved, url: string) {
    const v = url.trim();
    if ((k.target_url ?? "") === v) return;
    if (await patch(k.id, { targetUrl: v || null })) setKeywords((p) => p.map((x) => (x.id === k.id ? { ...x, target_url: v || null } : x)));
  }

  async function remove(id: string) {
    setKeywords((p) => p.filter((k) => k.id !== id));
    await fetch(`/api/seo/keywords/saved/${id}`, { method: "DELETE" });
  }

  async function addManual() {
    if (!selected) return;
    const terms = newKeyword.split(/[\n,]/).map((t) => t.trim()).filter(Boolean);
    if (!terms.length) return;
    setAdding(true); setError("");
    const volume = newVolume.trim() ? parseInt(newVolume.trim(), 10) : undefined;
    for (const term of terms) {
      if (keywords.some((k) => norm(k.keyword) === norm(term) && k.source === "manual")) continue;
      const res = await fetch("/api/seo/keywords/saved", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ siteId: selected, keyword: term, volume: Number.isFinite(volume) ? volume : undefined, source: "manual", context: "manual" }) }).then((r) => r.json());
      if (res.ok) { if (addFocus && !needsMigration) await patch(res.id, { focus: true }); } else setError(res.error || "Failed to add keyword.");
    }
    setNewKeyword(""); setNewVolume("");
    await loadKeywords(); loadRanks();
    setAdding(false);
  }

  // One row per keyword (the same keyword can be saved from several sources).
  const rows = useMemo(() => {
    const seen = new Map<string, Saved>();
    for (const k of keywords) {
      const key = norm(k.keyword);
      const cur = seen.get(key);
      if (!cur) seen.set(key, k);
      else seen.set(key, { ...cur, focus: cur.focus || k.focus, target_url: cur.target_url || k.target_url, volume: cur.volume ?? k.volume, difficulty: cur.difficulty ?? k.difficulty });
    }
    return [...seen.values()];
  }, [keywords]);

  const counts = { all: rows.length, focus: rows.filter((k) => k.focus).length, other: rows.filter((k) => !k.focus).length };

  const visible = useMemo(() => {
    const q = norm(filter);
    let r = rows.filter((k) => (view === "all" || (view === "focus" ? k.focus : !k.focus)) && (!q || norm(k.keyword).includes(q)));
    const val = (k: Saved): number | string => {
      const rk = ranks.get(norm(k.keyword));
      if (sortKey === "keyword") return norm(k.keyword);
      if (sortKey === "volume") return k.volume ?? -1;
      if (sortKey === "difficulty") return k.difficulty ?? -1;
      if (sortKey === "clicks") return rk?.clicks28 ?? -1;
      return rk?.position ?? 9999;
    };
    r = [...r].sort((a, b) => {
      if (Boolean(a.focus) !== Boolean(b.focus)) return a.focus ? -1 : 1; // focus keywords always on top
      const x = val(a), y = val(b);
      const c = x < y ? -1 : x > y ? 1 : 0;
      return asc ? c : -c;
    });
    return r;
  }, [rows, filter, view, sortKey, asc, ranks]);

  const stats = useMemo(() => {
    const r = [...ranks.values()].filter((x) => x.position != null);
    return {
      top3: r.filter((x) => x.position! <= 3).length,
      top10: r.filter((x) => x.position! <= 10).length,
      avg: r.length ? Math.round((r.reduce((s, x) => s + x.position!, 0) / r.length) * 10) / 10 : null,
    };
  }, [ranks]);

  const sortBy = (k: SortKey) => { if (sortKey === k) setAsc((a) => !a); else { setSortKey(k); setAsc(k === "position" || k === "keyword"); } };
  const Th = ({ k, label, right = true }: { k: SortKey; label: string; right?: boolean }) => (
    <th className={`px-3 py-2.5 font-semibold ${right ? "text-right" : "text-left"}`}>
      <button onClick={() => sortBy(k)} className={`inline-flex items-center gap-1 hover:text-slate-200 ${sortKey === k ? "text-slate-200" : ""}`}>
        {label}{sortKey === k ? asc ? <ArrowUp size={10} /> : <ArrowDown size={10} /> : <ArrowUpDown size={10} className="opacity-40" />}
      </button>
    </th>
  );

  if (loadingSites || loading) return <div className="glass-panel p-6 text-center text-xs text-slate-500">Loading keywords…</div>;
  if (!sites.length || !selected) {
    return (
      <div className="glass-panel p-10 text-center">
        <Globe2 size={28} className="mx-auto mb-3 text-slate-600" />
        <div className="text-sm font-semibold text-slate-300">No website for this workspace yet</div>
        <div className="mt-1 text-xs text-slate-500">{isClient ? "Your team has not added a website yet." : <>Add the client&apos;s website under <Link href="/seo/connect" className="text-cyan-300 underline">Setup</Link> first.</>}</div>
      </div>
    );
  }

  const chip = (id: Filter, label: string) => (
    <button key={id} onClick={() => setView(id)} className={`rounded-md px-3 py-1.5 text-xs font-semibold transition-colors ${view === id ? "bg-cyan-500/15 text-cyan-200" : "text-slate-400 hover:text-slate-200"}`}>
      {label} <span className="ml-1 opacity-60">{counts[id]}</span>
    </button>
  );

  return (
    <div className="flex flex-col gap-4">
      {/* One toolbar: filters on the left, actions on the right */}
      <div className="flex flex-wrap items-center gap-3">
        <div className="relative w-full sm:w-64">
          <Search size={13} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-500" />
          <input value={filter} onChange={(e) => setFilter(e.target.value)} placeholder="Filter keywords…" className="w-full rounded-lg border border-white/[0.12] bg-[#0b0e14] py-2 pl-8 pr-3 text-xs text-slate-100 placeholder:text-slate-600 focus:border-cyan-500/50 focus:outline-none" />
        </div>
        <div className="flex items-center gap-0.5 rounded-lg border border-white/[0.07] bg-white/[0.03] p-0.5">
          {chip("all", "All")}{chip("focus", "★ Focus")}{chip("other", "Not focus")}
        </div>
        <div className="ml-auto flex items-center gap-2">
          <button onClick={loadRanks} disabled={loadingRanks} title="Refresh Google positions" className="flex items-center gap-1.5 rounded-lg border border-white/[0.08] px-3 py-2 text-xs font-semibold text-slate-300 hover:bg-white/[0.06] disabled:opacity-50">
            <RefreshCw size={13} className={loadingRanks ? "animate-spin" : ""} /> Refresh
          </button>
          {!isClient && (
            <>
              <button onClick={() => setPanel(panel === "add" ? "" : "add")} className={`flex items-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-semibold ${panel === "add" ? "border-emerald-400/40 bg-emerald-500/15 text-emerald-200" : "border-white/[0.08] text-slate-300 hover:bg-white/[0.06]"}`}>
                <Plus size={13} /> Add keywords
              </button>
              <button onClick={() => setPanel(panel === "find" ? "" : "find")} className={`flex items-center gap-1.5 rounded-lg px-4 py-2 text-xs font-bold ${panel === "find" ? "bg-cyan-400 text-slate-900" : "bg-cyan-500/20 text-cyan-200 hover:bg-cyan-500/30"}`}>
                <Sparkles size={13} /> Find new keywords
              </button>
            </>
          )}
        </div>
      </div>

      {panel === "add" && !isClient && (
        <div className="glass-panel p-4">
          <div className="flex flex-wrap items-start gap-3">
            <textarea value={newKeyword} onChange={(e) => setNewKeyword(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); addManual(); } }} rows={1} placeholder="Type a keyword, or paste a list (comma or new line)" className="min-w-[240px] flex-1 resize-y rounded-lg border border-white/[0.12] bg-[#0b0e14] px-3 py-2.5 text-sm text-slate-100 placeholder:text-slate-600 focus:border-emerald-500/50 focus:outline-none" />
            <input value={newVolume} onChange={(e) => setNewVolume(e.target.value.replace(/[^0-9]/g, ""))} placeholder="Volume (optional)" className="w-[150px] rounded-lg border border-white/[0.12] bg-[#0b0e14] px-3 py-2.5 text-sm text-slate-100 placeholder:text-slate-600 focus:border-emerald-500/50 focus:outline-none" />
            <button onClick={addManual} disabled={adding || !newKeyword.trim()} className="flex items-center gap-2 rounded-lg bg-emerald-500/20 px-5 py-2.5 text-sm font-semibold text-emerald-200 hover:bg-emerald-500/30 disabled:opacity-50">
              <Plus size={15} /> {adding ? "Adding…" : "Add"}
            </button>
          </div>
          <label className="mt-3 flex w-fit cursor-pointer items-center gap-2 text-xs text-slate-400">
            <input type="checkbox" checked={addFocus} onChange={(e) => setAddFocus(e.target.checked)} className="accent-amber-400" /> Mark as focus keyword (the app tracks its Google position)
          </label>
        </div>
      )}

      {panel === "find" && !isClient && <KeywordFinder onChanged={loadKeywords} />}

      {needsMigration && !isClient && (
        <div className="glass-panel flex items-start gap-2 p-3 text-xs text-amber-200" style={{ boxShadow: "inset 0 0 0 1px rgba(251,191,36,0.3)" }}>
          <AlertTriangle size={14} className="mt-0.5 shrink-0" /> Run <b>migration 0041_focus_keywords.sql</b> in the Supabase SQL Editor to turn on focus keywords.
        </div>
      )}
      {error && <div className="rounded-lg bg-rose-500/10 p-3 text-xs text-rose-300">{error}</div>}

      {/* Summary strip */}
      {counts.focus > 0 && (
        <div className="flex flex-wrap items-center gap-x-8 gap-y-2 rounded-xl border border-white/[0.07] bg-white/[0.02] px-5 py-3 text-xs">
          <span className="text-slate-400"><b className="text-base text-amber-200">{counts.focus}</b> focus keywords</span>
          <span className="text-slate-400"><b className="text-base text-emerald-300">{stats.top3}</b> in top 3</span>
          <span className="text-slate-400"><b className="text-base text-cyan-300">{stats.top10}</b> on page 1</span>
          <span className="text-slate-400">avg. position <b className="text-base text-slate-100">{stats.avg != null ? pos(stats.avg) : "—"}</b></span>
          <span className="ml-auto text-[11px] text-slate-500">Positions come from Search Console and run about 3 days behind.</span>
        </div>
      )}
      {rankNote && counts.focus > 0 && <div className="rounded-lg bg-white/[0.03] p-3 text-xs text-slate-400">{rankNote}</div>}

      {rows.length === 0 ? (
        <div className="glass-panel p-10 text-center">
          <Star size={28} className="mx-auto mb-3 text-slate-600" />
          <div className="text-sm font-semibold text-slate-300">No keywords yet</div>
          <div className="mx-auto mt-1 max-w-md text-xs text-slate-500">
            {isClient ? "Your team has not chosen keywords for this website yet." : "Click Find new keywords to see ideas and competitor keywords, then click the star on the ones worth pushing. We will track their Google position here."}
          </div>
          {!isClient && <button onClick={() => setPanel("find")} className="mt-4 inline-flex items-center gap-2 rounded-lg bg-cyan-500/20 px-5 py-2.5 text-xs font-bold text-cyan-200 hover:bg-cyan-500/30"><Sparkles size={13} /> Find new keywords</button>}
        </div>
      ) : (
        <div className="glass-panel p-2 sm:p-3">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[900px] border-collapse text-xs">
              <thead>
                <tr className="text-left text-[10px] uppercase tracking-wider text-slate-500">
                  <th className="w-10 px-2 py-2.5"><Star size={11} /></th>
                  <Th k="keyword" label="Keyword" right={false} />
                  <Th k="volume" label="Searches / mo" />
                  <Th k="difficulty" label="Difficulty" />
                  <Th k="position" label="Google position" />
                  <th className="px-3 py-2.5 text-right font-semibold">Change</th>
                  <Th k="clicks" label="Clicks 28d" />
                  <th className="px-3 py-2.5 font-semibold">90-day trend</th>
                  {!isClient && <th className="w-8" />}
                </tr>
              </thead>
              <tbody>
                {visible.length === 0 && <tr><td colSpan={9} className="px-3 py-8 text-center text-slate-500">No keywords match.</td></tr>}
                {visible.map((k) => {
                  const rk = ranks.get(norm(k.keyword));
                  const isOpen = open === k.id;
                  return (
                    <Fragment key={k.id}>
                      <tr onClick={() => k.focus && setOpen(isOpen ? "" : k.id)} className={`border-t border-white/[0.05] ${k.focus ? "cursor-pointer bg-amber-500/[0.03] hover:bg-amber-500/[0.06]" : "hover:bg-white/[0.02]"}`}>
                        <td className="px-2 py-2.5" onClick={(e) => e.stopPropagation()}>
                          {isClient ? (k.focus ? <Star size={14} className="fill-amber-300 text-amber-300" /> : null) : (
                            <button onClick={() => toggleFocus(k)} disabled={needsMigration} title={k.focus ? "Stop tracking" : "Make this a focus keyword"} className="rounded-md p-1 hover:bg-amber-500/10 disabled:opacity-40">
                              <Star size={14} className={k.focus ? "fill-amber-300 text-amber-300" : "text-slate-600 hover:text-amber-300"} />
                            </button>
                          )}
                        </td>
                        <td className="px-3 py-2.5 font-medium text-slate-100">
                          <div className="flex items-center gap-1.5">{k.focus && (isOpen ? <ChevronDown size={12} className="text-slate-500" /> : <ChevronRight size={12} className="text-slate-500" />)}{k.keyword}</div>
                        </td>
                        <td className="px-3 py-2.5 text-right text-slate-300">{k.volume != null ? formatNumber(k.volume) : "—"}</td>
                        <td className="px-3 py-2.5 text-right text-slate-300">{k.difficulty ?? "—"}</td>
                        <td className={`px-3 py-2.5 text-right text-sm font-bold ${tone(rk?.position ?? null)}`}>
                          {!k.focus ? <span className="text-[11px] font-normal text-slate-600">not tracked</span> : loadingRanks && !rk ? <span className="text-slate-600">…</span> : rk?.position == null ? <span className="text-[11px] font-semibold text-slate-500">Not ranking yet</span> : `#${pos(rk.position)}`}
                        </td>
                        <td className="px-3 py-2.5 text-right">{k.focus ? <Change v={rk?.change ?? null} /> : null}</td>
                        <td className="px-3 py-2.5 text-right text-slate-300">{k.focus && rk ? formatNumber(rk.clicks28) : ""}</td>
                        <td className="px-3 py-1.5">
                          {k.focus && mounted && rk && rk.series.length > 1 ? (
                            <div className="h-8 w-28"><ResponsiveContainer width="100%" height="100%"><LineChart data={rk.series}><YAxis hide reversed domain={["dataMin - 1", "dataMax + 1"]} /><Line type="monotone" dataKey="position" stroke={lineColor(rk.position)} strokeWidth={1.5} dot={false} isAnimationActive={false} /></LineChart></ResponsiveContainer></div>
                          ) : null}
                        </td>
                        {!isClient && (
                          <td className="px-2 py-2.5" onClick={(e) => e.stopPropagation()}>
                            <button onClick={() => remove(k.id)} className="rounded-md p-1 text-slate-600 hover:bg-rose-500/10 hover:text-rose-300" title="Remove"><X size={12} /></button>
                          </td>
                        )}
                      </tr>

                      {k.focus && isOpen && (
                        <tr className="bg-black/20">
                          <td colSpan={9} className="px-4 py-4">
                            <div className="grid gap-4 lg:grid-cols-3">
                              <div className="lg:col-span-2">
                                <div className="mb-2 text-[11px] text-slate-500">Daily Google position (line, 1 is the top) and impressions (bars)</div>
                                <div className="h-[220px]">
                                  {mounted && rk && rk.series.length ? (
                                    <ResponsiveContainer width="100%" height="100%">
                                      <ComposedChart data={rk.series.map((p) => ({ ...p, label: dLabel(p.date) }))} margin={{ top: 6, right: 4, left: 0, bottom: 0 }}>
                                        <CartesianGrid stroke="rgba(120,160,255,0.08)" vertical={false} />
                                        <XAxis dataKey="label" tick={TICK} axisLine={false} tickLine={false} minTickGap={36} />
                                        <YAxis yAxisId="p" reversed tick={TICK} axisLine={false} tickLine={false} width={30} allowDecimals={false} domain={[1, "dataMax + 2"]} />
                                        <YAxis yAxisId="i" orientation="right" tick={TICK} axisLine={false} tickLine={false} width={30} allowDecimals={false} />
                                        <Tooltip contentStyle={{ background: "#0b0e14", border: "1px solid rgba(120,160,255,0.2)", borderRadius: 8, fontSize: 12 }} formatter={(v, n) => (n === "position" ? [`#${pos(Number(v))}`, "Position"] : [formatNumber(Number(v)), "Impressions"])} />
                                        <Bar yAxisId="i" dataKey="impressions" fill="rgba(34,211,238,0.3)" radius={[3, 3, 0, 0]} barSize={6} />
                                        <Line yAxisId="p" type="monotone" dataKey="position" stroke={lineColor(rk.position)} strokeWidth={2.5} dot={false} />
                                      </ComposedChart>
                                    </ResponsiveContainer>
                                  ) : <div className="grid h-full place-items-center text-center text-xs text-slate-500">Google has not shown this site for this keyword in the last 90 days. A page that answers this exact search, plus a few links to it, usually gets it onto the chart.</div>}
                                </div>
                              </div>
                              <div className="flex flex-col gap-3 text-xs">
                                <div>
                                  <label className="mb-1 block text-[10px] font-semibold uppercase tracking-wider text-slate-500">Page that should rank</label>
                                  {isClient ? <div className="truncate text-slate-300">{k.target_url || "Not set"}</div> : (
                                    <input defaultValue={k.target_url ?? ""} onBlur={(e) => saveTarget(k, e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") (e.target as HTMLInputElement).blur(); }} placeholder="https://…  (optional)" className="w-full rounded-md border border-white/[0.1] bg-[#0b0e14] px-2.5 py-1.5 text-[11px] text-slate-200 placeholder:text-slate-600 focus:border-amber-500/50 focus:outline-none" />
                                  )}
                                  {rk?.targetUrl && (
                                    <div className={`mt-1.5 flex items-center gap-1.5 text-[11px] ${rk.targetMatch ? "text-emerald-300" : "text-amber-300"}`}>
                                      {rk.targetMatch ? <CheckCircle2 size={12} /> : <AlertTriangle size={12} />}
                                      {rk.targetMatch ? "That page is the one ranking." : rk.topPage ? "Google ranks a different page. Link to your page from it, or merge them." : "That page is not ranking yet."}
                                    </div>
                                  )}
                                </div>
                                <div>
                                  <div className="mb-1 text-[10px] font-semibold uppercase tracking-wider text-slate-500">Pages Google shows (28 days)</div>
                                  {rk?.pages.length ? (
                                    <ul className="space-y-1.5">
                                      {rk.pages.slice(0, 4).map((p) => (
                                        <li key={p.url} className="flex items-center justify-between gap-2 rounded-md bg-white/[0.03] px-2.5 py-1.5">
                                          <a href={p.url} target="_blank" rel="noreferrer" className="truncate text-slate-200 hover:text-cyan-300" title={p.url}>{shortUrl(p.url)}</a>
                                          <span className={`shrink-0 ${tone(p.position)}`}>#{pos(p.position)}</span>
                                        </li>
                                      ))}
                                    </ul>
                                  ) : <div className="text-slate-500">None yet.</div>}
                                </div>
                                <div className="text-[11px] text-slate-500">Best in 90 days: <b className="text-slate-300">{rk?.best != null ? `#${pos(rk.best)}` : "—"}</b> · Impressions 28d: <b className="text-slate-300">{formatNumber(rk?.impressions28 ?? 0)}</b></div>
                              </div>
                            </div>
                          </td>
                        </tr>
                      )}
                    </Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
      <div className="text-[11px] text-slate-600">{selectedSite?.label} · click a focus keyword to open its chart and target page.</div>
    </div>
  );
}
