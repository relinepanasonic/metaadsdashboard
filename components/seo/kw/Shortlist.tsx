"use client";

import { useMemo, useState } from "react";
import { ArrowDown, ArrowUp, ArrowUpDown, BarChart3, Plus, Search, X } from "lucide-react";
import { formatNumber } from "@/lib/format";
import { Difficulty, Empty, Group, Saved, TIER_CLS, api, btnGhost, btnPrimary, inputCls, norm } from "./shared";

type SortKey = "volume" | "difficulty" | "keyword";
const SOURCE: Record<string, string> = { research: "Idea", gap: "Gap", ranked: "Competitor", manual: "Typed in" };

// STEP 2: the keywords you picked. Choose the ones to analyse.
export default function Shortlist({ siteId, items, groups, onChanged, onAnalyse, goCompetitors }: { siteId: string; items: Saved[]; groups: Group[]; onChanged: () => void; onAnalyse: (k: string[]) => void; goCompetitors: () => void }) {
  const [text, setText] = useState("");
  const [sortKey, setSortKey] = useState<SortKey>("volume");
  const [asc, setAsc] = useState(false);
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [typed, setTyped] = useState("");
  const [adding, setAdding] = useState(false);

  const rows = useMemo(() => {
    const q = norm(text);
    const r = items.filter((k) => !q || norm(k.keyword).includes(q));
    const val = (k: Saved): number | string => (sortKey === "keyword" ? norm(k.keyword) : (k[sortKey] ?? -1));
    return [...r].sort((a, b) => { const x = val(a), y = val(b); const c = x < y ? -1 : x > y ? 1 : 0; return asc ? c : -c; });
  }, [items, text, sortKey, asc]);

  const sortBy = (k: SortKey) => { if (sortKey === k) setAsc((a) => !a); else { setSortKey(k); setAsc(k === "keyword"); } };
  const Th = ({ k, label, right = true }: { k: SortKey; label: string; right?: boolean }) => (
    <th className={`px-3 py-2.5 font-semibold ${right ? "text-right" : "text-left"}`}>
      <button onClick={() => sortBy(k)} className={`inline-flex items-center gap-1 hover:text-slate-200 ${sortKey === k ? "text-slate-200" : ""}`}>
        {label}{sortKey === k ? asc ? <ArrowUp size={10} /> : <ArrowDown size={10} /> : <ArrowUpDown size={10} className="opacity-40" />}
      </button>
    </th>
  );
  const allPicked = rows.length > 0 && rows.every((k) => picked.has(k.id));
  const toggle = (id: string) => setPicked((p) => { const n = new Set(p); n.has(id) ? n.delete(id) : n.add(id); return n; });

  async function addTyped() {
    const terms = typed.split(/[\n,]/).map((t) => t.trim()).filter(Boolean);
    if (!terms.length) return;
    setAdding(true);
    for (const t of terms) if (!items.some((k) => norm(k.keyword) === norm(t))) await api("/api/seo/keywords/saved", "POST", { siteId, keyword: t, source: "manual", context: "manual" });
    setTyped(""); setAdding(false); onChanged();
  }

  async function removePicked() {
    const ids = items.filter((k) => picked.has(k.id) && !k.group_id).map((k) => k.id);
    setPicked(new Set());
    await Promise.all(ids.map((id) => api(`/api/seo/keywords/saved/${id}`, "DELETE")));
    onChanged();
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="glass-panel p-4">
        <div className="flex flex-wrap items-center gap-2">
          <input value={typed} onChange={(e) => setTyped(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); addTyped(); } }} placeholder="Type your own keyword, or paste a list (comma or new line)" className={`${inputCls} min-w-[260px] flex-1 !py-2.5 !text-sm`} />
          <button onClick={addTyped} disabled={adding || !typed.trim()} className={btnGhost}><Plus size={13} /> {adding ? "Adding…" : "Add to shortlist"}</button>
        </div>
      </div>

      {items.length === 0 ? (
        <Empty title="Your shortlist is empty">Pick keywords in step 1 (Competitors), or type your own above.
          <div className="mt-3"><button onClick={goCompetitors} className={`${btnPrimary} mx-auto`}>Go to Competitors</button></div>
        </Empty>
      ) : (
        <div className="glass-panel p-4 sm:p-5">
          <div className="mb-4 flex flex-wrap items-center gap-3">
            <div className="text-sm font-semibold text-slate-100">{items.length} keywords <span className="font-normal text-slate-500">· {items.filter((k) => k.group_id).length} already in a group</span></div>
            <div className="relative ml-auto w-full sm:w-60">
              <Search size={13} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-500" />
              <input value={text} onChange={(e) => setText(e.target.value)} placeholder="Filter keywords…" className={`${inputCls} pl-8`} />
            </div>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[620px] border-collapse text-xs">
              <thead>
                <tr className="text-left text-[10px] uppercase tracking-wider text-slate-500">
                  <th className="w-8 px-2 py-2.5"><input type="checkbox" checked={allPicked} onChange={() => setPicked(allPicked ? new Set() : new Set(rows.map((k) => k.id)))} className="accent-cyan-400" aria-label="Select all" /></th>
                  <Th k="keyword" label="Keyword" right={false} />
                  <Th k="volume" label="Searches / mo" />
                  <Th k="difficulty" label="Difficulty" />
                  <th className="px-3 py-2.5 font-semibold">From</th>
                </tr>
              </thead>
              <tbody>
                {rows.length === 0 && <tr><td colSpan={5} className="px-3 py-8 text-center text-slate-500">No keywords match.</td></tr>}
                {rows.map((k) => (
                  <tr key={k.id} onClick={() => toggle(k.id)} className={`cursor-pointer border-t border-white/[0.05] hover:bg-white/[0.03] ${picked.has(k.id) ? "bg-cyan-500/[0.07]" : ""}`}>
                    <td className="px-2 py-2.5"><input type="checkbox" checked={picked.has(k.id)} onChange={() => toggle(k.id)} onClick={(e) => e.stopPropagation()} className="accent-cyan-400" /></td>
                    <td className="px-3 py-2.5 font-medium text-slate-100">{k.keyword}{k.group_id && <span className="ml-2 inline-flex items-center gap-1 rounded-md border border-white/[0.1] bg-white/[0.04] py-0.5 pl-1 pr-2 text-[10px] font-normal text-slate-300"><span className={`rounded px-1 font-bold ${TIER_CLS[k.tier ?? 2]}`}>P{k.tier ?? 2}</span>already in {groups.find((g) => g.id === k.group_id)?.name ?? "a group"}</span>}</td>
                    <td className="px-3 py-2.5 text-right text-slate-200">{k.volume != null ? formatNumber(k.volume) : "—"}</td>
                    <td className="px-3 py-2.5 text-right">{k.difficulty != null ? <Difficulty d={k.difficulty} /> : <span className="text-slate-600">—</span>}</td>
                    <td className="px-3 py-2.5 text-slate-500">{SOURCE[k.source] ?? k.source}{k.context && k.source === "ranked" ? ` · ${k.context}` : ""}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {picked.size > 0 && (
        <div className="sticky bottom-4 z-20 flex flex-wrap items-center gap-3 rounded-xl border border-cyan-400/30 bg-[#0b1220]/95 px-5 py-3 shadow-2xl backdrop-blur">
          <span className="text-xs text-slate-300"><b className="text-cyan-300">{picked.size}</b> selected</span>
          <button onClick={() => setPicked(new Set())} className="text-xs text-slate-500 hover:text-slate-300">Clear</button>
          <button onClick={removePicked} className={`${btnGhost} ml-auto !text-rose-300`}><X size={13} /> Remove</button>
          <button onClick={() => onAnalyse(items.filter((k) => picked.has(k.id)).map((k) => k.keyword))} className={btnPrimary}><BarChart3 size={13} /> Analyse {picked.size}</button>
        </div>
      )}
    </div>
  );
}
