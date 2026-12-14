"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { MousePointer2, TrendingUp, Plug, Eye, Percent, CalendarRange, Globe2 } from "lucide-react";
import KpiCard from "@/components/KpiCard";
import Panel from "@/components/Panel";
import CustomSelect from "@/components/CustomSelect";
import IndexingHealth from "@/components/seo/IndexingHealth";
import MonthlyTrendChart, { type MonthlyRow } from "@/components/seo/MonthlyTrendChart";
import SeoInsights from "@/components/seo/SeoInsights";
import { useSeoSite } from "@/components/seo/SeoSiteProvider";
import AllSitesOverview from "@/components/seo/AllSitesOverview";
import { formatNumber, formatPct } from "@/lib/format";

interface DailyRow {
  date: string;
  clicks: number;
  impressions: number;
  ctr: number;
  position: number;
}

interface AnalyticsResponse {
  site: { url: string; label: string };
  daily: DailyRow[];
  monthly: MonthlyRow[];
  coverage: { indexed: number; notIndexed: number };
}

function monthLabel(ym: string): string {
  const [y, m] = ym.split("-").map(Number);
  return new Date(y, m - 1, 1).toLocaleDateString("en-US", { month: "short", year: "numeric" });
}

export default function SeoDashboardPage() {
  const { sitesForSelectedBrand, selectedSite, loading: loadingSites, isClient, viewAll } = useSeoSite();
  const gscSites = useMemo(() => sitesForSelectedBrand.filter((s) => s.status === "connected"), [sitesForSelectedBrand]);
  const activeSite = useMemo(() => {
    // Never show another website's numbers under the one you picked.
    if (selectedSite && sitesForSelectedBrand.some((s) => s.id === selectedSite.id)) return gscSites.find((s) => s.id === selectedSite.id) ?? null;
    return gscSites[0] ?? null;
  }, [gscSites, selectedSite, sitesForSelectedBrand]);
  const selected = activeSite?.id ?? "";
  const [data, setData] = useState<AnalyticsResponse | null>(null);
  const [loadingData, setLoadingData] = useState(false);

  const [fromMonth, setFromMonth] = useState<string>("");
  const [toMonth, setToMonth] = useState<string>("");

  useEffect(() => {
    if (!selected) {
      setData(null);
      setFromMonth("");
      setToMonth("");
      return;
    }
    setLoadingData(true);
    fetch(`/api/seo/gsc/analytics?siteId=${selected}`, { cache: "no-store" })
      .then((r) => r.json())
      .then((j) => {
        if (j.ok) {
          setData(j);
          const months = (j.monthly as MonthlyRow[]).map((m) => m.month);
          setFromMonth(months[0] ?? "");
          setToMonth(months[months.length - 1] ?? "");
        }
      })
      .finally(() => setLoadingData(false));
  }, [selected]);

  const isLive = Boolean(activeSite);

  const monthOptions = useMemo(
    () => (data?.monthly ?? []).map((m) => ({ value: m.month, label: monthLabel(m.month) })),
    [data]
  );

  const filteredMonthly = useMemo(() => {
    if (!data || !fromMonth || !toMonth) return data?.monthly ?? [];
    return data.monthly.filter((m) => m.month >= fromMonth && m.month <= toMonth);
  }, [data, fromMonth, toMonth]);

  const filteredDaily = useMemo(() => {
    if (!data || !fromMonth || !toMonth) return data?.daily ?? [];
    return data.daily.filter((d) => d.date.slice(0, 7) >= fromMonth && d.date.slice(0, 7) <= toMonth);
  }, [data, fromMonth, toMonth]);

  const liveKpis = useMemo(() => {
    const totals = filteredDaily.reduce(
      (a, r) => ({ clicks: a.clicks + r.clicks, impressions: a.impressions + r.impressions }),
      { clicks: 0, impressions: 0 }
    );
    const avgPos = filteredDaily.length > 0
      ? filteredDaily.reduce((a, r) => a + r.position * r.impressions, 0) / Math.max(1, totals.impressions)
      : 0;
    return {
      clicks: totals.clicks,
      impressions: totals.impressions,
      ctr: totals.impressions > 0 ? totals.clicks / totals.impressions : 0,
      avgPosition: avgPos,
    };
  }, [filteredDaily]);

  // No made-up numbers: a workspace with no connected website shows what to do next, never another
  // workspace's data and never demo figures.
  if (viewAll && !loadingSites) return <AllSitesOverview sites={sitesForSelectedBrand} />;

  if (!isLive) {
    if (loadingSites) return <div className="glass-panel p-8 text-center text-xs text-slate-500">Loading…</div>;
    if (isClient) {
      return <div className="glass-panel p-8 text-center text-xs text-slate-500">No Search Console data is connected to your website yet. Your account manager can set it up.</div>;
    }
    const hasSite = sitesForSelectedBrand.length > 0;
    return (
      <div className="glass-panel flex flex-col items-center gap-3 p-10 text-center" style={{ boxShadow: "inset 0 0 0 1px rgba(251,191,36,0.25)" }}>
        {hasSite ? <Plug size={30} className="text-amber-400" /> : <Globe2 size={30} className="text-slate-500" />}
        <div className="text-base font-semibold text-slate-100">{hasSite ? "Search Console is not connected yet" : "No website for this workspace yet"}</div>
        <p className="max-w-md text-xs leading-relaxed text-slate-500">
          {hasSite
            ? "This workspace has a website, but Google Search Console is not connected, so there are no real numbers to show. Connect it and the traffic, impressions and rankings fill in by themselves."
            : "Add this client's website to start. Then connect Google Search Console to see real traffic, impressions and rankings for this workspace only."}
        </p>
        <Link href="/seo/connect" className="mt-1 flex items-center gap-2 rounded-lg bg-amber-500/15 px-5 py-2.5 text-xs font-semibold text-amber-300 hover:bg-amber-500/25" style={{ boxShadow: "inset 0 0 0 1px rgba(251,191,36,0.4)" }}>
          {hasSite ? "Connect Search Console" : "Add a website"}
        </Link>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      {/* Month range filter (site follows the sidebar workspace) */}
      {isLive && monthOptions.length > 0 && (
        <div className="glass-panel flex flex-wrap items-center gap-3 p-3">
          <div className="flex items-center gap-1.5">
            <CalendarRange size={14} className="shrink-0 text-slate-500" />
            <span className="text-xs text-slate-500">From</span>
            <CustomSelect className="min-w-[130px]" value={fromMonth} onChange={setFromMonth} options={monthOptions} />
            <span className="text-xs text-slate-500">to</span>
            <CustomSelect className="min-w-[130px]" value={toMonth} onChange={setToMonth} options={monthOptions} />
          </div>
        </div>
      )}

      {/* KPI row */}
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <KpiCard label="Organic Clicks" value={formatNumber(liveKpis.clicks)} icon={MousePointer2} accent="blue" />
        <KpiCard label="Impressions" value={formatNumber(liveKpis.impressions)} icon={Eye} accent="violet" />
        <KpiCard label="Avg. CTR" value={formatPct(liveKpis.ctr)} icon={Percent} accent="cyan" />
        <KpiCard label="Avg. Position" value={liveKpis.avgPosition.toFixed(1)} icon={TrendingUp} accent="magenta" />
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <Panel
          title="Month-over-Month Performance"
          subtitle={`Clicks, impressions & average position by month — ${data?.site.label ?? ""}`}
          className="lg:col-span-2"
          bodyClassName="h-[350px]"
          right={
            <div className="text-right">
              <div className="neon-text-cyan text-lg font-black">{formatNumber(liveKpis.clicks)}</div>
              <div className="text-[10px] text-slate-500">total clicks (selected range)</div>
            </div>
          }
        >
          {loadingData ? (
            <div className="grid h-full place-items-center text-xs text-slate-500">Loading Search Console data…</div>
          ) : filteredMonthly.length > 0 ? (
            <MonthlyTrendChart data={filteredMonthly} />
          ) : (
            <div className="grid h-full place-items-center text-xs text-slate-500">No data yet for this range.</div>
          )}
        </Panel>

        <Panel title="Indexing Health" subtitle="From your sitemaps" bodyClassName="h-[350px]">
          <IndexingHealth indexed={data?.coverage.indexed ?? 0} discoveredNotIndexed={data?.coverage.notIndexed ?? 0} errors404={0} crawlErrors={0} />
        </Panel>
      </div>

      {isLive && selected && data && (
        <SeoInsights siteId={selected} daily={filteredDaily} monthly={filteredMonthly} isClient={isClient} />
      )}
    </div>
  );
}
