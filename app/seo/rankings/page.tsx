"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { ResponsiveContainer, LineChart, Line, ComposedChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip } from "recharts";
import { Star, Trophy, Target, TrendingUp, EyeOff, ArrowUp, ArrowDown, Minus, CheckCircle2, AlertTriangle, RefreshCw } from "lucide-react";
import KpiCard from "@/components/KpiCard";
import Panel from "@/components/Panel";
import { formatNumber } from "@/lib/format";
import { useSeoSite } from "@/components/seo/SeoSiteProvider";

interface Point { date: string; position: number; impressions: number; clicks: number }
interface Ranked {
  id: string;
  keyword: string;
  volume: number | null;
  targetUrl: string | null;
  focusedAt: string | null;
  position: number | null;
  positionBasis: "7d" | "28d" | null;
  prevPosition: number | null;
  change: number | null;
  best: number | null;
  clicks28: number;
  impressions28: number;
  lastSeen: string | null;
  topPage: string | null;
  targetMatch: boolean | null;
  pages: { url: string; impressions: number; clicks: number; position: number }[];
  series: Point[];
}

const TICK = { fill: "#7c8bb0", fontSize: 11 };
const tone = (p: number | null) => (p == null ? "text-slate-500" : p <= 3 ? "text-emerald-300" : p <= 10 ? "text-cyan-300" : p <= 20 ? "text-amber-300" : "text-rose-300");
const lineColor = (p: number | null) => (p == null ? "#64748b" : p <= 3 ? "#34d399" : p <= 10 ? "#22d3ee" : p <= 20 ? "#fbbf24" : "#fb7185");
const shortUrl = (u: string) => { try { const x = new URL(u); return (x.pathname === "/" ? x.hostname : x.pathname).replace(/\/$/, "") || u; } catch { return u; } };
const dLabel = (d: string) => new Date(d + "T00:00:00Z").toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });
const pos = (p: number | null) => (p == null ? "—" : p.toLocaleString("id-ID", { maximumFractionDigits: 1 }));

function Change({ v }: { v: number | null }) {
  if (v == null) return <span className="text-slate-600">—</span>;
  if (Math.abs(v) < 0.5) return <span className="inline-flex items-center gap-0.5 text-slate-500"><Minus size={11} />0</span>;
  return v > 0
    ? <span className="inline-flex items-center gap-0.5 text-emerald-300"><ArrowUp size={11} />{pos(v)}</span>
    : <span className="inline-flex items-center gap-0.5 text-rose-300"><ArrowDown size={11} />{pos(-v)}</span>;
}

