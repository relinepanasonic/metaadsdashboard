"use client";

import { useCallback, useEffect, useState } from "react";
import { ExternalLink, Flame, Loader2, PauseCircle, Rocket, Search, Sprout } from "lucide-react";
import { useSeoSite } from "@/components/seo/SeoSiteProvider";

interface Article {
  id: string;
  title: string;
  publishedAt: string | null;
  url: string | null;
  clicks: number | null;
  impressions: number | null;
  position: number | null;
}

const STAGES = [
  { n: 1, name: "Warming up", pace: "2 a week", perWeek: 2, icon: Sprout, color: "#fbbf24" },
  { n: 2, name: "Building", pace: "3 a week", perWeek: 3, icon: Flame, color: "#fb923c" },
  { n: 3, name: "Full speed", pace: "5 a week", perWeek: 5, icon: Rocket, color: "#34d399" },
];

const INDEX_LABEL: Record<string, { text: string; cls: string }> = {
  indexed: { text: "Indexed", cls: "bg-emerald-500/15 text-emerald-300" },
  crawled: { text: "Crawled, not indexed", cls: "bg-rose-500/15 text-rose-300" },
  discovered: { text: "Found, waiting", cls: "bg-amber-500/15 text-amber-300" },
  unknown: { text: "Not found yet", cls: "bg-white/[0.07] text-slate-400" },
  other: { text: "Check in Google", cls: "bg-white/[0.07] text-slate-400" },
};

const date = (iso: string) => new Date(iso).toLocaleDateString("en-GB", { timeZone: "Asia/Jakarta", day: "2-digit", month: "short", year: "numeric" });

