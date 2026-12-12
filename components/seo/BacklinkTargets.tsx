"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { FileText, Loader2, PenLine, Trophy } from "lucide-react";
import { useSeoSite } from "./SeoSiteProvider";
import { Empty, Group, Saved, api, btnPrimary, shortUrl } from "./kw/shared";

export interface Plan { siteId: string; target: string; anchor: string; topic: string }
interface NetSite { id: string; domain: string; brand_name: string; warmup_until: string | null; is_active: boolean; backlink_count: number }
interface Link_ { site_id: string; target_url: string; anchor_text: string; created_at: string; domain: string }

const clean = (u: string) => u.toLowerCase().replace(/^https?:\/\//, "").replace(/^www\./, "").replace(/\/+$/, "");
const DAY = 86_400_000;

// Step 1 of Backlinks: the keyword groups' pages, what already links to them, and the next link to make.
export default function BacklinkTargets({ network, links, onWrite }: { network: NetSite[]; links: Link_[]; onWrite: (p: Plan) => void }) {
  const { selected, selectedSite, loading: loadingSites } = useSeoSite();
  const [groups, setGroups] = useState<Group[]>([]);
  const [rows, setRows] = useState<Saved[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState("");

  const load = useCallback(async () => {
    if (!selected) { setLoading(false); return; }
    const [g, k] = await Promise.all([
      api<{ groups: Group[] }>(`/api/seo/keyword-groups?siteId=${selected}`, "GET"),
      api<{ keywords: Saved[] }>(`/api/seo/keywords/saved?siteId=${selected}`, "GET"),
    ]);
    setGroups(g.ok ? g.groups ?? [] : []);
    setRows(k.ok ? k.keywords ?? [] : []);
    setLoading(false);
  }, [selected]);
  useEffect(() => { setLoading(true); load(); }, [load]);

  if (loading || loadingSites) return <div className="glass-panel p-6 text-center text-xs text-slate-500">Loading&hellip;</div>;
  if (!groups.length) {
    return (
      <Empty title="No keyword groups yet">Backlinks point to your groups&apos; pages. Make the groups first.
        <div className="mt-3"><Link href="/seo/keywords" className={`${btnPrimary} mx-auto w-fit`}><Trophy size={13} /> Go to Keywords</Link></div>
      </Empty>
    );
  }

  // Biggest search demand first, so the top card is the one worth working on.
  const volume = (id: string) => rows.filter((r) => r.group_id === id).reduce((sum, r) => sum + (r.volume ?? 0), 0);
  const byVolume = [...groups].sort((a, b) => volume(b.id) - volume(a.id));

  const brand = selectedSite?.label ?? "";
  const usable = network.filter((s) => s.is_active && !(s.warmup_until && new Date(s.warmup_until).getTime() > Date.now()));

  return (
    <div className="flex flex-col gap-4">
      <div className="text-xs text-slate-400">Go slowly: about <b className="text-slate-200">1 new link per page per week</b>, from a different website each time and with different link text. Many identical keyword links can get a site penalised by Google.</div>
      <div className="grid gap-4 lg:grid-cols-2">
        {byVolume.map((g, rank) => {
          const kws = rows.filter((r) => r.group_id === g.id).sort((a, b) => (a.tier ?? 9) - (b.tier ?? 9));
          const p1 = kws.find((r) => r.tier === 1)?.keyword;
          const got = g.target_url ? links.filter((l) => clean(l.target_url) === clean(g.target_url!)) : [];
          const usedText = got.map((l) => l.anchor_text.toLowerCase());
          // Vary the link text: company name first, then supporting words, the exact keyword only once.
          const options = [brand, kws.find((r) => r.tier === 2)?.keyword, p1, p1 && brand ? `${p1} dari ${brand}` : "", g.target_url ? clean(g.target_url).split("/")[0] : "", `lihat ${g.name.toLowerCase()}`].filter(Boolean) as string[];
          const anchor = options.find((o) => !usedText.includes(o.toLowerCase())) ?? brand;
          const linked = new Set(got.map((l) => l.site_id));
          const site = [...usable].filter((s) => !linked.has(s.id)).sort((a, b) => a.backlink_count - b.backlink_count)[0];
          const last = Math.max(0, ...got.map((l) => Date.parse(l.created_at)));
          const tooSoon = last > 0 && Date.now() - last < 7 * DAY;

          async function write() {
            setBusy(g.id);
            let about = "";
            try { about = localStorage.getItem(`kw-about:${selected}`) || ""; } catch {}
            const r = await api<{ topics: string[] }>("/api/seo/content/support", "POST", { groupId: g.id, about, action: "suggest" });
            setBusy("");
            onWrite({ siteId: site!.id, target: g.target_url!, anchor, topic: (r.ok && r.topics?.[0]) || `tips memilih ${p1}` });
          }

          return (
            <div key={g.id} className="glass-panel flex flex-col gap-3 p-4">
              <div>
                <div className="flex items-center gap-2">
                  <span className="shrink-0 rounded-md bg-cyan-500/15 px-1.5 py-0.5 text-[10px] font-bold text-cyan-300" title="Order by search volume">#{rank + 1}</span>
                <span className="min-w-0 flex-1 truncate text-sm font-semibold text-slate-100">{g.name}</span>
                  <span className={`rounded-md px-2 py-0.5 text-[10px] font-semibold ${got.length ? "bg-white/[0.07] text-slate-300" : "bg-amber-500/15 text-amber-300"}`}>{got.length ? `${got.length} backlink${got.length === 1 ? "" : "s"}` : "No backlinks yet"}</span>
                </div>
                <div className="mt-2 text-xs text-slate-400"><b className="text-lg font-black text-slate-100">{volume(g.id).toLocaleString("en-US")}</b> searches / month <span className="text-slate-600">· all keywords in this group</span></div>
              <div className="mt-1 flex flex-wrap items-center gap-x-3 text-[11px] text-slate-500">
                  {p1 && <span>Priority 1: <b className="text-amber-200">{p1}</b></span>}
                  {g.target_url ? <a href={g.target_url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-emerald-300 hover:underline"><FileText size={11} />{shortUrl(g.target_url)}</a>
                    : <span className="text-amber-300">No page yet. <Link href="/seo/keywords" className="underline">Choose it in Keywords</Link></span>}
                </div>
              </div>

              {got.length > 0 && (
                <ul className="flex flex-col gap-1">
                  {got.slice(0, 4).map((l, i) => (
                    <li key={i} className="flex items-center gap-2 text-[11px] text-slate-400">
                      <span className="min-w-0 flex-1 truncate">{l.domain} · <span className="text-slate-200">“{l.anchor_text}”</span></span>
                      <span className="text-slate-600">{new Date(l.created_at).toLocaleDateString("en-GB", { day: "numeric", month: "short" })}</span>
                    </li>
                  ))}
                </ul>
              )}

              {g.target_url && p1 && (
                <div className="mt-auto rounded-lg border border-white/[0.08] bg-black/20 p-3">
                  <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">Suggested next link</div>
                  {site ? (
                    <>
                      <div className="mt-1 text-xs text-slate-300">From <b className="text-slate-100">{site.domain}</b> with the text <b className="text-cyan-200">“{anchor}”</b></div>
                      <div className="mt-2 flex flex-wrap items-center gap-2">
                        {tooSoon && <span className="text-[11px] text-amber-300">Last link was under a week ago. Better to wait.</span>}
                        <button onClick={write} disabled={busy !== ""} className={`${btnPrimary} ml-auto`}>{busy === g.id ? <Loader2 size={13} className="animate-spin" /> : <PenLine size={13} />} Prepare article</button>
                      </div>
                    </>
                  ) : <div className="mt-1 text-xs text-slate-500">Every ready network website already links to this page.</div>}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
