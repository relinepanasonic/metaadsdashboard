"use client";

import { Fragment, useMemo, useState } from "react";
import { BarChart3, ChevronDown, ChevronRight, FileText, FolderPlus, Loader2, PenLine, Plus, Sparkles, Trash2, X } from "lucide-react";
import PageBrief from "./PageBrief";
import { formatNumber } from "@/lib/format";
import { Difficulty, Empty, Group, Metric, Saved, SuggestedGroup, TIER_CLS, api, btnGhost, btnPrimary, inputCls, norm, shortUrl } from "./shared";

interface Serp { rank: number; url: string }

const verdict = (m: Metric) => (m.volume >= 100 && m.difficulty <= 30 ? { t: "Quick win", c: "bg-emerald-500/15 text-emerald-300" } : m.difficulty >= 60 ? { t: "Hard", c: "bg-rose-500/15 text-rose-300" } : m.volume < 50 ? { t: "Low volume", c: "bg-white/[0.07] text-slate-400" } : { t: "Realistic", c: "bg-cyan-500/15 text-cyan-300" });
const savedToMetric = (k: Saved): Metric => ({ keyword: k.keyword, volume: k.volume ?? 0, difficulty: k.difficulty ?? 0, cpcUsd: k.cpc_usd ?? 0, intent: null });

