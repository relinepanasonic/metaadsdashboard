"use client";

import { useEffect, useMemo, useState, type ReactNode } from "react";
import { ResponsiveContainer, ComposedChart, AreaChart, Area, Bar, BarChart, Line, LineChart, XAxis, YAxis, CartesianGrid, Tooltip, Legend, PieChart, Pie, Cell } from "recharts";
import Panel from "@/components/Panel";
import { compactNumber, formatNumber } from "@/lib/format";
import type { MonthlyRow } from "./MonthlyTrendChart";

interface DailyRow { date: string; clicks: number; impressions: number; ctr: number; position: number }
interface Dim { key: string; clicks: number; impressions: number; ctr: number; position: number }
interface Breakdown {
  pages: Dim[]; devices: Dim[]; countries: Dim[]; topQueries: Dim[]; totalQueries: number;
  buckets: { bucket: string; queries: number; clicks: number; impressions: number }[]; almost: Dim[];
}
interface Compare {
  connected: boolean; reason?: string; brand?: string; currency?: string; lastSyncedAt?: string | null;
  adsMonthly?: { month: string; impressions: number; clicks: number; cost: number; conversions: number; convValue: number }[];
  overlap?: { term: string; adClicks: number; adCost: number; adConversions: number; orgClicks: number; orgImpressions: number; orgPosition: number }[];
  paidOnly?: { term: string; adClicks: number; adCost: number; adConversions: number }[];
  termsChecked?: number; organicQueries?: number;
}
interface Trends { keywords: string[]; points: { date: string; values: number[] }[]; top: { query: string; value: number | string }[]; rising: { query: string; value: number | string }[] }

const C = { cyan: "#22d3ee", violet: "#8b5cf6", magenta: "#d946ef", amber: "#fbbf24", green: "#34d399", rose: "#fb7185" };
const TICK = { fill: "#7c8bb0", fontSize: 11 };
const GRID = "rgba(120,160,255,0.08)";
const TIP = { contentStyle: { background: "#0b0e14", border: "1px solid rgba(120,160,255,0.2)", borderRadius: 8, fontSize: 12 }, labelStyle: { color: "#e5e9f0" }, itemStyle: { color: "#e5e9f0" } };

const mLabel = (ym: string) => { const [y, m] = ym.split("-").map(Number); return new Date(y, m - 1, 1).toLocaleDateString("en-US", { month: "short", year: "2-digit" }); };
const dLabel = (d: string) => new Date(d + "T00:00:00").toLocaleDateString("en-US", { month: "short", day: "numeric" });
const money = (n: number, cur = "IDR") => (cur === "IDR" ? "Rp " + (n >= 1e6 ? (n / 1e6).toFixed(1) + "M" : n >= 1e3 ? Math.round(n / 1e3) + "k" : Math.round(n)) : `${cur} ${Math.round(n).toLocaleString("en-US")}`);
const shortPath = (u: string) => { try { const x = new URL(u); return (x.pathname === "/" ? x.hostname : x.pathname).replace(/\/$/, "").slice(0, 38) || u; } catch { return u.slice(0, 38); } };
const empty = (t: string) => <div className="grid h-full place-items-center px-4 text-center text-xs text-slate-500">{t}</div>;

function useMounted() { const [m, setM] = useState(false); useEffect(() => setM(true), []); return m; }

function Stat({ label, value, sub, color }: { label: string; value: string; sub?: string; color: string }) {
  return (
    <div className="rounded-xl border border-white/[0.06] bg-white/[0.02] px-3.5 py-3">
      <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">{label}</div>
      <div className="mt-1 text-lg font-black" style={{ color }}>{value}</div>
      {sub && <div className="text-[10px] text-slate-500">{sub}</div>}
    </div>
  );
}

