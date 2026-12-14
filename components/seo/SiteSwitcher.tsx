"use client";

import { usePathname } from "next/navigation";
import { Globe2, Layers } from "lucide-react";
import { useSeoSite } from "./SeoSiteProvider";

// Which website you are looking at, for a workspace with more than one.
// "All websites" exists on the Overview only; every other tab works on one website at a time.
export default function SiteSwitcher() {
  const pathname = usePathname();
  const { sitesForSelectedBrand, selected, setSelected, viewAll, setViewAll } = useSeoSite();
  if (sitesForSelectedBrand.length < 2) return null;
  if (pathname === "/seo/connect" || pathname === "/seo/blog/connection") return null; // these list every website already

  const overview = pathname === "/seo";
  const chip = (on: boolean) =>
    `inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-xs font-semibold transition-colors ${on ? "bg-cyan-500/20 text-cyan-200 shadow-[inset_0_0_0_1px_rgba(34,211,238,0.45)]" : "bg-white/[0.04] text-slate-400 hover:text-slate-200"}`;

  return (
    <div className="mb-4 flex flex-wrap items-center gap-2">
      <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">Website</span>
      {overview && (
        <button type="button" onClick={() => setViewAll(true)} className={chip(viewAll)}><Layers size={13} /> All websites</button>
      )}
      {sitesForSelectedBrand.map((s) => (
        <button key={s.id} type="button" title={s.label} onClick={() => { setSelected(s.id); setViewAll(false); }} className={chip(selected === s.id && !(overview && viewAll))}>
          <Globe2 size={13} /> {s.domain}
        </button>
      ))}
    </div>
  );
}
