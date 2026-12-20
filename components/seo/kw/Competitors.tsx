"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowDown, ArrowUp, ArrowUpDown, Check, ExternalLink, Loader2, Plus, Search, X } from "lucide-react";
import { formatNumber } from "@/lib/format";
import { useSeoSite } from "@/components/seo/SeoSiteProvider";
import { Difficulty, api, btnGhost, btnPrimary, inputCls, norm } from "./shared";

interface Ranked { keyword: string; volume: number; difficulty: number; position: number; url: string }
interface Row { keyword: string; volume: number; difficulty: number; best: number; by: string[] }
type SortKey = "volume" | "difficulty" | "by";

const MIN_VOLUMES = [0, 50, 100, 500, 1000, 5000];
// Big platforms that rank for everything but are not a competitor you can learn from.
const PLATFORMS = /(^|\.)(shopee|tokopedia|lazada|blibli|bukalapak|tiktok|google|youtube|facebook|instagram|wikipedia|detik|kompas|liputan6|kumparan|tribunnews|cnbcindonesia|cnnindonesia|merdeka|idntimes|grid|brainly|quora|pinterest|olx|jd|zalora|alibaba|amazon|play\.google|apple|medium|wordpress|blogspot|scribd|threads|twitter|x|linkedin|reddit|telegram|whatsapp|spotify|netflix|github|stackoverflow|slideshare|academia|researchgate|canva|notion|shopify|wix|tripadvisor|traveloka|tiket|gojek|grab)\./;
const bare = (s: string) => s.trim().toLowerCase().replace(/^https?:\/\//, "").replace(/^www\./, "").replace(/\/.*$/, "");

// STEP 1: enter several competitors -> one merged list of what they rank for, highest volume first.
export default function Competitors({ siteId, inShortlist, onAdded, goNext }: { siteId: string; inShortlist: Set<string>; onAdded: () => void; goNext: () => void }) {
  const store = `kw-competitors:${siteId}`;
  const [domains, setDomains] = useState<string[]>([]);
  const [input, setInput] = useState("");
  const [results, setResults] = useState<Record<string, Ranked[]>>({});
  const [busy, setBusy] = useState<string[]>([]);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [limit, setLimit] = useState(100);
  const { selectedSite } = useSeoSite();
  const [found, setFound] = useState<{ domain: string; shared: number; keywords: number; traffic: number; from: string[] }[]>([]);
  const [finding, setFinding] = useState(false);
  const [findMsg, setFindMsg] = useState("");
  const [hidePlatforms, setHidePlatforms] = useState(true);
  const [dismissed, setDismissed] = useState<string[]>([]);
  useEffect(() => { try { setDismissed(JSON.parse(localStorage.getItem(`kw-dismissed:${siteId}`) || "[]")); } catch { setDismissed([]); } setFound([]); }, [siteId]);
  const dismiss = (d: string) => { const n = [...dismissed, d]; setDismissed(n); try { localStorage.setItem(`kw-dismissed:${siteId}`, JSON.stringify(n)); } catch {} };
  const [minVol, setMinVol] = useState(100);
  const [text, setText] = useState("");
  const [hideSaved, setHideSaved] = useState(true);
  const [sortKey, setSortKey] = useState<SortKey>("volume");
  const [asc, setAsc] = useState(false);
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [shown, setShown] = useState(100);
  const [saving, setSaving] = useState(false);
  const [done, setDone] = useState(0);

  const aboutKey = `kw-about:${siteId}`, removedKey = `kw-removed:${siteId}`, resultsKey = `kw-results:${siteId}`;
  const resRef = useRef<Record<string, Ranked[]>>({});
  const stampRef = useRef<Record<string, number>>({});
  const [stamps, setStamps] = useState<Record<string, number>>({});
  const [about, setAbout] = useState("");
  const [removed, setRemoved] = useState<Set<string>>(new Set());
  const [showRemoved, setShowRemoved] = useState(false);
  const [cleaning, setCleaning] = useState(false);
  const [cleanMsg, setCleanMsg] = useState("");

  useEffect(() => {
    try { setDomains(JSON.parse(localStorage.getItem(store) || "[]")); } catch { setDomains([]); }
    try { setAbout(localStorage.getItem(aboutKey) || ""); setRemoved(new Set(JSON.parse(localStorage.getItem(removedKey) || "[]"))); } catch { setRemoved(new Set()); }
    try {
      const saved = JSON.parse(localStorage.getItem(resultsKey) || "{}") as Record<string, { at: number; keywords: Ranked[] }>;
      const r: Record<string, Ranked[]> = {}, s: Record<string, number> = {};
      for (const [d, v] of Object.entries(saved)) { r[d] = v.keywords; s[d] = v.at; }
      resRef.current = r; stampRef.current = s; setResults(r); setStamps(s);
    } catch { resRef.current = {}; stampRef.current = {}; setResults({}); setStamps({}); }
    setPicked(new Set()); setCleanMsg("");
  }, [store, aboutKey, removedKey, resultsKey]);
  // Keep every competitor lookup (with its date) so it is still here after a refresh.
  function saveResults() {
    const out: Record<string, { at: number; keywords: Ranked[] }> = {};
    for (const [d, k] of Object.entries(resRef.current)) out[d] = { at: stampRef.current[d] ?? Date.now(), keywords: k };
    try { localStorage.setItem(resultsKey, JSON.stringify(out)); } catch {}
  }
  const saveRemoved = (s: Set<string>) => { setRemoved(s); try { localStorage.setItem(removedKey, JSON.stringify([...s])); } catch {} };
  const saveAbout = (v: string) => { setAbout(v); try { localStorage.setItem(aboutKey, v); } catch {} };

  // Ask the AI which keywords have nothing to do with this website, then hide them.
  async function cleanUp() {
    setCleaning(true); setCleanMsg("");
    const todo = merged.filter((k) => k.volume >= minVol && !removed.has(norm(k.keyword)) && !inShortlist.has(norm(k.keyword))).sort((a, b) => b.volume - a.volume);
    const batches: string[][] = [];
    for (let i = 0; i < todo.length; i += 150) batches.push(todo.slice(i, i + 150).map((k) => k.keyword));
    const out = new Set(removed);
    let failed = "";
    let i = 0;
    const worker = async () => {
      while (i < batches.length) {
        const b = batches[i++];
        const r = await api<{ unrelated: string[] }>("/api/seo/research/relevance", "POST", { about, keywords: b });
        if (r.ok) r.unrelated.forEach((k) => out.add(norm(k))); else failed = r.error || "Failed";
      }
    };
    await Promise.all([worker(), worker(), worker()]);
    saveRemoved(out);
    setCleaning(false);
    setCleanMsg(failed ? failed : `Removed ${out.size - removed.size} unrelated keywords.`);
  }
  const persist = (d: string[]) => { setDomains(d); try { localStorage.setItem(store, JSON.stringify(d)); } catch {} };

  // Asks DataForSEO which websites rank for the same keywords as your site and as the competitors you already know.
  async function findSimilar() {
    const seeds = [...new Set([...(selectedSite && !selectedSite.parent_site_id ? [bare(selectedSite.domain)] : []), ...domains])].slice(0, 6);
    setFinding(true);
    setFindMsg("");
    const out = new Map<string, { domain: string; shared: number; keywords: number; traffic: number; from: string[] }>();
    for (const seed of seeds) {
      const j = await fetch(`/api/seo/research/competitors?domain=${encodeURIComponent(seed)}`, { cache: "no-store" }).then((r) => r.json()).catch(() => ({ ok: false }));
      for (const c of (j.competitors ?? []) as { domain: string; intersections: number; organicKeywords: number; organicTrafficEst: number }[]) {
        const d = bare(c.domain);
        if (domains.includes(d) || dismissed.includes(d) || d === bare(selectedSite?.domain ?? "")) continue;
        const cur = out.get(d) ?? { domain: d, shared: 0, keywords: c.organicKeywords, traffic: c.organicTrafficEst, from: [] };
        cur.shared += c.intersections;
        cur.from.push(seed);
        out.set(d, cur);
      }
    }
    setFinding(false);
    const list = [...out.values()].sort((a, b) => b.from.length - a.from.length || b.shared - a.shared).slice(0, 15);
    setFound(list);
    setFindMsg(list.length ? "" : "Nothing new found. Try again after adding more competitors.");
  }

  function addDomains() {
    const next = input.split(/[\s,;]+/).map(bare).filter((d) => d.includes(".") && !domains.includes(d));
    if (next.length) persist([...domains, ...next]);
    setInput("");
  }

  async function run(force = false) {
    const todo = domains.filter((d) => force || !results[d]);
    setErrors({});
    let i = 0;
    const worker = async () => {
      while (i < todo.length) {
        const d = todo[i++];
        setBusy((b) => [...b, d]);
        const r = await api<{ keywords: Ranked[] }>(`/api/seo/research/ranked-keywords?domain=${encodeURIComponent(d)}&limit=${limit}`, "GET");
        setBusy((b) => b.filter((x) => x !== d));
        if (r.ok) {
          resRef.current = { ...resRef.current, [d]: r.keywords }; stampRef.current = { ...stampRef.current, [d]: Date.now() };
          setResults(resRef.current); setStamps(stampRef.current); saveResults();
        } else setErrors((p) => ({ ...p, [d]: r.error || "Failed" }));
      }
    };
    await Promise.all([worker(), worker()]);
  }

  const merged = useMemo(() => {
    const m = new Map<string, Row>();
    for (const [d, list] of Object.entries(results)) {
      for (const k of list) {
        const key = norm(k.keyword);
        const cur = m.get(key);
        if (!cur) m.set(key, { keyword: k.keyword, volume: k.volume, difficulty: k.difficulty, best: k.position, by: [d] });
        else { cur.by.push(d); cur.volume = Math.max(cur.volume, k.volume); cur.best = Math.min(cur.best, k.position); }
      }
    }
    return [...m.values()];
  }, [results]);

  const rows = useMemo(() => {
    const q = norm(text);
    const r = merged.filter((k) => k.volume >= minVol && (!q || norm(k.keyword).includes(q)) && !(hideSaved && inShortlist.has(norm(k.keyword))) && removed.has(norm(k.keyword)) === showRemoved);
    const val = (k: Row) => (sortKey === "by" ? k.by.length : k[sortKey]);
    return r.sort((a, b) => (asc ? val(a) - val(b) : val(b) - val(a)) || b.volume - a.volume);
  }, [merged, minVol, text, hideSaved, inShortlist, sortKey, asc, removed, showRemoved]);

  const sortBy = (k: SortKey) => { if (sortKey === k) setAsc((a) => !a); else { setSortKey(k); setAsc(false); } };
  const Th = ({ k, label }: { k: SortKey; label: string }) => (
    <th className="px-3 py-2.5 text-right font-semibold">
      <button onClick={() => sortBy(k)} className={`inline-flex items-center gap-1 hover:text-slate-200 ${sortKey === k ? "text-slate-200" : ""}`}>
        {label}{sortKey === k ? asc ? <ArrowUp size={10} /> : <ArrowDown size={10} /> : <ArrowUpDown size={10} className="opacity-40" />}
      </button>
    </th>
  );

  const visible = rows.slice(0, shown);
  const allPicked = visible.length > 0 && visible.every((k) => picked.has(norm(k.keyword)));
  const toggle = (k: string) => setPicked((p) => { const n = new Set(p); n.has(k) ? n.delete(k) : n.add(k); return n; });

  async function addPicked() {
    const list = merged.filter((k) => picked.has(norm(k.keyword)));
    setSaving(true);
    let n = 0;
    for (const k of list) {
      const r = await api("/api/seo/keywords/saved", "POST", { siteId, keyword: k.keyword, volume: k.volume, difficulty: k.difficulty, position: k.best, source: "ranked", context: k.by.join(", ") });
      if (r.ok) n++;
    }
    setSaving(false); setPicked(new Set()); setDone(n); onAdded();
  }

  const loaded = Object.keys(results).length;
  const oldest = Math.max(0, ...Object.keys(results).map((d) => Math.floor((Date.now() - (stamps[d] ?? Date.now())) / 86400000)));
  const ageLabel = (days: number) => (days <= 0 ? "today" : days === 1 ? "yesterday" : `${days} days ago`);

  return (
    <div className="flex flex-col gap-4">
      <div className="glass-panel p-4 sm:p-5">
        <div className="mb-1 text-sm font-semibold text-slate-100">Which competitors do you want to learn from?</div>
        <p className="mb-3 text-xs text-slate-500">Add several competitor websites. We list every keyword they rank for, merged, highest volume first.</p>
        <div className="flex flex-wrap gap-2">
          <input value={input} onChange={(e) => setInput(e.target.value)} onKeyDown={(e) => e.key === "Enter" && addDomains()} placeholder="competitor1.com, competitor2.com …" className={`${inputCls} min-w-[260px] flex-1 !py-2.5 !text-sm`} />
          <button onClick={addDomains} disabled={!input.trim()} className={btnGhost}><Plus size={13} /> Add</button>
        </div>
        {domains.length > 0 && (
          <div className="mt-3"><div className="mb-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-500">Your competitors ({domains.length})</div><div className="flex flex-wrap items-center gap-2">
            {domains.map((d) => (
              <span key={d} className="inline-flex items-center gap-1.5 rounded-full border border-white/[0.1] bg-white/[0.04] py-1 pl-3 pr-1.5 text-xs text-slate-200">
                {busy.includes(d) ? <Loader2 size={11} className="animate-spin text-cyan-300" /> : results[d] ? <Check size={11} className="text-emerald-400" /> : null}
                <a href={`https://${d}`} target="_blank" rel="noopener noreferrer" className="hover:text-cyan-300 hover:underline">{d}</a>{results[d] && <span className="text-slate-500">· {results[d].length} · {ageLabel(Math.floor((Date.now() - (stamps[d] ?? Date.now())) / 86400000))}</span>}
                {errors[d] && <span className="text-rose-300" title={errors[d]}>· failed</span>}
                <button onClick={() => { persist(domains.filter((x) => x !== d)); const n = { ...resRef.current }; delete n[d]; resRef.current = n; setResults(n); saveResults(); }} className="rounded-full p-0.5 text-slate-500 hover:bg-white/10 hover:text-slate-200"><X size={11} /></button>
              </span>
            ))}
          </div></div>
        )}
        <div className="mt-3 flex flex-wrap items-center gap-3">
          <button onClick={findSimilar} disabled={finding} className={btnGhost}>{finding ? <Loader2 size={13} className="animate-spin" /> : <Search size={13} />} Find similar websites</button>
          <span className="text-[11px] text-slate-600">Indonesia, Bahasa Indonesia only. One paid lookup per website checked (about 1 to 2 US cents).</span>
          <label className="flex items-center gap-1.5 text-[11px] text-slate-400"><input type="checkbox" checked={hidePlatforms} onChange={(e) => setHidePlatforms(e.target.checked)} className="accent-cyan-400" /> Hide marketplaces, media and big platforms</label>
          {dismissed.length > 0 && <button onClick={() => { setDismissed([]); try { localStorage.removeItem(`kw-dismissed:${siteId}`); } catch {} }} className="text-[11px] text-slate-500 hover:text-slate-300">Restore {dismissed.length} dismissed</button>}
          {findMsg && <span className="text-[11px] text-amber-300">{findMsg}</span>}
        </div>
        {found.filter((f) => !dismissed.includes(f.domain) && !(hidePlatforms && PLATFORMS.test(f.domain + "."))).length > 0 && (
          <div className="mt-3 rounded-lg border border-cyan-400/20 bg-cyan-500/[0.04] p-3">
            <div className="mb-2 text-xs font-semibold text-slate-200">Websites that rank for the same things <span className="font-normal text-slate-500">· check each one is a real competitor, then add it</span></div>
            <div className="flex flex-col divide-y divide-white/[0.05]">
              {found.filter((f) => !dismissed.includes(f.domain) && !(hidePlatforms && PLATFORMS.test(f.domain + "."))).map((f) => (
                <div key={f.domain} className="flex flex-wrap items-center gap-3 py-2 text-xs">
                  <a href={`https://${f.domain}`} target="_blank" rel="noopener noreferrer" className="inline-flex min-w-[160px] flex-1 items-center gap-1.5 font-semibold text-slate-100 hover:text-cyan-300 hover:underline">{f.domain}<ExternalLink size={11} className="shrink-0 text-slate-500" /></a>
                  <span className="text-slate-400">{formatNumber(f.shared)} shared keywords</span>
                  <span className="text-slate-500">~{formatNumber(f.traffic)} visits/mo</span>
                  {f.from.length > 1 && <span className="rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10px] font-bold text-emerald-300">found {f.from.length}×</span>}
                  <button onClick={() => { persist([...domains, f.domain]); setFound((x) => x.filter((y) => y.domain !== f.domain)); }} className="rounded-lg bg-cyan-500/15 px-3 py-1 text-[11px] font-semibold text-cyan-300 hover:bg-cyan-500/25"><Plus size={11} className="mr-1 inline" />Add</button>
                  <button onClick={() => dismiss(f.domain)} title="Not a competitor: never show again" className="rounded-full p-1 text-slate-500 hover:bg-white/10 hover:text-slate-200"><X size={12} /></button>
                </div>
              ))}
            </div>
          </div>
        )}
          <div className="mt-4 rounded-lg border border-white/[0.08] bg-white/[0.02] p-3">
            <div className="mb-1 text-xs font-semibold text-slate-200">Describe your website (used to remove unrelated keywords)</div>
            <p className="mb-2 text-[11px] text-slate-500">Competitors often rank for unrelated things. Say what this website sells, then use "Remove unrelated" once the keywords are loaded. You can also remove single rows with the X.</p>
            <div className="flex flex-wrap items-center gap-2">
              <input value={about} onChange={(e) => saveAbout(e.target.value)} placeholder="e.g. We sell Panasonic water heaters and home appliances in Indonesia" className={`${inputCls} min-w-[260px] flex-1`} />
              <button onClick={cleanUp} disabled={cleaning || !about.trim() || loaded === 0} className={btnPrimary}>{cleaning ? <Loader2 size={13} className="animate-spin" /> : <X size={13} />} Remove unrelated</button>
            </div>
            {cleanMsg && <div className="mt-2 text-[11px] text-emerald-300">{cleanMsg}</div>}
            {removed.size > 0 && (
              <div className="mt-2 flex items-center gap-3 text-[11px] text-slate-500">
                {removed.size} removed
                <button onClick={() => setShowRemoved((v) => !v)} className="text-cyan-300 hover:underline">{showRemoved ? "Back to the list" : "Show removed"}</button>
                <button onClick={() => { saveRemoved(new Set()); setShowRemoved(false); }} className="hover:text-slate-300">Restore all</button>
              </div>
            )}
          </div>
        <div className="mt-4 flex flex-wrap items-center gap-3">
          <button onClick={() => run()} disabled={busy.length > 0 || domains.every((d) => results[d])} className={btnPrimary}>
            {busy.length > 0 ? <Loader2 size={13} className="animate-spin" /> : <Search size={13} />} Get keywords from {domains.filter((d) => !results[d]).length || domains.length || ""} competitor{domains.length === 1 ? "" : "s"}
          </button>
          <label className="flex items-center gap-2 text-[11px] text-slate-400">Keywords per competitor
            <select value={limit} onChange={(e) => setLimit(Number(e.target.value))} className="rounded-md border border-white/[0.12] bg-[#0b0e14] px-2 py-1 text-xs text-slate-200">{[50, 100, 200].map((n) => <option key={n} value={n}>{n}</option>)}</select>
          </label>
          <span className="text-[11px] text-slate-600">Each competitor is one paid DataForSEO lookup (about 1 to 2 US cents).</span>
        </div>
        {loaded > 0 && (
          <div className={`mt-3 flex flex-wrap items-center gap-3 rounded-lg border px-3 py-2 text-[11px] ${oldest > 30 ? "border-amber-400/30 bg-amber-500/[0.06] text-amber-200" : "border-white/[0.08] text-slate-400"}`}>
            <span>Last researched: <b>{ageLabel(oldest)}</b> (saved, still here after a refresh).{oldest > 30 && " This is getting old: the market may have changed, so consider updating."}</span>
            <button onClick={() => run(true)} disabled={busy.length > 0} className="ml-auto font-semibold text-cyan-300 hover:underline disabled:opacity-50">Update all (new lookup)</button>
          </div>
        )}
        {Object.entries(errors).map(([d, e]) => <div key={d} className="mt-2 text-xs text-rose-300">{d}: {e}</div>)}
      </div>

      {loaded > 0 && (
        <div className="glass-panel p-4 sm:p-5">
          <div className="mb-4 flex flex-wrap items-center gap-3">
            <div className="text-sm font-semibold text-slate-100">{rows.length.toLocaleString()} keywords <span className="font-normal text-slate-500">from {loaded} competitor{loaded === 1 ? "" : "s"}</span></div>
            <div className="relative ml-auto w-full sm:w-56">
              <Search size={13} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-500" />
              <input value={text} onChange={(e) => setText(e.target.value)} placeholder="Filter keywords…" className={`${inputCls} pl-8`} />
            </div>
            <label className="flex items-center gap-2 text-[11px] text-slate-400">Min. searches / mo
              <select value={minVol} onChange={(e) => setMinVol(Number(e.target.value))} className="rounded-md border border-white/[0.12] bg-[#0b0e14] px-2 py-1.5 text-xs text-slate-200">{MIN_VOLUMES.map((n) => <option key={n} value={n}>{n === 0 ? "Any" : `${formatNumber(n)}+`}</option>)}</select>
            </label>
            <label className="flex cursor-pointer items-center gap-2 text-[11px] text-slate-400"><input type="checkbox" checked={hideSaved} onChange={(e) => setHideSaved(e.target.checked)} className="accent-cyan-400" /> Hide ones already in my shortlist</label>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[680px] border-collapse text-xs">
              <thead>
                <tr className="text-left text-[10px] uppercase tracking-wider text-slate-500">
                  <th className="w-8 px-2 py-2.5"><input type="checkbox" checked={allPicked} onChange={() => setPicked((p) => { const n = new Set(p); visible.forEach((k) => allPicked ? n.delete(norm(k.keyword)) : n.add(norm(k.keyword))); return n; })} className="accent-cyan-400" aria-label="Select all shown" /></th>
                  <th className="px-3 py-2.5 font-semibold">Keyword</th>
                  <Th k="volume" label="Searches / mo" />
                  <Th k="difficulty" label="Difficulty" />
                  <Th k="by" label="Competitors" />
                  <th className="px-3 py-2.5 text-right font-semibold">Best rank</th>
                  <th className="w-8 px-2 py-2.5" />
                </tr>
              </thead>
              <tbody>
                {visible.length === 0 && <tr><td colSpan={7} className="px-3 py-8 text-center text-slate-500">No keywords match these filters. Try a lower minimum volume.</td></tr>}
                {visible.map((k) => {
                  const key = norm(k.keyword), on = picked.has(key), already = inShortlist.has(key);
                  return (
                    <tr key={key} onClick={() => !already && toggle(key)} className={`border-t border-white/[0.05] ${already ? "opacity-50" : "cursor-pointer hover:bg-white/[0.03]"} ${on ? "bg-cyan-500/[0.07]" : ""}`}>
                      <td className="px-2 py-2.5"><input type="checkbox" checked={on} disabled={already} onChange={() => toggle(key)} onClick={(e) => e.stopPropagation()} className="accent-cyan-400" /></td>
                      <td className="px-3 py-2.5 font-medium text-slate-100">{k.keyword}{already && <span className="ml-2 text-[10px] font-normal text-emerald-400">in shortlist</span>}</td>
                      <td className="px-3 py-2.5 text-right font-semibold text-slate-100">{formatNumber(k.volume)}</td>
                      <td className="px-3 py-2.5 text-right"><Difficulty d={k.difficulty} /></td>
                      <td className="px-3 py-2.5 text-right text-slate-300" title={k.by.join(", ")}>{k.by.length}{k.by.length > 1 && <span className="text-emerald-400"> ★</span>}</td>
                      <td className="px-3 py-2.5 text-right text-slate-400">#{k.best}</td>
                      <td className="px-2 py-2.5 text-right">
                        <button title={showRemoved ? "Restore" : "Remove from list"} onClick={(e) => { e.stopPropagation(); const n = new Set(removed); showRemoved ? n.delete(key) : n.add(key); saveRemoved(n); setPicked((p) => { const q = new Set(p); q.delete(key); return q; }); }} className="rounded p-1 text-slate-600 hover:bg-white/10 hover:text-rose-300">{showRemoved ? <Plus size={12} /> : <X size={12} />}</button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          {rows.length > shown && <button onClick={() => setShown((n) => n + 100)} className="mt-3 w-full rounded-lg border border-white/[0.08] py-2 text-xs font-semibold text-slate-400 hover:bg-white/[0.05]">Show 100 more ({rows.length - shown} left)</button>}
        </div>
      )}

      {(picked.size > 0 || done > 0) && (
        <div className="sticky bottom-4 z-20 flex flex-wrap items-center gap-3 rounded-xl border border-cyan-400/30 bg-[#0b1220]/95 px-5 py-3 shadow-2xl backdrop-blur">
          {picked.size > 0 ? (
            <>
              <span className="text-xs text-slate-300"><b className="text-cyan-300">{picked.size}</b> selected</span>
              <button onClick={() => setPicked(new Set())} className="text-xs text-slate-500 hover:text-slate-300">Clear</button>
              <button onClick={() => { saveRemoved(new Set([...removed, ...picked])); setPicked(new Set()); }} className="text-xs text-rose-300 hover:underline">Remove {picked.size} from list</button>
              <button onClick={addPicked} disabled={saving} className={`${btnPrimary} ml-auto`}>{saving ? <Loader2 size={13} className="animate-spin" /> : <Plus size={13} />} Add {picked.size} to my shortlist</button>
            </>
          ) : (
            <>
              <span className="text-xs text-emerald-300"><Check size={13} className="mr-1 inline" />{done} keyword{done === 1 ? "" : "s"} added to your shortlist.</span>
              <button onClick={goNext} className={`${btnPrimary} ml-auto`}>Next: Shortlist</button>
            </>
          )}
        </div>
      )}
    </div>
  );
}
