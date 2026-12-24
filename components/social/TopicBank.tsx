"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { ChevronDown, ChevronRight, Copy, ExternalLink, Layers, Loader2, PenLine, Trash2 } from "lucide-react";
import CustomSelect from "@/components/CustomSelect";
import { useWorkspace } from "@/components/WorkspaceProvider";
import { compactNumber } from "@/lib/format";
import { scriptToText, type ShootScript } from "@/lib/radar/topics";

interface Acct { id: string; clientId: string; handle: string | null }
interface Reel { id: string; handle: string; caption: string | null; permalink: string | null; views: number | null; outlier: number | null; topic: string | null; hookType: string }
interface Script { id: string; topic: string | null; data: ShootScript; created_at: string }

const btn = "inline-flex items-center gap-1.5 rounded-lg bg-cyan-500/15 px-3 py-1.5 text-xs font-semibold text-cyan-200 hover:bg-cyan-500/25 disabled:opacity-50";
const card = "rounded-2xl border border-white/[0.08] bg-[#0e1420]/70 p-5";

export default function TopicBank() {
  const ws = useWorkspace();
  const [accounts, setAccounts] = useState<Acct[]>([]);
  const [accountId, setAccountId] = useState("");
  const [reels, setReels] = useState<Reel[]>([]);
  const [scripts, setScripts] = useState<Script[]>([]);
  const [direction, setDirection] = useState("");
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [open, setOpen] = useState("");
  const [openScript, setOpenScript] = useState("");
  const [copied, setCopied] = useState("");

  useEffect(() => {
    fetch("/api/radar/accounts", { cache: "no-store" }).then((r) => r.json()).then((j) => (j.ok ? setAccounts(j.accounts) : setError(j.error))).catch(() => setError("Network error"));
  }, []);
  const mine = useMemo(() => accounts.filter((a) => !ws.workspaceId || a.clientId === ws.workspaceId), [accounts, ws.workspaceId]);
  useEffect(() => { if (!mine.some((a) => a.id === accountId)) setAccountId(mine[0]?.id ?? ""); }, [mine, accountId]);

  const load = useCallback(async () => {
    if (!accountId) { setReels([]); setScripts([]); return; }
    const j = await fetch(`/api/radar/topics?accountId=${accountId}`, { cache: "no-store" }).then((r) => r.json()).catch(() => ({ ok: false, error: "Network error" }));
    if (!j.ok) return setError(j.error || "Could not load.");
    setReels(j.reels);
    setScripts(j.scripts);
  }, [accountId]);
  useEffect(() => { setError(""); load(); }, [load]);

  async function post(body: Record<string, unknown>, key: string) {
    setBusy(key);
    setError("");
    const j = await fetch("/api/radar/topics", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ accountId, ...body }) }).then((r) => r.json()).catch(() => ({ ok: false, error: "Network error" }));
    await load();
    setBusy("");
    if (!j.ok) setError(j.error || "Failed.");
    return j.ok as boolean;
  }
  async function write(body: Record<string, unknown>, key: string) {
    if (await post({ action: "script", direction, ...body }, key)) {
      setOpenScript("latest");
      document.getElementById("scripts")?.scrollIntoView({ behavior: "smooth" });
    }
  }
  async function remove(id: string) {
    if (!confirm("Delete this script?")) return;
    await fetch(`/api/radar/topics?id=${id}`, { method: "DELETE" });
    load();
  }

  const topics = useMemo(() => {
    const map = new Map<string, Reel[]>();
    reels.filter((r) => r.topic).forEach((r) => map.set(r.topic!, [...(map.get(r.topic!) ?? []), r]));
    return [...map.entries()]
      .map(([name, list]) => ({ name, list, avg: list.reduce((a, r) => a + (r.outlier ?? 0), 0) / list.length, creators: new Set(list.map((r) => r.handle)).size, hooks: [...new Set(list.map((r) => r.hookType).filter(Boolean))].slice(0, 3) }))
      .sort((a, b) => b.list.length - a.list.length || b.avg - a.avg);
  }, [reels]);
  const waiting = reels.filter((r) => !r.topic).length;

  if (!mine.length) return <div className={`${card} text-xs text-slate-500`}>{error || "No Instagram account is linked to this workspace. Link one on the Clients page first."}</div>;

  return (
    <div className="flex flex-col gap-4">
      <section className={card}>
        <div className="flex flex-wrap items-center gap-3">
          <h2 className="flex items-center gap-2 text-sm font-black text-white"><Layers size={15} className="text-cyan-300" /> Topic bank</h2>
          <CustomSelect size="sm" value={accountId} onChange={setAccountId} options={mine.map((a) => ({ value: a.id, label: a.handle ?? a.id }))} />
          <button onClick={() => post({ action: "group" }, "group")} disabled={!!busy || !waiting} className={`${btn} ml-auto`}>
            {busy === "group" ? <Loader2 size={13} className="animate-spin" /> : <Layers size={13} />} {waiting ? `Group ${Math.min(waiting, 80)} new winner${waiting === 1 ? "" : "s"} into topics` : "All winners grouped"}
          </button>
        </div>
        <p className="mt-2 text-xs text-slate-500">Winners are Reels from the accounts you watch that beat their usual by 1.5× or more (last 120 days). A topic that keeps winning across several creators is the safest to repeat.</p>
        <input value={direction} onChange={(e) => setDirection(e.target.value)} placeholder="Optional direction for scripts, e.g. promote the Sunday cake class in Surabaya" className="mt-3 w-full rounded-lg border border-white/[0.12] bg-[#0b0e14] px-3 py-2 text-xs text-slate-100 placeholder:text-slate-600 focus:border-cyan-500/50 focus:outline-none" />
        {error && <div className="mt-2 text-xs text-rose-300">{error}</div>}
        {!reels.length && !error && <div className="mt-3 text-xs text-amber-300">No winners yet. Add accounts and collect in <Link href="/social-media/radar" className="underline">Viral Radar</Link> first.</div>}
      </section>

      {topics.map((t) => (
        <section key={t.name} className={card}>
          <div className="flex flex-wrap items-center gap-3">
            <button onClick={() => setOpen(open === t.name ? "" : t.name)} className="flex items-center gap-2 text-left text-sm font-bold text-slate-100">
              {open === t.name ? <ChevronDown size={14} /> : <ChevronRight size={14} />} {t.name}
            </button>
            <span className="text-[11px] text-slate-500">{t.list.length} winner{t.list.length === 1 ? "" : "s"} · {t.creators} creator{t.creators === 1 ? "" : "s"} · {t.avg.toFixed(1)}× average</span>
            <button onClick={() => write({ topic: t.name }, "t:" + t.name)} disabled={!!busy} className={`${btn} ml-auto`}>{busy === "t:" + t.name ? <Loader2 size={13} className="animate-spin" /> : <PenLine size={13} />} Write script</button>
          </div>
          {t.hooks.length > 0 && <div className="mt-2 flex flex-wrap gap-1.5">{t.hooks.map((h) => <span key={h} className="rounded-full bg-white/[0.05] px-2 py-0.5 text-[11px] text-slate-400">{h}</span>)}</div>}
          {open === t.name && (
            <div className="mt-3 flex flex-col divide-y divide-white/[0.05]">
              {t.list.map((r) => (
                <div key={r.id} className="flex flex-wrap items-center gap-3 py-2 text-xs">
                  <span className="w-12 shrink-0 font-bold text-emerald-300">{r.outlier}×</span>
                  <span className="min-w-[200px] flex-1 truncate text-slate-300">@{r.handle} · {r.caption || "(no caption)"}</span>
                  <span className="text-slate-500">{r.views != null ? `${compactNumber(r.views)} views` : ""}</span>
                  {r.permalink && <a href={r.permalink} target="_blank" rel="noopener noreferrer" className="text-slate-500 hover:text-cyan-300"><ExternalLink size={12} /></a>}
                  <button onClick={() => write({ reelId: r.id }, "r:" + r.id)} disabled={!!busy} className={btn}>{busy === "r:" + r.id ? <Loader2 size={12} className="animate-spin" /> : <PenLine size={12} />} Script like this</button>
                </div>
              ))}
            </div>
          )}
        </section>
      ))}

      <section id="scripts" className={card}>
        <h2 className="text-sm font-black text-white">Shooting scripts</h2>
        {!scripts.length && <p className="mt-2 text-xs text-slate-500">Scripts you write appear here, ready to send to your client.</p>}
        {scripts.map((s, i) => {
          const shown = openScript === s.id || (openScript === "latest" && i === 0);
          return (
            <div key={s.id} className="border-t border-white/[0.06] py-3 first:border-0">
              <div className="flex flex-wrap items-center gap-3">
                <button onClick={() => setOpenScript(shown ? "" : s.id)} className="flex items-center gap-2 text-left text-xs font-semibold text-slate-100">{shown ? <ChevronDown size={13} /> : <ChevronRight size={13} />} {s.data.title}</button>
                <span className="text-[11px] text-slate-600">{s.topic ?? ""} · {new Date(s.created_at).toLocaleDateString("en-GB", { day: "numeric", month: "short" })}</span>
                <button onClick={() => { navigator.clipboard.writeText(scriptToText(s.data)); setCopied(s.id); setTimeout(() => setCopied(""), 1500); }} className={`${btn} ml-auto`}><Copy size={12} /> {copied === s.id ? "Copied" : "Copy"}</button>
                <button onClick={() => remove(s.id)} title="Delete" className="text-slate-600 hover:text-rose-300"><Trash2 size={13} /></button>
              </div>
              {shown && <pre className="mt-3 whitespace-pre-wrap rounded-lg bg-black/30 p-4 font-sans text-xs leading-relaxed text-slate-200">{scriptToText(s.data)}</pre>}
            </div>
          );
        })}
      </section>
    </div>
  );
}
