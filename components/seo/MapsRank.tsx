"use client";

import { useEffect, useState } from "react";
import { Loader2, MapPin, Star } from "lucide-react";
import CustomSelect from "@/components/CustomSelect";
import { useSeoSite } from "@/components/seo/SeoSiteProvider";
import { CITIES } from "@/lib/seo/cities";

interface Place { rank: number; name: string; rating: number | null; reviews: number; category: string; address: string; mine?: boolean }
interface Row { keyword: string; mine: Place | null; top: Place[]; error?: string }
interface Saved { name: string; city: string; keywords: string; checkedAt?: string; results?: Row[]; before?: Record<string, number | null> }

const inputCls = "w-full rounded-lg border border-white/[0.12] bg-[#0b0e14] px-3 py-2 text-xs text-slate-100 placeholder:text-slate-600 focus:border-cyan-500/50 focus:outline-none";
const label = "mb-1.5 block text-[11px] font-semibold uppercase tracking-wider text-slate-500";

const Rating = ({ p }: { p: Place }) => (
  <span className="inline-flex shrink-0 items-center gap-1 text-[11px] text-slate-400">
    <Star size={11} className="text-amber-300" /> {p.rating ? p.rating.toFixed(1) : "—"} <span className="text-slate-600">({p.reviews.toLocaleString("en-US")} reviews)</span>
  </span>
);

