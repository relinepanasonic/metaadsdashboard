"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { BarChart3, Check, Globe2, ListChecks, Swords, Trophy } from "lucide-react";
import { useSeoSite } from "@/components/seo/SeoSiteProvider";
import Competitors from "@/components/seo/kw/Competitors";
import Shortlist from "@/components/seo/kw/Shortlist";
import Analyse from "@/components/seo/kw/Analyse";
import Priorities from "@/components/seo/kw/Priorities";
import { Group, Metric, Rank, Saved, SuggestedGroup, api, norm } from "@/components/seo/kw/shared";

// One screen, four steps: 1 Competitors -> 2 Shortlist -> 3 Analyse -> 4 Priorities (the groups we push and track).
type Step = "competitors" | "shortlist" | "analyse" | "priorities";

export default function KeywordsPage() {
  const { sites, selected, selectedSite, loading: loadingSites, isClient } = useSeoSite();
  const [step, setStep] = useState<Step>("priorities");
  const [stepSet, setStepSet] = useState(false);
  const [keywords, setKeywords] = useState<Saved[]>([]);
  const [groups, setGroups] = useState<Group[]>([]);
  const [ranks, setRanks] = useState<Map<string, Rank>>(new Map());
  const [loading, setLoading] = useState(true);
  const [loadingRanks, setLoadingRanks] = useState(false);
  const [needsMigration, setNeedsMigration] = useState(false);
  const [needsGroups, setNeedsGroups] = useState(false);
  const [error, setError] = useState("");
  const [analyseList, setAnalyseList] = useState<string[]>([]);
  const [pages, setPages] = useState<string[]>([]);
  const [articles, setArticles] = useState<Saved[]>([]);

  const loadKeywords = useCallback(async () => {
    if (!selected) { setKeywords([]); setLoading(false); return; }
    const j = await fetch(`/api/seo/keywords/saved?siteId=${selected}`, { cache: "no-store" }).then((r) => r.json()).catch(() => null);
    if (j?.ok) { setKeywords((j.keywords as Saved[]).filter((k) => k.source !== "support")); setArticles((j.keywords as Saved[]).filter((k) => k.source === "support")); setNeedsMigration(Boolean(j.needsMigration)); setNeedsGroups(Boolean(j.needsGroups)); }
    setLoading(false);
  }, [selected]);

  const loadGroups = useCallback(async () => {
    if (!selected) return setGroups([]);
    const j = await fetch(`/api/seo/keyword-groups?siteId=${selected}`, { cache: "no-store" }).then((r) => r.json()).catch(() => null);
    if (j?.ok) setGroups(j.groups ?? []);
    if (j?.needsMigration) setNeedsGroups(true);
  }, [selected]);

  const loadRanks = useCallback(async () => {
    if (!selected) return;
    setLoadingRanks(true);
    const j = await fetch(`/api/seo/rankings?siteId=${selected}`, { cache: "no-store" }).then((r) => r.json()).catch(() => ({ ok: false }));
    setRanks(j.ok ? new Map((j.keywords as Rank[]).map((r) => [norm(r.keyword), r])) : new Map());
    setLoadingRanks(false);
  }, [selected]);

  useEffect(() => { setLoading(true); setStepSet(false); setAnalyseList([]); loadKeywords(); loadGroups(); loadRanks(); }, [loadKeywords, loadGroups, loadRanks]);
  useEffect(() => {
    setPages([]);
    if (!selected || isClient) return;
    fetch(`/api/seo/site-pages?siteId=${selected}`, { cache: "no-store" }).then((r) => r.json()).then((j) => j?.ok && setPages(j.pages ?? [])).catch(() => {});
  }, [selected, isClient]);

  // The first time a workspace opens, start where the work is: no keywords -> step 1, a shortlist but no groups -> step 2.
  useEffect(() => {
    if (loading || stepSet) return;
    setStepSet(true);
    if (isClient) return setStep("priorities");
    if (!keywords.length) setStep("competitors");
    else if (!groups.length && !keywords.some((k) => k.focus)) setStep("shortlist");
    else setStep("priorities");
  }, [loading, stepSet, keywords, groups, isClient]);

  const reload = async () => { await Promise.all([loadKeywords(), loadGroups()]); };
  const shortlist = useMemo(() => {
    const seen = new Set<string>();
    return keywords.filter((k) => !k.group_id && !k.focus).filter((k) => { const n = norm(k.keyword); if (seen.has(n)) return false; seen.add(n); return true; });
  }, [keywords]);
  const allKeywords = useMemo(() => {
    const seen = new Set<string>();
    return keywords.filter((k) => { const n = norm(k.keyword); if (seen.has(n)) return false; seen.add(n); return true; });
  }, [keywords]);
  const inShortlist = useMemo(() => new Set(keywords.map((k) => norm(k.keyword))), [keywords]);
  const prioCount = keywords.filter((k) => k.group_id || k.focus).length;

  const place = async (id: string, groupId: string | null, tier: 1 | 2 | 3 | null) => {
    const r = await api(`/api/seo/keywords/saved/${id}`, "PATCH", { groupId, tier });
    if (!r.ok) setError(r.error || "Could not save."); else setError("");
    return r.ok;
  };

  async function newGroup(name: string, targetUrl?: string) {
    const r = await api<{ group: Group }>("/api/seo/keyword-groups", "POST", { siteId: selected, name, targetUrl });
    if (!r.ok) { setError(r.error || "Could not create the group."); return null; }
    setError("");
    return r.group;
  }

  // Make sure the keyword exists in saved_keywords (typed-in ones may not), then return its row id.
  async function ensureSaved(m: Metric): Promise<string | null> {
    const ex = keywords.find((k) => norm(k.keyword) === norm(m.keyword));
    if (ex) return ex.id;
    const r = await api<{ id: string }>("/api/seo/keywords/saved", "POST", { siteId: selected, keyword: m.keyword, volume: m.volume, difficulty: m.difficulty, cpcUsd: m.cpcUsd, source: "manual", context: "analysed" });
    return r.ok ? r.id : null;
  }

  async function assign(m: Metric, groupId: string | "new", tier: 1 | 2 | 3) {
    let gid = groupId;
    if (groupId === "new") { const g = await newGroup(m.keyword); if (!g) return; gid = g.id; }
    const id = await ensureSaved(m);
    if (id && (await place(id, gid, tier))) { await reload(); loadRanks(); }
  }

  // The AI plan: one group per page, keywords placed with their priority.
  async function createGroups(gs: SuggestedGroup[]) {
    for (const g of gs) {
      const grp = await newGroup(g.name, g.page ?? undefined);
      if (!grp) continue;
      for (const k of g.keywords) { const id = await ensureSaved(k); if (id) await place(id, grp.id, k.tier); }
    }
    await reload(); loadRanks(); setStep("priorities");
  }

  const steps: { id: Step; label: string; hint: string; icon: typeof Swords; n: number | null; staff?: boolean }[] = [
    { id: "competitors", label: "Competitors", hint: "Who to learn from", icon: Swords, n: null, staff: true },
    { id: "shortlist", label: "Shortlist", hint: "Keywords you picked", icon: ListChecks, n: shortlist.length, staff: true },
    { id: "analyse", label: "Analyse", hint: "Volume, difficulty, Google top 10", icon: BarChart3, n: analyseList.length || null, staff: true },
    { id: "priorities", label: "Priorities", hint: "Groups we push and track", icon: Trophy, n: groups.length || null },
  ];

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

  const visibleSteps = steps.filter((s) => !(isClient && s.staff));

  return (
    <div className="flex flex-col gap-5">
      {!isClient && (
        <ol className="grid gap-2 sm:grid-cols-4">
          {visibleSteps.map((s, i) => {
            const active = step === s.id, Icon = s.icon;
            const passed = steps.findIndex((x) => x.id === step) > i;
            return (
              <li key={s.id}>
                <button onClick={() => setStep(s.id)} className={`flex w-full items-center gap-3 rounded-xl border px-4 py-3 text-left transition-colors ${active ? "border-cyan-400/50 bg-cyan-500/10" : "border-white/[0.07] bg-white/[0.02] hover:bg-white/[0.05]"}`}>
                  <span className={`grid h-8 w-8 shrink-0 place-items-center rounded-full text-xs font-bold ${active ? "bg-cyan-400 text-slate-900" : passed ? "bg-emerald-500/20 text-emerald-300" : "bg-white/10 text-slate-400"}`}>{passed ? <Check size={14} /> : <Icon size={14} />}</span>
                  <span className="min-w-0">
                    <span className={`flex items-center gap-2 text-sm font-semibold ${active ? "text-cyan-200" : "text-slate-200"}`}>{i + 1}. {s.label}{s.n ? <span className="rounded-md bg-white/10 px-1.5 text-[10px] text-slate-300">{s.n}</span> : null}</span>
                    <span className="block truncate text-[11px] text-slate-500">{s.hint}</span>
                  </span>
                </button>
              </li>
            );
          })}
        </ol>
      )}

      {needsMigration && !isClient && <div className="rounded-lg bg-amber-500/10 p-3 text-xs text-amber-200">Run <b>migration 0041_focus_keywords.sql</b> in the Supabase SQL Editor first, then 0044.</div>}
      {error && <div className="rounded-lg bg-rose-500/10 p-3 text-xs text-rose-300">{error}</div>}

      {step === "competitors" && !isClient && <Competitors siteId={selected} inShortlist={inShortlist} onAdded={loadKeywords} goNext={() => setStep("shortlist")} />}
      {step === "shortlist" && !isClient && <Shortlist siteId={selected} items={allKeywords} groups={groups} onChanged={loadKeywords} onAnalyse={(k) => { setAnalyseList((p) => [...p, ...k.filter((x) => !p.some((y) => norm(y) === norm(x)))]); setStep("analyse"); }} goCompetitors={() => setStep("competitors")} />}
      {step === "analyse" && !isClient && <Analyse siteId={selected} onCreateGroups={createGroups} list={analyseList} setList={setAnalyseList} groups={groups} shortlistKeywords={shortlist.map((k) => k.keyword)} keywords={keywords} onAssign={assign} onNewGroup={async (name) => { await newGroup(name); await loadGroups(); }} onDeleteGroup={async (id) => { await api(`/api/seo/keyword-groups/${id}`, "DELETE"); await reload(); loadRanks(); }} />}
      {(step === "priorities" || isClient) && (
        <Priorities
          groups={groups} pages={pages} siteId={selected} articles={articles} onArticle={loadKeywords} keywords={keywords} ranks={ranks} loadingRanks={loadingRanks} isClient={isClient} needsGroups={needsGroups}
          onRefresh={loadRanks}
          onNewGroup={async (name) => { await newGroup(name); await loadGroups(); }}
          onGroupField={async (id, f) => { const r = await api(`/api/seo/keyword-groups/${id}`, "PATCH", f); if (!r.ok) setError(r.error || "Could not save."); await reload(); loadRanks(); }}
          onDeleteGroup={async (id) => { await api(`/api/seo/keyword-groups/${id}`, "DELETE"); await reload(); loadRanks(); }}
          onMove={async (k, gid, tier) => { if (await place(k.id, gid, tier)) { await reload(); loadRanks(); } }}
          goAnalyse={() => setStep("analyse")}
        />
      )}
      <div className="text-[11px] text-slate-600">{selectedSite?.label} · {prioCount} tracked keyword{prioCount === 1 ? "" : "s"}</div>
    </div>
  );
}
