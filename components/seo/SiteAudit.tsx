"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ClipboardCheck, Download, Loader2, Printer } from "lucide-react";
import { useWorkspace } from "@/components/WorkspaceProvider";
import { reportHtml } from "@/lib/seo/auditReport";
import type { Audit } from "@/lib/services/siteAudit";

interface Saved { id: string; domain: string; score: number; created_at: string }

const btn = "inline-flex items-center gap-1.5 rounded-lg bg-cyan-500/15 px-4 py-2 text-xs font-semibold text-cyan-200 hover:bg-cyan-500/25 disabled:opacity-50";

export default function SiteAudit() {
  const { workspaceId } = useWorkspace();
  const [url, setUrl] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [warning, setWarning] = useState("");
  const [audit, setAudit] = useState<Audit | null>(null);
  const [saved, setSaved] = useState<Saved[]>([]);
  const frame = useRef<HTMLIFrameElement>(null);
  const html = useMemo(() => (audit ? reportHtml(audit) : ""), [audit]);

  const load = useCallback(async () => {
    const j = await fetch(`/api/seo/audit?clientId=${workspaceId ?? ""}`, { cache: "no-store" }).then((r) => r.json()).catch(() => ({}));
    setSaved(j.audits ?? []);
    setWarning(j.warning ?? "");
  }, [workspaceId]);
  useEffect(() => { setAudit(null); setError(""); load(); }, [load]);

  async function run() {
    setBusy(true);
    setError("");
    const j = await fetch("/api/seo/audit", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ url, clientId: workspaceId }) })
      .then((r) => r.json()).catch(() => ({ ok: false, error: "Network error" }));
    setBusy(false);
    if (!j.ok) return setError(j.error || "Audit failed.");
    setAudit(j.audit);
    await load();
    setWarning(j.warning ?? "");
  }

  async function open(id: string) {
    const j = await fetch(`/api/seo/audit?id=${id}`, { cache: "no-store" }).then((r) => r.json()).catch(() => ({}));
    if (j.ok) setAudit(j.audit);
  }

  function download() {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([html], { type: "text/html" }));
    a.download = `audit-seo-${audit!.domain}.html`;
    a.click();
    URL.revokeObjectURL(a.href);
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="glass-panel p-5">
        <div className="mb-1 flex items-center gap-2 text-sm font-semibold text-slate-100"><ClipboardCheck size={16} className="text-cyan-300" /> Audit a client&apos;s website</div>
        <p className="mb-3 text-xs text-slate-500">For websites we don&apos;t manage, including prospects. No access needed. The report is in Bahasa Indonesia and takes about a minute.</p>
        <div className="flex flex-wrap gap-2">
          <input value={url} onChange={(e) => setUrl(e.target.value)} onKeyDown={(e) => e.key === "Enter" && !busy && url.trim() && run()} placeholder="arvian.id" className="min-w-[240px] flex-1 rounded-lg border border-white/[0.12] bg-[#0b0e14] px-3 py-2 text-sm text-slate-100 placeholder:text-slate-600 focus:border-cyan-500/50 focus:outline-none" />
          <button onClick={run} disabled={busy || !url.trim()} className={btn}>{busy ? <Loader2 size={13} className="animate-spin" /> : <ClipboardCheck size={13} />} {busy ? "Checking…" : "Run audit"}</button>
        </div>
        {error && <div className="mt-2 text-xs text-rose-300">{error}</div>}
        {warning && <div className="mt-2 text-xs text-amber-300">{warning}</div>}
        {saved.length > 0 && (
          <div className="mt-4 flex flex-wrap gap-2">
            {saved.map((s) => (
              <button key={s.id} onClick={() => open(s.id)} className="rounded-full border border-white/[0.1] bg-white/[0.04] px-3 py-1 text-xs text-slate-200 hover:bg-white/[0.08]">
                {s.domain} <b className={s.score >= 80 ? "text-emerald-300" : s.score >= 55 ? "text-amber-300" : "text-rose-300"}>{s.score}</b> <span className="text-slate-500">{new Date(s.created_at).toLocaleDateString("en-GB", { day: "numeric", month: "short" })}</span>
              </button>
            ))}
          </div>
        )}
      </div>

      {audit && (
        <div className="glass-panel p-3">
          <div className="mb-3 flex flex-wrap gap-2">
            <button onClick={() => frame.current?.contentWindow?.print()} className={btn}><Printer size={13} /> Print / Save as PDF</button>
            <button onClick={download} className={btn}><Download size={13} /> Download report</button>
          </div>
          <iframe ref={frame} title="Audit report" srcDoc={html} sandbox="allow-same-origin allow-modals" className="h-[75vh] w-full rounded-lg bg-white" />
        </div>
      )}
    </div>
  );
}
