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

interface GeoPromptRow {
  id: string;
  client_id: string;
  prompt: string;
  engine: string;
  mentioned: boolean | null;
  competitors: string[];
  answer_excerpt: string | null;
  checked_at: string | null;
}

export default function GeoTracker() {
  const ws = useWorkspace();
  const { selectedSite } = useSeoSite();

  const [prompts, setPrompts] = useState<GeoPromptRow[]>([]);
  const [alerts, setAlerts] = useState<SeoAlert[]>([]);
  const [backlinkCount, setBacklinkCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [newPrompt, setNewPrompt] = useState("");
  const [busy, setBusy] = useState<"" | "add" | "suggest" | "check">("");
  const [expandedId, setExpandedId] = useState<string | null>(null);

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
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }, [clientId, domain, brandName]);

  useEffect(() => {
    if (!ws.loading) load();
  }, [ws.loading, load]);

  const checkedPrompts = useMemo(() => prompts.filter((p) => p.mentioned !== null), [prompts]);
  const mentionedCount = useMemo(() => checkedPrompts.filter((p) => p.mentioned).length, [checkedPrompts]);
  const aeoScore = checkedPrompts.length > 0 ? Math.round((mentionedCount / checkedPrompts.length) * 100) : 0;

  const engineStats = useMemo(() => {
    const byEngine = new Map<string, { total: number; yes: number }>();
    for (const p of checkedPrompts) {
      const cur = byEngine.get(p.engine) ?? { total: 0, yes: 0 };
      cur.total++;
      if (p.mentioned) cur.yes++;
      byEngine.set(p.engine, cur);
    }
    const colors: Record<string, string> = {
      Claude: "#22d3ee",
      Qwen: "#8b5cf6",
      ChatGPT: "#34d399",
      Gemini: "#d946ef",
      Perplexity: "#3b82f6",
    };
    const rows = Array.from(byEngine.entries()).map(([engine, s]) => ({
      engine: `${engine} (${s.yes}/${s.total})`,
      visibility: Math.round((s.yes / s.total) * 100),
      color: colors[engine] ?? "#22d3ee",
    }));
    rows.push({
      engine: `Backlink Network Citations (${backlinkCount})`,
      visibility: Math.min(100, backlinkCount * 20),
      color: "#34d399",
    });
    return rows;
  }, [checkedPrompts, backlinkCount]);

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

      {/* Score donut + real breakdown */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <Panel title="AEO Score" subtitle={`Live mention rate for ${brandName || "this workspace"}`}>
          <AeoScoreDonut score={aeoScore} />
        </Panel>

        <Panel
          title="AI Visibility Breakdown"
          subtitle={`Tracked for ${brandName || "this workspace"}${domain ? ` (${domain})` : ""}`}
          className="lg:col-span-2"
          right={
            <span className="flex items-center gap-1.5 rounded-md bg-cyan-500/10 px-2.5 py-1 text-[11px] font-semibold text-cyan-300">
              <Bot size={12} /> {prompts.length} prompts tracked
            </span>
          }
        >
          <AiEngineBar data={engineStats} />
        </Panel>
      </div>

      {/* Per-Workspace Citation Tracker */}
      <Panel
        title={`Citation Tracker · ${brandName || "Workspace"}`}
        subtitle={
          checkedPrompts.length > 0
            ? `${brandName} mentioned in ${mentionedCount} of ${checkedPrompts.length} checked prompts`
            : "Add prompts below and click Run AI Check to measure real brand mentions"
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
              {busy === "check" ? "Checking AI…" : "Run AI Check"}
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
                  <th className="py-2 px-3 font-semibold">AI Engine</th>
                  <th className="py-2 px-3 font-semibold text-center">Brand Mentioned?</th>
                  <th className="py-2 px-3 font-semibold">Competitors Cited</th>
                  <th className="py-2 pl-3 text-right font-semibold">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.05]">
                {prompts.map((r) => (
                  <tr
                    key={r.id}
                    className="transition-colors hover:bg-white/[0.025]"
                  >
                    <td className="py-2.5 pr-3">
                      <button
                        type="button"
                        onClick={() => setExpandedId(expandedId === r.id ? null : r.id)}
                        className="text-left font-medium text-slate-200 hover:text-cyan-300"
                      >
                        &ldquo;{r.prompt}&rdquo;
                      </button>
                      {expandedId === r.id && r.answer_excerpt && (
                        <div className="mt-2 rounded-lg border border-white/[0.06] bg-[#0b0e14] p-3 text-[11px] leading-relaxed text-slate-400">
                          <div className="mb-1 flex items-center gap-1 text-[10px] font-bold uppercase text-cyan-400">
                            <Quote size={10} /> AI Answer Excerpt
                          </div>
                          {r.answer_excerpt}
                        </div>
                      )}
                    </td>
                    <td className="py-2.5 px-3 text-slate-400">{r.engine}</td>
                    <td className="py-2.5 px-3 text-center">
                      {r.mentioned === null ? (
                        <span className="rounded-full bg-white/[0.05] px-2.5 py-0.5 text-[10px] text-slate-500">Not checked</span>
                      ) : r.mentioned ? (
                        <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-300">
                          <Check size={11} /> Yes
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 rounded-full bg-rose-500/15 px-2.5 py-0.5 text-[11px] font-semibold text-rose-300">
                          <X size={11} /> No
                        </span>
                      )}
                    </td>
                    <td className="py-2.5 px-3">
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
                    <td className="py-2.5 pl-3 text-right">
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => runCheck(r.id)}
                          disabled={busy !== ""}
                          title="Re-check this prompt"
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
                ))}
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