function HBar({ rows, color, fmt = (n: number) => formatNumber(n) }: { rows: { name: string; value: number }[]; color: string; fmt?: (n: number) => string }) {
  const max = Math.max(1, ...rows.map((r) => r.value));
  if (!rows.length) return empty("No data yet.");
  return (
    <div className="flex h-full flex-col justify-center gap-2 overflow-hidden">
      {rows.map((r) => (
        <div key={r.name} className="text-[11px]">
          <div className="mb-0.5 flex justify-between gap-3 text-slate-300"><span className="truncate" title={r.name}>{r.name}</span><span className="shrink-0 font-semibold">{fmt(r.value)}</span></div>
          <div className="h-1.5 rounded-full bg-white/[0.05]"><div className="h-full rounded-full" style={{ width: `${(r.value / max) * 100}%`, background: color }} /></div>
        </div>
      ))}
    </div>
  );
}

export default function SeoInsights({ siteId, daily, monthly, isClient }: { siteId: string; daily: DailyRow[]; monthly: MonthlyRow[]; isClient: boolean }) {
  const mounted = useMounted();
  const [bd, setBd] = useState<Breakdown | null>(null);
  const [bdErr, setBdErr] = useState("");
  const [cmp, setCmp] = useState<Compare | null>(null);
  const [cmpErr, setCmpErr] = useState("");

  useEffect(() => {
    setBd(null); setBdErr(""); setCmp(null); setCmpErr("");
    fetch(`/api/seo/insights?op=breakdown&siteId=${siteId}`, { cache: "no-store" }).then((r) => r.json()).then((j) => (j.ok ? setBd(j) : setBdErr(j.error ?? "Failed"))).catch((e) => setBdErr(String(e)));
    if (!isClient) fetch(`/api/seo/insights?op=compare&siteId=${siteId}`, { cache: "no-store" }).then((r) => r.json()).then((j) => (j.ok ? setCmp(j) : setCmpErr(j.error ?? "Failed"))).catch((e) => setCmpErr(String(e)));
  }, [siteId, isClient]);

  // Daily clicks with a 7-day moving average.
  const dailyData = useMemo(() => daily.map((d, i) => {
    const w = daily.slice(Math.max(0, i - 6), i + 1);
    return { label: dLabel(d.date), clicks: d.clicks, avg7: Math.round((w.reduce((a, r) => a + r.clicks, 0) / w.length) * 10) / 10 };
  }), [daily]);
  const imprData = useMemo(() => monthly.map((m) => ({ label: mLabel(m.month), impressions: m.impressions, ctr: m.ctr })), [monthly]);

  // Organic vs ads by month (only months where both exist or either has data).
  const cur = cmp?.currency ?? "IDR";
  const merged = useMemo(() => {
    if (!cmp?.connected || !cmp.adsMonthly) return [];
    const o = new Map(monthly.map((m) => [m.month, m]));
    const a = new Map(cmp.adsMonthly.map((m) => [m.month, m]));
    const months = [...new Set([...o.keys(), ...a.keys()])].sort().filter((m) => a.has(m));
    return months.map((m) => ({ label: mLabel(m), organic: o.get(m)?.clicks ?? 0, ads: a.get(m)?.clicks ?? 0, cost: Math.round(a.get(m)?.cost ?? 0) }));
  }, [cmp, monthly]);
  const sum = useMemo(() => {
    if (!cmp?.connected || !cmp.adsMonthly || !merged.length) return null;
    const months = new Set(cmp.adsMonthly.map((m) => m.month));
    const ads = cmp.adsMonthly.reduce((a, m) => ({ clicks: a.clicks + m.clicks, cost: a.cost + m.cost, conv: a.conv + m.conversions }), { clicks: 0, cost: 0, conv: 0 });
    const org = monthly.filter((m) => months.has(m.month)).reduce((a, m) => a + m.clicks, 0);
    const cpc = ads.clicks > 0 ? ads.cost / ads.clicks : 0;
    return { ...ads, org, cpc, value: org * cpc, share: org + ads.clicks > 0 ? org / (org + ads.clicks) : 0 };
  }, [cmp, monthly, merged]);

  if (!mounted) return null;
  const devColors = [C.cyan, C.violet, C.magenta, C.amber];

  return (
    <>
      {/* Daily clicks + impressions/CTR */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <Panel title="Daily Clicks" subtitle="Each day plus the 7-day average (smooths out weekends)" bodyClassName="h-[260px]">
          {dailyData.length ? (
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={dailyData} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                <defs><linearGradient id="gClicks" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor={C.cyan} stopOpacity={0.35} /><stop offset="100%" stopColor={C.cyan} stopOpacity={0} /></linearGradient></defs>
                <CartesianGrid stroke={GRID} vertical={false} />
                <XAxis dataKey="label" tick={TICK} axisLine={false} tickLine={false} minTickGap={36} />
                <YAxis tick={TICK} axisLine={false} tickLine={false} width={32} allowDecimals={false} />
                <Tooltip {...TIP} />
                <Area type="monotone" dataKey="clicks" name="Clicks" stroke={C.cyan} strokeWidth={1.5} fill="url(#gClicks)" />
                <Line type="monotone" dataKey="avg7" name="7-day avg" stroke={C.amber} strokeWidth={2} dot={false} />
              </AreaChart>
            </ResponsiveContainer>
          ) : empty("No data in this range.")}
        </Panel>
        <Panel title="Impressions & CTR" subtitle="How often you appear, and how often people click" bodyClassName="h-[260px]">
          {imprData.length ? (
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart data={imprData} margin={{ top: 8, right: 4, left: 0, bottom: 0 }}>
                <CartesianGrid stroke={GRID} vertical={false} />
                <XAxis dataKey="label" tick={TICK} axisLine={false} tickLine={false} />
                <YAxis yAxisId="i" tick={TICK} axisLine={false} tickLine={false} width={40} tickFormatter={(v) => compactNumber(v as number)} />
                <YAxis yAxisId="c" orientation="right" tick={TICK} axisLine={false} tickLine={false} width={36} tickFormatter={(v) => `${v}%`} />
                <Tooltip {...TIP} formatter={(v, n) => (n === "CTR" ? [`${v}%`, n] : [formatNumber(Number(v)), n])} />
                <Legend verticalAlign="top" align="right" iconType="circle" wrapperStyle={{ fontSize: 12, color: "#9fb0d0" }} />
                <Bar yAxisId="i" dataKey="impressions" name="Impressions" fill={C.violet} radius={[4, 4, 0, 0]} barSize={26} />
                <Line yAxisId="c" type="monotone" dataKey="ctr" name="CTR" stroke={C.green} strokeWidth={2.5} dot={{ r: 3 }} />
              </ComposedChart>
            </ResponsiveContainer>
          ) : empty("No data in this range.")}
        </Panel>
      </div>

      {/* Breakdowns (last 90 days) */}
      {bdErr && <div className="glass-panel p-3 text-xs text-rose-300">Could not load breakdowns: {bdErr}</div>}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <Panel title="Where your keywords rank" subtitle={`Number of search terms per position, last 90 days${bd ? ` · ${formatNumber(bd.totalQueries)} terms` : ""}`} bodyClassName="h-[240px]">
          {bd ? (
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={bd.buckets} margin={{ top: 8, right: 4, left: 0, bottom: 0 }}>
                <CartesianGrid stroke={GRID} vertical={false} />
                <XAxis dataKey="bucket" tick={TICK} axisLine={false} tickLine={false} label={{ value: "Google position", position: "insideBottom", offset: -2, fill: "#5d6b8f", fontSize: 10 }} height={36} />
                <YAxis tick={TICK} axisLine={false} tickLine={false} width={32} allowDecimals={false} />
                <Tooltip {...TIP} formatter={(v, n) => [formatNumber(Number(v)), n === "queries" ? "Search terms" : String(n)]} />
                <Bar dataKey="queries" radius={[4, 4, 0, 0]} barSize={34}>{bd.buckets.map((b, i) => <Cell key={b.bucket} fill={[C.green, C.cyan, C.amber, C.rose][i]} />)}</Bar>
              </BarChart>
            </ResponsiveContainer>
          ) : empty("Loading…")}
        </Panel>
        <Panel title="Devices" subtitle="Share of clicks, last 90 days" bodyClassName="h-[240px]">
          {bd?.devices.length ? (
            <div className="flex h-full items-center gap-3">
              <div className="h-full w-1/2">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart><Pie data={bd.devices.map((d) => ({ name: d.key.toLowerCase(), value: d.clicks || 0.0001 }))} dataKey="value" innerRadius="58%" outerRadius="88%" paddingAngle={2} stroke="none">{bd.devices.map((d, i) => <Cell key={d.key} fill={devColors[i % 4]} />)}</Pie><Tooltip {...TIP} /></PieChart>
                </ResponsiveContainer>
              </div>
              <div className="flex-1 space-y-2 text-[11px]">{bd.devices.map((d, i) => <div key={d.key} className="flex items-center gap-2 text-slate-300"><span className="h-2.5 w-2.5 rounded-full" style={{ background: devColors[i % 4] }} /><span className="capitalize">{d.key.toLowerCase()}</span><span className="ml-auto font-semibold">{formatNumber(d.clicks)}</span></div>)}</div>
            </div>
          ) : empty(bd ? "No data." : "Loading…")}
        </Panel>
        <Panel title="Countries" subtitle="Clicks by country, last 90 days" bodyClassName="h-[240px]">
          {bd ? <HBar rows={bd.countries.map((c) => ({ name: c.key.toUpperCase(), value: c.clicks }))} color={C.cyan} /> : empty("Loading…")}
        </Panel>
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <Panel title="Top pages" subtitle="Clicks, last 90 days" bodyClassName="h-[270px]">
          {bd ? <HBar rows={bd.pages.map((p) => ({ name: shortPath(p.key), value: p.clicks }))} color={C.violet} /> : empty("Loading…")}
        </Panel>
        <Panel title="Top search terms" subtitle="What people typed to find you, last 90 days" bodyClassName="h-[270px]">
          {bd ? <HBar rows={bd.topQueries.map((q) => ({ name: q.key, value: q.clicks }))} color={C.magenta} /> : empty("Loading…")}
        </Panel>
      </div>

      <Panel title="Almost there: easy wins" subtitle="Terms you already show for on pages 1-2 (position 4-20). A small push here is the cheapest way to more clicks." bodyClassName="">
        {bd?.almost.length ? (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="text-[10px] uppercase tracking-wider text-slate-500"><tr><th className="py-1.5 pr-3">Search term</th><th className="px-3 text-right">Position</th><th className="px-3 text-right">Impressions</th><th className="px-3 text-right">Clicks</th><th className="pl-3 text-right">CTR</th></tr></thead>
              <tbody>{bd.almost.map((q) => (
                <tr key={q.key} className="border-t border-white/[0.05] text-slate-300"><td className="py-1.5 pr-3">{q.key}</td><td className="px-3 text-right font-semibold text-amber-300">{q.position.toFixed(1)}</td><td className="px-3 text-right">{formatNumber(q.impressions)}</td><td className="px-3 text-right">{formatNumber(q.clicks)}</td><td className="pl-3 text-right">{(q.ctr * 100).toFixed(1)}%</td></tr>
              ))}</tbody>
            </table>
          </div>
        ) : <div className="py-6 text-center text-xs text-slate-500">{bd ? "Nothing in positions 4-20 with enough impressions yet." : "Loading…"}</div>}
      </Panel>

      {/* Organic vs Google Ads */}
      {!isClient && (
        <Panel title="Organic vs Google Ads" subtitle={cmp?.connected ? `Same months side by side${cmp.brand ? ` · ${cmp.brand}` : ""}` : "What you pay for vs what Google gives you free"}>
          {cmpErr ? <div className="text-xs text-rose-300">Could not load: {cmpErr}</div>
            : !cmp ? <div className="py-8 text-center text-xs text-slate-500">Loading…</div>
            : !cmp.connected ? <div className="py-8 text-center text-xs text-slate-500">{cmp.reason}</div>
            : (
              <div className="flex flex-col gap-4">
                {sum && (
                  <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
                    <Stat label="Ads spend" value={money(sum.cost, cur)} sub={`${formatNumber(sum.clicks)} paid clicks`} color={C.rose} />
                    <Stat label="Avg. cost per click" value={money(sum.cpc, cur)} sub="what each ad click cost" color={C.amber} />
                    <Stat label="Organic clicks" value={formatNumber(sum.org)} sub="same months, free" color={C.cyan} />
                    <Stat label="Organic worth (est.)" value={money(sum.value, cur)} sub="organic clicks × ad CPC" color={C.green} />
                    <Stat label="Organic share" value={`${Math.round(sum.share * 100)}%`} sub="of all search clicks" color={C.violet} />
                  </div>
                )}
                <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
                  <div className="h-[250px]">
                    <div className="mb-1 text-[11px] font-semibold text-slate-400">Clicks per month: organic vs paid</div>
                    <ResponsiveContainer width="100%" height="92%">
                      <ComposedChart data={merged} margin={{ top: 6, right: 4, left: 0, bottom: 0 }}>
                        <CartesianGrid stroke={GRID} vertical={false} />
                        <XAxis dataKey="label" tick={TICK} axisLine={false} tickLine={false} />
                        <YAxis yAxisId="c" tick={TICK} axisLine={false} tickLine={false} width={36} tickFormatter={(v) => compactNumber(v as number)} />
                        <YAxis yAxisId="m" orientation="right" tick={TICK} axisLine={false} tickLine={false} width={44} tickFormatter={(v) => money(v as number, cur)} />
                        <Tooltip {...TIP} formatter={(v, n) => (n === "Ads cost" ? [money(Number(v), cur), n] : [formatNumber(Number(v)), n])} />
                        <Legend verticalAlign="top" align="right" iconType="circle" wrapperStyle={{ fontSize: 12, color: "#9fb0d0" }} />
                        <Bar yAxisId="c" dataKey="organic" name="Organic clicks" fill={C.cyan} radius={[4, 4, 0, 0]} barSize={14} />
                        <Bar yAxisId="c" dataKey="ads" name="Ad clicks" fill={C.rose} radius={[4, 4, 0, 0]} barSize={14} />
                        <Line yAxisId="m" type="monotone" dataKey="cost" name="Ads cost" stroke={C.amber} strokeWidth={2} dot={{ r: 3 }} />
                      </ComposedChart>
                    </ResponsiveContainer>
                  </div>
                  <div>
                    <div className="mb-1 text-[11px] font-semibold text-slate-400">Paying for terms you already rank for ({cmp.overlap?.length ?? 0})</div>
                    {cmp.overlap?.length ? (
                      <table className="w-full text-left text-[11px]">
                        <thead className="text-[10px] uppercase tracking-wider text-slate-500"><tr><th className="py-1 pr-2">Term</th><th className="px-2 text-right">Organic pos.</th><th className="px-2 text-right">Organic clicks</th><th className="pl-2 text-right">Ad cost</th></tr></thead>
                        <tbody>{cmp.overlap.slice(0, 8).map((o) => (
                          <tr key={o.term} className="border-t border-white/[0.05] text-slate-300"><td className="max-w-[160px] truncate py-1 pr-2" title={o.term}>{o.term}</td><td className={`px-2 text-right font-semibold ${o.orgPosition <= 3 ? "text-emerald-300" : "text-amber-300"}`}>{o.orgPosition.toFixed(1)}</td><td className="px-2 text-right">{formatNumber(o.orgClicks)}</td><td className="pl-2 text-right text-rose-300">{money(o.adCost, cur)}</td></tr>
                        ))}</tbody>
                      </table>
                    ) : <div className="py-6 text-center text-xs text-slate-500">No exact matches between your ad search terms and organic terms in the last 30 days.</div>}
                    <div className="mt-2 text-[10px] text-slate-500">Green = you are already top 3 organically, so the ad money may be saved. Exact term matches only; ad terms cover the last 30 days.</div>
                  </div>
                </div>
                {!!cmp.paidOnly?.length && (
                  <div>
                    <div className="mb-1 text-[11px] font-semibold text-slate-400">Paid-only terms: customers search these but you do not rank organically (content ideas)</div>
                    <div className="flex flex-wrap gap-1.5">{cmp.paidOnly.slice(0, 12).map((p) => <span key={p.term} className="rounded-md bg-white/[0.05] px-2 py-1 text-[11px] text-slate-300" title={`${p.adClicks} clicks, ${money(p.adCost, cur)}`}>{p.term}<span className="ml-1.5 text-slate-500">{p.adClicks}</span></span>)}</div>
                  </div>
                )}
              </div>
            )}
        </Panel>
      )}

      {!isClient && <TrendsPanel siteId={siteId} suggestions={bd?.topQueries.map((q) => q.key) ?? []} />}
    </>
  );
}

function TrendsPanel({ siteId, suggestions }: { siteId: string; suggestions: string[] }) {
  const [text, setText] = useState("");
  const [data, setData] = useState<Trends | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const colors = [C.cyan, C.magenta, C.amber, C.green, C.violet];

  async function run(kws: string) {
    setBusy(true); setErr("");
    const j = await fetch(`/api/seo/insights?op=trends&siteId=${siteId}&keywords=${encodeURIComponent(kws)}`, { cache: "no-store" }).then((r) => r.json()).catch((e) => ({ ok: false, error: String(e) }));
    if (j.ok) setData(j); else setErr(j.error ?? "Failed");
    setBusy(false);
  }
  const rows = (data?.points ?? []).map((p) => ({ label: dLabel(p.date), ...Object.fromEntries((data?.keywords ?? []).map((k, i) => [k, p.values[i] ?? 0])) }));

  return (
    <Panel title="Google Trends: what Indonesia is searching" subtitle="Interest over the last 12 months (100 = peak). Use it to time content and ads before demand rises.">
      <div className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <input value={text} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => e.key === "Enter" && run(text)} placeholder="Up to 5 terms, comma separated (blank = your top 4 search terms)" className="min-w-[260px] flex-1 rounded-lg border border-white/[0.08] bg-[#0b0e14] px-3 py-2 text-xs text-slate-200 outline-none focus:border-cyan-500/50" />
          <button onClick={() => run(text)} disabled={busy} className="rounded-lg bg-cyan-500/20 px-4 py-2 text-xs font-bold text-cyan-200 hover:bg-cyan-500/30 disabled:opacity-50">{busy ? "Loading…" : "Load trends"}</button>
        </div>
        {!data && suggestions.length > 0 && <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-slate-500">Try:{suggestions.slice(0, 5).map((s) => <button key={s} onClick={() => setText((t) => (t ? t + ", " : "") + s)} className="rounded-md bg-white/[0.05] px-2 py-1 text-slate-300 hover:bg-white/[0.1]">{s}</button>)}</div>}
        {err && <div className="text-xs text-rose-300">{err}</div>}
        {data && (
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
            <div className="h-[260px] lg:col-span-2">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={rows} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                  <CartesianGrid stroke={GRID} vertical={false} />
                  <XAxis dataKey="label" tick={TICK} axisLine={false} tickLine={false} minTickGap={40} />
                  <YAxis tick={TICK} axisLine={false} tickLine={false} width={30} domain={[0, 100]} />
                  <Tooltip {...TIP} />
                  <Legend verticalAlign="top" align="right" iconType="circle" wrapperStyle={{ fontSize: 12, color: "#9fb0d0" }} />
                  {data.keywords.map((k, i) => <Line key={k} type="monotone" dataKey={k} stroke={colors[i % 5]} strokeWidth={2} dot={false} />)}
                </LineChart>
              </ResponsiveContainer>
            </div>
            <div className="space-y-3 text-[11px]">
              <TrendList title="Rising searches (new demand)" color={C.green} rows={data.rising} />
              <TrendList title="Top related searches" color={C.cyan} rows={data.top} />
            </div>
          </div>
        )}
      </div>
    </Panel>
  );
}

function TrendList({ title, color, rows }: { title: string; color: string; rows: { query: string; value: number | string }[] }): ReactNode {
  return (
    <div>
      <div className="mb-1 font-semibold" style={{ color }}>{title}</div>
      {rows.length ? rows.slice(0, 8).map((r) => <div key={r.query} className="flex justify-between gap-2 border-t border-white/[0.05] py-1 text-slate-300"><span className="truncate" title={r.query}>{r.query}</span><span className="shrink-0 text-slate-500">{String(r.value)}</span></div>) : <div className="text-slate-500">Nothing listed.</div>}
    </div>
  );
}
