import { Plug, ChevronRight } from "lucide-react";
import { redirect } from "next/navigation";
import Link from "next/link";
import PagePlaceholder from "@/components/PagePlaceholder";
import { getCurrentUser, hasFullAccess } from "@/lib/auth/currentUser";
import { META_CONNECTED } from "@/lib/services/metaAds";
import { googleConfigured } from "@/lib/services/googleAds";
import { SEARCH_CONSOLE_CONFIGURED } from "@/lib/services/searchConsole";

export default async function ConnectionsPage() {
  const me = await getCurrentUser();
  if (me?.role === "client") redirect("/");

  const CONNECTIONS = [
    { name: "Meta Business", detail: "Ad accounts, Pages and Instagram per client", status: META_CONNECTED ? "Connected" : "Not linked", color: META_CONNECTED ? "#34d399" : "#fb7185", href: me && hasFullAccess(me.role) ? "/connections/meta" : (null as string | null) },
    { name: "Google Ads API", detail: "REST + OAuth · Google Ads page", status: googleConfigured() ? "Connected" : "Setup needed", color: googleConfigured() ? "#34d399" : "#fbbf24", href: "/google-ads" },
    { name: "Google Search Console", detail: "SEO#1 module", status: SEARCH_CONSOLE_CONFIGURED ? "Configured" : "Setup needed", color: SEARCH_CONSOLE_CONFIGURED ? "#34d399" : "#fbbf24", href: "/seo/connect" },
    { name: "Supabase", detail: "ProfMetaAds", status: "Connected", color: "#34d399", href: null },
    { name: "Next.js API", detail: "/api/dashboard", status: "Connected", color: "#34d399", href: null },
  ];

  return (
    <PagePlaceholder icon={Plug} title="Connections" subtitle="Data source status">
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        {CONNECTIONS.map((c) => {
          const card = (
            <div className={`glass-panel flex items-center justify-between p-4 ${c.href ? "glass-panel-hover cursor-pointer" : ""}`}>
              <div>
                <div className="text-sm font-semibold text-slate-100">{c.name}</div>
                <div className="text-[11px] text-slate-500">{c.detail}</div>
              </div>
              <div className="flex items-center gap-2">
                <span className="flex items-center gap-1.5 text-xs font-medium" style={{ color: c.color }}>
                  <span className="h-2 w-2 rounded-full" style={{ background: c.color }} />
                  {c.status}
                </span>
                {c.href && <ChevronRight size={14} className="text-slate-500" />}
              </div>
            </div>
          );
          return c.href ? <Link key={c.name} href={c.href}>{card}</Link> : <div key={c.name}>{card}</div>;
        })}
      </div>
    </PagePlaceholder>
  );
}
