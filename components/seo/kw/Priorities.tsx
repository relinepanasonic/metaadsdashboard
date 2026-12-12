"use client";

import { Fragment, useEffect, useState } from "react";
import { ResponsiveContainer, LineChart, Line, ComposedChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip } from "recharts";
import { AlertTriangle, CheckCircle2, ChevronDown, ChevronRight, Plus, RefreshCw, Trash2, Trophy, X, Link2, Loader2, PenLine } from "lucide-react";
import Link from "next/link";
import { formatNumber } from "@/lib/format";
import { Change, Difficulty, Empty, Group, Rank, Saved, TIER_CLS, TIER_LABEL, btnGhost, btnPrimary, dLabel, inputCls, lineColor, norm, pos, shortUrl, tone, api } from "./shared";

const TICK = { fill: "#7c8bb0", fontSize: 11 };

function Detail({ rk, mounted }: { rk?: Rank; mounted: boolean }) {
  return (
    <div className="grid gap-4 lg:grid-cols-3">
      <div className="lg:col-span-2">
        <div className="mb-2 text-[11px] text-slate-500">Daily Google position (line, 1 is the top) and impressions (bars)</div>
        <div className="h-[200px]">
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
      <div className="flex flex-col gap-2.5 text-xs">
        {rk?.targetUrl && (
          <div className={`flex items-center gap-1.5 text-[11px] ${rk.targetMatch ? "text-emerald-300" : "text-amber-300"}`}>
            {rk.targetMatch ? <CheckCircle2 size={12} /> : <AlertTriangle size={12} />}
            {rk.targetMatch ? "Your page is the one ranking." : rk.topPage ? "Google ranks a different page than yours. Link to your page from it, or merge them." : "Your page is not ranking yet."}
          </div>
        )}
        <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">Pages Google shows (28 days)</div>
        {rk?.pages.length ? rk.pages.slice(0, 4).map((p) => (
          <div key={p.url} className="flex items-center justify-between gap-2 rounded-md bg-white/[0.03] px-2.5 py-1.5">
            <a href={p.url} target="_blank" rel="noreferrer" className="truncate text-slate-200 hover:text-cyan-300" title={p.url}>{shortUrl(p.url)}</a>
            <span className={`shrink-0 ${tone(p.position)}`}>#{pos(p.position)}</span>
          </div>
        )) : <div className="text-slate-500">None yet.</div>}
        <div className="text-[11px] text-slate-500">Best in 90 days <b className="text-slate-300">{rk?.best != null ? `#${pos(rk.best)}` : "—"}</b> · Impressions 28d <b className="text-slate-300">{formatNumber(rk?.impressions28 ?? 0)}</b></div>
      </div>
    </div>
  );
}