export default function BlogProgress() {
  const { selected } = useSeoSite();
  const [articles, setArticles] = useState<Article[]>([]);
  const [cadence, setCadence] = useState(0);
  const [google, setGoogle] = useState(false);
  const [states, setStates] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [checking, setChecking] = useState(false);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    if (!selected) return;
    const j = await fetch(`/api/seo/blog/articles?siteId=${selected}`, { cache: "no-store" }).then((r) => r.json()).catch(() => ({ ok: false, error: "Network error" }));
    setLoading(false);
    if (!j.ok) return setError(j.error || "Could not load the articles.");
    setError(j.googleError || "");
    setArticles(j.articles);
    setCadence(j.cadence);
    setGoogle(j.google);
  }, [selected]);

  useEffect(() => {
    setLoading(true);
    setArticles([]);
    try { setStates(JSON.parse(localStorage.getItem(`blog-index:${selected}`) || "{}")); } catch { setStates({}); }
    load();
    window.addEventListener("blog:changed", load);
    return () => window.removeEventListener("blog:changed", load);
  }, [load, selected]);

  // Clicking a stage sets the publishing pace.
  async function setPace(n: number) {
    setCadence(n);
    const j = await fetch(`/api/seo/gsc/sites/${selected}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ publish_cadence_per_week: n }) }).then((r) => r.json()).catch(() => ({ ok: false, error: "Network error" }));
    if (!j.ok) setError(j.error || "Could not save the pace.");
    window.dispatchEvent(new Event("blog:changed"));
  }

  async function checkIndex() {
    setChecking(true);
    setError("");
    const j = await fetch("/api/seo/blog/articles", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ siteId: selected }) }).then((r) => r.json()).catch(() => ({ ok: false, error: "Network error" }));
    setChecking(false);
    if (!j.ok) return setError(j.error || "Could not check.");
    setStates(j.states);
    try { localStorage.setItem(`blog-index:${selected}`, JSON.stringify(j.states)); } catch { /* private window */ }
  }

  if (!selected || loading) return <div className="glass-panel grid place-items-center p-8"><Loader2 size={18} className="animate-spin text-cyan-400" /></div>;

  const stage = cadence >= 5 ? 3 : cadence >= 3 ? 2 : cadence >= 1 ? 1 : 0;
  const current = STAGES.find((s) => s.n === stage);
  const Emblem = current?.icon ?? PauseCircle;
  const color = current?.color ?? "#64748b";
  const first = articles.length ? articles[articles.length - 1].publishedAt : null;
  const days = first ? Math.floor((Date.now() - Date.parse(first)) / 86_400_000) : 0;
  const checked = articles.filter((a) => states[a.id]);
  const indexed = checked.filter((a) => states[a.id] === "indexed").length;
  const healthy = checked.length >= 5 && indexed / checked.length >= 0.7;

  let advice = "Click “Warming up” to start. Then switch Blog autopilot on below.";
  if (stage === 3) advice = "Top pace. Check the index once a month and slow down if many are not indexed.";
  else if (stage > 0) {
    const need = stage * 30;
    if (days < need) advice = `Stay at this pace. Next review in ${need - days} day(s).`;
    else if (!checked.length) advice = "Time to review: click “Check Google index”.";
    else if (healthy) advice = `${indexed} of ${checked.length} indexed. Ready for ${STAGES[stage].name}: choose ${STAGES[stage].pace} below.`;
    else advice = `${indexed} of ${checked.length} indexed. Stay here and improve the weaker articles.`;
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="glass-panel p-5" style={{ boxShadow: `inset 0 0 0 1px ${color}55` }}>
        <div className="flex flex-wrap items-center gap-4">
          <span className="grid h-16 w-16 shrink-0 place-items-center rounded-full" style={{ background: `${color}1f`, boxShadow: `0 0 0 2px ${color}, 0 0 24px ${color}55` }}>
            <Emblem size={28} style={{ color }} />
          </span>
          <div className="min-w-0 flex-1">
            <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">{stage ? `Stage ${stage} of 3` : "Schedule off"}</div>
            <div className="text-2xl font-black" style={{ color }}>{current?.name ?? "Paused"}</div>
            <div className="text-xs text-slate-400">{cadence > 0 ? `${cadence} article(s) a week` : "No scheduled pace"}{first ? ` · first article ${date(first)}` : " · nothing published yet"}</div>
          </div>
          <div className="flex gap-2">
            {STAGES.map((s) => (
              <button key={s.n} type="button" onClick={() => setPace(s.perWeek)} title={`Publish ${s.pace}`} className="w-24 rounded-xl p-2 text-center transition hover:bg-white/[0.08]" style={{ background: s.n === stage ? `${s.color}22` : "rgba(255,255,255,0.04)", boxShadow: `inset 0 0 0 1px ${s.n === stage ? s.color : "rgba(255,255,255,0.1)"}` }}>
                <s.icon size={14} className="mx-auto" style={{ color: s.color }} />
                <div className="mt-1 text-[11px] font-bold text-slate-200">{s.name}</div>
                <div className="text-[10px] text-slate-500">{s.pace}</div>
              </button>
            ))}
          </div>
        </div>
        <p className="mt-3 text-xs text-slate-300">
          {advice}
          {stage > 0 && <button type="button" onClick={() => setPace(0)} className="ml-2 text-[11px] font-semibold text-slate-500 hover:text-slate-300">Pause schedule</button>}
        </p>
      </div>

      <div className="glass-panel p-5">
        <div className="mb-3 flex flex-wrap items-center gap-2">
          <div className="text-sm font-semibold text-slate-100">Published articles</div>
          <span className="rounded-md bg-white/[0.07] px-1.5 py-0.5 text-[11px] font-bold text-slate-400">{articles.length}</span>
          {google && <span className="text-[11px] text-slate-500">Google Search, last 90 days (2–3 days behind)</span>}
          {google && articles.length > 0 && (
            <button onClick={checkIndex} disabled={checking} className="ml-auto inline-flex items-center gap-1.5 rounded-lg bg-cyan-500/15 px-3 py-1.5 text-[11px] font-semibold text-cyan-300 hover:bg-cyan-500/25 disabled:opacity-50">
              {checking ? <Loader2 size={12} className="animate-spin" /> : <Search size={12} />} Check Google index
            </button>
          )}
        </div>
        {error && <div className="mb-2 rounded-lg bg-rose-500/10 px-3 py-2 text-[11px] text-rose-300">{error}</div>}
        {!google && !error && <div className="mb-2 rounded-lg bg-amber-500/10 px-3 py-2 text-[11px] text-amber-200">Connect Search Console (Setup → Search Console) to see views and clicks here.</div>}
        {articles.length === 0 ? (
          <div className="py-6 text-center text-xs text-slate-500">Nothing published yet.</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[720px] border-collapse text-xs">
              <thead>
                <tr className="text-left text-[10px] uppercase tracking-wider text-slate-500">
                  <th className="px-3 py-2">Title</th>
                  <th className="px-3 py-2">Published</th>
                  <th className="px-3 py-2 text-right" title="Times shown in Google results">Seen in Google</th>
                  <th className="px-3 py-2 text-right">Clicks</th>
                  <th className="px-3 py-2 text-right" title="Average position in results">Position</th>
                  <th className="px-3 py-2">Index</th>
                </tr>
              </thead>
              <tbody>
                {articles.map((a) => (
                  <tr key={a.id} className="border-t border-white/[0.05] hover:bg-white/[0.02]">
                    <td className="max-w-[360px] px-3 py-2.5">
                      {a.url ? (
                        <a href={a.url} target="_blank" rel="noopener noreferrer" className="inline-flex max-w-full items-center gap-1.5 font-medium text-slate-100 hover:text-cyan-300"><span className="truncate">{a.title}</span><ExternalLink size={11} className="shrink-0" /></a>
                      ) : <span className="font-medium text-slate-100">{a.title}</span>}
                    </td>
                    <td className="whitespace-nowrap px-3 py-2.5 text-slate-400">{a.publishedAt ? date(a.publishedAt) : "—"}</td>
                    <td className="px-3 py-2.5 text-right text-slate-200">{a.impressions?.toLocaleString("en-US") ?? "—"}</td>
                    <td className="px-3 py-2.5 text-right font-bold text-slate-100">{a.clicks?.toLocaleString("en-US") ?? "—"}</td>
                    <td className="px-3 py-2.5 text-right text-slate-300">{a.position ? a.position.toFixed(1) : "—"}</td>
                    <td className="px-3 py-2.5">{states[a.id] ? <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${INDEX_LABEL[states[a.id]]?.cls ?? ""}`}>{INDEX_LABEL[states[a.id]]?.text ?? states[a.id]}</span> : <span className="text-slate-600">not checked</span>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