export default function RankTrackerPage() {
  const { selected, selectedSite, loading: loadingSites, isClient } = useSeoSite();
  const [rows, setRows] = useState<Ranked[] | null>(null);
  const [error, setError] = useState("");
  const [needsMigration, setNeedsMigration] = useState(false);
  const [range, setRange] = useState<{ start: string; end: string } | null>(null);
  const [active, setActive] = useState<string>("");
  const [loading, setLoading] = useState(false);
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);

  async function load() {
    if (!selected) return;
    setLoading(true); setError(""); setNeedsMigration(false);
    const j = await fetch(`/api/seo/rankings?siteId=${selected}`, { cache: "no-store" }).then((r) => r.json()).catch(() => ({ ok: false, error: "Network error" }));
    if (j.ok) {
      setRows(j.keywords);
      setRange(j.range);
      setActive((a) => (j.keywords.some((k: Ranked) => k.id === a) ? a : j.keywords[0]?.id ?? ""));
    } else {
      setRows([]);
      setError(j.error || "Could not load rankings.");
      setNeedsMigration(Boolean(j.needsMigration));
    }
    setLoading(false);
  }
  useEffect(() => { setRows(null); load(); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [selected]);

  const stats = useMemo(() => {
    const r = rows ?? [];
    const ranked = r.filter((k) => k.position != null);
    return {
      total: r.length,
      top3: ranked.filter((k) => k.position! <= 3).length,
      top10: ranked.filter((k) => k.position! <= 10).length,
      notRanking: r.length - ranked.length,
      avg: ranked.length ? Math.round((ranked.reduce((s, k) => s + k.position!, 0) / ranked.length) * 10) / 10 : null,
      clicks: r.reduce((s, k) => s + k.clicks28, 0),
    };
  }, [rows]);
  const cur = rows?.find((k) => k.id === active) ?? null;

  if (loadingSites) return <div className="glass-panel p-6 text-center text-xs text-slate-500">Loading rankings…</div>;
  if (!selected) {
    return (
      <div className="glass-panel p-10 text-center">
        <Star size={28} className="mx-auto mb-3 text-slate-600" />
        <div className="text-sm font-semibold text-slate-300">No website for this workspace yet</div>
        <div className="mt-1 text-xs text-slate-500">{isClient ? "Your team has not added a website yet." : <>Add the client&apos;s website under <Link href="/seo/connect" className="text-cyan-300 underline">Websites</Link> first.</>}</div>
      </div>
    );
  }
  if (rows === null && !error) return <div className="glass-panel p-6 text-center text-xs text-slate-500">Loading rankings…</div>;

  if (needsMigration) {
    return (
      <div className="glass-panel flex items-start gap-3 p-5 text-sm text-amber-200" style={{ boxShadow: "inset 0 0 0 1px rgba(251,191,36,0.3)" }}>
        <AlertTriangle size={18} className="mt-0.5 shrink-0" />
        <div>Run <b>migration 0041_focus_keywords.sql</b> in the Supabase SQL Editor first. It adds focus keywords; then mark keywords with the star on the Keywords tab.</div>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="glass-panel flex flex-wrap items-center gap-3 p-4" style={{ boxShadow: "inset 0 0 0 1px rgba(251,191,36,0.25)" }}>
        <Star size={18} className="fill-amber-300 text-amber-300" />
        <div>
          <div className="text-sm font-semibold text-slate-100">Rank Tracker — {selectedSite?.label}</div>
          <div className="text-[11px] text-slate-500">
            Google position for your focus keywords, from Search Console{range ? ` · ${dLabel(range.start)} – ${dLabel(range.end)}` : ""}. Search Console runs about 3 days behind.
          </div>
        </div>
        <div className="ml-auto flex items-center gap-2">
          {!isClient && <Link href="/seo/keywords" className="rounded-lg bg-white/[0.05] px-3 py-2 text-xs font-semibold text-slate-300 hover:bg-white/[0.1]">Choose focus keywords</Link>}
          <button onClick={load} disabled={loading} className="flex items-center gap-1.5 rounded-lg bg-cyan-500/15 px-3 py-2 text-xs font-semibold text-cyan-200 hover:bg-cyan-500/25 disabled:opacity-50">
            <RefreshCw size={13} className={loading ? "animate-spin" : ""} /> Refresh
          </button>
        </div>
      </div>

      {error && <div className="glass-panel p-3 text-xs text-rose-300">{error}</div>}

      {rows && rows.length === 0 && !error ? (
        <div className="glass-panel p-8 text-center">
          <Star size={28} className="mx-auto mb-3 text-slate-600" />
          <div className="text-sm font-semibold text-slate-300">No focus keywords yet</div>
          <div className="mt-1 text-xs text-slate-500">
            {isClient ? "Your team has not chosen focus keywords yet." : <>Go to the <Link href="/seo/keywords" className="text-cyan-300 underline">Keywords</Link> tab and click the star on the keywords you want to push.</>}
          </div>
        </div>
      ) : rows && rows.length > 0 && (
        <>
          <div className="grid grid-cols-2 gap-4 lg:grid-cols-5">
            <KpiCard label="Focus keywords" value={String(stats.total)} icon={Star} accent="cyan" />
            <KpiCard label="In top 3" value={String(stats.top3)} icon={Trophy} accent="cyan" />
            <KpiCard label="On page 1 (top 10)" value={String(stats.top10)} icon={Target} accent="blue" />
            <KpiCard label="Avg. position" value={stats.avg != null ? pos(stats.avg) : "—"} icon={TrendingUp} accent="violet" />
            <KpiCard label="Not ranking yet" value={String(stats.notRanking)} icon={EyeOff} accent="magenta" />
          </div>

          <Panel title="Focus keywords" subtitle="Position = average of the last 7 days (28 days when the last week had no impressions). Change compares with the week before. Click a row for its chart.">
            <div className="overflow-x-auto">
              <table className="w-full min-w-[900px] border-collapse text-xs">
                <thead>
                  <tr className="text-left text-[10px] uppercase tracking-wider text-slate-500">
                    <th className="px-3 py-2.5">Keyword</th>
                    <th className="px-3 py-2.5 text-right">Position</th>
                    <th className="px-3 py-2.5 text-right">Change</th>
                    <th className="px-3 py-2.5 text-right">Best 90d</th>
                    <th className="px-3 py-2.5 text-right">Clicks 28d</th>
                    <th className="px-3 py-2.5 text-right">Impr. 28d</th>
                    <th className="px-3 py-2.5">Page Google shows</th>
                    <th className="px-3 py-2.5">90-day trend</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((k) => (
                    <tr key={k.id} onClick={() => setActive(k.id)} className={`cursor-pointer border-t border-white/[0.05] hover:bg-white/[0.03] ${active === k.id ? "bg-cyan-500/[0.06]" : ""}`}>
                      <td className="px-3 py-2.5 font-medium text-slate-100">
                        <div className="flex items-center gap-1.5"><Star size={11} className="shrink-0 fill-amber-300 text-amber-300" />{k.keyword}</div>
                        {k.volume != null && <div className="mt-0.5 text-[10px] text-slate-500">{formatNumber(k.volume)} searches/mo</div>}
                      </td>
                      <td className={`px-3 py-2.5 text-right text-base font-bold ${tone(k.position)}`}>
                        {k.position == null ? <span className="text-[11px] font-semibold text-slate-500">Not ranking yet</span> : `#${pos(k.position)}`}
                        {k.positionBasis === "28d" && <div className="text-[9px] font-normal text-slate-500">28-day avg</div>}
                      </td>
                      <td className="px-3 py-2.5 text-right"><Change v={k.change} /></td>
                      <td className="px-3 py-2.5 text-right text-slate-300">{k.best != null ? `#${pos(k.best)}` : "—"}</td>
                      <td className="px-3 py-2.5 text-right text-slate-300">{formatNumber(k.clicks28)}</td>
                      <td className="px-3 py-2.5 text-right text-slate-300">{formatNumber(k.impressions28)}</td>
                      <td className="max-w-[240px] px-3 py-2.5">
                        {k.topPage ? (
                          <div className="flex items-center gap-1.5">
                            {k.targetMatch === true && <CheckCircle2 size={12} className="shrink-0 text-emerald-400" aria-label="Target page ranks" />}
                            {k.targetMatch === false && <AlertTriangle size={12} className="shrink-0 text-amber-400" aria-label="A different page ranks" />}
                            <a href={k.topPage} target="_blank" rel="noreferrer" onClick={(e) => e.stopPropagation()} className="truncate text-slate-300 hover:text-cyan-300" title={k.topPage}>{shortUrl(k.topPage)}</a>
                          </div>
                        ) : <span className="text-slate-600">—</span>}
                        {k.targetMatch === false && k.targetUrl && <div className="mt-0.5 truncate text-[10px] text-amber-300/80" title={k.targetUrl}>Target: {shortUrl(k.targetUrl)}</div>}
                      </td>
                      <td className="px-3 py-1.5">
                        {mounted && k.series.length > 1 ? (
                          <div className="h-8 w-32">
                            <ResponsiveContainer width="100%" height="100%">
                              <LineChart data={k.series}>
                                <YAxis hide reversed domain={["dataMin - 1", "dataMax + 1"]} />
                                <Line type="monotone" dataKey="position" stroke={lineColor(k.position)} strokeWidth={1.5} dot={false} isAnimationActive={false} />
                              </LineChart>
                            </ResponsiveContainer>
                          </div>
                        ) : <span className="text-[10px] text-slate-600">{k.series.length === 1 ? "1 day of data" : "no data"}</span>}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Panel>

          {cur && (
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
              <Panel title={`“${cur.keyword}” — daily position`} subtitle="Line = Google position (1 is the top). Bars = impressions that day." className="lg:col-span-2" bodyClassName="h-[300px]">
                {mounted && cur.series.length ? (
                  <ResponsiveContainer width="100%" height="100%">
                    <ComposedChart data={cur.series.map((p) => ({ ...p, label: dLabel(p.date) }))} margin={{ top: 8, right: 4, left: 0, bottom: 0 }}>
                      <CartesianGrid stroke="rgba(120,160,255,0.08)" vertical={false} />
                      <XAxis dataKey="label" tick={TICK} axisLine={false} tickLine={false} minTickGap={36} />
                      <YAxis yAxisId="p" reversed tick={TICK} axisLine={false} tickLine={false} width={34} allowDecimals={false} domain={[1, "dataMax + 2"]} />
                      <YAxis yAxisId="i" orientation="right" tick={TICK} axisLine={false} tickLine={false} width={34} allowDecimals={false} />
                      <Tooltip contentStyle={{ background: "#0b0e14", border: "1px solid rgba(120,160,255,0.2)", borderRadius: 8, fontSize: 12 }} labelStyle={{ color: "#e5e9f0" }} formatter={(v, n) => (n === "position" ? [`#${pos(Number(v))}`, "Position"] : [formatNumber(Number(v)), n === "impressions" ? "Impressions" : "Clicks"])} />
                      <Bar yAxisId="i" dataKey="impressions" fill="rgba(139,92,246,0.35)" radius={[3, 3, 0, 0]} barSize={6} />
                      <Line yAxisId="p" type="monotone" dataKey="position" stroke={lineColor(cur.position)} strokeWidth={2.5} dot={false} />
                    </ComposedChart>
                  </ResponsiveContainer>
                ) : (
                  <div className="grid h-full place-items-center px-6 text-center text-xs text-slate-500">
                    Google has not shown this site for &ldquo;{cur.keyword}&rdquo; in the last 90 days. A page that answers this exact search, plus a few links to it, is usually what gets it onto the chart.
                  </div>
                )}
              </Panel>
              <Panel title="Pages Google shows" subtitle="For this keyword, last 28 days">
                {cur.pages.length ? (
                  <ul className="space-y-2.5 text-xs">
                    {cur.pages.map((p) => (
                      <li key={p.url} className="rounded-lg border border-white/[0.06] bg-white/[0.02] p-2.5">
                        <a href={p.url} target="_blank" rel="noreferrer" className="block truncate font-semibold text-slate-200 hover:text-cyan-300" title={p.url}>{shortUrl(p.url)}</a>
                        <div className="mt-1 flex gap-3 text-[11px] text-slate-500">
                          <span className={tone(p.position)}>#{pos(p.position)}</span>
                          <span>{formatNumber(p.impressions)} impr.</span>
                          <span>{formatNumber(p.clicks)} clicks</span>
                        </div>
                      </li>
                    ))}
                  </ul>
                ) : <div className="text-xs text-slate-500">No page has appeared for this keyword yet.</div>}
                {cur.targetUrl && (
                  <div className={`mt-3 rounded-lg p-2.5 text-[11px] ${cur.targetMatch ? "bg-emerald-500/10 text-emerald-200" : "bg-amber-500/10 text-amber-200"}`}>
                    {cur.targetMatch ? "Your target page is the one ranking." : cur.topPage ? "Google ranks a different page than your target. Link to the target page from the ranking page, or merge them." : "Your target page is not ranking yet."}
                    <div className="mt-1 truncate text-slate-400" title={cur.targetUrl}>Target: {shortUrl(cur.targetUrl)}</div>
                  </div>
                )}
              </Panel>
            </div>
          )}
        </>
      )}
    </div>
  );
}
