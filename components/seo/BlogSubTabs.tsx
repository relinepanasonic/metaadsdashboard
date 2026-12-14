"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { History, Lightbulb, Link2, Newspaper, Send } from "lucide-react";
import { useSeoSite } from "./SeoSiteProvider";

// Blog = Topics -> Publish -> Blog Log, plus a one-time website setup. Clients only see the articles.
// The article editor (/seo/blog/content) is opened with "Read"; staff no longer have a tab for it.
const STEPS = [
  { href: "/seo/blog/topics", label: "1. Topics", icon: Lightbulb, staffOnly: true },
  { href: "/seo/blog/content", label: "Articles", icon: Newspaper, staffOnly: false, clientOnly: true },
  { href: "/seo/blog/publish", label: "2. Publish", icon: Send, staffOnly: true },
  { href: "/seo/blog/log", label: "3. Blog Log", icon: History, staffOnly: true },
];
const SETUP = [
  { href: "/seo/blog/connection", label: "On your domain (site.com/blog)" },
  { href: "/seo/blog/hosted", label: "Hosted subdomain (blog.site.com)" },
];

export default function BlogSubTabs() {
  const pathname = usePathname();
  const { isClient } = useSeoSite();
  const inSetup = SETUP.some((s) => s.href === pathname);

  return (
    <>
      <div className="mb-5 flex flex-wrap items-center gap-6 border-b border-white/[0.07]">
        {STEPS.filter((t) => (isClient ? !t.staffOnly : !t.clientOnly)).map((t) => {
          const active = pathname === t.href;
          const Icon = t.icon;
          return (
            <Link key={t.href} href={t.href} className={`-mb-px flex items-center gap-2 border-b-2 px-1 pb-3 pt-1 text-xs font-semibold transition-colors ${active ? "border-cyan-400 text-cyan-300" : "border-transparent text-slate-500 hover:text-slate-200"}`}>
              <Icon size={14} />{t.label}
            </Link>
          );
        })}
        {!isClient && (
          <Link href="/seo/blog/connection" className={`mb-2 ml-auto flex items-center gap-2 rounded-lg border px-3 py-1.5 text-xs font-semibold ${inSetup ? "border-cyan-400/50 bg-cyan-500/10 text-cyan-200" : "border-white/[0.1] text-slate-400 hover:bg-white/[0.05]"}`}>
            <Link2 size={13} /> Website setup
          </Link>
        )}
      </div>
      {inSetup && !isClient && (
        <div className="mb-4 flex flex-wrap items-center gap-2">
          {SETUP.map((s) => (
            <Link key={s.href} href={s.href} className={`rounded-lg px-3 py-2 text-xs font-semibold ${pathname === s.href ? "bg-cyan-500/20 text-cyan-200" : "bg-white/[0.04] text-slate-400 hover:text-slate-200"}`}>{s.label}</Link>
          ))}
          <span className="text-[11px] text-slate-500">Set up one of the two, once. Your own domain is better for Google if you can edit the website.</span>
        </div>
      )}
    </>
  );
}
