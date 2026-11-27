"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { LayoutDashboard, SearchCode, Factory, Sparkles, Wrench, Bookmark, Globe2, Network } from "lucide-react";
import CustomSelect from "@/components/CustomSelect";
import { useSeoSite } from "./SeoSiteProvider";

// Tabs a client can open. Research runs paid keyword lookups; GEO and Technical
// still show demo numbers, which a client should not be shown as their own.
const CLIENT_TABS = new Set(["/seo", "/seo/keywords", "/seo/blog"]);

const TABS = [
  { href: "/seo", label: "Dashboard", icon: LayoutDashboard },
  { href: "/seo/research", label: "Research", icon: SearchCode },
  { href: "/seo/keywords", label: "Keywords", icon: Bookmark },
  { href: "/seo/blog", label: "Blog Engine", icon: Factory },
  { href: "/seo/network", label: "Media Network", icon: Network },
  { href: "/seo/geo", label: "GEO & AI Visibility", icon: Sparkles },
  { href: "/seo/technical", label: "Technical & Indexing", icon: Wrench },
];

export default function SeoTabs() {
  const pathname = usePathname();
  const { isClient, sitesForSelectedBrand, selected, setSelected, loading } = useSeoSite();
  const tabs = isClient ? TABS.filter((t) => CLIENT_TABS.has(t.href)) : TABS;

  return (
    <div className="mb-6 flex flex-wrap items-center gap-1.5 rounded-xl border border-white/[0.06] bg-[#0b0e14]/60 p-1.5">
      {tabs.map((t) => {
        // Blog Engine has sub-pages, so it stays highlighted anywhere inside /seo/blog.
        const active = pathname === t.href || (t.href !== "/seo" && pathname.startsWith(t.href + "/"));
        const Icon = t.icon;
        return (
          <Link
            key={t.href}
            href={t.href}
            className={`flex items-center gap-2 rounded-lg px-3.5 py-2 text-xs font-semibold transition-all ${
              active
                ? "bg-cyan-500/15 text-cyan-300"
                : "text-slate-400 hover:bg-white/[0.04] hover:text-slate-200"
            }`}
            style={active ? { boxShadow: "inset 0 0 0 1px rgba(34,211,238,0.35)" } : undefined}
          >
            <Icon size={14} style={active ? { color: "#22d3ee" } : undefined} />
            {t.label}
          </Link>
        );
      })}
      {/* Only shown when this single workspace has multiple websites/subsites. */}
      {!loading && sitesForSelectedBrand.length > 1 && (
        <div className="ml-auto flex items-center gap-2 pr-1">
          <Globe2 size={14} className="shrink-0 text-slate-500" />
          <CustomSelect size="sm" className="min-w-[190px]" value={selected} onChange={setSelected} options={sitesForSelectedBrand.map((s) => ({ value: s.id, label: s.label }))} />
        </div>
      )}
    </div>
  );
}
