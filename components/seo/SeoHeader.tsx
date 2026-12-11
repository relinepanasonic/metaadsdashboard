"use client";

import Link from "next/link";
import { Search, Building2, CheckCircle2, AlertCircle, Globe2, Plug } from "lucide-react";
import { useSeoSite } from "./SeoSiteProvider";
import CustomSelect from "@/components/CustomSelect";

// Shows the SEO #1 title + live connection status pills for the active workspace's website
// so you can see at a glance what is connected and jump straight to fix anything missing.
export default function SeoHeader() {
  const { loading, isClient, clientName, selectedSite, sitesForSelectedBrand, selected, setSelected } = useSeoSite();

  const gscOk = selectedSite?.status === "connected";
  const blogOk = Boolean(selectedSite?.publish_url && selectedSite?.publish_secret);

  return (
    <div className="mb-5 flex flex-wrap items-center gap-3">
      <span
        className="grid h-10 w-10 shrink-0 place-items-center rounded-xl"
        style={{ background: "rgba(34,211,238,0.12)", boxShadow: "0 0 0 1px rgba(34,211,238,0.35)" }}
      >
        <Search size={20} className="text-cyan-400" />
      </span>

      <div className="min-w-0">
        <div className="flex flex-wrap items-center gap-2">
          <h1 className="text-xl font-black tracking-tight text-white sm:text-2xl">
            SEO <span className="neon-text-cyan">#1</span>
          </h1>
          {!loading && selectedSite && (
            <span className="inline-flex items-center gap-1.5 rounded-full border border-white/[0.08] bg-white/[0.04] px-2.5 py-0.5 text-[11px] font-medium text-slate-300">
              <Globe2 size={11} className="text-cyan-400" />
              {selectedSite.domain}
            </span>
          )}
        </div>
        <p className="text-xs text-slate-500">Pick keywords, write for them, link to them, track the result</p>
      </div>

      {!loading && isClient && (
        <div className="ml-auto flex items-center gap-2">
          <Building2 size={14} className="shrink-0 text-slate-500" />
          <span className="rounded-lg bg-white/[0.05] px-3 py-1.5 text-xs font-semibold text-slate-200">{clientName || "Your brand"}</span>
        </div>
      )}

      {!loading && !isClient && (
        <div className="ml-auto flex flex-wrap items-center gap-2">
          {sitesForSelectedBrand.length > 1 && (
            <CustomSelect size="sm" className="min-w-[190px]" value={selected} onChange={setSelected} options={sitesForSelectedBrand.map((x) => ({ value: x.id, label: x.label }))} />
          )}
          {/* Quick status pills — click to jump straight to setup if not connected */}
          {selectedSite ? (
            <>
              <Link
                href="/seo/connect"
                title="Google Search Console connection"
                className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-[11px] font-semibold transition-colors ${
                  gscOk
                    ? "bg-emerald-500/10 text-emerald-300 hover:bg-emerald-500/20"
                    : "bg-amber-500/10 text-amber-300 hover:bg-amber-500/20"
                }`}
              >
                {gscOk ? <CheckCircle2 size={12} /> : <AlertCircle size={12} />}
                {gscOk ? "Search Console" : "Connect Search Console"}
              </Link>
              <Link
                href="/seo/blog/connection"
                title="Website blog auto-publish connection"
                className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-[11px] font-semibold transition-colors ${
                  blogOk
                    ? "bg-emerald-500/10 text-emerald-300 hover:bg-emerald-500/20"
                    : "bg-white/[0.05] text-slate-400 hover:bg-white/[0.1] hover:text-slate-200"
                }`}
              >
                {blogOk ? <CheckCircle2 size={12} /> : <Plug size={12} />}
                {blogOk ? "Blog Connected" : "Connect Blog"}
              </Link>
            </>
          ) : (
            <Link
              href="/seo/connect"
              className="inline-flex items-center gap-1.5 rounded-lg bg-amber-500/15 px-3 py-1.5 text-xs font-semibold text-amber-300 hover:bg-amber-500/25"
              style={{ boxShadow: "inset 0 0 0 1px rgba(251,191,36,0.35)" }}
            >
              <Plug size={13} /> Add Website for this Workspace
            </Link>
          )}

        </div>
      )}
    </div>
  );
}
