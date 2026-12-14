"use client";

import { useEffect, useMemo, useState } from "react";
import { CalendarRange, Eye, Loader2, MousePointer2, Percent, TrendingUp } from "lucide-react";
import { ResponsiveContainer, LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, Legend } from "recharts";
import KpiCard from "@/components/KpiCard";
import Panel from "@/components/Panel";
import CustomSelect from "@/components/CustomSelect";
import { useSeoSite, type SeoSite } from "@/components/seo/SeoSiteProvider";
import type { MonthlyRow } from "@/components/seo/MonthlyTrendChart";
import { compactNumber, formatNumber, formatPct } from "@/lib/format";

interface SiteData { monthly: MonthlyRow[]; published: number; connected: boolean; error?: string }

const COLORS = ["#22d3ee", "#d946ef", "#34d399", "#fbbf24", "#8b5cf6", "#fb7185"];
const monthLabel = (ym: string) => {
  const [y, m] = ym.split("-").map(Number);
  return new Date(y, m - 1, 1).toLocaleDateString("en-US", { month: "short", year: "2-digit" });
};
const get = (url: string) => fetch(url, { cache: "no-store" }).then((r) => r.json()).catch(() => ({ ok: false, error: "Network error" }));

// Every website of the workspace together: totals, one line per website, and a comparison table.
export default function AllSitesOverview({ sites }: { sites: SeoSite[] }) {
  const { setSelected, setViewAll } = useSeoSite();
  const [data, setData] = useState<Record<string, SiteData> | null>(null);
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [metric, setMetric] = useState<"clicks" | "impressions">("clicks");
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);

  // A sub-website's pages are already inside its main site's numbers, so only main sites are counted.
  const main = useMemo(() => sites.filter((s) => !s.parent_site_id), [sites]);
  const key = main.map((s) => s.id).join(",");

  useEffect(() => {
    let live = true;
    setData(null);
    setFrom("");
    setTo("");
    Promise.all(
      main.map(async (s) => {
        const connected = s.status === "connected";
        const [a, c] = await Promise.all([connected ? get(`/api/seo/gsc/analytics?siteId=${s.id}`) : null, get(`/api/seo/content?siteId=${s.id}`)]);
        const published = c.ok ? (c.items as { status: string }[]).filter((i) => i.status === "published").length : 0;
        return [s.id, { connected, published, monthly: a?.ok ? (a.monthly as MonthlyRow[]) : [], error: a && !a.ok ? (a.error as string) : undefined }] as const;
      })
    ).then((rows) => {
      if (!live) return;
      const next = Object.fromEntries(rows);
      setData(next);
      const months = [...new Set(rows.flatMap(([, d]) => d.monthly.map((m) => m.month)))].sort();
      setFrom(months[0] ?? "");
      setTo(months[months.length - 1] ?? "");
    });
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  if (!data) return <div className="glass-panel grid place-items-center p-10 text-xs text-slate-500"><Loader2 size={18} className="mb-2 animate-spin text-cyan-400" />Loading {main.length} websites…</div>;

  const months = [...new Set(Object.values(data).flatMap((d) => d.monthly.map((m) => m.month)))].sort();
  const inRange = (m: string) => m >= from && m <= to;
  const sum = (rows: MonthlyRow[]) => {
    const r = rows.filter((x) => inRange(x.month));
    const clicks = r.reduce((a, x) => a + x.clicks, 0);
    const impressions = r.reduce((a, x) => a + x.impressions, 0);
    const position = impressions ? r.reduce((a, x) => a + x.avgPosition * x.impressions, 0) / impressions : 0;
    return { clicks, impressions, ctr: impressions ? clicks / impressions : 0, position };
  };
  const total = sum(Object.values(data).flatMap((d) => d.monthly));
  const counted = main.filter((s) => data[s.id]?.monthly.length);
  const chart = months.filter(inRange).map((m) => ({
    label: monthLabel(m),
    ...Object.fromEntries(counted.map((s) => [s.domain, data[s.id].monthly.find((x) => x.month === m)?.[metric] ?? 0])),
  }));
  const options = months.map((m) => ({ value: m, label: monthLabel(m) }));

  return (
    <div className="flex flex-col gap-4">
      {months.length > 0 && (
        <div className="glass-panel flex flex-wrap items-center gap-3 p-3">
          <CalendarRange size={14} className="shrink-0 text-slate-500" />
          <span className="text-xs text-slate-500">From</span>
          <CustomSelect className="min-w-[130px]" value={from} onChange={setFrom} options={options} />
          <span className="text-xs text-slate-500">to</span>
          <CustomSelect className="min-w-[130px]" value={to} onChange={setTo} options={options} />
          <span className="ml-auto text-[11px] text-slate-500">Totals of {counted.length} of {main.length} websites</span>
        </div>
      )}

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <KpiCard label="Organic Clicks" value={formatNumber(total.clicks)} icon={MousePointer2} accent="blue" />
        <KpiCard label="Impressions" value={formatNumber(total.impressions)} icon={Eye} accent="violet" />
        <KpiCard label="Avg. CTR" value={formatPct(total.ctr)} icon={Percent} accent="cyan" />
        <KpiCard label="Avg. Position" value={total.position.toFixed(1)} icon={TrendingUp} accent="magenta" />
      </div>

      <Panel
        title="Month by month"
        subtitle="One line per website"
        bodyClassName="h-[320px]"
        right={
          <div className="flex gap-1">
            {(["clicks", "impressions"] as const).map((k) => (
              <button key={k} onClick={() => setMetric(k)} className={`rounded-lg px-3 py-1.5 text-[11px] font-semibold capitalize ${metric === k ? "bg-cyan-500/20 text-cyan-200" : "bg-white/[0.04] text-slate-400"}`}>{k}</button>
            ))}
          </div>
        }
      >
        {mounted && chart.length > 0 ? (
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={chart} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="rgba(120,160,255,0.08)" vertical={false} />
              <XAxis dataKey="label" tick={{ fill: "#7c8bb0", fontSize: 11 }} axisLine={{ stroke: "rgba(120,160,255,0.15)" }} tickLine={false} />
              <YAxis tick={{ fill: "#7c8bb0", fontSize: 11 }} axisLine={false} tickLine={false} width={44} allowDecimals={false} tickFormatter={(v) => compactNumber(v as number)} />
              <Tooltip contentStyle={{ background: "#0b0e14", border: "1px solid rgba(120,160,255,0.2)", borderRadius: 8, fontSize: 12 }} labelStyle={{ color: "#e5e9f0" }} />
              <Legend wrapperStyle={{ fontSize: 11 }} />
              {counted.map((s, i) => <Line key={s.id} type="monotone" dataKey={s.domain} stroke={COLORS[i % COLORS.length]} strokeWidth={2.5} dot={{ r: 3 }} />)}
            </LineChart>
          </ResponsiveContainer>
        ) : (
          <div className="grid h-full place-items-center text-xs text-slate-500">No Search Console data for these websites yet.</div>
        )}
      </Panel>

      <Panel title="Website by website" subtitle="Click one to open it">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[640px] text-xs">
            <thead>
              <tr className="text-left text-[10px] uppercase tracking-wider text-slate-500">
                <th className="py-2 pr-3">Website</th>
                <th className="px-3 py-2 text-right">Clicks</th>
                <th className="px-3 py-2 text-right">Impressions</th>
                <th className="px-3 py-2 text-right">CTR</th>
                <th className="px-3 py-2 text-right">Position</th>
                <th className="px-3 py-2 text-right" title="Published from this app, all time">Articles</th>
              </tr>
            </thead>
            <tbody>
              {main.map((s) => {
                const d = data[s.id];
                const t = d?.monthly.length ? sum(d.monthly) : null;
                return (
                  <tr key={s.id} onClick={() => { setSelected(s.id); setViewAll(false); }} className="cursor-pointer border-t border-white/[0.05] hover:bg-white/[0.03]">
                    <td className="py-3 pr-3">
                      <div className="font-semibold text-slate-100">{s.domain}</div>
                      {!d?.connected && <div className="text-[10px] text-amber-300">Search Console not connected</div>}
                      {d?.error && <div className="text-[10px] text-rose-300">{d.error}</div>}
                    </td>
                    <td className="px-3 py-3 text-right font-bold text-slate-100">{t ? formatNumber(t.clicks) : "—"}</td>
                    <td className="px-3 py-3 text-right text-slate-200">{t ? formatNumber(t.impressions) : "—"}</td>
                    <td className="px-3 py-3 text-right text-slate-300">{t ? formatPct(t.ctr) : "—"}</td>
                    <td className="px-3 py-3 text-right text-slate-300">{t ? t.position.toFixed(1) : "—"}</td>
                    <td className="px-3 py-3 text-right text-slate-300">{d?.published ?? 0}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Panel>
    </div>
  );
}