// STEP 3: exact numbers + Google top 10 for the keywords you chose, then put each keyword in ONE group (one group = one page).
export default function Analyse({ siteId, list, setList, groups, keywords, onAssign, onNewGroup, onDeleteGroup, onCreateGroups, shortlistKeywords }: {
  siteId: string; list: string[]; setList: (k: string[]) => void; groups: Group[]; keywords: Saved[]; shortlistKeywords: string[];
  onAssign: (m: Metric, groupId: string | "new", tier: 1 | 2 | 3) => Promise<void>;
  onNewGroup: (name: string) => Promise<void>;
  onDeleteGroup: (id: string) => Promise<void>;
  onCreateGroups: (gs: SuggestedGroup[]) => Promise<void>;
}) {
  const [typed, setTyped] = useState("");
  const [metrics, setMetrics] = useState<Record<string, Metric>>({});
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [open, setOpen] = useState("");
  const [serps, setSerps] = useState<Record<string, Serp[] | "loading" | "error">>({});
  const [menu, setMenu] = useState("");
  const [busy, setBusy] = useState("");
  const [plan, setPlan] = useState<SuggestedGroup[] | null>(null);
  const [planBusy, setPlanBusy] = useState(false);
  const [planMsg, setPlanMsg] = useState("");
  const [adding, setAdding] = useState("");          // group id whose "add keywords" picker is open
  const [chosen, setChosen] = useState<Set<string>>(new Set());
  const [newName, setNewName] = useState<string | null>(null);
  const [brief, setBrief] = useState<Group | null>(null);

  const add = (terms: string[]) => setList([...list, ...terms.filter((t) => !list.some((x) => norm(x) === norm(t)))]);
  const addTyped = () => { add(typed.split(/[\n,]/).map((t) => t.trim()).filter(Boolean)); setTyped(""); };

  async function analyse() {
    setLoading(true); setError("");
    const r = await api<{ keywords: Metric[] }>("/api/seo/research/overview", "POST", { keywords: list });
    setLoading(false);
    if (!r.ok) return setError(r.error || "Could not analyse.");
    setMetrics((p) => ({ ...p, ...Object.fromEntries(r.keywords.map((m) => [norm(m.keyword), m])) }));
  }

  async function loadSerp(k: string) {
    setOpen(open === k ? "" : k);
    if (serps[k]) return;
    setSerps((p) => ({ ...p, [k]: "loading" }));
    const r = await api<{ results: Serp[] }>(`/api/seo/research/serp?keyword=${encodeURIComponent(k)}`, "GET");
    setSerps((p) => ({ ...p, [k]: r.ok ? r.results : "error" }));
  }

  const done = list.map((k) => metrics[norm(k)]).filter(Boolean) as Metric[];
  const rows = useMemo(() => [...done].sort((a, b) => b.volume - a.volume), [done]);
  const fromShortlist = shortlistKeywords.filter((k) => !list.some((x) => norm(x) === norm(k)));

  // Where each keyword lives now (strictly one group per keyword).
  const placed = useMemo(() => {
    const m = new Map<string, { gid: string; tier: number | null }>();
    for (const k of keywords) if (k.group_id) m.set(norm(k.keyword), { gid: k.group_id, tier: k.tier ?? null });
    return m;
  }, [keywords]);
  const groupName = (id: string) => groups.find((g) => g.id === id)?.name ?? "group";

  // Keywords that are not in any group yet: the analysed ones, plus the saved shortlist.
  const free = useMemo(() => {
    const m = new Map<string, Metric>();
    for (const k of keywords) if (!k.group_id) m.set(norm(k.keyword), savedToMetric(k));
    for (const x of done) if (!placed.has(norm(x.keyword))) m.set(norm(x.keyword), x);
    return [...m.values()].sort((a, b) => b.volume - a.volume);
  }, [keywords, done, placed]);

  async function assign(m: Metric, gid: string | "new", tier: 1 | 2 | 3) {
    setBusy(m.keyword); setMenu("");
    await onAssign(m, gid, tier);
    setBusy("");
  }

  async function addToGroup(g: Group) {
    const picks = free.filter((m) => chosen.has(norm(m.keyword)));
    if (!picks.length) return;
    setBusy(g.id);
    let hasP1 = keywords.some((k) => k.group_id === g.id && k.tier === 1);
    for (const m of picks) { const tier: 1 | 2 = hasP1 ? 2 : 1; hasP1 = true; await onAssign(m, g.id, tier); }
    setBusy(""); setChosen(new Set()); setAdding("");
  }

  // AI: sort the analysed keywords into page groups with Priority 1/2/3 and a matching page.
  async function suggestGroups() {
    let about = "";
    try { about = localStorage.getItem(`kw-about:${siteId}`) || ""; } catch {}
    if (!about) { const v = window.prompt("In one sentence, what does this website sell? (used to drop unrelated keywords)"); if (!v?.trim()) return; about = v.trim(); try { localStorage.setItem(`kw-about:${siteId}`, about); } catch {} }
    setPlanBusy(true); setPlanMsg("");
    const r = await api<{ groups: SuggestedGroup[]; pagesFound: number }>("/api/seo/research/suggest-groups", "POST", { siteId, about, metrics: free.slice(0, 120) });
    setPlanBusy(false);
    if (!r.ok) return setPlanMsg(r.error || "Could not suggest groups.");
    setPlan(r.groups);
    if (!r.groups.length) setPlanMsg("Nothing here fits your website. Try other keywords.");
  }

  const hasAnything = done.length > 0 || groups.length > 0 || free.length > 0;

  return (
    <div className="flex flex-col gap-5">
      {/* 1. What to analyse */}
      <div className="glass-panel p-4 sm:p-5">
        <div className="mb-1 text-sm font-semibold text-slate-100">Keywords to analyse</div>
        <p className="mb-3 text-xs text-slate-500">Pick them from your shortlist or type new ones. We get exact volume, difficulty and the real Google top 10.</p>
        <div className="flex flex-wrap gap-2">
          <input value={typed} onChange={(e) => setTyped(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); addTyped(); } }} placeholder="Type a keyword, or paste a list" className={`${inputCls} min-w-[240px] flex-1 !py-2.5 !text-sm`} />
          <button onClick={addTyped} disabled={!typed.trim()} className={btnGhost}><Plus size={13} /> Add</button>
          {fromShortlist.length > 0 && (
            <select value="" onChange={(e) => e.target.value === "__all" ? add(fromShortlist) : e.target.value && add([e.target.value])} className="max-w-[240px] rounded-lg border border-white/[0.12] bg-[#0b0e14] px-3 py-2 text-xs text-slate-300">
              <option value="">Add from shortlist…</option>
              <option value="__all">All shortlist ({fromShortlist.length})</option>
              {fromShortlist.map((k) => <option key={k} value={k}>{k}</option>)}
            </select>
          )}
        </div>
        {list.length > 0 && (
          <div className="mt-3 flex flex-wrap gap-2">
            {list.map((k) => (
              <span key={k} className="inline-flex items-center gap-1.5 rounded-full border border-white/[0.1] bg-white/[0.04] py-1 pl-3 pr-1.5 text-xs text-slate-200">{k}
                <button onClick={() => setList(list.filter((x) => x !== k))} className="rounded-full p-0.5 text-slate-500 hover:bg-white/10 hover:text-slate-200"><X size={11} /></button>
              </span>
            ))}
          </div>
        )}
        <div className="mt-4 flex items-center gap-3">
          <button onClick={analyse} disabled={loading || !list.length} className={btnPrimary}>{loading ? <Loader2 size={13} className="animate-spin" /> : <BarChart3 size={13} />} Analyse {list.length || ""} keyword{list.length === 1 ? "" : "s"}</button>
          {list.length > 0 && <button onClick={() => setList([])} className="text-xs text-slate-500 hover:text-slate-300">Clear list</button>}
        </div>
        {error && <div className="mt-3 text-xs text-rose-300">{error}</div>}
      </div>

      {list.length === 0 && !hasAnything && <Empty title="Nothing to analyse yet">Select keywords in the Shortlist step and click Analyse, or add some above.</Empty>}

      {/* 2. Groups board: one card = one page. A keyword lives in one group only. */}
      {hasAnything && (
        <div className="glass-panel p-4 sm:p-5">
          <div className="mb-4 flex flex-wrap items-center gap-3">
            <div>
              <div className="text-sm font-semibold text-slate-100">Groups <span className="font-normal text-slate-500">· one card per page</span></div>
              <div className="text-[11px] text-slate-500">Each keyword belongs to one group, so two pages never compete for the same keyword.</div>
            </div>
            <div className="ml-auto flex items-center gap-2">
              {plan && plan.length > 0 ? (
                <>
                  <button onClick={() => setPlan(null)} className="text-xs text-slate-500 hover:text-slate-300">Discard</button>
                  <button disabled={planBusy} onClick={async () => { setPlanBusy(true); await onCreateGroups(plan); setPlanBusy(false); setPlan(null); }} className="inline-flex items-center gap-2 rounded-lg bg-gradient-to-r from-cyan-500 to-violet-500 px-4 py-2 text-xs font-bold text-white shadow-lg shadow-cyan-500/20 hover:brightness-110 disabled:opacity-50">
                    {planBusy ? <Loader2 size={13} className="animate-spin" /> : <Sparkles size={13} />} Create {plan.length} group{plan.length === 1 ? "" : "s"}
                  </button>
                </>
              ) : (
                <button onClick={suggestGroups} disabled={planBusy || free.length === 0} title={free.length === 0 ? "Every keyword is already in a group" : "Let the AI sort the ungrouped keywords into groups"} className="inline-flex items-center gap-2 rounded-lg bg-gradient-to-r from-cyan-500 to-violet-500 px-4 py-2 text-xs font-bold text-white shadow-lg shadow-cyan-500/20 hover:brightness-110 disabled:opacity-40 disabled:shadow-none">
                  {planBusy ? <Loader2 size={13} className="animate-spin" /> : <Sparkles size={13} />} Group with AI {free.length > 0 && <span className="rounded bg-white/20 px-1.5 text-[10px]">{free.length}</span>}
                </button>
              )}
            </div>
          </div>
          {planMsg && <div className="mb-3 text-xs text-rose-300">{planMsg}</div>}

          <div className="grid gap-3 lg:grid-cols-2 xl:grid-cols-3">
            {/* AI drafts */}
            {plan?.map((g, gi) => (
              <div key={`draft-${gi}`} className="rounded-xl border border-dashed border-cyan-400/40 bg-cyan-500/[0.04] p-3">
                <div className="flex items-center gap-2">
                  <span className="rounded bg-cyan-400/20 px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wider text-cyan-300">Draft</span>
                  <input value={g.name} onChange={(e) => setPlan(plan.map((x, i) => (i === gi ? { ...x, name: e.target.value } : x)))} className="min-w-0 flex-1 rounded-md border border-transparent bg-transparent px-1.5 py-1 text-sm font-semibold text-slate-100 hover:border-white/[0.1] focus:border-cyan-500/50 focus:outline-none" />
                  <button onClick={() => setPlan(plan.filter((_, i) => i !== gi))} className="rounded p-1 text-slate-500 hover:bg-white/10 hover:text-rose-300" title="Remove this draft"><X size={13} /></button>
                </div>
                <div className="mb-2 px-1.5 text-[11px]">{g.page ? <span className="inline-flex items-center gap-1 text-emerald-300"><FileText size={11} />{shortUrl(g.page)}</span> : <span className="text-amber-300">New page needed</span>}</div>
                {g.keywords.map((k) => (
                  <div key={k.keyword} className="flex items-center gap-2 rounded-md px-1.5 py-1 text-xs hover:bg-white/[0.04]">
                    <span className={`w-6 rounded px-1 py-0.5 text-center text-[10px] font-bold ${TIER_CLS[k.tier]}`}>P{k.tier}</span>
                    <span className="min-w-0 flex-1 truncate text-slate-200">{k.keyword}</span>
                    <span className="text-slate-500">{formatNumber(k.volume)}</span>
                    <button onClick={() => setPlan(plan.map((x, i) => (i === gi ? { ...x, keywords: x.keywords.filter((y) => y !== k) } : x)).filter((x) => x.keywords.length))} className="text-slate-600 hover:text-rose-300"><X size={11} /></button>
                  </div>
                ))}
              </div>
            ))}

            {/* Real groups */}
            {groups.map((g) => {
              const ks = keywords.filter((k) => k.group_id === g.id).sort((a, b) => (a.tier ?? 9) - (b.tier ?? 9));
              const isOpen = adding === g.id;
              return (
                <div key={g.id} className="flex flex-col rounded-xl border border-white/[0.08] bg-white/[0.02] p-3">
                  <div className="flex items-center gap-2 px-1.5">
                    <span className="min-w-0 flex-1 truncate text-sm font-semibold text-slate-100" title={g.name}>{g.name}</span>
                    <span className="text-[11px] text-slate-500">{ks.length} keyword{ks.length === 1 ? "" : "s"}</span>
                    <button onClick={async () => { if (window.confirm(`Delete the group "${g.name}"? Its ${ks.length} keyword${ks.length === 1 ? "" : "s"} go back to the shortlist.`)) { setBusy(g.id); await onDeleteGroup(g.id); setBusy(""); } }} className="rounded p-1 text-slate-600 hover:bg-white/10 hover:text-rose-300" title="Delete this group"><Trash2 size={13} /></button>
                  </div>
                  <div className="mb-2 flex items-center gap-2 px-1.5 text-[11px]">
                    {g.target_url ? <span className="inline-flex items-center gap-1 text-emerald-300"><FileText size={11} />{shortUrl(g.target_url)}</span> : (
                      <>
                        <span className="text-amber-300">New page needed</span>
                        {ks.length > 0 && <button onClick={() => setBrief(g)} className="ml-auto inline-flex items-center gap-1 rounded-md bg-violet-500/15 px-2 py-0.5 font-semibold text-violet-200 hover:bg-violet-500/25"><PenLine size={11} /> Write this page</button>}
                      </>
                    )}
                  </div>
                  <div className="flex-1">
                    {ks.length === 0 && <div className="px-1.5 py-2 text-xs text-slate-600">Empty. Add keywords below.</div>}
                    {ks.map((k) => (
                      <div key={k.id} className="flex items-center gap-2 rounded-md px-1.5 py-1 text-xs hover:bg-white/[0.04]">
                        <span className={`w-6 rounded px-1 py-0.5 text-center text-[10px] font-bold ${TIER_CLS[k.tier ?? 2]}`}>P{k.tier ?? 2}</span>
                        <span className="min-w-0 flex-1 truncate text-slate-200">{k.keyword}</span>
                        <span className="text-slate-500">{k.volume != null ? formatNumber(k.volume) : ""}</span>
                      </div>
                    ))}
                  </div>
                  {isOpen ? (
                    <div className="mt-2 rounded-lg border border-white/[0.08] bg-black/20 p-2">
                      <div className="mb-1 px-1 text-[10px] font-semibold uppercase tracking-wider text-slate-500">Keywords not in a group yet</div>
                      <div className="max-h-48 overflow-y-auto">
                        {free.length === 0 && <div className="px-1 py-2 text-xs text-slate-600">Every keyword is already in a group.</div>}
                        {free.map((m) => {
                          const key = norm(m.keyword), on = chosen.has(key);
                          return (
                            <label key={key} className={`flex cursor-pointer items-center gap-2 rounded-md px-1.5 py-1 text-xs hover:bg-white/[0.05] ${on ? "bg-cyan-500/[0.08]" : ""}`}>
                              <input type="checkbox" checked={on} onChange={() => setChosen((p) => { const n = new Set(p); n.has(key) ? n.delete(key) : n.add(key); return n; })} className="accent-cyan-400" />
                              <span className="min-w-0 flex-1 truncate text-slate-200">{m.keyword}</span>
                              <span className="text-slate-500">{formatNumber(m.volume)}</span>
                            </label>
                          );
                        })}
                      </div>
                      <div className="mt-2 flex items-center gap-2">
                        <button onClick={() => { setAdding(""); setChosen(new Set()); }} className="text-xs text-slate-500 hover:text-slate-300">Cancel</button>
                        <button onClick={() => addToGroup(g)} disabled={!chosen.size || busy === g.id} className={`${btnPrimary} ml-auto !py-1.5`}>{busy === g.id ? <Loader2 size={12} className="animate-spin" /> : <Plus size={12} />} Add {chosen.size || ""}</button>
                      </div>
                      <div className="mt-1 px-1 text-[10px] text-slate-600">The first keyword becomes Priority 1 if the group has none, the rest Priority 2. Change it in step 4.</div>
                    </div>
                  ) : (
                    <button onClick={() => { setAdding(g.id); setChosen(new Set()); }} className="mt-2 inline-flex items-center justify-center gap-1.5 rounded-lg border border-white/[0.08] py-1.5 text-xs font-semibold text-slate-300 hover:bg-white/[0.06]"><Plus size={12} /> Add keywords</button>
                  )}
                </div>
              );
            })}

            {/* + New group */}
            {newName === null ? (
              <button onClick={() => setNewName("")} className="flex min-h-[120px] flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-white/[0.15] text-slate-500 transition-colors hover:border-cyan-400/50 hover:bg-cyan-500/[0.04] hover:text-cyan-200">
                <FolderPlus size={22} /><span className="text-xs font-semibold">New group</span>
              </button>
            ) : (
              <div className="flex min-h-[120px] flex-col justify-center gap-2 rounded-xl border border-dashed border-cyan-400/40 bg-cyan-500/[0.04] p-3">
                <div className="text-[11px] text-slate-400">Name it after the page, for example “Digital scales”.</div>
                <input autoFocus value={newName} onChange={(e) => setNewName(e.target.value)} onKeyDown={async (e) => { if (e.key === "Enter" && newName.trim()) { const n = newName.trim(); setNewName(null); await onNewGroup(n); } if (e.key === "Escape") setNewName(null); }} placeholder="Group name" className={inputCls} />
                <div className="flex gap-2">
                  <button onClick={() => setNewName(null)} className="text-xs text-slate-500 hover:text-slate-300">Cancel</button>
                  <button disabled={!newName.trim()} onClick={async () => { const n = newName.trim(); setNewName(null); await onNewGroup(n); }} className={`${btnPrimary} ml-auto !py-1.5`}>Create</button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {brief && <PageBrief group={brief} siteId={siteId} onClose={() => setBrief(null)} />}

      {/* 3. Analysed keywords */}
      {rows.length > 0 && (
        <div className="glass-panel p-2 sm:p-3">
          <div className="px-3 pb-2 pt-2 text-sm font-semibold text-slate-100">{rows.length} keywords analysed <span className="font-normal text-slate-500">· click a row to see Google&apos;s top 10</span></div>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[820px] border-collapse text-xs">
              <thead>
                <tr className="text-left text-[10px] uppercase tracking-wider text-slate-500">
                  <th className="px-3 py-2.5 font-semibold">Keyword</th>
                  <th className="px-3 py-2.5 text-right font-semibold">Searches / mo</th>
                  <th className="px-3 py-2.5 text-right font-semibold">Difficulty</th>
                  <th className="px-3 py-2.5 text-right font-semibold">CPC</th>
                  <th className="px-3 py-2.5 font-semibold">Intent</th>
                  <th className="px-3 py-2.5 font-semibold">Verdict</th>
                  <th className="px-3 py-2.5 text-right font-semibold">Group</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((m) => {
                  const v = verdict(m), s = serps[m.keyword], pl = placed.get(norm(m.keyword));
                  return (
                    <Fragment key={m.keyword}>
                      <tr onClick={() => loadSerp(m.keyword)} className="cursor-pointer border-t border-white/[0.05] hover:bg-white/[0.03]">
                        <td className="px-3 py-2.5 font-medium text-slate-100"><span className="inline-flex items-center gap-1.5">{open === m.keyword ? <ChevronDown size={12} className="text-slate-500" /> : <ChevronRight size={12} className="text-slate-500" />}{m.keyword}</span></td>
                        <td className="px-3 py-2.5 text-right font-semibold text-slate-100">{formatNumber(m.volume)}</td>
                        <td className="px-3 py-2.5 text-right"><Difficulty d={m.difficulty} /></td>
                        <td className="px-3 py-2.5 text-right text-slate-300">${m.cpcUsd.toFixed(2)}</td>
                        <td className="px-3 py-2.5 text-slate-400">{m.intent ?? "—"}</td>
                        <td className="px-3 py-2.5"><span className={`rounded-md px-2 py-0.5 text-[10px] font-semibold ${v.c}`}>{v.t}</span></td>
                        <td className="relative px-3 py-2.5 text-right" onClick={(e) => e.stopPropagation()}>
                          <button onClick={() => setMenu(menu === m.keyword ? "" : m.keyword)} disabled={busy === m.keyword} className={pl ? "inline-flex max-w-[190px] items-center gap-1.5 rounded-md border border-white/[0.1] bg-white/[0.04] py-1 pl-1.5 pr-2 text-[11px] text-slate-200 hover:bg-white/[0.08]" : "inline-flex items-center gap-1 rounded-md border border-dashed border-white/[0.18] px-2.5 py-1 text-[11px] font-medium text-slate-400 hover:border-cyan-400/50 hover:text-cyan-200"}>
                            {busy === m.keyword ? "Saving…" : pl ? <><span className={`rounded px-1 text-[10px] font-bold ${TIER_CLS[pl.tier ?? 2]}`}>P{pl.tier ?? 2}</span><span className="truncate">{groupName(pl.gid)}</span></> : <><Plus size={11} /> Add to group</>}
                          </button>
                          {menu === m.keyword && (
                            <div className="absolute right-3 top-full z-30 mt-1 w-64 rounded-xl border border-white/[0.12] bg-[#0b0e14] p-2 text-left shadow-2xl">
                              <div className="px-2 pb-1 text-[10px] font-semibold uppercase tracking-wider text-slate-500">{pl ? "Move to another group" : "Put in a group"}</div>
                              {groups.map((g) => (
                                <div key={g.id} className="flex items-center gap-1 rounded-lg px-2 py-1.5 hover:bg-white/[0.04]">
                                  <span className="min-w-0 flex-1 truncate text-slate-300" title={g.name}>{g.name}</span>
                                  {([1, 2, 3] as const).map((t) => <button key={t} onClick={() => assign(m, g.id, t)} className="rounded-md bg-white/[0.07] px-2 py-0.5 text-[10px] font-bold text-slate-200 hover:bg-cyan-400 hover:text-slate-900">P{t}</button>)}
                                </div>
                              ))}
                              <button onClick={() => assign(m, "new", 1)} className="mt-1 w-full rounded-lg bg-cyan-500/15 px-3 py-2 text-left text-[11px] font-semibold text-cyan-200 hover:bg-cyan-500/25">+ New group with this as Priority 1</button>
                            </div>
                          )}
                        </td>
                      </tr>
                      {open === m.keyword && (
                        <tr className="bg-black/20"><td colSpan={7} className="px-5 py-3">
                          <div className="mb-2 text-[10px] font-semibold uppercase tracking-wider text-slate-500">Google top 10 for “{m.keyword}” right now</div>
                          {s === "loading" || !s ? <div className="text-xs text-slate-500">Loading…</div> : s === "error" ? <div className="text-xs text-rose-300">Could not load the Google results.</div> : (
                            <ol className="grid gap-1 sm:grid-cols-2">{s.map((r) => <li key={r.rank} className="flex items-center gap-2 rounded-md bg-white/[0.03] px-2.5 py-1.5 text-xs"><span className={`grid h-5 w-5 shrink-0 place-items-center rounded text-[10px] font-bold ${r.rank <= 3 ? "bg-cyan-500/15 text-cyan-300" : "bg-white/[0.06] text-slate-400"}`}>{r.rank}</span><span className="truncate text-slate-300" title={r.url}>{r.url}</span></li>)}</ol>
                          )}
                        </td></tr>
                      )}
                    </Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
