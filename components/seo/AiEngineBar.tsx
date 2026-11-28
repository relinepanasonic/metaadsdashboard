"use client";

import type { AiEngineStat } from "@/lib/seo/mock";

export default function AiEngineBar({ data }: { data: AiEngineStat[] }) {
  return (
    <div className="flex h-[240px] w-full flex-col justify-center gap-4 px-1">
      {data.map((d) => (
        <div key={d.engine} className="flex flex-col gap-1.5">
          <div className="flex items-center justify-between text-xs">
            <span className="flex items-center gap-2 font-semibold text-slate-200">
              <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: d.color, boxShadow: `0 0 8px ${d.color}88` }} />
              {d.engine}
            </span>
            <span className="font-bold tabular-nums text-slate-100">{d.visibility}%</span>
          </div>
          <div className="h-2.5 w-full overflow-hidden rounded-full bg-white/[0.06]">
            <div
              className="h-full rounded-full transition-all duration-500"
              style={{
                width: `${Math.max(2, Math.min(100, d.visibility))}%`,
                backgroundColor: d.color,
                boxShadow: `0 0 12px ${d.color}66`,
              }}
            />
          </div>
        </div>
      ))}
    </div>
  );
}
