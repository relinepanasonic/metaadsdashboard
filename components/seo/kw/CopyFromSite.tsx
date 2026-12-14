"use client";

import { useState } from "react";
import { Copy, Loader2 } from "lucide-react";
import { useSeoSite } from "@/components/seo/SeoSiteProvider";

// The competitor research is kept in this browser, one set of keys per website.
const RESEARCH_KEYS = ["kw-competitors:", "kw-about:", "kw-removed:", "kw-results:"];

// For a workspace with more than one website: research once, then copy it across.
export default function CopyFromSite({ siteId }: { siteId: string }) {
  const { sitesForSelectedBrand } = useSeoSite();
  const others = sitesForSelectedBrand.filter((s) => s.id !== siteId && !s.parent_site_id);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  if (!others.length) return null;

  async function copy(fromId: string, domain: string) {
    if (!window.confirm(`Copy the keywords, groups and competitor research from ${domain} into this website? Nothing is removed here.`)) return;
    setBusy(fromId);
    setError("");
    const res = await fetch("/api/seo/keywords/copy", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ fromSiteId: fromId, toSiteId: siteId }) })
      .then((r) => r.json()).catch(() => ({ ok: false, error: "Network error" }));
    if (!res.ok) {
      setBusy("");
      return setError(res.error || "Could not copy.");
    }
    try {
      for (const key of RESEARCH_KEYS) {
        const value = localStorage.getItem(key + fromId);
        if (value && !localStorage.getItem(key + siteId)) localStorage.setItem(key + siteId, value);
      }
    } catch { /* private window: the saved keywords and groups are copied anyway */ }
    window.alert(`Copied ${res.keywords} keyword(s) and ${res.groups} new group(s). Choose each group's page in Priorities.`);
    window.location.reload();
  }

  return (
    <div className="flex flex-wrap items-center gap-2 rounded-xl border border-white/[0.07] bg-white/[0.02] px-4 py-2.5 text-xs text-slate-400">
      <Copy size={13} className="text-cyan-300" /> Same niche as another website? Skip the research:
      {others.map((s) => (
        <button key={s.id} type="button" disabled={busy !== ""} onClick={() => copy(s.id, s.domain)} className="inline-flex items-center gap-1.5 rounded-lg bg-cyan-500/15 px-3 py-1.5 text-[11px] font-semibold text-cyan-300 hover:bg-cyan-500/25 disabled:opacity-40">
          {busy === s.id && <Loader2 size={12} className="animate-spin" />} Copy from {s.domain}
        </button>
      ))}
      {error && <span className="text-rose-300">{error}</span>}
    </div>
  );
}
