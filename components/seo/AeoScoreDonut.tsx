"use client";

function scoreColor(score: number): string {
  if (score >= 70) return "#34d399";
  if (score >= 45) return "#22d3ee";
  if (score >= 25) return "#fbbf24";
  return "#fb7185";
}

function scoreLabel(score: number): string {
  if (score >= 70) return "Strong AI visibility";
  if (score >= 45) return "Growing visibility";
  if (score >= 25) return "Needs attention";
  return "Low visibility";
}

export default function AeoScoreDonut({ score }: { score: number }) {
  const clamped = Math.max(0, Math.min(100, score));
  const color = scoreColor(clamped);
  const size = 188;
  const stroke = 14;
  const r = (size - stroke) / 2;
  const circumference = 2 * Math.PI * r;
  const offset = circumference - (clamped / 100) * circumference;

  return (
    <div className="flex h-[240px] w-full flex-col items-center justify-center">
      <div className="relative" style={{ width: size, height: size }}>
        <svg width={size} height={size} className="-rotate-90">
          <circle
            cx={size / 2}
            cy={size / 2}
            r={r}
            fill="none"
            stroke="rgba(120,160,255,0.1)"
            strokeWidth={stroke}
          />
          <circle
            cx={size / 2}
            cy={size / 2}
            r={r}
            fill="none"
            stroke={color}
            strokeWidth={stroke}
            strokeLinecap="round"
            strokeDasharray={circumference}
            strokeDashoffset={offset}
            style={{ filter: `drop-shadow(0 0 10px ${color}66)`, transition: "stroke-dashoffset 0.6s ease" }}
          />
        </svg>
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center">
          <span className="text-4xl font-black leading-none" style={{ color, textShadow: `0 0 20px ${color}55` }}>
            {clamped}
          </span>
          <span className="mt-1.5 text-[10px] font-bold uppercase tracking-widest text-slate-300">AEO Score</span>
          <span className="mt-0.5 text-[10px] text-slate-500">out of 100</span>
        </div>
      </div>
      <div className="mt-3 text-xs font-medium text-slate-400">{scoreLabel(clamped)}</div>
    </div>
  );
}
