"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { Bell, Bot, Check, Loader2, Play, Plus, Quote, Sparkles, Trash2, X } from "lucide-react";
import Panel from "@/components/Panel";
import AeoScoreDonut from "@/components/seo/AeoScoreDonut";
import AiEngineBar from "@/components/seo/AiEngineBar";
import AlertList from "@/components/seo/AlertList";
import { useWorkspace } from "@/components/WorkspaceProvider";
import { useSeoSite } from "@/components/seo/SeoSiteProvider";
import type { SeoAlert } from "@/lib/seo/mock";

interface EngineResult {
  mentioned: boolean;
  excerpt: string;
  error?: string;
}

interface GeoPromptRow {
  id: string;
  client_id: string;
  prompt: string;
  engine: string;
  mentioned: boolean | null;
  competitors: string[];
  answer_excerpt: string | null;
  engine_results?: Record<string, EngineResult> | null;
  checked_at: string | null;
}

const ALL_ENGINES = ["ChatGPT", "Gemini", "Claude", "Qwen", "DeepSeek"] as const;

const ENGINE_COLORS: Record<string, string> = {
  ChatGPT: "#10b981",
  Gemini: "#d946ef",
  Claude: "#22d3ee",
  Qwen: "#8b5cf6",
  DeepSeek: "#3b82f6",
};

