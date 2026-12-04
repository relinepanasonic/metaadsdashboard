"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { Bookmark, X, Search, Plus, Globe2, ArrowUpDown, ArrowUp, ArrowDown, Star, LineChart, AlertTriangle } from "lucide-react";
import { formatNumber } from "@/lib/format";
import { useSeoSite } from "@/components/seo/SeoSiteProvider";

type SortKey = "keyword" | "source" | "volume" | "difficulty" | "cpc_usd" | "position";
type SortDir = "asc" | "desc";

interface SavedKeyword {
  id: string;
  keyword: string;
  volume: number | null;
  difficulty: number | null;
  cpc_usd: number | null;
  position: number | null;
  source: string;
  context: string | null;
  created_at: string;
  focus?: boolean;
  target_url?: string | null;
}

const SOURCE_LABEL: Record<string, string> = {
  research: "Keyword Ideas",
  gap: "Keyword Gap",
  ranked: "Competitor Keywords",
  manual: "Added manually",
};

export default function KeywordsPage() {
  const { sites, selected, selectedSite, loading: loadingSites, isClient } = useSeoSite();
  const [keywords, setKeywords] = useState<SavedKeyword[]>([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState("");
  const [focusOnly, setFocusOnly] = useState(false);
  const [needsMigration, setNeedsMigration] = useState(false);
  const [focusError, setFocusError] = useState("");
  const [addAsFocus, setAddAsFocus] = useState(true);

  const [newKeyword, setNewKeyword] = useState("");
  const [newVolume, setNewVolume] = useState("");
  const [adding, setAdding] = useState(false);
  const [addError, setAddError] = useState("");

  const [sortKey, setSortKey] = useState<SortKey>("volume");
  const [sortDir, setSortDir] = useState<SortDir>("desc");

  function toggleSort(key: SortKey) {
    if (sortKey === key) setSortDir((d) => (d === "desc" ? "asc" : "desc"));
    else {
      setSortKey(key);
      setSortDir("desc");
    }
  }

  useEffect(() => {
    if (!selected) {
      setKeywords([]);
      setLoading(false);
      return;
    }
    setLoading(true);
    fetch(`/api/seo/keywords/saved?siteId=${selected}`, { cache: "no-store" })
      .then((r) => r.json())
      .then((j) => {
        if (j.ok) {
          setKeywords(j.keywords);
          setNeedsMigration(Boolean(j.needsMigration));
        }
      })
      .catch(() => {})
      .finally(() => setLoading(false));
  }, [selected]);

  // Focus keywords are the ones the Rank Tracker tab follows.
  async function patchKeyword(id: string, body: { focus?: boolean; targetUrl?: string | null }) {
    const res = await fetch(`/api/seo/keywords/saved/${id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) })
      .then((r) => r.json())
      .catch(() => ({ ok: false, error: "Network error" }));
    if (!res.ok) {
      setFocusError(res.error || "Could not save.");
      if (res.needsMigration) setNeedsMigration(true);
    } else setFocusError("");
    return Boolean(res.ok);
  }

  async function toggleFocus(k: SavedKeyword) {
    // The same keyword can be saved from several sources: (un)mark them all together.
    const same = keywords.filter((x) => x.keyword.toLowerCase() === k.keyword.toLowerCase());
    const next = !k.focus;
    setKeywords((prev) => prev.map((x) => (same.some((y) => y.id === x.id) ? { ...x, focus: next } : x)));
    const results = await Promise.all(same.map((x) => patchKeyword(x.id, { focus: next })));
    if (results.some((r) => !r)) setKeywords((prev) => prev.map((x) => (same.some((y) => y.id === x.id) ? { ...x, focus: !next } : x)));
  }

  async function saveTarget(k: SavedKeyword, url: string) {
    const v = url.trim();
    if ((k.target_url ?? "") === v) return;
    if (await patchKeyword(k.id, { targetUrl: v || null })) setKeywords((prev) => prev.map((x) => (x.id === k.id ? { ...x, target_url: v || null } : x)));
  }

  async function remove(id: string) {
    setKeywords((prev) => prev.filter((k) => k.id !== id));
    await fetch(`/api/seo/keywords/saved/${id}`, { method: "DELETE" });
  }

  // Accepts one keyword or a pasted list (newline / comma separated).
  async function addManual() {
    if (!selected) return;
    const terms = newKeyword
      .split(/[\n,]/)
      .map((t) => t.trim())
      .filter(Boolean);
    if (terms.length === 0) return;

    setAdding(true);
    setAddError("");
    const volume = newVolume.trim() ? parseInt(newVolume.trim(), 10) : undefined;
    const added: SavedKeyword[] = [];

    for (const term of terms) {
      if (keywords.some((k) => k.keyword.toLowerCase() === term.toLowerCase() && k.source === "manual")) continue;
      const res = await fetch("/api/seo/keywords/saved", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          siteId: selected,
          keyword: term,
          volume: Number.isFinite(volume) ? volume : undefined,
          source: "manual",
          context: "manual",
        }),
      }).then((r) => r.json());

      if (res.ok) {
        if (addAsFocus && !needsMigration) await patchKeyword(res.id, { focus: true });
        added.push({
          id: res.id,
          keyword: term,
          volume: Number.isFinite(volume) ? volume! : null,
          difficulty: null,
          cpc_usd: null,
          position: null,
          source: "manual",
          context: "manual",
          created_at: new Date().toISOString(),
          focus: addAsFocus && !needsMigration,
        });
      } else {
        setAddError(res.error || "Failed to add keyword.");
      }
    }

    if (added.length > 0) {
      setKeywords((prev) => [...added, ...prev]);
      setNewKeyword("");
      setNewVolume("");
    }
    setAdding(false);
  }

  const visible = useMemo(() => {
    let rows = focusOnly ? keywords.filter((k) => k.focus) : keywords;
    rows = filter
      ? rows.filter(
          (k) =>
            k.keyword.toLowerCase().includes(filter.toLowerCase()) ||
            (k.context ?? "").toLowerCase().includes(filter.toLowerCase())
        )
      : rows;

    rows = [...rows].sort((a, b) => {
      if (Boolean(a.focus) !== Boolean(b.focus)) return a.focus ? -1 : 1; // focus keywords first
      let av: string | number = a[sortKey] ?? (sortKey === "keyword" || sortKey === "source" ? "" : -Infinity);
      let bv: string | number = b[sortKey] ?? (sortKey === "keyword" || sortKey === "source" ? "" : -Infinity);
      if (typeof av === "string") av = av.toLowerCase();
      if (typeof bv === "string") bv = bv.toLowerCase();
      const cmp = av < bv ? -1 : av > bv ? 1 : 0;
      return sortDir === "desc" ? -cmp : cmp;
    });
    return rows;
  }, [keywords, filter, focusOnly, sortKey, sortDir]);

  const focusCount = new Set(keywords.filter((k) => k.focus).map((k) => k.keyword.toLowerCase())).size;

  function SortHeader({ label, sk, align = "right" }: { label: string; sk: SortKey; align?: "left" | "right" }) {
    const active = sortKey === sk;
    return (
      <th className={`px-3 py-2.5 font-semibold ${align === "right" ? "text-right" : "text-left"}`}>
        <button onClick={() => toggleSort(sk)} className={`inline-flex items-center gap-1 hover:text-slate-200 ${active ? "text-slate-200" : ""}`}>
          {label}
          {active ? sortDir === "desc" ? <ArrowDown size={11} /> : <ArrowUp size={11} /> : <ArrowUpDown size={11} className="opacity-40" />}
        </button>
      </th>
    );
  }

  if (loadingSites || loading) {
    return <div className="glass-panel p-6 text-center text-xs text-slate-500">Loading saved keywords&hellip;</div>;
  }

  if (sites.length === 0) {
    return (
      <div className="glass-panel p-8 text-center">
        <Globe2 size={28} className="mx-auto mb-3 text-slate-600" />
        <div className="text-sm font-semibold text-slate-300">No websites added yet</div>
        <div className="mt-1 text-xs text-slate-500">Add a website in Manage Websites to start saving keywords for it.</div>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      {/* Header */}
      <div className="glass-panel p-4 sm:p-5" style={{ boxShadow: "inset 0 0 0 1px rgba(34,211,238,0.25)" }}>
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-2">
            <Bookmark size={18} className="text-cyan-400" />
            <h2 className="text-sm font-semibold text-slate-100">Saved Keywords — {selectedSite?.label}</h2>
            <span className="rounded-md bg-cyan-500/10 px-2 py-0.5 text-[10px] font-semibold text-cyan-300">{keywords.length}</span>
          </div>
          <span className="text-[10px] text-slate-500">All keywords you&apos;ve bookmarked from Research &mdash; ready for content briefs and ad targeting.</span>

          {keywords.length > 0 && (
            <button
              onClick={() => setFocusOnly((v) => !v)}
              className={`ml-auto flex items-center gap-1.5 rounded-lg px-3 py-2 text-xs font-semibold ${focusOnly ? "bg-amber-500/20 text-amber-200" : "bg-white/[0.04] text-slate-400 hover:text-slate-200"}`}
            >
              <Star size={13} className={focusOnly ? "fill-amber-300 text-amber-300" : ""} /> Focus only ({focusCount})
            </button>
          )}
          {keywords.length > 0 && (
            <div className="relative min-w-[200px]">
              <Search size={13} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-500" />
              <input
                value={filter}
                onChange={(e) => setFilter(e.target.value)}
                placeholder="Filter keywords…"
                className="w-full rounded-lg border border-white/[0.12] bg-[#0b0e14] py-2 pl-8 pr-3 text-xs text-slate-100 placeholder:text-slate-600 focus:border-cyan-500/50 focus:outline-none"
              />
            </div>
          )}
        </div>
      </div>

      {/* Focus keywords explainer + link to the tracker */}
      <div className="glass-panel flex flex-wrap items-center gap-3 p-3.5 text-xs" style={{ boxShadow: "inset 0 0 0 1px rgba(251,191,36,0.25)" }}>
        <Star size={15} className="fill-amber-300 text-amber-300" />
        <span className="text-slate-300">
          <b className="text-amber-200">{focusCount} focus keyword{focusCount === 1 ? "" : "s"}</b>
          {isClient ? " chosen by your team." : ". Click the star on a keyword to push it; the Rank Tracker follows its Google position every day."}
        </span>
        <Link href="/seo/rankings" className="ml-auto flex items-center gap-1.5 rounded-lg bg-amber-500/15 px-3 py-1.5 font-semibold text-amber-200 hover:bg-amber-500/25">
          <LineChart size={13} /> Open Rank Tracker
        </Link>
      </div>
      {needsMigration && !isClient && (
        <div className="glass-panel flex items-start gap-2 p-3 text-xs text-amber-200" style={{ boxShadow: "inset 0 0 0 1px rgba(251,191,36,0.3)" }}>
          <AlertTriangle size={14} className="mt-0.5 shrink-0" /> Run <b>migration 0041_focus_keywords.sql</b> in the Supabase SQL Editor to turn on focus keywords. Until then the stars cannot be saved.
        </div>
      )}
      {focusError && <div className="glass-panel p-3 text-xs text-rose-300">{focusError}</div>}

      {/* Manual add — staff only */}
      {!isClient && (
      <div className="glass-panel p-4">
        <div className="mb-2 flex items-center gap-2 text-sm font-semibold text-slate-100">
          <Plus size={16} className="text-emerald-400" /> Add keywords manually
        </div>
        <p className="mb-3 text-xs text-slate-500">
          Type a keyword, or paste a list separated by commas or new lines to add several at once.
        </p>
        <div className="flex flex-wrap items-start gap-3">
          <textarea
            value={newKeyword}
            onChange={(e) => setNewKeyword(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                addManual();
              }
            }}
            rows={1}
            placeholder="jasa kelola toko shopee"
            className="min-w-[240px] flex-1 resize-y rounded-lg border border-white/[0.12] bg-[#0b0e14] px-3 py-2.5 text-sm text-slate-100 placeholder:text-slate-600 focus:border-emerald-500/50 focus:outline-none"
          />
          <input
            value={newVolume}
            onChange={(e) => setNewVolume(e.target.value.replace(/[^0-9]/g, ""))}
            placeholder="Volume (optional)"
            className="w-[150px] rounded-lg border border-white/[0.12] bg-[#0b0e14] px-3 py-2.5 text-sm text-slate-100 placeholder:text-slate-600 focus:border-emerald-500/50 focus:outline-none"
          />
          <button
            onClick={addManual}
            disabled={adding || !newKeyword.trim()}
            className="flex items-center gap-2 rounded-lg bg-emerald-500/15 px-5 py-2.5 text-sm font-semibold text-emerald-300 hover:bg-emerald-500/25 disabled:opacity-50"
            style={{ boxShadow: "inset 0 0 0 1px rgba(52,211,153,0.4)" }}
          >
            <Plus size={15} /> {adding ? "Adding…" : "Add"}
          </button>
        </div>
        <label className="mt-3 flex w-fit cursor-pointer items-center gap-2 text-xs text-slate-400">
          <input type="checkbox" checked={addAsFocus} onChange={(e) => setAddAsFocus(e.target.checked)} className="accent-amber-400" />
          Mark as focus keyword (track it in Rank Tracker)
        </label>
        {addError && <div className="mt-2 text-xs text-rose-300">{addError}</div>}
      </div>
      )}

      {keywords.length === 0 ? (
        <div className="glass-panel p-8 text-center">
          <Bookmark size={28} className="mx-auto mb-3 text-slate-600" />
          <div className="text-sm font-semibold text-slate-300">No saved keywords yet</div>
          <div className="mt-1 text-xs text-slate-500">
            {isClient ? "Your team hasn't saved any keywords for this site yet." : <>Add one above, or go to the <span className="text-cyan-300">Research</span> tab and bookmark keywords from keyword ideas or competitor analysis.</>}
          </div>
        </div>
      ) : (
        <div className="glass-panel p-4 sm:p-5">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[760px] border-collapse text-xs">
              <thead>
                <tr className="text-left text-[10px] uppercase tracking-wider text-slate-500">
                  <th className="w-8 px-2 py-2.5 font-semibold" title="Focus keyword">
                    <Star size={11} />
                  </th>
                  <SortHeader label="Keyword" sk="keyword" align="left" />
                  <SortHeader label="Source" sk="source" align="left" />
                  <SortHeader label="Volume" sk="volume" />
                  <SortHeader label="Difficulty" sk="difficulty" />
                  <SortHeader label="CPC (USD)" sk="cpc_usd" />
                  <SortHeader label="Position" sk="position" />
                  {!isClient && <th className="px-3 py-2.5 text-right font-semibold"></th>}
                </tr>
              </thead>
              <tbody>
                {visible.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="px-3 py-6 text-center text-slate-500">No keywords match &ldquo;{filter}&rdquo;</td>
                  </tr>
                ) : (
                  visible.map((k) => (
                    <tr key={k.id} className={`border-t border-white/[0.05] hover:bg-white/[0.02] ${k.focus ? "bg-amber-500/[0.04]" : ""}`}>
                      <td className="px-2 py-2.5">
                        {isClient ? (
                          k.focus ? <Star size={14} className="fill-amber-300 text-amber-300" /> : null
                        ) : (
                          <button
                            onClick={() => toggleFocus(k)}
                            disabled={needsMigration}
                            title={k.focus ? "Stop tracking this keyword" : "Make this a focus keyword"}
                            className="rounded-md p-1 hover:bg-amber-500/10 disabled:opacity-40"
                          >
                            <Star size={14} className={k.focus ? "fill-amber-300 text-amber-300" : "text-slate-600 hover:text-amber-300"} />
                          </button>
                        )}
                      </td>
                      <td className="px-3 py-2.5 font-medium text-slate-100">
                        {k.keyword}
                        {k.focus && !isClient && (
                          <input
                            defaultValue={k.target_url ?? ""}
                            onBlur={(e) => saveTarget(k, e.target.value)}
                            onKeyDown={(e) => { if (e.key === "Enter") (e.target as HTMLInputElement).blur(); }}
                            placeholder="Target page URL (optional): https://…"
                            className="mt-1.5 block w-full max-w-[360px] rounded-md border border-white/[0.08] bg-[#0b0e14] px-2 py-1 text-[11px] font-normal text-slate-300 placeholder:text-slate-600 focus:border-amber-500/50 focus:outline-none"
                          />
                        )}
                        {k.focus && isClient && k.target_url && <div className="mt-1 truncate text-[11px] font-normal text-slate-500">{k.target_url}</div>}
                      </td>
                      <td className="px-3 py-2.5 text-slate-400">
                        {SOURCE_LABEL[k.source] ?? k.source}
                        {k.context && k.source !== "manual" && <span className="text-slate-600"> &middot; {k.context}</span>}
                      </td>
                      <td className="px-3 py-2.5 text-right text-slate-300">{k.volume != null ? formatNumber(k.volume) : "—"}</td>
                      <td className="px-3 py-2.5 text-right text-slate-300">{k.difficulty != null ? k.difficulty : "—"}</td>
                      <td className="px-3 py-2.5 text-right text-slate-300">{k.cpc_usd != null ? `$${k.cpc_usd.toFixed(2)}` : "—"}</td>
                      <td className="px-3 py-2.5 text-right text-slate-300">{k.position != null ? `#${k.position}` : "—"}</td>
                      {!isClient && (
                      <td className="px-3 py-2.5 text-right">
                        <button onClick={() => remove(k.id)} className="rounded-md p-1 text-slate-500 hover:bg-rose-500/10 hover:text-rose-300" title="Remove">
                          <X size={12} />
                        </button>
                      </td>
                      )}
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