// STEP 4: the groups. Priority 1 = the one we want at #1; Priority 2 and 3 support it. Live Google positions are right here.
export default function Priorities({ siteId, articles, onArticle, groups, pages, keywords, ranks, loadingRanks, isClient, needsGroups, onRefresh, onNewGroup, onGroupField, onDeleteGroup, onMove, goAnalyse }: {
  siteId: string; articles: Saved[]; onArticle: () => void;
  groups: Group[]; pages: string[]; keywords: Saved[]; ranks: Map<string, Rank>; loadingRanks: boolean; isClient: boolean; needsGroups: boolean;
  onRefresh: () => void; onNewGroup: (name: string) => Promise<void>;
  onGroupField: (id: string, f: { name?: string; targetUrl?: string | null }) => Promise<void>;
  onDeleteGroup: (id: string) => Promise<void>;
  onMove: (k: Saved, groupId: string | null, tier: 1 | 2 | 3 | null) => Promise<void>;
  goAnalyse: () => void;
}) {
  const [mounted, setMounted] = useState(false);
  const [writing, setWriting] = useState("");
  const [writeErr, setWriteErr] = useState<Record<string, string>>({});
  async function writeSupport(g: Group) {
    setWriting(g.id); setWriteErr((p) => ({ ...p, [g.id]: "" }));
    let about = "";
    try { about = localStorage.getItem(`kw-about:${siteId}`) || ""; } catch {}
    const r = await api<{ id: string }>("/api/seo/content/support", "POST", { groupId: g.id, about });
    setWriting("");
    if (!r.ok) setWriteErr((p) => ({ ...p, [g.id]: r.error || "Could not write the article." }));
    onArticle();
  }
  const [open, setOpen] = useState("");
  const [newName, setNewName] = useState("");
  const [creating, setCreating] = useState(false);
  const [pick, setPick] = useState<Record<string, { kw: string; tier: 1 | 2 | 3 }>>({});
  useEffect(() => setMounted(true), []);

  const free = keywords.filter((k) => !k.group_id && !k.focus);
  const legacy = keywords.filter((k) => k.focus && !k.group_id);
  const inGroup = (id: string) => keywords.filter((k) => k.group_id === id).sort((a, b) => (a.tier ?? 9) - (b.tier ?? 9) || (b.volume ?? 0) - (a.volume ?? 0));

  if (needsGroups && !isClient) {
    return <div className="glass-panel flex items-start gap-3 p-5 text-sm text-amber-200" style={{ boxShadow: "inset 0 0 0 1px rgba(251,191,36,0.3)" }}><AlertTriangle size={18} className="mt-0.5 shrink-0" /><div>Run <b>migration 0044_keyword_priorities.sql</b> in the Supabase SQL Editor (after 0041) to turn on priority groups.</div></div>;
  }

  const Row = ({ k, g }: { k: Saved; g?: Group }) => {
    const rk = ranks.get(norm(k.keyword));
    const isOpen = open === k.id;
    return (
      <Fragment>
        <tr onClick={() => setOpen(isOpen ? "" : k.id)} className="cursor-pointer border-t border-white/[0.05] hover:bg-white/[0.03]">
          <td className="w-24 px-3 py-2.5" onClick={(e) => e.stopPropagation()}>
            {isClient || !g ? <span className={`rounded-md px-2 py-0.5 text-[10px] font-bold ${k.tier ? TIER_CLS[k.tier] : "bg-white/10 text-slate-400"}`}>{k.tier ? `P${k.tier}` : "—"}</span> : (
              <select value={k.tier ?? 2} onChange={(e) => onMove(k, g.id, Number(e.target.value) as 1 | 2 | 3)} className={`rounded-md border-0 px-2 py-1 text-[10px] font-bold ${TIER_CLS[k.tier ?? 2]}`}>
                {[1, 2, 3].map((t) => <option key={t} value={t} className="bg-[#0b0e14] text-slate-200">{TIER_LABEL[t]}</option>)}
              </select>
            )}
          </td>
          <td className="px-3 py-2.5 font-medium text-slate-100"><span className="inline-flex items-center gap-1.5">{isOpen ? <ChevronDown size={12} className="text-slate-500" /> : <ChevronRight size={12} className="text-slate-500" />}{k.keyword}</span></td>
          <td className="px-3 py-2.5 text-right text-slate-300">{k.volume != null ? formatNumber(k.volume) : "—"}</td>
          <td className="px-3 py-2.5 text-right">{k.difficulty != null ? <Difficulty d={k.difficulty} /> : <span className="text-slate-600">—</span>}</td>
          <td className={`px-3 py-2.5 text-right text-sm font-bold ${tone(rk?.position ?? null)}`}>{loadingRanks && !rk ? <span className="text-slate-600">…</span> : rk?.position == null ? <span className="text-[11px] font-semibold text-slate-500">Not ranking yet</span> : `#${pos(rk.position)}`}</td>
          <td className="px-3 py-2.5 text-right"><Change v={rk?.change ?? null} /></td>
          <td className="px-3 py-1.5">{mounted && rk && rk.series.length > 1 ? <div className="h-8 w-24"><ResponsiveContainer width="100%" height="100%"><LineChart data={rk.series}><YAxis hide reversed domain={["dataMin - 1", "dataMax + 1"]} /><Line type="monotone" dataKey="position" stroke={lineColor(rk.position)} strokeWidth={1.5} dot={false} isAnimationActive={false} /></LineChart></ResponsiveContainer></div> : null}</td>
          {!isClient && <td className="w-8 px-2" onClick={(e) => e.stopPropagation()}><button onClick={() => onMove(k, null, null)} title="Take out of this group" className="rounded-md p-1 text-slate-600 hover:bg-rose-500/10 hover:text-rose-300"><X size={12} /></button></td>}
        </tr>
        {isOpen && <tr className="bg-black/20"><td colSpan={8} className="px-5 py-4"><Detail rk={rk} mounted={mounted} /></td></tr>}
      </Fragment>
    );
  };

  const head = (
    <thead><tr className="text-left text-[10px] uppercase tracking-wider text-slate-500">
      <th className="px-3 py-2 font-semibold">Priority</th><th className="px-3 py-2 font-semibold">Keyword</th>
      <th className="px-3 py-2 text-right font-semibold">Searches</th><th className="px-3 py-2 text-right font-semibold">Difficulty</th>
      <th className="px-3 py-2 text-right font-semibold">Google position</th><th className="px-3 py-2 text-right font-semibold">Change</th><th className="px-3 py-2 font-semibold">90 days</th>{!isClient && <th />}
    </tr></thead>
  );

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-3">
        <div className="text-xs text-slate-400">Priority 1 is the keyword you want at <b className="text-amber-300">#1</b>. Priority 2 and 3 support it. Positions come from Search Console and run about 3 days behind.</div>
        <div className="ml-auto flex items-center gap-2">
          <button onClick={onRefresh} disabled={loadingRanks} className={btnGhost}><RefreshCw size={13} className={loadingRanks ? "animate-spin" : ""} /> Refresh</button>
          {!isClient && (
            <>
              <input value={newName} onChange={(e) => setNewName(e.target.value)} placeholder="New group name" className={`${inputCls} !w-44`} />
              <button disabled={creating} onClick={async () => { setCreating(true); await onNewGroup(newName.trim() || "New group"); setNewName(""); setCreating(false); }} className={btnPrimary}><Plus size={13} /> New group</button>
            </>
          )}
        </div>
      </div>

      {groups.length === 0 && legacy.length === 0 && (
        <Empty title="No priority groups yet">
          {isClient ? "Your team has not set priorities yet." : "Analyse some keywords in step 3 and use the suggestion, or create a group here and add keywords to it."}
          {!isClient && <div className="mt-3"><button onClick={goAnalyse} className={`${btnPrimary} mx-auto`}><Trophy size={13} /> Go to Analyse</button></div>}
        </Empty>
      )}

      {groups.map((g) => {
        const rows = inGroup(g.id);
        const p1 = rows.find((r) => r.tier === 1);
        const sel = pick[g.id] ?? { kw: "", tier: 2 as const };
        return (
          <div key={g.id} className="glass-panel overflow-hidden">
            <div className="flex flex-wrap items-center gap-3 border-b border-white/[0.06] px-4 py-3 sm:px-5">
              <Trophy size={15} className="shrink-0 text-amber-300" />
              {isClient ? <div className="text-sm font-semibold text-slate-100">{g.name}</div> : <input defaultValue={g.name} onBlur={(e) => e.target.value.trim() && e.target.value !== g.name && onGroupField(g.id, { name: e.target.value })} className="min-w-[160px] max-w-xs flex-1 rounded-md border border-transparent bg-transparent px-2 py-1 text-sm font-semibold text-slate-100 hover:border-white/[0.1] focus:border-cyan-500/50 focus:outline-none" />}
              {p1 && <span className="hidden text-[11px] text-slate-500 sm:inline">Goal: <b className="text-amber-200">{p1.keyword}</b> at #1</span>}
              <div className="ml-auto flex items-center gap-2">
                {isClient ? (g.target_url && <span className="max-w-[260px] truncate text-[11px] text-slate-500">{g.target_url}</span>) : (
                  <select value={g.target_url ?? ""} onChange={(e) => { let v = e.target.value; if (v === "__other") { v = (window.prompt("Full page URL (https://…)") ?? "").trim(); if (!v) return; } if (v !== (g.target_url ?? "")) onGroupField(g.id, { targetUrl: v || null }); }} className={`${inputCls} !w-72`} title="The page that should rank for this group">
                    <option value="">No page yet. Write a new one</option>
                    {g.target_url && !pages.includes(g.target_url) && <option value={g.target_url}>{shortUrl(g.target_url)}</option>}
                    {pages.map((u) => <option key={u} value={u}>{shortUrl(u)}</option>)}
                    <option value="__other">Other URL…</option>
                  </select>
                )}
                {!isClient && <button onClick={() => confirm(`Delete the group “${g.name}”? Its keywords go back to the shortlist.`) && onDeleteGroup(g.id)} title="Delete group" className="rounded-md p-1.5 text-slate-600 hover:bg-rose-500/10 hover:text-rose-300"><Trash2 size={14} /></button>}
              </div>
            </div>
            <div className="overflow-x-auto px-2 sm:px-3">
              {rows.length ? <table className="w-full min-w-[760px] border-collapse text-xs">{head}<tbody>{rows.map((k) => <Row key={k.id} k={k} g={g} />)}</tbody></table> : <div className="px-3 py-6 text-center text-xs text-slate-500">No keywords in this group yet.</div>}
            </div>
            {!isClient && (() => {
              const mine = articles.filter((a) => a.context === g.id);
              const q = p1 && g.target_url ? new URLSearchParams({ target: g.target_url, anchor: p1.keyword, topic: `tips memilih ${p1.keyword}` }).toString() : "";
              return (
                <div className="border-t border-white/[0.06] bg-white/[0.015] px-4 py-3 sm:px-5">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="mr-1 text-[10px] font-semibold uppercase tracking-wider text-slate-500">Next steps</span>
                    <button disabled={!q || writing !== ""} onClick={() => writeSupport(g)} className="inline-flex items-center gap-1.5 rounded-lg bg-violet-500/15 px-3 py-2 text-xs font-semibold text-violet-200 hover:bg-violet-500/25 disabled:opacity-40">
                      {writing === g.id ? <Loader2 size={13} className="animate-spin" /> : <PenLine size={13} />} {writing === g.id ? "Writing… about 1 minute" : "Write supporting article"}
                    </button>
                    {q ? <Link href={`/seo/network?${q}`} className="inline-flex items-center gap-1.5 rounded-lg border border-white/[0.1] px-3 py-2 text-xs font-semibold text-slate-300 hover:bg-white/[0.06]"><Link2 size={13} /> Get a backlink</Link>
                      : <span className="text-[11px] text-amber-300">Needs a Priority 1 and a page first.</span>}
                  </div>
                  {writeErr[g.id] && <div className="mt-2 text-xs text-rose-300">{writeErr[g.id]}</div>}
                  {mine.length > 0 && (
                    <ul className="mt-2 flex flex-col gap-1">
                      {mine.map((a) => (
                        <li key={a.id} className="flex items-center gap-2 text-xs">
                          <span className={`rounded px-1.5 py-0.5 text-[10px] font-semibold ${a.status === "published" ? "bg-emerald-500/15 text-emerald-300" : "bg-amber-500/15 text-amber-300"}`}>{a.status === "published" ? "Published" : a.status === "approved" ? "Queued" : a.status === "drafted" ? "Draft" : "Not written"}</span>
                          <Link href={`/seo/blog/content?open=${a.id}`} className="truncate text-slate-300 hover:text-cyan-300">{a.draft_title || a.keyword}</Link>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              );
            })()}
            {!isClient && (
              <div className="flex flex-wrap items-center gap-2 border-t border-white/[0.06] px-4 py-3 sm:px-5">
                <select value={sel.kw} onChange={(e) => setPick((p) => ({ ...p, [g.id]: { ...sel, kw: e.target.value } }))} className="min-w-[220px] max-w-sm flex-1 rounded-lg border border-white/[0.12] bg-[#0b0e14] px-3 py-2 text-xs text-slate-300">
                  <option value="">Add a keyword from your shortlist…</option>
                  {free.map((k) => <option key={k.id} value={k.id}>{k.keyword}{k.volume ? ` · ${formatNumber(k.volume)}/mo` : ""}</option>)}
                </select>
                <select value={sel.tier} onChange={(e) => setPick((p) => ({ ...p, [g.id]: { ...sel, tier: Number(e.target.value) as 1 | 2 | 3 } }))} className="rounded-lg border border-white/[0.12] bg-[#0b0e14] px-3 py-2 text-xs text-slate-300">{[1, 2, 3].map((t) => <option key={t} value={t}>{TIER_LABEL[t]}</option>)}</select>
                <button disabled={!sel.kw} onClick={async () => { const k = keywords.find((x) => x.id === sel.kw); if (k) { await onMove(k, g.id, sel.tier); setPick((p) => ({ ...p, [g.id]: { kw: "", tier: 2 } })); } }} className={btnGhost}><Plus size={13} /> Add</button>
              </div>
            )}
          </div>
        );
      })}

      {legacy.length > 0 && (
        <div className="glass-panel overflow-hidden">
          <div className="border-b border-white/[0.06] px-5 py-3 text-xs text-slate-400"><b className="text-slate-200">Tracked, not in a group yet</b> ({legacy.length}). Pick a group for each so they become Priority keywords.</div>
          <div className="overflow-x-auto px-2 sm:px-3"><table className="w-full min-w-[760px] border-collapse text-xs">{head}<tbody>
            {legacy.map((k) => (
              <Fragment key={k.id}>
                <Row k={k} />
                {!isClient && groups.length > 0 && <tr><td colSpan={8} className="px-3 pb-2"><select value="" onChange={(e) => e.target.value && onMove(k, e.target.value, 2)} className="rounded-md border border-white/[0.12] bg-[#0b0e14] px-2 py-1 text-[11px] text-slate-300"><option value="">Move “{k.keyword}” to a group (as Priority 2)…</option>{groups.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}</select></td></tr>}
              </Fragment>
            ))}
          </tbody></table></div>
        </div>
      )}
    </div>
  );
}
