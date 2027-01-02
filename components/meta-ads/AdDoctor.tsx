"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Activity,
  AlertTriangle,
  Bot,
  CheckCircle2,
  Flame,
  Loader2,
  PauseCircle,
  PlayCircle,
  RefreshCw,
  Save,
  ShieldCheck,
  Sliders,
  TrendingUp,
} from "lucide-react";
import { useWorkspace } from "@/components/WorkspaceProvider";
import CustomSelect from "@/components/CustomSelect";
import MoneyInput from "@/components/MoneyInput";
import { formatIDR, formatNumber } from "@/lib/format";
import type { AdDiagnosis, DiagnosedAd, WorkspaceAdTarget } from "@/lib/services/metaAdDoctor";

interface ActionLogRow {
  id: string;
  object_name: string;
  action_type: string;
  reason: string;
  mode: string;
  acted_by: string;
  created_at: string;
}

const DIAG_STYLE: Record<AdDiagnosis, { cls: string }> = {
  winner: { cls: "bg-emerald-500/15 text-emerald-300 ring-1 ring-emerald-400/35" },
  bleeder: { cls: "bg-rose-500/15 text-rose-300 ring-1 ring-rose-400/35" },
  fatigued: { cls: "bg-amber-500/15 text-amber-300 ring-1 ring-amber-400/35" },
  hook_problem: { cls: "bg-yellow-500/15 text-yellow-200 ring-1 ring-yellow-400/30" },
  offer_problem: { cls: "bg-fuchsia-500/15 text-fuchsia-300 ring-1 ring-fuchsia-400/30" },
  learning: { cls: "bg-cyan-500/15 text-cyan-300" },
  paused: { cls: "bg-white/[0.06] text-slate-500" },
};

const DATE_OPTIONS = [
  { value: "last_3d", label: "Last 3 days" },
  { value: "last_7d", label: "Last 7 days" },
  { value: "last_14d", label: "Last 14 days" },
  { value: "last_30d", label: "Last 30 days" },
];

const inputCls =
  "w-full rounded-lg border border-white/[0.12] bg-[#0b0e14] px-3 py-2 text-xs text-slate-100 placeholder:text-slate-600 focus:border-cyan-500/50 focus:outline-none";
const labelCls = "mb-1 block text-[10px] font-semibold uppercase tracking-wider text-slate-500";

