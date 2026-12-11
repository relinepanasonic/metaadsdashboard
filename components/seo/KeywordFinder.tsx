"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Plug } from "lucide-react";
import RealQueryTable from "@/components/seo/RealQueryTable";
import RealKeywordResearch from "@/components/seo/RealKeywordResearch";
import CompetitorAnalysis from "@/components/seo/CompetitorAnalysis";
import { useSeoSite } from "@/components/seo/SeoSiteProvider";
import type { QueryRow } from "@/lib/services/searchConsole";

interface SavedKw { id: string; keyword: string; source: string; context: string | null }
type Mode = "ideas" | "competitors" | "ranking";

// The "find new keywords" drawer of the Keywords screen. Saving or un-saving calls onChanged so the table behind it updates.
export default function KeywordFinder({ onChanged }: { onChanged: () => void }) {
  const { selected, selectedSite } = useSeoSite();
  const [mode, setMode] = useState<Mode>("ideas");
  const [queries, setQueries] = useState<QueryRow[]>([]);
  const [loadingQ, setLoadingQ] = useState(false);
  const [filter, setFilter] = useState("");
  const [dfOk, setDfOk] = useState<boolean | null>(null);
  const [saved, setSaved] = useState<SavedKw[]>([]);
  const gscLive = selectedSite?.status === "connected";

  useEffect(() => {
    if (!selected) return setSaved([]);
    fetch(`/api/seo/keywords/saved?siteId=${selected}`, { cache: "no-store" }).then((r) => r.json()).then((j) => j.ok && setSaved(j.keywords)).catch(() => {});
  }, [selected]);

  useEffect(() => {
    if (!selected || !gscLive) return setQueries([]);
    setLoadingQ(true);
    fetch(`/api/seo/gsc/queries?siteId=${selected}`, { cache: "no-store" }).then((r) => r.json()).then((j) => j.ok && setQueries(j.queries)).finally(() => setLoadingQ(false));
  }, [selected, gscLive]);

  useEffect(() => {
    fetch("/api/seo/dataforseo/status", { cache: "no-store" }).then((r) => r.json()).then((j) => setDfOk(j.ok ? j.configured : false)).catch(() => setDfOk(false));
  }, []);

  const isSaved = (keyword: string, source: string, context: string) => saved.some((k) => k.keyword === keyword && k.source === source && k.context === context);

  async function save(p: { keyword: string; volume: number; difficulty?: number; cpcUsd?: number; position?: number; source: string; context: string }) {
    if (!selected) return;
    const ex = saved.find((k) => k.keyword === p.keyword && k.source === p.source && k.context === p.context);
    if (ex) {
      setSaved((s) => s.filter((k) => k.id !== ex.id));
      await fetch(`/api/seo/keywords/saved/${ex.id}`, { method: "DELETE" });
    } else {
      const res = await fetch("/api/seo/keywords/saved", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...p, siteId: selected }) }).then((r) => r.json());
      if (res.ok) setSaved((s) => [{ id: res.id, keyword: p.keyword, source: p.source, context: p.context }, ...s]);
    }
    onChanged();
  }

  const tabs: { id: Mode; label: string; hint: string }[] = [
    { id: "ideas", label: "Ideas from a topic", hint: "Type a topic, get related searches" },
    { id: "competitors", label: "From a competitor", hint: "What a competitor ranks for that you don't" },
    { id: "ranking", label: "Already ranking", hint: "Real searches from Search Console" },
  ];

  return (
    <div className="glass-panel p-4 sm:p-5" style={{ boxShadow: "inset 0 0 0 1px rgba(34,211,238,0.25)" }}>
      <div className="mb-4 flex flex-wrap gap-2">
        {tabs.map((t) => (
          <button key={t.id} onClick={() => setMode(t.id)} className={`rounded-lg px-4 py-2 text-left text-xs transition-colors ${mode === t.id ? "bg-cyan-500/15 text-cyan-200" : "bg-white/[0.04] text-slate-400 hover:bg-white/[0.08]"}`}>
            <div className="font-semibold">{t.label}</div>
            <div className="text-[10px] opacity-70">{t.hint}</div>
          </button>
        ))}
      </div>

      {mode === "ranking" &&
        (gscLive ? (
          loadingQ ? <div className="p-6 text-center text-xs text-slate-500">Loading Search Console queries…</div> : <RealQueryTable rows={queries} filter={filter} onFilterChange={setFilter} />
        ) : (
          <div className="flex items-center gap-3 rounded-lg bg-white/[0.03] p-4 text-xs text-slate-400">
            <Plug size={15} className="shrink-0 text-slate-500" /> Search Console is not connected for this website yet.
            <Link href="/seo/connect" className="ml-auto font-semibold text-cyan-300 hover:underline">Connect</Link>
          </div>
        ))}

      {mode !== "ranking" &&
        (dfOk ? (
          mode === "ideas" ? (
            <RealKeywordResearch suggestions={queries.slice(0, 6).map((q) => q.query)} onSave={save} isSaved={isSaved} />
          ) : (
            <CompetitorAnalysis onSave={save} isSaved={isSaved} />
          )
        ) : (
          <div className="flex items-center gap-3 rounded-lg bg-amber-500/10 p-4 text-xs text-amber-200">
            <Plug size={16} className="shrink-0" /> {dfOk === null ? "Checking the keyword data service…" : "Keyword ideas and competitor keywords need the DataForSEO login to be set in Vercel."}
          </div>
        ))}
    </div>
  );
}