export default function GeoTracker() {
  const ws = useWorkspace();
  const { selectedSite } = useSeoSite();

  const [prompts, setPrompts] = useState<GeoPromptRow[]>([]);
  const [alerts, setAlerts] = useState<SeoAlert[]>([]);
  const [backlinkCount, setBacklinkCount] = useState(0);
  const [configuredEngines, setConfiguredEngines] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [newPrompt, setNewPrompt] = useState("");
  const [busy, setBusy] = useState<"" | "add" | "suggest" | "check">("");
  const [expanded, setExpanded] = useState<{ id: string; engine: string } | null>(null);

  const clientId = ws.workspaceId;
  const brandName = ws.workspace?.name ?? "";
  const domain = selectedSite?.domain ?? "";

  const load = useCallback(async () => {
    if (!clientId) {
      setPrompts([]);
      setAlerts([]);
      setLoading(false);
      return;
    }
    setLoading(true);
    setError("");
    try {
      const p = new URLSearchParams({ clientId });
      if (domain) p.set("domain", domain);
      if (brandName) p.set("brandName", brandName);
      const res = await fetch(`/api/seo/geo?${p}`, { cache: "no-store" }).then((r) => r.json());
      if (!res.ok) throw new Error(res.error || "Failed to load GEO tracker");
      setPrompts((res.prompts ?? []) as GeoPromptRow[]);
      setAlerts((res.alerts ?? []) as SeoAlert[]);
      setBacklinkCount(Number(res.backlinkCount ?? 0));
      setConfiguredEngines((res.configuredEngines ?? []) as string[]);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }, [clientId, domain, brandName]);

  useEffect(() => {
    if (!ws.loading) load();
  }, [ws.loading, load]);

  // Compute overall AEO score across all valid (prompt x engine) checks
  const { aeoScore, totalChecks, totalHits, engineStats } = useMemo(() => {
    const byEngine = new Map<string, { total: number; yes: number }>();
    let checks = 0;
    let hits = 0;

    for (const p of prompts) {
      const er = p.engine_results && Object.keys(p.engine_results).length > 0 ? p.engine_results : null;
      if (er) {
        for (const [eng, val] of Object.entries(er)) {
          if (val.error) continue;
          const cur = byEngine.get(eng) ?? { total: 0, yes: 0 };
          cur.total++;
          checks++;
          if (val.mentioned) {
            cur.yes++;
            hits++;
          }
          byEngine.set(eng, cur);
        }
      } else if (p.mentioned !== null) {
        const eng = p.engine || "Claude";
        const cur = byEngine.get(eng) ?? { total: 0, yes: 0 };
        cur.total++;
        checks++;
        if (p.mentioned) {
          cur.yes++;
          hits++;
        }
        byEngine.set(eng, cur);
      }
    }

    const ordered = ALL_ENGINES.filter((e) => byEngine.has(e)).map((eng) => {
      const s = byEngine.get(eng)!;
      return {
        engine: `${eng} (${s.yes}/${s.total})`,
        visibility: Math.round((s.yes / s.total) * 100),
        color: ENGINE_COLORS[eng] ?? "#22d3ee",
      };
    });

    ordered.push({
      engine: `Backlink Network Citations (${backlinkCount})`,
      visibility: Math.min(100, backlinkCount * 20),
      color: "#34d399",
    });

    return {
      aeoScore: checks > 0 ? Math.round((hits / checks) * 100) : 0,
      totalChecks: checks,
      totalHits: hits,
      engineStats: ordered,
    };
  }, [prompts, backlinkCount]);

  async function addPrompt() {
    if (!newPrompt.trim() || !clientId) return;
    setBusy("add");
    setError("");
    try {
      const res = await fetch("/api/seo/geo", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "add", clientId, prompt: newPrompt }),
      }).then((r) => r.json());
      if (!res.ok) throw new Error(res.error);
      setNewPrompt("");
      await load();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy("");
    }
  }

  async function suggestPrompts() {
    if (!clientId) return;
    setBusy("suggest");
    setError("");
    try {
      const res = await fetch("/api/seo/geo", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "suggest", clientId, brandName, domain }),
      }).then((r) => r.json());
      if (!res.ok) throw new Error(res.error);
      await load();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy("");
    }
  }

  async function runCheck(promptId?: string) {
    if (!clientId) return;
    setBusy("check");
    setError("");
    try {
      const res = await fetch("/api/seo/geo", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "check", clientId, brandName, domain, promptId }),
      }).then((r) => r.json());
      if (!res.ok) throw new Error(res.error);
      await load();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy("");
    }
  }

  async function deletePrompt(id: string) {
    await fetch(`/api/seo/geo?id=${id}`, { method: "DELETE" });
    setPrompts((prev) => prev.filter((p) => p.id !== id));
  }

  return (
    <div className="flex flex-col gap-4">
      {error && (
        <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-4 text-xs text-rose-200">{error}</div>
      )}

      {configuredEngines.length === 1 && (
        <div className="glass-panel flex flex-wrap items-center gap-2 px-4 py-2.5 text-xs text-slate-300">
          <Bot size={14} className="text-cyan-400" />
          <span>
            Currently checking <strong className="text-white">{configuredEngines[0]}</strong>. Add{" "}
            <code className="rounded bg-white/[0.08] px-1.5 py-0.5 text-cyan-300">OPENROUTER_API_KEY</code> in Vercel to unlock{" "}
            <strong className="text-white">ChatGPT, Gemini, Qwen &amp; DeepSeek</strong> all at once with 1 key.
          </span>
        </div>
      )}

      {/* Score donut + multi-engine breakdown */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <Panel title="AEO Score" subtitle={`Mention rate across ${configuredEngines.length || 1} AI engine(s)`}>
          <AeoScoreDonut score={aeoScore} />
        </Panel>

        <Panel
          title="AI Visibility Breakdown"
          subtitle={`Tracked for ${brandName || "this workspace"}${domain ? ` (${domain})` : ""}`}
          className="lg:col-span-2"
          right={
            <span className="flex items-center gap-1.5 rounded-md bg-cyan-500/10 px-2.5 py-1 text-[11px] font-semibold text-cyan-300">
              <Bot size={12} /> {configuredEngines.length || 1} engine{configuredEngines.length === 1 ? "" : "s"} active
            </span>
          }
        >
          <AiEngineBar data={engineStats} />
        </Panel>
      </div>

      {/* Per-Workspace Multi-Engine Citation Tracker */}
      <Panel
        title={`Citation Tracker · ${brandName || "Workspace"}`}
        subtitle={
          totalChecks > 0
            ? `${brandName} mentioned in ${totalHits} of ${totalChecks} total AI checks (${configuredEngines.join(", ")})`
            : `Checks ${configuredEngines.join(", ") || "AI engines"} for real brand mentions`
        }
        right={
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={suggestPrompts}
              disabled={busy !== "" || !clientId}
              className="inline-flex items-center gap-1.5 rounded-lg border border-white/[0.1] bg-white/[0.04] px-3 py-1.5 text-xs font-semibold text-slate-200 hover:bg-white/[0.08] disabled:opacity-40"
            >
              {busy === "suggest" ? <Loader2 size={12} className="animate-spin" /> : <Sparkles size={12} className="text-cyan-400" />}
              Auto-Suggest 5 Prompts
            </button>
            <button
              type="button"
              onClick={() => runCheck()}
              disabled={busy !== "" || prompts.length === 0}
              className="inline-flex items-center gap-1.5 rounded-lg bg-cyan-500/20 px-3 py-1.5 text-xs font-bold text-cyan-200 hover:bg-cyan-500/30 disabled:opacity-40"
              style={{ boxShadow: "inset 0 0 0 1px rgba(34,211,238,0.35)" }}
            >
              {busy === "check" ? <Loader2 size={12} className="animate-spin" /> : <Play size={12} />}
              {busy === "check" ? "Checking All AI…" : "Run AI Check"}
            </button>
          </div>
        }
      >
        {/* Add Prompt Input */}
        <div className="mb-4 flex gap-2">
          <input
            value={newPrompt}
            onChange={(e) => setNewPrompt(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && addPrompt()}
            placeholder={`Add a buyer question for ${brandName || "this workspace"} (e.g. "Rekomendasi ...")`}
            className="flex-1 rounded-lg border border-white/[0.12] bg-[#0b0e14] px-3 py-2 text-xs text-slate-100 placeholder:text-slate-600 focus:border-cyan-500/50 focus:outline-none"
          />
          <button
            type="button"
            onClick={addPrompt}
            disabled={busy !== "" || !newPrompt.trim()}
            className="inline-flex items-center gap-1.5 rounded-lg bg-white/[0.08] px-3.5 py-2 text-xs font-semibold text-slate-200 hover:bg-white/[0.12] disabled:opacity-40"
          >
            <Plus size={13} /> Add
          </button>
        </div>

        {loading ? (
          <div className="py-8 text-center text-xs text-slate-500">Loading prompts for {brandName}…</div>
        ) : prompts.length === 0 ? (
          <div className="rounded-xl border border-dashed border-white/[0.08] p-8 text-center text-xs text-slate-400">
            No prompts tracked for <strong className="text-white">{brandName}</strong> yet. Click{" "}
            <strong className="text-cyan-300">Auto-Suggest 5 Prompts</strong> above to generate realistic prompts for this workspace!
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-white/[0.08] text-[10px] uppercase tracking-wider text-slate-500">
                  <th className="py-2 pr-3 font-semibold">Target Prompt</th>
                  <th className="py-2 px-3 font-semibold">AI Engines (Click to Read Answer)</th>
                  <th className="py-2 px-3 font-semibold">Competitors Cited</th>
                  <th className="py-2 pl-3 text-right font-semibold">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.05]">
                {prompts.map((r) => {
                  const er = r.engine_results && Object.keys(r.engine_results).length > 0 ? r.engine_results : null;
                  const activeExcerpt =
                    expanded && expanded.id === r.id
                      ? er?.[expanded.engine]?.excerpt || er?.[expanded.engine]?.error || r.answer_excerpt
                      : null;

                  return (
                    <tr key={r.id} className="transition-colors hover:bg-white/[0.025]">
                      <td className="py-2.5 pr-3 align-top">
                        <div className="font-medium text-slate-200">&ldquo;{r.prompt}&rdquo;</div>
                        {activeExcerpt && expanded && (
                          <div className="mt-2 rounded-lg border border-white/[0.06] bg-[#0b0e14] p-3 text-[11px] leading-relaxed text-slate-400">
                            <div className="mb-1 flex items-center justify-between text-[10px] font-bold uppercase text-cyan-400">
                              <span className="inline-flex items-center gap-1">
                                <Quote size={10} /> {expanded.engine} Answer
                              </span>
                              <button type="button" onClick={() => setExpanded(null)} className="text-slate-500 hover:text-white">
                                Close
                              </button>
                            </div>
                            {activeExcerpt}
                          </div>
                        )}
                      </td>

                      <td className="py-2.5 px-3 align-top">
                        {er ? (
                          <div className="flex flex-wrap gap-1.5">
                            {ALL_ENGINES.filter((eng) => eng in er).map((eng) => {
                              const item = er[eng];
                              const isSelected = expanded?.id === r.id && expanded.engine === eng;
                              return (
                                <button
                                  key={eng}
                                  type="button"
                                  onClick={() => setExpanded(isSelected ? null : { id: r.id, engine: eng })}
                                  title={item.error ? `Error: ${item.error}` : `Click to read ${eng}'s answer`}
                                  className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-semibold transition-all ${
                                    item.error
                                      ? "bg-white/[0.05] text-slate-500"
                                      : item.mentioned
                                        ? "bg-emerald-500/15 text-emerald-300 hover:bg-emerald-500/25"
                                        : "bg-rose-500/15 text-rose-300 hover:bg-rose-500/25"
                                  } ${isSelected ? "ring-1 ring-cyan-400" : ""}`}
                                >
                                  {item.error ? null : item.mentioned ? <Check size={10} /> : <X size={10} />}
                                  {eng}
                                </button>
                              );
                            })}
                          </div>
                        ) : r.mentioned === null ? (
                          <span className="rounded-full bg-white/[0.05] px-2.5 py-0.5 text-[10px] text-slate-500">Not checked</span>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setExpanded(expanded?.id === r.id ? null : { id: r.id, engine: r.engine || "Claude" })}
                            className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                              r.mentioned ? "bg-emerald-500/15 text-emerald-300" : "bg-rose-500/15 text-rose-300"
                            }`}
                          >
                            {r.mentioned ? <Check size={10} /> : <X size={10} />}
                            {r.engine || "Claude"}
                          </button>
                        )}
                      </td>

                      <td className="py-2.5 px-3 align-top">
                        {r.competitors.length === 0 ? (
                          <span className="text-slate-600">—</span>
                        ) : (
                          <div className="flex flex-wrap gap-1">
                            {r.competitors.map((c) => (
                              <span key={c} className="rounded bg-white/[0.06] px-1.5 py-0.5 text-[10px] text-slate-400">
                                {c}
                              </span>
                            ))}
                          </div>
                        )}
                      </td>

                      <td className="py-2.5 pl-3 text-right align-top">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => runCheck(r.id)}
                            disabled={busy !== ""}
                            title="Re-check across all AI engines"
                            className="rounded p-1.5 text-slate-400 hover:bg-white/[0.06] hover:text-cyan-300 disabled:opacity-40"
                          >
                            <Play size={12} />
                          </button>
                          <button
                            type="button"
                            onClick={() => deletePrompt(r.id)}
                            title="Remove prompt"
                            className="rounded p-1.5 text-slate-500 hover:bg-rose-500/15 hover:text-rose-300"
                          >
                            <Trash2 size={12} />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Panel>

      {/* Live Site Audit Alerts */}
      <Panel
        title={`Live GEO Audit · ${domain || brandName || "Workspace"}`}
        subtitle="Real-time check of robots.txt AI crawlers, JSON-LD schema, and Backlink Network citations"
        right={<Bell size={16} className="text-amber-400" />}
      >
        {loading ? (
          <div className="py-4 text-xs text-slate-500">Auditing {domain || "workspace"}…</div>
        ) : (
          <AlertList alerts={alerts} />
        )}
      </Panel>
    </div>
  );
}