export default function AdDoctor() {
  const ws = useWorkspace();
  const [preset, setPreset] = useState("last_7d");
  const [ads, setAds] = useState<DiagnosedAd[]>([]);
  const [logs, setLogs] = useState<ActionLogRow[]>([]);
  const [needsMigration, setNeedsMigration] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [toast, setToast] = useState<{ ok: boolean; text: string } | null>(null);
  const [showTargets, setShowTargets] = useState(false);
  const [savingTargets, setSavingTargets] = useState(false);
  const [actingId, setActingId] = useState<string | null>(null);
  const [diagFilter, setDiagFilter] = useState<"all" | "actionable" | "winner" | "bleeder" | "creative">("all");

  // Editable target form state
  const [targetCpa, setTargetCpa] = useState("20000");
  const [minRoas, setMinRoas] = useState("3.0");
  const [killMult, setKillMult] = useState("2.0");
  const [maxFreq, setMaxFreq] = useState("3.5");
  const [scalePct, setScalePct] = useState("20");
  const [minHook, setMinHook] = useState("25");
  const [minCtr, setMinCtr] = useState("1.2");
  const [autoExecute, setAutoExecute] = useState(false);

  const clientId = ws.workspaceId;
  const clientName = ws.workspace?.name ?? "";

  const load = useCallback(async () => {
    if (ws.loading) return;
    setLoading(true);
    setError("");
    try {
      const p = new URLSearchParams({ preset });
      if (clientId) p.set("clientId", clientId);
      if (clientName) p.set("clientName", clientName);
      const res = await fetch(`/api/meta/ad-doctor?${p}`, { cache: "no-store" }).then((r) => r.json());
      if (!res.ok) throw new Error(res.error || "Failed to load Ad Doctor");
      setAds((res.ads ?? []) as DiagnosedAd[]);
      setLogs((res.logs ?? []) as ActionLogRow[]);
      setNeedsMigration(Boolean(res.needsMigration));
      const t = res.target as WorkspaceAdTarget | undefined;
      if (t) {
        setTargetCpa(String(t.target_cpa_idr));
        setMinRoas(String(t.min_roas));
        setKillMult(String(t.kill_spend_multiplier));
        setMaxFreq(String(t.max_frequency));
        setScalePct(String(t.scale_step_pct));
        setMinHook(String(t.min_hook_rate));
        setMinCtr(String(t.min_ctr));
        setAutoExecute(Boolean(t.auto_execute));
      }
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }, [ws.loading, preset, clientId, clientName]);

  useEffect(() => {
    load();
  }, [load]);

  async function saveTargets(overrideAuto?: boolean) {
    if (!clientId) return;
    setSavingTargets(true);
    setToast(null);
    const nextAuto = overrideAuto ?? autoExecute;
    try {
      const res = await fetch("/api/meta/ad-doctor", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          client_id: clientId,
          client_name: clientName,
          target_cpa_idr: Number(targetCpa) || 20000,
          min_roas: Number(minRoas) || 3,
          kill_spend_multiplier: Number(killMult) || 2,
          max_frequency: Number(maxFreq) || 3.5,
          scale_step_pct: Number(scalePct) || 20,
          min_hook_rate: Number(minHook) || 25,
          min_ctr: Number(minCtr) || 1.2,
          auto_execute: nextAuto,
        }),
      }).then((r) => r.json());
      if (!res.ok) throw new Error(res.error || "Could not save targets");
      setAutoExecute(nextAuto);
      setToast({
        ok: true,
        text: `Saved KPI rules for ${clientName} (${nextAuto ? "Auto-Pilot ON — runs daily at 09:00 WIB" : "Approval Mode — manual 1-click approve"}).`,
      });
      await load();
    } catch (e) {
      setToast({ ok: false, text: (e as Error).message });
    } finally {
      setSavingTargets(false);
    }
  }

  async function executeAction(ad: DiagnosedAd, action: "PAUSE_AD" | "ACTIVATE_AD" | "SCALE_BUDGET") {
    const isScale = action === "SCALE_BUDGET";
    const rec = ad.recommendation;
    const objectId = isScale ? rec?.objectId ?? ad.adsetId : ad.id;
    const objectName = isScale ? ad.adsetName || ad.campaignName : ad.name;

    const confirmText =
      action === "PAUSE_AD"
        ? `Pause ad "${ad.name}" in Meta Ads right now?`
        : action === "ACTIVATE_AD"
          ? `Turn ON ad "${ad.name}" in Meta Ads right now?`
          : `Increase daily budget of "${objectName}" from ${formatIDR(rec?.currentBudget ?? 0)} to ${formatIDR(rec?.proposedBudget ?? 0)} (+${scalePct}%)?`;

    if (!window.confirm(confirmText)) return;

    setActingId(ad.id);
    setToast(null);
    try {
      const res = await fetch("/api/meta/ad-doctor", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action,
          objectId,
          objectName,
          adAccountId: ad.accountId,
          clientId,
          clientName,
          currentBudget: rec?.currentBudget,
          newDailyBudget: rec?.proposedBudget,
          reason: rec?.reason ?? `Manual ${action}`,
        }),
      }).then((r) => r.json());
      if (!res.ok) throw new Error(res.error || "Meta action failed");
      setToast({
        ok: true,
        text:
          action === "PAUSE_AD"
            ? `Paused "${ad.name}" in Meta Ads.`
            : action === "ACTIVATE_AD"
              ? `Activated "${ad.name}" in Meta Ads.`
              : `Scaled "${objectName}" to ${formatIDR(rec?.proposedBudget ?? 0)}/day.`,
      });
      await load();
    } catch (e) {
      setToast({ ok: false, text: (e as Error).message });
    } finally {
      setActingId(null);
    }
  }

  const summary = useMemo(() => {
    const winners = ads.filter((a) => a.diagnosis === "winner");
    const bleeders = ads.filter((a) => a.diagnosis === "bleeder" || a.diagnosis === "fatigued");
    const creativeIssues = ads.filter((a) => a.diagnosis === "hook_problem" || a.diagnosis === "offer_problem");
    const actionable = ads.filter((a) => a.recommendation !== null);
    const totalSpend = ads.reduce((s, a) => s + a.spend, 0);
    return { winners, bleeders, creativeIssues, actionable, totalSpend };
  }, [ads]);

  const visibleAds = useMemo(() => {
    if (diagFilter === "actionable") return summary.actionable;
    if (diagFilter === "winner") return summary.winners;
    if (diagFilter === "bleeder") return summary.bleeders;
    if (diagFilter === "creative") return summary.creativeIssues;
    return ads;
  }, [ads, diagFilter, summary]);

  return (
    <div className="flex flex-col gap-5">
      {/* Top Controls Bar */}
      <div className="glass-panel flex flex-wrap items-center gap-3 p-3.5">
        <div className="flex items-center gap-2 text-xs">
          <Activity size={15} className="text-cyan-400" />
          <span className="font-bold text-white">{clientName || "All Workspaces"}</span>
          <span className="text-slate-500">·</span>
          <span className="text-slate-400">
            Target CPA: <strong className="text-cyan-300">{formatIDR(Number(targetCpa) || 20000)}</strong>
          </span>
        </div>

        <button
          type="button"
          onClick={() => {
            if (!autoExecute && !window.confirm(`Turn ON Auto-Pilot for ${clientName}?\n\nEvery morning at 09:00 WIB, the system will automatically PAUSE bleeders (≥ ${killMult}× target CPA with 0 results) and SCALE winners by +${scalePct}%.`)) return;
            saveTargets(!autoExecute);
          }}
          disabled={savingTargets || needsMigration || !clientId}
          className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold transition-all disabled:opacity-40 ${
            autoExecute
              ? "bg-emerald-500/20 text-emerald-300 ring-1 ring-emerald-400/40"
              : "bg-amber-500/15 text-amber-200 ring-1 ring-amber-400/30"
          }`}
        >
          {autoExecute ? <Bot size={13} /> : <ShieldCheck size={13} />}
          {autoExecute ? "Auto-Pilot: ON" : "Mode: Approval (Safe)"}
        </button>

        <div className="ml-auto flex flex-wrap items-center gap-2">
          <CustomSelect size="sm" className="min-w-[130px]" value={preset} onChange={setPreset} options={DATE_OPTIONS} />
          <button
            type="button"
            onClick={() => setShowTargets((v) => !v)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-white/[0.1] bg-white/[0.04] px-3 py-2 text-xs font-semibold text-slate-200 hover:bg-white/[0.08]"
          >
            <Sliders size={13} /> Rules &amp; Targets
          </button>
          <button
            type="button"
            onClick={load}
            disabled={loading}
            className="inline-flex items-center gap-1.5 rounded-lg bg-cyan-500/15 px-3 py-2 text-xs font-semibold text-cyan-200 hover:bg-cyan-500/25 disabled:opacity-40"
          >
            <RefreshCw size={13} className={loading ? "animate-spin" : ""} /> Refresh
          </button>
        </div>
      </div>

      {needsMigration && (
        <div className="glass-panel flex items-start gap-3 p-4 text-xs text-amber-200" style={{ boxShadow: "inset 0 0 0 1px rgba(251,191,36,0.35)" }}>
          <AlertTriangle size={16} className="mt-0.5 shrink-0 text-amber-400" />
          <span>
            Run <strong>supabase/migrations/0041_meta_ad_doctor.sql</strong> in Supabase SQL Editor to save per-workspace KPI targets &amp; Auto-Pilot logs. Diagnostics still work live below!
          </span>
        </div>
      )}

      {toast && (
        <div className={`flex items-center gap-2 rounded-xl px-4 py-3 text-xs ${toast.ok ? "bg-emerald-500/10 text-emerald-300" : "bg-rose-500/10 text-rose-300"}`}>
          {toast.ok ? <CheckCircle2 size={14} /> : <AlertTriangle size={14} />}
          <span>{toast.text}</span>
        </div>
      )}

      {error && <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-4 text-xs text-rose-200">{error}</div>}

      {/* Collapsible Rules & Targets Panel */}
      {showTargets && (
        <section className="glass-panel p-5" style={{ boxShadow: "inset 0 0 0 1px rgba(34,211,238,0.25)" }}>
          <div className="mb-4 flex items-center justify-between">
            <div>
              <h2 className="text-sm font-black text-white">KPI Targets &amp; Automation Rules · {clientName}</h2>
              <p className="text-xs text-slate-500">These rules power both the Ad Doctor diagnosis badges and Auto-Pilot.</p>
            </div>
            <button
              type="button"
              onClick={() => saveTargets()}
              disabled={savingTargets || needsMigration}
              className="inline-flex items-center gap-1.5 rounded-lg bg-cyan-500/20 px-4 py-2 text-xs font-bold text-cyan-200 hover:bg-cyan-500/30 disabled:opacity-40"
            >
              {savingTargets ? <Loader2 size={13} className="animate-spin" /> : <Save size={13} />} Save Rules
            </button>
          </div>
          <div className="grid gap-3 sm:grid-cols-4">
            <div>
              <span className={labelCls}>Target CPA / Lead (Rp)</span>
              <MoneyInput value={targetCpa} onChange={setTargetCpa} className={inputCls} />
            </div>
            <div>
              <span className={labelCls}>Target Min ROAS (Sales)</span>
              <input type="number" step="0.1" value={minRoas} onChange={(e) => setMinRoas(e.target.value)} className={inputCls} />
            </div>
            <div>
              <span className={labelCls}>Kill Rule (× Target CPA, 0 res)</span>
              <input type="number" step="0.5" value={killMult} onChange={(e) => setKillMult(e.target.value)} className={inputCls} />
            </div>
            <div>
              <span className={labelCls}>Safe Scale Step (%)</span>
              <input type="number" min={5} max={30} value={scalePct} onChange={(e) => setScalePct(e.target.value)} className={inputCls} />
            </div>
            <div>
              <span className={labelCls}>Max Frequency (Fatigue)</span>
              <input type="number" step="0.1" value={maxFreq} onChange={(e) => setMaxFreq(e.target.value)} className={inputCls} />
            </div>
            <div>
              <span className={labelCls}>Min Video Hook Rate (%)</span>
              <input type="number" value={minHook} onChange={(e) => setMinHook(e.target.value)} className={inputCls} />
            </div>
            <div>
              <span className={labelCls}>Min CTR (%)</span>
              <input type="number" step="0.1" value={minCtr} onChange={(e) => setMinCtr(e.target.value)} className={inputCls} />
            </div>
          </div>
        </section>
      )}

      {/* KPI Summary Cards */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <button type="button" onClick={() => setDiagFilter("winner")} className="glass-panel p-4 text-left hover:border-emerald-500/40">
          <div className="flex items-center justify-between text-[10px] font-semibold uppercase tracking-wider text-slate-500">
            Winners (Scale) <TrendingUp size={13} className="text-emerald-400" />
          </div>
          <div className="mt-1 text-2xl font-black text-emerald-300">{summary.winners.length}</div>
          <div className="text-[11px] text-slate-500">beating target CPA / ROAS</div>
        </button>

        <button type="button" onClick={() => setDiagFilter("bleeder")} className="glass-panel p-4 text-left hover:border-rose-500/40">
          <div className="flex items-center justify-between text-[10px] font-semibold uppercase tracking-wider text-slate-500">
            Bleeders / Fatigued <Flame size={13} className="text-rose-400" />
          </div>
          <div className="mt-1 text-2xl font-black text-rose-300">{summary.bleeders.length}</div>
          <div className="text-[11px] text-slate-500">recommended to pause</div>
        </button>

        <button type="button" onClick={() => setDiagFilter("creative")} className="glass-panel p-4 text-left hover:border-amber-500/40">
          <div className="flex items-center justify-between text-[10px] font-semibold uppercase tracking-wider text-slate-500">
            Hook / Offer Fixes <AlertTriangle size={13} className="text-amber-400" />
          </div>
          <div className="mt-1 text-2xl font-black text-amber-300">{summary.creativeIssues.length}</div>
          <div className="text-[11px] text-slate-500">weak 3s hook or LP leak</div>
        </button>

        <button type="button" onClick={() => setDiagFilter("all")} className="glass-panel p-4 text-left hover:border-cyan-500/40">
          <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">Analyzed Spend</div>
          <div className="mt-1 break-words text-base font-black tabular-nums text-white sm:text-xl">{formatIDR(summary.totalSpend)}</div>
          <div className="text-[11px] text-slate-500">{ads.length} ads inspected</div>
        </button>
      </div>

      {/* Recommended Actions Queue (1-Click Approve) */}
      {summary.actionable.length > 0 && (
        <section className="glass-panel p-5" style={{ boxShadow: "inset 0 0 0 1px rgba(34,211,238,0.25)" }}>
          <h2 className="mb-3 text-sm font-black text-white">
            Recommended Actions ({summary.actionable.length}) — 1-Click Approve
          </h2>
          <div className="space-y-2.5">
            {summary.actionable.map((ad) => {
              const rec = ad.recommendation!;
              const isPause = rec.type === "PAUSE_AD";
              return (
                <div
                  key={`${ad.id}-${rec.type}`}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-white/[0.08] bg-white/[0.02] p-3"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${DIAG_STYLE[ad.diagnosis].cls}`}>
                        {ad.diagnosisLabel}
                      </span>
                      <span className="truncate text-xs font-bold text-white">{ad.name}</span>
                      <span className="text-[11px] text-slate-500">({ad.campaignName})</span>
                    </div>
                    <p className="mt-1 text-xs text-slate-400">{rec.reason}</p>
                  </div>
                  <button
                    type="button"
                    disabled={actingId === ad.id}
                    onClick={() => executeAction(ad, rec.type)}
                    className={`inline-flex shrink-0 items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-bold disabled:opacity-40 ${
                      isPause
                        ? "bg-rose-500/20 text-rose-200 hover:bg-rose-500/30"
                        : "bg-emerald-500/20 text-emerald-200 hover:bg-emerald-500/30"
                    }`}
                  >
                    {actingId === ad.id ? (
                      <Loader2 size={13} className="animate-spin" />
                    ) : isPause ? (
                      <PauseCircle size={13} />
                    ) : (
                      <TrendingUp size={13} />
                    )}
                    {rec.label}
                  </button>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Ad-Level Diagnostics Table */}
      <section className="glass-panel p-5">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-sm font-black text-white">Ad-Level Creative &amp; Performance Diagnostics</h2>
          <div className="flex flex-wrap gap-1 rounded-lg border border-white/[0.08] bg-[#0b0e14] p-0.5 text-[11px]">
            {(
              [
                ["all", `All (${ads.length})`],
                ["actionable", `Actionable (${summary.actionable.length})`],
                ["winner", `Winners (${summary.winners.length})`],
                ["bleeder", `Bleeders (${summary.bleeders.length})`],
                ["creative", `Creative (${summary.creativeIssues.length})`],
              ] as const
            ).map(([k, lbl]) => (
              <button
                key={k}
                type="button"
                onClick={() => setDiagFilter(k)}
                className={`rounded-md px-2.5 py-1 font-semibold ${diagFilter === k ? "bg-cyan-500/20 text-cyan-200" : "text-slate-400 hover:text-white"}`}
              >
                {lbl}
              </button>
            ))}
          </div>
        </div>

        {loading ? (
          <div className="py-10 text-center text-xs text-slate-500">
            <Loader2 size={18} className="mx-auto mb-2 animate-spin text-cyan-400" />
            Analyzing ads for {clientName || "workspace"}…
          </div>
        ) : visibleAds.length === 0 ? (
          <div className="rounded-xl border border-dashed border-white/[0.08] p-8 text-center text-xs text-slate-500">
            No ads matched this filter for {clientName || "this workspace"} in the selected period.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-white/[0.08] text-[10px] uppercase tracking-wider text-slate-500">
                <tr>
                  <th className="py-2 pr-3">Ad / Creative</th>
                  <th className="py-2 px-2">Diagnosis</th>
                  <th className="py-2 px-2 text-right">Spend</th>
                  <th className="py-2 px-2 text-right">Results</th>
                  <th className="py-2 px-2 text-right">CPA</th>
                  <th className="py-2 px-2 text-right" title="3-second video plays / impressions (target ≥ 25%)">Hook</th>
                  <th className="py-2 px-2 text-right" title="ThruPlays / 3-second plays">Hold</th>
                  <th className="py-2 px-2 text-right">CTR</th>
                  <th className="py-2 px-2 text-right">Freq</th>
                  <th className="py-2 pl-2 text-right">Control</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.05] text-slate-300">
                {visibleAds.map((ad) => (
                  <tr key={ad.id} className="hover:bg-white/[0.02]">
                    <td className="py-2.5 pr-3">
                      <div className="flex items-center gap-2.5">
                        {ad.thumbnailUrl ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img src={ad.thumbnailUrl} alt="" className="h-10 w-10 shrink-0 rounded-lg object-cover bg-white/[0.05]" />
                        ) : (
                          <div className="grid h-10 w-10 shrink-0 place-items-center rounded-lg bg-white/[0.05] text-[10px] text-slate-500">AD</div>
                        )}
                        <div className="min-w-0 max-w-[240px]">
                          <div className="truncate font-semibold text-white" title={ad.name}>{ad.name}</div>
                          <div className="truncate text-[10px] text-slate-500" title={ad.campaignName}>{ad.campaignName}</div>
                        </div>
                      </div>
                    </td>
                    <td className="py-2.5 px-2">
                      <span className={`inline-block rounded-full px-2 py-0.5 text-[10px] font-bold ${DIAG_STYLE[ad.diagnosis].cls}`}>
                        {ad.diagnosisLabel}
                      </span>
                      <div className="mt-0.5 max-w-[210px] text-[10px] text-slate-500">{ad.diagnosisNote}</div>
                    </td>
                    <td className="py-2.5 px-2 text-right tabular-nums font-medium text-white">{formatIDR(ad.spend)}</td>
                    <td className="py-2.5 px-2 text-right tabular-nums">
                      <div>{formatNumber(ad.results)}</div>
                      <div className="text-[10px] text-slate-500">{ad.resultLabel}</div>
                    </td>
                    <td className="py-2.5 px-2 text-right tabular-nums font-semibold">
                      {ad.cpa > 0 ? formatIDR(ad.cpa) : "—"}
                    </td>
                    <td className="py-2.5 px-2 text-right tabular-nums">
                      {ad.hookRate !== null ? (
                        <span className={ad.hookRate >= Number(minHook) ? "text-emerald-300" : "text-amber-300"}>
                          {ad.hookRate}%
                        </span>
                      ) : "—"}
                    </td>
                    <td className="py-2.5 px-2 text-right tabular-nums">
                      {ad.holdRate !== null ? `${ad.holdRate}%` : "—"}
                    </td>
                    <td className="py-2.5 px-2 text-right tabular-nums">{ad.ctr}%</td>
                    <td className="py-2.5 px-2 text-right tabular-nums">
                      <span className={ad.frequency >= Number(maxFreq) ? "font-bold text-amber-300" : ""}>
                        {ad.frequency.toFixed(1)}×
                      </span>
                    </td>
                    <td className="py-2.5 pl-2 text-right">
                      {ad.status === "ACTIVE" ? (
                        <button
                          type="button"
                          disabled={actingId === ad.id}
                          onClick={() => executeAction(ad, "PAUSE_AD")}
                          className="inline-flex items-center gap-1 rounded-lg bg-rose-500/15 px-2.5 py-1 text-[11px] font-semibold text-rose-300 hover:bg-rose-500/25 disabled:opacity-40"
                        >
                          <PauseCircle size={12} /> Pause
                        </button>
                      ) : (
                        <button
                          type="button"
                          disabled={actingId === ad.id}
                          onClick={() => executeAction(ad, "ACTIVATE_AD")}
                          className="inline-flex items-center gap-1 rounded-lg bg-emerald-500/15 px-2.5 py-1 text-[11px] font-semibold text-emerald-300 hover:bg-emerald-500/25 disabled:opacity-40"
                        >
                          <PlayCircle size={12} /> Turn ON
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Action Audit Log */}
      {logs.length > 0 && (
        <section className="glass-panel p-5">
          <h2 className="mb-3 text-sm font-black text-white">Recent Rule &amp; Action Log</h2>
          <div className="space-y-1.5 text-xs">
            {logs.map((l) => (
              <div key={l.id} className="flex flex-wrap items-center gap-2 rounded-lg bg-white/[0.02] px-3 py-2">
                <span className={`rounded px-1.5 py-0.5 text-[10px] font-bold ${l.mode === "auto" ? "bg-emerald-500/15 text-emerald-300" : "bg-cyan-500/15 text-cyan-300"}`}>
                  {l.mode.toUpperCase()}
                </span>
                <span className="font-semibold text-white">{l.action_type}</span>
                <span className="text-slate-300">{l.object_name}</span>
                <span className="text-slate-500">— {l.reason}</span>
                <span className="ml-auto text-[10px] text-slate-500">
                  {l.acted_by} · {new Date(l.created_at).toLocaleString("en-GB")}
                </span>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