export default function MapsRank() {
  const { selected, selectedSite } = useSeoSite();
  const [form, setForm] = useState<Saved>({ name: "", city: "Surabaya", keywords: "" });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  // The last check is kept per website; keywords start from each group's priority 1.
  useEffect(() => {
    if (!selected) return;
    setError("");
    let saved: Saved | null = null;
    try { saved = JSON.parse(localStorage.getItem(`maps:${selected}`) || "null"); } catch { saved = null; }
    if (saved) return setForm(saved);
    setForm({ name: selectedSite?.label ?? "", city: "Surabaya", keywords: "" });
    fetch(`/api/seo/keywords/saved?siteId=${selected}`, { cache: "no-store" })
      .then((r) => r.json())
      .then((j) => {
        const p1 = ((j?.keywords ?? []) as { keyword: string; tier?: number | null }[]).filter((k) => k.tier === 1).map((k) => k.keyword);
        if (p1.length) setForm((f) => (f.keywords ? f : { ...f, keywords: p1.slice(0, 10).join("\n") }));
      })
      .catch(() => {});
  }, [selected, selectedSite?.label]);

  async function check() {
    setBusy(true);
    setError("");
    const j = await fetch("/api/seo/maps", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ siteId: selected, name: form.name, city: form.city, keywords: form.keywords.split("\n") }) })
      .then((r) => r.json()).catch(() => ({ ok: false, error: "Network error" }));
    setBusy(false);
    if (!j.ok) return setError(j.error || "Could not check.");
    const before = Object.fromEntries((form.results ?? []).filter((r) => !r.error).map((r) => [r.keyword, r.mine?.rank ?? null]));
    const next: Saved = { ...form, results: j.results, checkedAt: new Date().toISOString(), before };
    setForm(next);
    try { localStorage.setItem(`maps:${selected}`, JSON.stringify(next)); } catch { /* private window */ }
  }

  if (!selected) return <div className="glass-panel p-8 text-center text-xs text-slate-500">Pick a website at the top of the page.</div>;

  const rows = form.results ?? [];
  const found = rows.filter((r) => r.mine);
  const top3 = found.filter((r) => r.mine!.rank <= 3).length;
  const mine = found[0]?.mine ?? null;

  return (
    <div className="flex flex-col gap-4">
      <div className="glass-panel p-5">
        <div className="mb-3 flex items-center gap-2 text-sm font-semibold text-slate-100"><MapPin size={16} className="text-cyan-300" /> Where is your store on Google Maps?</div>
        <div className="grid gap-3 sm:grid-cols-[1fr_180px]">
          <div>
            <span className={label}>Business name, as written on Google Maps</span>
            <input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} className={inputCls} placeholder="Putra Sinar Mulia" />
          </div>
          <div>
            <span className={label}>Search from</span>
            <CustomSelect value={form.city} onChange={(city) => setForm({ ...form, city })} options={Object.keys(CITIES).map((c) => ({ value: c, label: c }))} />
          </div>
        </div>
        <span className={`${label} mt-3`}>Keywords, one per line (up to 10)</span>
        <textarea value={form.keywords} onChange={(e) => setForm({ ...form, keywords: e.target.value })} rows={5} className={`${inputCls} resize-y`} placeholder={"toko timbangan\ntimbangan digital"} />
        <div className="mt-3 flex flex-wrap items-center gap-3">
          <button onClick={check} disabled={busy || !form.name.trim() || !form.keywords.trim()} className="inline-flex items-center gap-2 rounded-lg bg-cyan-500/20 px-4 py-2 text-xs font-bold text-cyan-200 hover:bg-cyan-500/30 disabled:opacity-40">
            {busy ? <Loader2 size={13} className="animate-spin" /> : <MapPin size={13} />} {busy ? "Checking…" : "Check my position"}
          </button>
          {form.checkedAt && <span className="text-[11px] text-slate-500">Last checked {new Date(form.checkedAt).toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" })}</span>}
          {error && <span className="text-[11px] text-rose-300">{error}</span>}
        </div>
      </div>

      {rows.length > 0 && (
        <>
          <div className="grid gap-3 sm:grid-cols-3">
            {[
              { l: "In the top 3", v: `${top3} of ${rows.length}`, hint: "the three Google shows first" },
              { l: "Found in the top 20", v: `${found.length} of ${rows.length}`, hint: "keywords where you appear" },
              { l: "Your rating", v: mine?.rating ? `${mine.rating.toFixed(1)} ★` : "—", hint: mine ? `${mine.reviews} reviews` : "not found yet" },
            ].map((s) => (
              <div key={s.l} className="glass-panel p-4">
                <div className="text-[10px] uppercase tracking-wider text-slate-500">{s.l}</div>
                <div className="mt-1 text-2xl font-black text-slate-100">{s.v}</div>
                <div className="text-[11px] text-slate-600">{s.hint}</div>
              </div>
            ))}
          </div>

          <div className="grid gap-4 lg:grid-cols-2">
            {rows.map((r) => {
              const was = form.before?.[r.keyword];
              const moved = was && r.mine ? was - r.mine.rank : 0;
              return (
                <div key={r.keyword} className="glass-panel p-4">
                  <div className="flex items-center gap-2">
                    <span className="min-w-0 flex-1 truncate text-sm font-semibold text-slate-100">{r.keyword}</span>
                    {moved !== 0 && <span className={`text-[11px] font-bold ${moved > 0 ? "text-emerald-300" : "text-rose-300"}`}>{moved > 0 ? "▲" : "▼"} {Math.abs(moved)}</span>}
                    <span className={`rounded-full px-2.5 py-0.5 text-xs font-black ${!r.mine ? "bg-white/[0.07] text-slate-400" : r.mine.rank <= 3 ? "bg-emerald-500/15 text-emerald-300" : "bg-amber-500/15 text-amber-300"}`}>{r.mine ? `#${r.mine.rank}` : "Not in top 20"}</span>
                  </div>
                  {r.error ? <div className="mt-2 text-[11px] text-rose-300">{r.error}</div> : (
                    <div className="mt-2 flex flex-col divide-y divide-white/[0.05]">
                      {r.top.map((p) => (
                        <div key={`${p.rank}-${p.name}`} className={`flex items-center gap-2 py-1.5 text-xs ${p.mine ? "text-emerald-300" : "text-slate-300"}`}>
                          <span className="w-5 shrink-0 font-bold text-slate-500">{p.rank}</span>
                          <span className="min-w-0 flex-1 truncate" title={`${p.category} · ${p.address}`}>{p.name}{p.mine ? " (you)" : ""}</span>
                          <Rating p={p} />
                        </div>
                      ))}
                      {r.top.length === 0 && <div className="py-2 text-[11px] text-slate-500">Google Maps shows no business for this keyword.</div>}
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          <div className="glass-panel p-4 text-xs leading-relaxed text-slate-400">
            <b className="text-slate-200">How to move up:</b> ask real customers for a Google review (never buy or invent them), answer every review, set the right business category, add new photos of the shop and products, and keep the address, phone and hours the same as on your website.
          </div>
        </>
      )}
    </div>
  );
}
