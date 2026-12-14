"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { CheckCircle2, ChevronDown, Play, Eye, XCircle } from "lucide-react";
import CustomSelect from "@/components/CustomSelect";
import { useSeoSite } from "./SeoSiteProvider";

interface Setting {
  key: string;
  kind: "blog" | "threads";
  enabled: boolean;
  time_wib: string;
  topic: string | null;
  samples: string | null;
  instructions: string | null;
  model: string | null;
  last_run_at: string | null;
  last_status: string | null;
  last_message: string | null;
}

interface Data {
  settings: Setting[];
  threadsAccounts: { clientId: string; handle: string; connected: boolean }[];
  topics: { clientId: string; name: string }[];
  unusedKeywords: Record<string, number>;
  ai: { claude: boolean; qwen: boolean };
}

const inputCls = "w-full rounded-lg border border-white/[0.12] bg-[#0b0e14] px-3 py-2 text-xs text-slate-100 placeholder:text-slate-600 focus:border-cyan-500/50 focus:outline-none [color-scheme:dark]";
const labelCls = "mb-1.5 block text-[11px] font-semibold uppercase tracking-wider text-slate-500";

function Toggle({ on, onChange }: { on: boolean; onChange: (v: boolean) => void }) {
  return (
    <button type="button" role="switch" aria-checked={on} onClick={() => onChange(!on)} className={`relative h-6 w-11 shrink-0 rounded-full transition-colors ${on ? "bg-emerald-500" : "bg-white/[0.15]"}`}>
      <span className={`absolute top-0.5 h-5 w-5 rounded-full bg-white transition-all ${on ? "left-[22px]" : "left-0.5"}`} />
    </button>
  );
}

function LastRun({ s }: { s: Setting | undefined }) {
  if (!s?.last_run_at) return <p className="text-[11px] text-slate-600">Has not run yet.</p>;
  const ok = s.last_status === "ok";
  return (
    <p className={`flex items-start gap-1.5 text-[11px] ${ok ? "text-emerald-300" : "text-rose-300"}`}>
      {ok ? <CheckCircle2 size={13} className="mt-px shrink-0" /> : <XCircle size={13} className="mt-px shrink-0" />}
      <span>
        {new Date(s.last_run_at).toLocaleString("en-GB", { timeZone: "Asia/Jakarta", dateStyle: "medium", timeStyle: "short" })} WIB — {s.last_message}
      </span>
    </p>
  );
}

