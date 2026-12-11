"use client";

import { Fragment, useMemo, useState } from "react";
import { BarChart3, ChevronDown, ChevronRight, Loader2, Plus, Sparkles, Trophy, X } from "lucide-react";
import { formatNumber } from "@/lib/format";
import { Difficulty, Empty, Group, Metric, api, btnGhost, btnPrimary, inputCls, norm } from "./shared";

interface Serp { rank: number; url: string }

const verdict = (m: Metric) => (m.volume >= 100 && m.difficulty <= 30 ? { t: "Quick win", c: "bg-emerald-500/15 text-emerald-300" } : m.difficulty >= 60 ? { t: "Hard", c: "bg-rose-500/15 text-rose-300" } : m.volume < 50 ? { t: "Low volume", c: "bg-white/[0.07] text-slate-400" } : { t: "Realistic", c: "bg-cyan-500/15 text-cyan-300" });

// STEP 3: exact numbers + the real Google top 10 for the keywords you chose, then give each a priority.
export default function Analyse({ list, setList, groups, onAssign, onCreateSuggested, shortlistKeywords }: {
  list: string[]; setList: (k: string[]) => void; groups: Group[]; shortlistKeywords: string[];
  onAssign: (m: Metric, groupId: string | "new", tier: 1 | 2 | 3) => Promise<void>;
  onCreateSuggested: (picks: Metric[]) => Promise<void>;
}) {
  const [typed, setTyped] = useState("");
  const [metrics, setMetrics] = useState<Record<string, Metric>>({});
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [open, setOpen] = useState("");
  const [serps, setSerps] = useState<Record<string, Serp[] | "loading" | "error">>({});
  const [menu, setMenu] = useState("");
  const [busy, setBusy] = useState("");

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
  const suggested = useMemo(() => [...done].filter((m) => m.volume > 0).sort((a, b) => b.volume / (b.difficulty + 10) - a.volume / (a.difficulty + 10)).slice(0, 3), [done]);
  const fromShortlist = shortlistKeywords.filter((k) => !list.some((x) => norm(x) === norm(k)));

  async function assign(m: Metric, gid: string, tier: 1 | 2 | 3) {
    setBusy(m.keyword); setMenu("");
    await onAssign(m, gid, tier);
    setBusy("");
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="glass-panel p-4 sm:p-5">
        <div className="mb-1 text-sm font-semibold text-slate-100">Keywords to analyse</div>
        <p className="mb-3 text-xs text-slate-500">Pick them from your shortlist, or type new ones. We get exact volume and difficulty, and the real Google top 10 for each.</p>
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

      {list.length === 0 && done.length === 0 && <Empty title="Nothing to analyse yet">Select keywords in the Shortlist step and click Analyse, or add some above.</Empty>}

      {suggested.length >= 1 && (
        <div className="flex flex-wrap items-center gap-3 rounded-xl border border-amber-400/25 bg-amber-500/[0.06] px-5 py-3.5">
          <Sparkles size={16} className="text-amber-300" />
          <div className="min-w-0 text-xs text-slate-300">
            <b className="text-amber-200">Suggested:</b> Priority 1 <b className="text-slate-100">{suggested[0].keyword}</b>
            {suggested[1] && <> · Priority 2 <b className="text-slate-100">{suggested[1].keyword}</b></>}
            {suggested[2] && <> · Priority 3 <b className="text-slate-100">{suggested[2].keyword}</b></>}
            <span className="text-slate-500"> (best volume for the difficulty)</span>
          </div>
          <button disabled={busy === "group"} onClick={async () => { setBusy("group"); await onCreateSuggested(suggested); setBusy(""); }} className={`${btnPrimary} ml-auto`}>
            {busy === "group" ? <Loader2 size={13} className="animate-spin" /> : <Trophy size={13} />} Create this group
          </button>
        </div>
      )}

      {rows.length > 0 && (
        <div className="glass-panel p-2 sm:p-3">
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
                  <th className="px-3 py-2.5 text-right font-semibold">Priority</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((m) => {
                  const v = verdict(m), s = serps[m.keyword];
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
                          <button onClick={() => setMenu(menu === m.keyword ? "" : m.keyword)} disabled={busy === m.keyword} className="rounded-md bg-amber-500/15 px-3 py-1 text-[11px] font-semibold text-amber-200 hover:bg-amber-500/25 disabled:opacity-50">{busy === m.keyword ? "Saving…" : "Set priority ▾"}</button>
                          {menu === m.keyword && (
                            <div className="absolute right-3 top-full z-30 mt-1 w-64 rounded-xl border border-white/[0.12] bg-[#0b0e14] p-2 text-left shadow-2xl">
                              {groups.map((g) => (
                                <div key={g.id} className="flex items-center gap-1 rounded-lg px-2 py-1.5 hover:bg-white/[0.04]">
                                  <span className="min-w-0 flex-1 truncate text-slate-300" title={g.name}>{g.name}</span>
                                  {([1, 2, 3] as const).map((t) => <button key={t} onClick={() => assign(m, g.id, t)} className="rounded-md bg-white/[0.07] px-2 py-0.5 text-[10px] font-bold text-slate-200 hover:bg-amber-400 hover:text-slate-900">P{t}</button>)}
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
