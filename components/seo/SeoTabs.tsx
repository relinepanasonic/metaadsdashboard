"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { LayoutDashboard, Bookmark, Factory, Sparkles, Network, Settings2 } from "lucide-react";
import { useSeoSite } from "./SeoSiteProvider";

// One workflow, left to right: see how it is going -> pick keywords -> write for them -> link to them -> AI search -> set up.
// Each tab owns the pages under it; the second row shows the steps inside the tab you are in.
type Sub = { href: string; label: string; staffOnly?: boolean };
type Tab = { id: string; href: string; label: string; icon: typeof LayoutDashboard; match: string[]; staffOnly?: boolean; subs?: Sub[] };

const TABS: Tab[] = [
  { id: "overview", href: "/seo", label: "Overview", icon: LayoutDashboard, match: ["/seo"] },
  {
    id: "keywords", href: "/seo/keywords", label: "Keywords", icon: Bookmark,
    match: ["/seo/research", "/seo/keywords", "/seo/rankings"],
    subs: [
      { href: "/seo/research", label: "Find", staffOnly: true },
      { href: "/seo/keywords", label: "Shortlist" },
      { href: "/seo/rankings", label: "Rank tracker" },
    ],
  },
  { id: "blog", href: "/seo/blog", label: "Blog", icon: Factory, match: ["/seo/blog", "/seo/content"] },
  { id: "backlinks", href: "/seo/network", label: "Backlinks", icon: Network, match: ["/seo/network"], staffOnly: true },
  { id: "geo", href: "/seo/geo", label: "GEO", icon: Sparkles, match: ["/seo/geo"], staffOnly: true },
  {
    id: "setup", href: "/seo/connect", label: "Setup", icon: Settings2, match: ["/seo/connect", "/seo/technical", "/seo/website"], staffOnly: true,
    subs: [
      { href: "/seo/connect", label: "Websites" },
      { href: "/seo/technical", label: "Technical checks" },
    ],
  },
];

const on = (pathname: string, base: string) => (base === "/seo" ? pathname === "/seo" : pathname === base || pathname.startsWith(base + "/"));

export default function SeoTabs() {
  const pathname = usePathname();
  const { isClient } = useSeoSite();
  const tabs = TABS.filter((t) => !(isClient && t.staffOnly));
  const current = tabs.find((t) => t.match.some((m) => on(pathname, m)));
  const subs = current?.subs?.filter((s) => !(isClient && s.staffOnly));

  return (
    <div className="mb-6">
      <nav className="flex flex-wrap items-center gap-x-1 border-b border-white/[0.07]" aria-label="SEO sections">
        {tabs.map((t) => {
          const active = current?.id === t.id;
          const Icon = t.icon;
          return (
            <Link
              key={t.id}
              href={t.id === "keywords" && !isClient ? "/seo/research" : t.href}
              className={`-mb-px flex items-center gap-2 border-b-2 px-4 pb-3 pt-2 text-[13px] font-semibold transition-colors ${
                active ? "border-cyan-400 text-cyan-300" : "border-transparent text-slate-500 hover:text-slate-200"
              }`}
            >
              <Icon size={15} />
              {t.label}
            </Link>
          );
        })}
      </nav>

      {subs && subs.length > 1 && (
        <div className="mt-4 inline-flex items-center gap-1 rounded-xl border border-white/[0.07] bg-white/[0.03] p-1" role="tablist">
          {subs.map((s, i) => {
            const active = on(pathname, s.href);
            return (
              <Link
                key={s.href}
                href={s.href}
                className={`flex items-center gap-2 rounded-lg px-4 py-1.5 text-xs font-semibold transition-colors ${
                  active ? "bg-cyan-500/15 text-cyan-200" : "text-slate-400 hover:bg-white/[0.05] hover:text-slate-200"
                }`}
              >
                {current?.id === "keywords" && <span className={`grid h-4 w-4 place-items-center rounded-full text-[9px] ${active ? "bg-cyan-400 text-slate-900" : "bg-white/10 text-slate-400"}`}>{i + (isClient ? 2 : 1)}</span>}
                {s.label}
              </Link>
            );
          })}
        </div>
      )}
    </div>
  );
}