export default function Autopilot() {
  const { selectedBrand } = useSeoSite();
  const [data, setData] = useState<Data | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState("");
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null);

  const load = useCallback(() => {
    fetch("/api/autopilot", { cache: "no-store" })
      .then((r) => r.json())
      .then((j) => (j.ok ? (setData(j), setError("")) : setError(j.error ?? "Could not load.")))
      .catch(() => setError("Network error"));
  }, []);
  useEffect(load, [load]);

  const accounts = useMemo(() => (data?.threadsAccounts ?? []).filter((a) => a.clientId === selectedBrand), [data, selectedBrand]);
  const topics = useMemo(() => (data?.topics ?? []).filter((t) => t.clientId === selectedBrand), [data, selectedBrand]);

  // ---- Threads form ----
  const [handle, setHandle] = useState("");
  useEffect(() => {
    if (!accounts.some((a) => a.handle === handle)) setHandle(accounts[0]?.handle ?? "");
  }, [accounts, handle]);
  const thSaved = data?.settings.find((s) => s.key === `threads:${selectedBrand}:${handle}`);
  const [thOn, setThOn] = useState(false);
  const [time, setTime] = useState("18:00");
  const [topicA, setTopicA] = useState("");
  const [topicB, setTopicB] = useState("");
  const topic = [topicA, topicB].filter(Boolean).join(" | ");
  const [samples, setSamples] = useState("");
  const [instructions, setInstructions] = useState("");
  const [preview, setPreview] = useState("");
  useEffect(() => {
    setThOn(Boolean(thSaved?.enabled));
    setTime(thSaved?.time_wib ?? "18:00");
    const [a = "", b = ""] = (thSaved?.topic ?? "").split("|").map((t) => t.trim());
    setTopicA(a);
    setTopicB(b);
    setSamples(thSaved?.samples ?? "");
    setInstructions(thSaved?.instructions ?? "");
    setPreview("");
  }, [thSaved?.key, thSaved?.enabled, thSaved?.time_wib, thSaved?.topic, thSaved?.samples, thSaved?.instructions]);

  async function save(body: object, label: string) {
    setBusy(label);
    setNote(null);
    const res = await fetch("/api/autopilot", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }).then((r) => r.json()).catch(() => ({ ok: false, error: "Network error" }));
    setBusy("");
    if (!res.ok) setNote({ ok: false, text: res.error ?? "Could not save." });
    else {
      setNote({ ok: true, text: "Saved." });
      load();
    }
    return res.ok as boolean;
  }

  const saveThreads = (on = thOn) => save({ kind: "threads", clientId: selectedBrand, handle, enabled: on, timeWib: time, topic, samples, instructions }, "th-save");

  async function act(key: string, action: "preview" | "run", label: string) {
    if (action === "run" && !window.confirm("Schedule one Threads post to go out in about 2 minutes?")) return;
    setBusy(label);
    setNote(null);
    setPreview("");
    const res = await fetch("/api/autopilot", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ key, action }) }).then((r) => r.json()).catch(() => ({ ok: false, message: "Network error" }));
    setBusy("");
    setNote({ ok: Boolean(res.ok), text: res.message ?? res.error ?? "Done." });
    if (res.text && action === "preview") setPreview(res.text);
    load();
  }

  if (error) return <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-4 text-xs text-rose-200">{error}</div>;
  if (!data) return <div className="p-6 text-xs text-slate-500">Loading…</div>;


  return (
    <div className="flex flex-col gap-5">
      {/* Only speak up about the AI writer when it cannot write. */}
      {!data.ai.claude && !data.ai.qwen && <div className="rounded-lg bg-rose-500/10 px-3 py-2 text-xs text-rose-300">No AI key is set, so nothing can be written. Add ANTHROPIC_API_KEY in Vercel.</div>}

      {note && <div className={`rounded-lg px-3 py-2 text-xs ${note.ok ? "bg-emerald-500/10 text-emerald-300" : "bg-rose-500/10 text-rose-300"}`}>{note.text}</div>}

      {/* Threads */}
      <details className="group glass-panel p-4">
        <summary className="flex cursor-pointer list-none items-center gap-2 text-xs font-semibold text-slate-400">
          <ChevronDown size={14} className="transition-transform group-open:rotate-180" /> Daily Threads post (social media)
          <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${thOn ? "bg-emerald-500/15 text-emerald-300" : "bg-white/[0.07] text-slate-500"}`}>{thOn ? "On" : "Off"}</span>
        </summary>
        <div className="mt-4 flex items-center gap-3">
          <span className="text-[11px] text-slate-500">Writes one post in the style of your samples and schedules it for the time below.</span>
          <span className="ml-auto flex items-center gap-2 text-[11px] text-slate-400">{thOn ? "On" : "Off"}<Toggle on={thOn} onChange={(v) => { setThOn(v); if (handle) saveThreads(v); }} /></span>
        </div>
        {accounts.length === 0 ? (
          <p className="mt-3 text-xs text-amber-300">No Threads account for this workspace — connect one on the Clients page.</p>
        ) : (
          <div className="mt-4 grid gap-4 sm:grid-cols-4">
            <div>
              <span className={labelCls}>Threads account</span>
              <CustomSelect size="sm" value={handle} onChange={setHandle} options={accounts.map((a) => ({ value: a.handle, label: a.connected ? a.handle : `${a.handle} (not connected)` }))} />
            </div>
            <div>
              <span className={labelCls}>Time (WIB)</span>
              <input type="time" value={time} onChange={(e) => setTime(e.target.value)} className={inputCls} />
            </div>
            <div>
              <span className={labelCls}>Topic tag (day 1, 3, 5…)</span>
              <CustomSelect size="sm" value={topicA} onChange={setTopicA} placeholder="No topic" options={[{ value: "", label: "No topic" }, ...topics.map((t) => ({ value: t.name, label: t.name }))]} />
            </div>
            <div>
              <span className={labelCls}>Topic tag (day 2, 4, 6…)</span>
              <CustomSelect size="sm" value={topicB} onChange={setTopicB} placeholder="Same every day" options={[{ value: "", label: "Same every day" }, ...topics.map((t) => ({ value: t.name, label: t.name }))]} />
            </div>
            <div className="sm:col-span-4">
              <span className={labelCls}>Sample posts that worked (the AI copies the style, not the words)</span>
              <textarea value={samples} onChange={(e) => setSamples(e.target.value)} rows={7} placeholder="Paste 3–6 of your best Threads posts here, separated by a blank line." className={`${inputCls} resize-y`} />
            </div>
            <div className="sm:col-span-4">
              <span className={labelCls}>Extra instructions (optional)</span>
              <textarea value={instructions} onChange={(e) => setInstructions(e.target.value)} rows={2} placeholder="e.g. Always end with a question. Talk about Shopee and TikTok Shop sellers." className={`${inputCls} resize-y`} />
            </div>
            <div className="sm:col-span-4 flex flex-wrap items-center gap-2">
              <button onClick={() => saveThreads()} disabled={busy !== ""} className="rounded-lg bg-cyan-500/20 px-4 py-2 text-xs font-bold text-cyan-200 hover:bg-cyan-500/30 disabled:opacity-50">{busy === "th-save" ? "Saving…" : "Save"}</button>
              <button onClick={() => act(`threads:${selectedBrand}:${handle}`, "preview", "th-prev")} disabled={busy !== "" || !thSaved} className="inline-flex items-center gap-1.5 rounded-lg bg-white/[0.06] px-3 py-2 text-xs font-semibold text-slate-200 hover:bg-white/[0.1] disabled:opacity-40"><Eye size={13} />{busy === "th-prev" ? "Writing…" : "Preview a post"}</button>
              <button onClick={() => act(`threads:${selectedBrand}:${handle}`, "run", "th-run")} disabled={busy !== "" || !thSaved} className="inline-flex items-center gap-1.5 rounded-lg bg-white/[0.06] px-3 py-2 text-xs font-semibold text-slate-200 hover:bg-white/[0.1] disabled:opacity-40"><Play size={13} />{busy === "th-run" ? "Scheduling…" : "Post one now"}</button>
              <span className="text-[11px] text-slate-600">Save first, then preview. Preview posts nothing.</span>
            </div>
            {preview && (
              <div className="sm:col-span-4 rounded-lg border border-cyan-500/30 bg-cyan-500/5 p-3">
                <div className="mb-1 text-[10px] font-semibold uppercase tracking-wider text-cyan-300">Preview ({preview.length}/500)</div>
                <p className="whitespace-pre-wrap text-xs text-slate-200">{preview}</p>
              </div>
            )}
            <div className="sm:col-span-4"><LastRun s={thSaved} /></div>
          </div>
        )}
      </details>
    </div>
  );
}
