"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Bot, Factory, Globe2, Link2, Upload } from "lucide-react";
import { useSeoSite } from "./SeoSiteProvider";

// Clear numbered steps for the Blog Engine workflow. Clients only see Articles.
const SUB_TABS = [
  { href: "/seo/blog/connection", label: "1. Connect Website", icon: Link2, staffOnly: true },
  { href: "/seo/blog/hosted", label: "1b. Hosted Blog", icon: Globe2, staffOnly: true },
  { href: "/seo/blog/content", label: "2. Articles", icon: Factory, staffOnly: false },
  { href: "/seo/blog/uploader", label: "3. Uploader", icon: Upload, staffOnly: true },
  { href: "/seo/blog/autopilot", label: "4. Autopilot", icon: Bot, staffOnly: true },
];

export default function BlogSubTabs() {
  const pathname = usePathname();
  const { isClient } = useSeoSite();
  const tabs = SUB_TABS.filter((t) => !(isClient && t.staffOnly));

  return (
    <div className="mb-5 flex flex-wrap items-center gap-6 border-b border-white/[0.07]">
      {tabs.map((t) => {
        const active = pathname === t.href;
        const Icon = t.icon;
        return (
          <Link
            key={t.href}
            href={t.href}
            className={`-mb-px flex items-center gap-2 border-b-2 px-1 pb-3 pt-1 text-xs font-semibold transition-colors ${
              active ? "border-cyan-400 text-cyan-300" : "border-transparent text-slate-500 hover:text-slate-200"
            }`}
          >
            <Icon size={14} />
            {t.label}
          </Link>
        );
      })}
    </div>
  );
}
