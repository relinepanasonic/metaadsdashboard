"use client";

import { useCallback, useEffect, useState } from "react";
import { AlertTriangle, ChevronDown, Loader2, RefreshCw } from "lucide-react";

interface SiteStatus {
  siteId: string;
  label: string;
  domain: string;
  unused: number;
  live: boolean;
  warning: boolean;
  last: { at: string; status: string; inserted: number; error: string | null; detail: { message?: string; added?: { keyword: string; volume: number | null }[]; rejected?: { keyword: string; reason: string }[] } | null } | null;
  lastAdded: { at: string; inserted: number } | null;
}
interface Report { site: string; mode: string; message: string; added: { keyword: string; volume: number | null; difficulty: number | null; origin: string }[]; rejected: { keyword: string; reason: string }[] }

const when = (iso: string) => new Date(iso).toLocaleString("en-GB", { timeZone: "Asia/Jakarta", day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" });
const post = (body: object) => fetch("/api/seo/keyword-refill", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }).then((r) => r.json()).catch(() => ({ ok: false, error: "Network error" }));

// Is the blog autopilot about to run out of topics? Checked every Monday; this shows the last run and lets you run it now.
export default function KeywordRefillCard() {
  const [sites, setSites] = useState<SiteStatus[] | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState("");
  const [report, setReport] = useState<Report | null>(null);

  const load = useCallback(async () => {
    const j = await fetch("/api/seo/keyword-refill", { cache: "no-store" }).then((r) => r.json()).catch(() => ({ ok: false, error: "Network error" }));
    if (!j.ok) return setError(j.needsMigration ? "Run migration 0046_keyword_refill.sql in the Supabase SQL Editor to switch this on." : j.error || "Could not load.");
    setError("");
    setSites(j.sites);
  }, []);
  useEffect(() => { load(); }, [load]);

  async function run(siteId: string, dryRun: boolean) {
    setBusy(siteId + (dryRun ? "d" : "r"));
    setReport(null);
    const j = await post({ siteId, dryRun });
    setBusy("");
    if (j.report) setReport(j.report);
    else setError(j.error || "Run failed.");
    load();
  }

  if (!sites && !error) return null;
  if (sites && sites.length === 0) return null;

  return (
    <details className="group glass-panel p-4" open={sites?.some((s) => s.warning)}>
      <summary className="flex cursor-pointer list-none items-center gap-2 text-xs font-semibold text-slate-300">
        <ChevronDown size={14} className="transition-transform group-open:rotate-180" /> Keyword refill
        {sites?.some((s) => s.warning) && <span className="inline-flex items-center gap-1 rounded-full bg-rose-500/15 px-2 py-0.5 text-[10px] font-bold text-rose-300"><AlertTriangle size={11} /> pool almost empty</span>}
        <span className="font-normal text-slate-500">keeps the autopilot supplied with topics, once a month</span>
      </summary>
      {error && <div className="mt-3 rounded-lg bg-amber-500/10 px-3 py-2 text-[11px] text-amber-200">{error}</div>}
      <div className="mt-3 flex flex-col divide-y divide-white/[0.05]">
        {sites?.map((s) => (
          <div key={s.siteId} className="flex flex-wrap items-center gap-3 py-3 text-xs">
            <div className="min-w-[180px] flex-1">
              <div className="font-semibold text-slate-100">{s.domain}</div>
              <div className="text-[11px] text-slate-500">
                {s.last ? `Last check ${when(s.last.at)}: ${s.last.status}${s.last.inserted ? `, ${s.last.inserted} added` : ""}` : "Not checked yet"}
                {s.lastAdded ? ` · last top-up ${when(s.lastAdded.at)} (+${s.lastAdded.inserted})` : ""}
                {!s.live && " · reports only, saves nothing"}
              </div>
              {s.last?.status === "error" && <div className="text-[11px] text-rose-300">{s.last.error}</div>}
            </div>
            <div className={`rounded-lg px-3 py-1.5 text-center ${s.warning ? "bg-rose-500/15 text-rose-300" : "bg-white/[0.05] text-slate-200"}`}>
              <div className="text-lg font-black leading-none">{s.unused}</div>
              <div className="text-[10px] uppercase tracking-wider opacity-70">unused</div>
            </div>
            <button onClick={() => run(s.siteId, true)} disabled={busy !== ""} className="inline-flex items-center gap-1.5 rounded-lg bg-white/[0.06] px-3 py-1.5 text-[11px] font-semibold text-slate-200 hover:bg-white/[0.1] disabled:opacity-40">
              {busy === s.siteId + "d" && <Loader2 size={12} className="animate-spin" />} Dry run
            </button>
            <button onClick={() => run(s.siteId, false)} disabled={busy !== "" || !s.live} title={s.live ? "Check the pool and top it up now" : "This website only reports for now"} className="inline-flex items-center gap-1.5 rounded-lg bg-cyan-500/15 px-3 py-1.5 text-[11px] font-semibold text-cyan-300 hover:bg-cyan-500/25 disabled:opacity-40">
              {busy === s.siteId + "r" ? <Loader2 size={12} className="animate-spin" /> : <RefreshCw size={12} />} Run now
            </button>
          </div>
        ))}
      </div>
      {report && (
        <div className="mt-3 rounded-lg bg-white/[0.03] p-3 text-[11px] text-slate-300">
          <div className="mb-2 font-semibold text-slate-100">{report.message}</div>
          {report.added.length > 0 && <div className="mb-2">{report.added.map((a) => `${a.keyword} (${a.volume ?? "?"})`).join(" · ")}</div>}
          {report.rejected.length > 0 && <details><summary className="cursor-pointer text-slate-500">{report.rejected.length} rejected</summary><div className="mt-1 max-h-48 overflow-y-auto text-slate-500">{report.rejected.map((r) => <div key={r.keyword}>{r.keyword}: {r.reason}</div>)}</div></details>}
        </div>
      )}
    </details>
  );
}
