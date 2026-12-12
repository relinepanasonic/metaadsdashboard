"use client";

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { Check, Copy, Loader2, RefreshCw, X } from "lucide-react";
import { Group, api, btnGhost, btnPrimary } from "./shared";

// Opens a ready-to-paste build prompt for the page a group still needs (portal: panels clip fixed modals).
export default function PageBrief({ group, siteId, onClose }: { group: Group; siteId: string; onClose: () => void }) {
  const [state, setState] = useState<{ loading: boolean; error: string; type: string; slug: string; prompt: string; model: string }>({ loading: true, error: "", type: "", slug: "", prompt: "", model: "" });
  const [copied, setCopied] = useState(false);

  async function load() {
    setState((s) => ({ ...s, loading: true, error: "" }));
    let about = "";
    try { about = localStorage.getItem(`kw-about:${siteId}`) || ""; } catch {}
    const r = await api<{ type: string; slug: string; prompt: string; model: string }>("/api/seo/research/page-brief", "POST", { groupId: group.id, about });
    setState(r.ok ? { loading: false, error: "", type: r.type, slug: r.slug, prompt: r.prompt, model: r.model } : { loading: false, error: r.error || "Could not write the brief.", type: "", slug: "", prompt: "", model: "" });
  }
  useEffect(() => { load(); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [group.id]);

  async function copy() {
    try { await navigator.clipboard.writeText(state.prompt); setCopied(true); setTimeout(() => setCopied(false), 2000); } catch {}
  }

  if (typeof document === "undefined") return null;
  return createPortal(
    <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/70 p-4" onClick={onClose}>
      <div className="flex max-h-[88vh] w-full max-w-3xl flex-col rounded-2xl border border-white/[0.12] bg-[#0b0e14] shadow-2xl" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-start gap-3 border-b border-white/[0.08] p-5">
          <div className="min-w-0 flex-1">
            <div className="text-sm font-semibold text-slate-100">Build prompt for “{group.name}”</div>
            <div className="mt-1 text-[11px] text-slate-500">Paste this into Antigravity, open on the website&apos;s project folder. It builds the page for you.</div>
            {!state.loading && !state.error && (
              <div className="mt-2 flex flex-wrap gap-2 text-[11px]">
                {state.type && <span className="rounded-md bg-cyan-500/15 px-2 py-0.5 font-semibold text-cyan-300">{state.type}</span>}
                {state.slug && <span className="rounded-md bg-white/[0.07] px-2 py-0.5 text-slate-300">{state.slug}</span>}
              </div>
            )}
          </div>
          <button onClick={onClose} className="rounded p-1 text-slate-500 hover:bg-white/10 hover:text-slate-200"><X size={16} /></button>
        </div>
        <div className="min-h-[200px] flex-1 overflow-y-auto p-5">
          {state.loading ? <div className="flex items-center gap-2 text-xs text-slate-400"><Loader2 size={14} className="animate-spin" /> Writing the brief from your keywords and your site&apos;s pages… (about 20 seconds)</div>
            : state.error ? <div className="text-xs text-rose-300">{state.error}</div>
              : <pre className="whitespace-pre-wrap break-words font-sans text-xs leading-relaxed text-slate-200">{state.prompt}</pre>}
        </div>
        <div className="flex items-center gap-3 border-t border-white/[0.08] p-4">
          <button onClick={load} disabled={state.loading} className={btnGhost}><RefreshCw size={12} /> Write again</button>
          {state.model && <span className="text-[11px] text-slate-600">Written by {state.model === "claude" ? "Claude Sonnet" : state.model}</span>}
          <button onClick={copy} disabled={state.loading || !state.prompt} className={`${btnPrimary} ml-auto`}>{copied ? <Check size={13} /> : <Copy size={13} />} {copied ? "Copied" : "Copy prompt"}</button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
