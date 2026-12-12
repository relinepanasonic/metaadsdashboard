"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { FileText, Lightbulb, Loader2, PenLine, Plus, Trophy, X } from "lucide-react";
import { useSeoSite } from "./SeoSiteProvider";
import { Empty, Group, Saved, api, btnGhost, btnPrimary, inputCls, shortUrl } from "./kw/shared";

// Step 1 of Blog: the keyword groups, each with article topics to write. Keywords are edited in Keywords only.
export default function BlogTopics() {
  const { selected, loading: loadingSites } = useSeoSite();
  const [groups, setGroups] = useState<Group[]>([]);
  const [rows, setRows] = useState<Saved[]>([]);
  const [loading, setLoading] = useState(true);
  const [ideas, setIdeas] = useState<Record<string, string[]>>({});
  const [picked, setPicked] = useState<Record<string, string[]>>({});
  const [typed, setTyped] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState<{ id: string; text: string } | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});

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
  useEffect(() => { setLoading(true); setIdeas({}); setPicked({}); setErrors({}); load(); }, [load]);

  const about = () => { try { return localStorage.getItem(`kw-about:${selected}`) || ""; } catch { return ""; } };
  const setError = (id: string, e: string) => setErrors((p) => ({ ...p, [id]: e }));

  async function suggest(g: Group) {
    setBusy({ id: g.id, text: "Thinking of topics…" }); setError(g.id, "");
    const r = await api<{ topics: string[] }>("/api/seo/content/support", "POST", { groupId: g.id, about: about(), action: "suggest" });
    setBusy(null);
    if (!r.ok) return setError(g.id, r.error || "Could not suggest topics.");
    setIdeas((p) => ({ ...p, [g.id]: r.topics })); setPicked((p) => ({ ...p, [g.id]: [] }));
  }

  function addOwn(id: string) {
    const t = (typed[id] ?? "").trim().toLowerCase();
    if (!t) return;
    setIdeas((p) => ({ ...p, [id]: [...(p[id] ?? []).filter((x) => x !== t), t] }));
    setPicked((p) => ({ ...p, [id]: [...(p[id] ?? []).filter((x) => x !== t), t] }));
    setTyped((p) => ({ ...p, [id]: "" }));
  }

  async function write(g: Group) {
    const list = picked[g.id] ?? [];
    setError(g.id, "");
    for (let i = 0; i < list.length; i++) {
      setBusy({ id: g.id, text: `Writing ${i + 1} of ${list.length}… about 1 minute each` });
      const r = await api("/api/seo/content/support", "POST", { groupId: g.id, about: about(), topic: list[i] });
      if (!r.ok) { setError(g.id, r.error || "Could not write the article."); break; }
      setIdeas((p) => ({ ...p, [g.id]: (p[g.id] ?? []).filter((x) => x !== list[i]) }));
      setPicked((p) => ({ ...p, [g.id]: (p[g.id] ?? []).filter((x) => x !== list[i]) }));
      await load();
    }
    setBusy(null);
  }

  if (loading || loadingSites) return <div className="glass-panel p-6 text-center text-xs text-slate-500">Loading&hellip;</div>;
  if (!groups.length) {
    return (
      <Empty title="No keyword groups yet">Blog topics come from your keyword groups. Make them first.
        <div className="mt-3"><Link href="/seo/keywords" className={`${btnPrimary} mx-auto w-fit`}><Trophy size={13} /> Go to Keywords</Link></div>
      </Empty>
    );
  }

  // Biggest search demand first, so the top card is the one worth working on.
  const volume = (id: string) => rows.filter((r) => r.group_id === id).reduce((sum, r) => sum + (r.volume ?? 0), 0);
  const byVolume = [...groups].sort((a, b) => volume(b.id) - volume(a.id));

  return (
    <div className="grid gap-4 lg:grid-cols-2">
      {byVolume.map((g, rank) => {
        const p1 = rows.find((r) => r.group_id === g.id && r.tier === 1);
        const mine = rows.filter((r) => r.source === "support" && r.context === g.id);
        const published = mine.filter((a) => a.status === "published").length;
        const list = ideas[g.id] ?? [], sel = picked[g.id] ?? [];
        const working = busy?.id === g.id;
        return (
          <div key={g.id} className="glass-panel flex flex-col gap-3 p-4">
            <div>
              <div className="flex items-center gap-2">
                <span className="shrink-0 rounded-md bg-cyan-500/15 px-1.5 py-0.5 text-[10px] font-bold text-cyan-300" title="Order by search volume">#{rank + 1}</span>
                <span className="min-w-0 flex-1 truncate text-sm font-semibold text-slate-100">{g.name}</span>
                <span className={`rounded-md px-2 py-0.5 text-[10px] font-semibold ${mine.length ? "bg-white/[0.07] text-slate-300" : "bg-amber-500/15 text-amber-300"}`}>{mine.length ? `${published} published · ${mine.length - published} waiting` : "No articles yet"}</span>
              </div>
              <div className="mt-2 text-xs text-slate-400"><b className="text-lg font-black text-slate-100">{volume(g.id).toLocaleString("en-US")}</b> searches / month <span className="text-slate-600">· all keywords in this group</span></div>
              <div className="mt-1 flex flex-wrap items-center gap-x-3 text-[11px] text-slate-500">
                {p1 && <span>Priority 1: <b className="text-amber-200">{p1.keyword}</b></span>}
                {g.target_url ? <span className="inline-flex items-center gap-1 text-emerald-300"><FileText size={11} />{shortUrl(g.target_url)}</span>
                  : <span className="text-amber-300">No page yet. <Link href="/seo/keywords" className="underline">Choose it in Keywords</Link></span>}
              </div>
            </div>

            {mine.length > 0 && (
              <ul className="flex flex-col gap-1">
                {mine.map((a) => (
                  <li key={a.id} className="flex items-center gap-2 text-xs">
                    <span className={`w-16 shrink-0 rounded px-1.5 py-0.5 text-center text-[10px] font-semibold ${a.status === "published" ? "bg-emerald-500/15 text-emerald-300" : a.status === "approved" ? "bg-cyan-500/15 text-cyan-300" : "bg-amber-500/15 text-amber-300"}`}>{a.status === "published" ? "Published" : a.status === "approved" ? "Queued" : "Draft"}</span>
                    <Link href={`/seo/blog/content?open=${a.id}`} className="truncate text-slate-300 hover:text-cyan-300">{a.draft_title || a.keyword}</Link>
                  </li>
                ))}
              </ul>
            )}

            {list.length > 0 && (
              <div className="rounded-lg border border-white/[0.08] bg-black/20 p-2">
                {list.map((t) => (
                  <label key={t} className="flex cursor-pointer items-center gap-2 rounded-md px-1.5 py-1.5 text-xs hover:bg-white/[0.05]">
                    <input type="checkbox" checked={sel.includes(t)} onChange={() => setPicked((p) => ({ ...p, [g.id]: sel.includes(t) ? sel.filter((x) => x !== t) : [...sel, t] }))} className="accent-cyan-400" />
                    <span className="min-w-0 flex-1 text-slate-200">{t}</span>
                    <button onClick={(e) => { e.preventDefault(); setIdeas((p) => ({ ...p, [g.id]: list.filter((x) => x !== t) })); setPicked((p) => ({ ...p, [g.id]: sel.filter((x) => x !== t) })); }} className="text-slate-600 hover:text-rose-300"><X size={11} /></button>
                  </label>
                ))}
              </div>
            )}

            {g.target_url && (
              <div className="mt-auto flex flex-col gap-2">
                <div className="flex gap-2">
                  <input value={typed[g.id] ?? ""} onChange={(e) => setTyped((p) => ({ ...p, [g.id]: e.target.value }))} onKeyDown={(e) => e.key === "Enter" && addOwn(g.id)} placeholder="Type your own topic…" className={inputCls} />
                  <button onClick={() => addOwn(g.id)} disabled={!(typed[g.id] ?? "").trim()} className={btnGhost}><Plus size={13} /></button>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button onClick={() => suggest(g)} disabled={busy !== null} className={btnGhost}><Lightbulb size={13} /> Suggest 3 topics</button>
                  <button onClick={() => write(g)} disabled={busy !== null || !sel.length} className={`${btnPrimary} ml-auto`}>{working ? <Loader2 size={13} className="animate-spin" /> : <PenLine size={13} />} Write {sel.length || ""} article{sel.length === 1 ? "" : "s"}</button>
                </div>
              </div>
            )}
            {working && <div className="text-[11px] text-cyan-300">{busy.text}</div>}
            {errors[g.id] && <div className="text-xs text-rose-300">{errors[g.id]}</div>}
          </div>
        );
      })}
    </div>
  );
}
