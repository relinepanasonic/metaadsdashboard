"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { LayoutDashboard, SearchCode, Factory, Sparkles, Wrench, Bookmark, Globe2, Network, LineChart } from "lucide-react";
import CustomSelect from "@/components/CustomSelect";
import { useSeoSite } from "./SeoSiteProvider";

// Tabs a client can open. Research, Backlink Network, GEO and Technical are staff-only.
const CLIENT_TABS = new Set(["/seo", "/seo/keywords", "/seo/rankings", "/seo/blog"]);

const CORE_TABS = [
  { href: "/seo", label: "Overview", icon: LayoutDashboard },
  { href: "/seo/research", label: "Research", icon: SearchCode },
  { href: "/seo/keywords", label: "Keywords", icon: Bookmark },
  { href: "/seo/rankings", label: "Rank Tracker", icon: LineChart },
  { href: "/seo/blog", label: "Blog Engine", icon: Factory },
  { href: "/seo/network", label: "Backlink Network", icon: Network },
];

const LAB_TABS = [
  { href: "/seo/geo", label: "GEO", icon: Sparkles },
  { href: "/seo/technical", label: "Technical", icon: Wrench },
];

export default function SeoTabs() {
  const pathname = usePathname();
  const { isClient, sitesForSelectedBrand, selected, setSelected, loading } = useSeoSite();
  const core = isClient ? CORE_TABS.filter((t) => CLIENT_TABS.has(t.href)) : CORE_TABS;
  const labs = isClient ? [] : LAB_TABS;

  const renderTab = (t: (typeof CORE_TABS)[number], muted = false) => {
    const active = pathname === t.href || (t.href !== "/seo" && pathname.startsWith(t.href + "/"));
    const Icon = t.icon;
    return (
      <Link
        key={t.href}
        href={t.href}
        className={`flex items-center gap-2 rounded-lg px-3.5 py-2 text-xs font-semibold transition-all ${
          active
            ? "bg-cyan-500/15 text-cyan-300"
            : muted
              ? "text-slate-500 hover:bg-white/[0.04] hover:text-slate-300"
              : "text-slate-400 hover:bg-white/[0.04] hover:text-slate-200"
        }`}
        style={active ? { boxShadow: "inset 0 0 0 1px rgba(34,211,238,0.35)" } : undefined}
      >
        <Icon size={14} style={active ? { color: "#22d3ee" } : undefined} />
        {t.label}
      </Link>
    );
  };

  return (
    <div className="mb-6 flex flex-wrap items-center gap-1.5 rounded-xl border border-white/[0.06] bg-[#0b0e14]/60 p-1.5">
      {core.map((t) => renderTab(t, false))}

      {labs.length > 0 && (
        <>
          <span className="mx-1 hidden h-4 w-px bg-white/[0.08] sm:inline-block" />
          {labs.map((t) => renderTab(t, true))}
        </>
      )}

      {/* Only shown when this single workspace has multiple websites/subsites. */}
      {!loading && sitesForSelectedBrand.length > 1 && (
        <div className="ml-auto flex items-center gap-2 pr-1">
          <Globe2 size={14} className="shrink-0 text-slate-500" />
          <CustomSelect
            size="sm"
            className="min-w-[190px]"
            value={selected}
            onChange={setSelected}
            options={sitesForSelectedBrand.map((s) => ({ value: s.id, label: s.label }))}
          />
        </div>
      )}
    </div>
  );
}
