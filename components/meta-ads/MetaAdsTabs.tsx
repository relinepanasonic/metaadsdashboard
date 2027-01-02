"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { LayoutDashboard, Megaphone, Users2, Users, Activity, ClipboardList } from "lucide-react";

const TABS = [
  { href: "/meta-ads", label: "Dashboard", icon: LayoutDashboard },
  { href: "/meta-ads/brief", label: "Campaign Brief", icon: ClipboardList },
  { href: "/meta-ads/campaigns", label: "Campaigns", icon: Megaphone },
  { href: "/meta-ads/ad-doctor", label: "Ad Doctor & Rules", icon: Activity },
  { href: "/meta-ads/audience", label: "Audience", icon: Users2 },
  { href: "/meta-ads/leads", label: "WA Sales & Goals", icon: Users },
];

export default function MetaAdsTabs({ clientView = false }: { clientView?: boolean }) {
  const pathname = usePathname();
  // Campaigns is a placeholder; Audience holds uploaded customer lists that are not
  // tied to any one client, so a client must never see them.
  const tabs = clientView ? TABS.filter((t) => t.href === "/meta-ads") : TABS;

  return (
    <div className="mb-6 flex flex-wrap items-center gap-1.5 rounded-xl border border-white/[0.06] bg-[#0b0e14]/60 p-1.5">
      {tabs.map((t) => {
        const active = pathname === t.href;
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
    </div>
  );
}
