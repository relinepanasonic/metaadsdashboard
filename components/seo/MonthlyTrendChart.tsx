"use client";

import { useEffect, useMemo, useState } from "react";
import { ResponsiveContainer, ComposedChart, Bar, Line, Area, XAxis, YAxis, CartesianGrid, Tooltip } from "recharts";
import { compactNumber, formatNumber } from "@/lib/format";

export interface MonthlyRow {
  month: string; // YYYY-MM
  clicks: number;
  impressions: number;
  avgPosition: number;
  ctr: number;
}

type Series = "clicks" | "impressions" | "position";

const SERIES: { key: Series; label: string; color: string }[] = [
  { key: "clicks", label: "Clicks", color: "#22d3ee" },
  { key: "impressions", label: "Impressions", color: "#8b5cf6" },
  { key: "position", label: "Avg. position", color: "#d946ef" },
];

function monthLabel(ym: string): string {
  const [y, m] = ym.split("-").map(Number);
  return new Date(y, m - 1, 1).toLocaleDateString("en-US", { month: "short", year: "2-digit" });
}

// Month-over-month performance. Each series can be switched on and off (like Search Console),
// and each has its own scale: clicks and impressions differ by 100x, position runs top-down.
export default function MonthlyTrendChart({ data }: { data: MonthlyRow[] }) {
  const [mounted, setMounted] = useState(false);
  const [on, setOn] = useState<Record<Series, boolean>>({ clicks: true, impressions: true, position: true });
  useEffect(() => setMounted(true), []);

  const totals = useMemo(() => {
    const clicks = data.reduce((s, d) => s + d.clicks, 0);
    const impressions = data.reduce((s, d) => s + d.impressions, 0);
    const posW = data.reduce((s, d) => s + d.avgPosition * d.impressions, 0);
    return { clicks, impressions, position: impressions > 0 ? posW / impressions : 0 };
  }, [data]);

  if (!mounted) return <div className="h-full w-full" />;

  const chartData = data.map((d) => ({ ...d, label: monthLabel(d.month), position: d.avgPosition }));
  const toggle = (k: Series) => setOn((prev) => {
    const next = { ...prev, [k]: !prev[k] };
    return Object.values(next).some(Boolean) ? next : prev; // keep at least one series visible
  });
  const value = (k: Series) => (k === "position" ? totals.position.toFixed(1) : formatNumber(totals[k]));

  return (
    <div className="flex h-full flex-col">
      <div className="mb-2 flex flex-wrap gap-2">
        {SERIES.map((s) => (
          <button
            key={s.key}
            onClick={() => toggle(s.key)}
            aria-pressed={on[s.key]}
            className={`rounded-lg px-3 py-1.5 text-left transition-colors ${on[s.key] ? "" : "bg-white/[0.03] opacity-60 hover:opacity-100"}`}
            style={on[s.key] ? { background: `${s.color}22`, boxShadow: `inset 0 0 0 1px ${s.color}88` } : undefined}
          >
            <div className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
              <span className="h-2 w-2 rounded-full" style={{ background: on[s.key] ? s.color : "#475569" }} />
              {s.label}
            </div>
            <div className="text-sm font-black" style={{ color: on[s.key] ? s.color : "#64748b" }}>{value(s.key)}</div>
          </button>
        ))}
      </div>

      <div className="min-h-0 flex-1">
        <ResponsiveContainer width="100%" height="100%">
          <ComposedChart data={chartData} margin={{ top: 8, right: 4, left: 0, bottom: 0 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="rgba(120,160,255,0.08)" vertical={false} />
            <XAxis dataKey="label" tick={{ fill: "#7c8bb0", fontSize: 11 }} axisLine={{ stroke: "rgba(120,160,255,0.15)" }} tickLine={false} />
            <YAxis yAxisId="clicks" hide={!on.clicks} tick={{ fill: "#22d3ee", fontSize: 11 }} axisLine={false} tickLine={false} tickFormatter={(v) => compactNumber(v as number)} width={on.clicks ? 40 : 0} allowDecimals={false} />
            <YAxis yAxisId="impr" hide={!on.impressions} orientation="right" tick={{ fill: "#a78bfa", fontSize: 11 }} axisLine={false} tickLine={false} tickFormatter={(v) => compactNumber(v as number)} width={on.impressions ? 44 : 0} />
            <YAxis yAxisId="pos" hide={!on.position} orientation="right" reversed tick={{ fill: "#e879f9", fontSize: 11 }} axisLine={false} tickLine={false} width={on.position ? 32 : 0} />
            <Tooltip
              contentStyle={{ background: "#0b0e14", border: "1px solid rgba(120,160,255,0.2)", borderRadius: 8, fontSize: 12 }}
              labelStyle={{ color: "#e5e9f0" }}
              itemStyle={{ color: "#e5e9f0" }}
              formatter={(value, name) =>
                name === "position" ? [Number(value).toFixed(1), "Avg. position"] : name === "impressions" ? [formatNumber(Number(value) || 0), "Impressions"] : [formatNumber(Number(value) || 0), "Clicks"]
              }
            />
            {on.impressions && <Area yAxisId="impr" type="monotone" dataKey="impressions" stroke="#8b5cf6" strokeWidth={2} fill="#8b5cf6" fillOpacity={0.14} dot={{ r: 3, fill: "#8b5cf6" }} />}
            {on.clicks && <Bar yAxisId="clicks" dataKey="clicks" fill="#22d3ee" radius={[4, 4, 0, 0]} barSize={22} />}
            {on.position && <Line yAxisId="pos" type="monotone" dataKey="position" stroke="#d946ef" strokeWidth={2.5} dot={{ r: 3, fill: "#d946ef" }} />}
          </ComposedChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}
