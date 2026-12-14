"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { ChevronDown, ExternalLink, Flame, Loader2, PauseCircle, Rocket, Search, Sprout } from "lucide-react";
import { useSeoSite } from "@/components/seo/SeoSiteProvider";

interface Article { id: string; title: string; publishedAt: string | null; url: string | null; clicks: number | null; impressions: number | null; position: number | null }
interface Item { id: string; keyword: string; status: string; draft_title: string | null }
interface LogRow { id: string; created_at: string; title: string | null; keyword: string | null; status: "success" | "failed" | "received"; error: string | null }
interface Site { id: string; domain: string; publish_url: string | null; publish_secret: string | null; publish_cadence_per_week: number }
interface Setting { key: string; enabled: boolean; last_run_at: string | null; last_status: string | null; last_message: string | null }

const STAGES = [
  { n: 1, name: "Warming up", perWeek: 2, when: "Month 1", icon: Sprout, color: "#fbbf24" },
  { n: 2, name: "Building", perWeek: 3, when: "Month 2", icon: Flame, color: "#fb923c" },
  { n: 3, name: "Full speed", perWeek: 5, when: "Month 3 on", icon: Rocket, color: "#34d399" },
];

const INDEX_LABEL: Record<string, { text: string; cls: string }> = {
  indexed: { text: "Indexed", cls: "text-emerald-300" },
  crawled: { text: "Not indexed", cls: "text-rose-300" },
  discovered: { text: "Waiting", cls: "text-amber-300" },
  unknown: { text: "Not found yet", cls: "text-slate-500" },
  other: { text: "Check in Google", cls: "text-slate-500" },
};

const date = (iso: string) => new Date(iso).toLocaleDateString("en-GB", { timeZone: "Asia/Jakarta", day: "2-digit", month: "short" });
const api = (url: string, method = "GET", body?: unknown) =>
  fetch(url, { method, cache: "no-store", ...(body ? { headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) } : {}) })
    .then((r) => r.json())
    .catch(() => ({ ok: false, error: "Network error" }));

// Step 3 of the blog: one switch, one speed, what is waiting, and how the published articles do.
export default function BlogPublish() {
  const { selected, selectedBrand, loading: loadingSites } = useSeoSite();
  const [site, setSite] = useState<Site | null>(null);
  const [setting, setSetting] = useState<Setting | null>(null);
  const [items, setItems] = useState<Item[]>([]);
  const [articles, setArticles] = useState<Article[]>([]);
  const [log, setLog] = useState<LogRow[]>([]);
  const [google, setGoogle] = useState(false);
  const [states, setStates] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState("");
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null);

  const load = useCallback(async () => {
    if (!selected) return;
    const [sites, auto, content, pub, history] = await Promise.all([
      api("/api/seo/gsc/sites"),
      api("/api/autopilot"),
      api(`/api/seo/content?siteId=${selected}`),
      api(`/api/seo/blog/articles?siteId=${selected}`),
      api(`/api/seo/blog/log?siteId=${selected}`),
    ]);
    if (sites.ok) setSite((sites.sites as Site[]).find((s) => s.id === selected) ?? null);
    if (auto.ok) setSetting((auto.settings as Setting[]).find((s) => s.key === `blog:${selected}`) ?? null);
    if (content.ok) setItems(content.items);
    if (pub.ok) {
      setArticles(pub.articles);
      setGoogle(pub.google);
    }
    if (history.ok) setLog(history.rows);
    setLoading(false);
  }, [selected]);

  useEffect(() => {
    setLoading(true);
    setNote(null);
    setSite(null);
    setSetting(null);
    setItems([]);
    setArticles([]);
    setLog([]);
    try { setStates(JSON.parse(localStorage.getItem(`blog-index:${selected}`) || "{}")); } catch { setStates({}); }
    load();
  }, [load, selected]);

  const cadence = site?.publish_cadence_per_week ?? 0;
  const on = Boolean(setting?.enabled);
  const connected = Boolean(site?.publish_url && site?.publish_secret);

  // One switch drives both parts: the writer, and the weekly pace.
  async function apply(enabled: boolean, perWeek: number) {
    setBusy("switch");
    setNote(null);
    const [a, b] = await Promise.all([
      api("/api/autopilot", "PUT", { kind: "blog", siteId: selected, clientId: selectedBrand, enabled, model: null }),
      api(`/api/seo/gsc/sites/${selected}`, "PATCH", { publish_cadence_per_week: perWeek }),
    ]);
    if (!a.ok || !b.ok) setNote({ ok: false, text: a.error || b.error || "Could not save." });
    await load();
    setBusy("");
  }

  function toggle() {
    if (on) return apply(false, 0);
    const n = cadence || 2;
    if (window.confirm(`Turn on automatic publishing? It will write and publish ${n} articles a week without asking you.`)) apply(true, n);
  }

  async function publish(i: Item) {
    if (!window.confirm(`Publish "${i.draft_title || i.keyword}" now? It goes live immediately.`)) return;
    setBusy(i.id);
    setNote(null);
    const res = await api("/api/seo/content/publish", "POST", { id: i.id });
    setNote({ ok: Boolean(res.ok), text: res.ok ? `Published: ${res.url}` : res.error || "Publishing failed." });
    await load();
    setBusy("");
  }

  async function checkIndex() {
    setBusy("index");
    const j = await api("/api/seo/blog/articles", "POST", { siteId: selected });
    setBusy("");
    if (!j.ok) return setNote({ ok: false, text: j.error || "Could not check." });
    setStates(j.states);
    try { localStorage.setItem(`blog-index:${selected}`, JSON.stringify(j.states)); } catch { /* private window */ }
  }

  if (loadingSites || (loading && !site)) return <div className="glass-panel grid place-items-center p-10"><Loader2 size={18} className="animate-spin text-cyan-400" /></div>;
  if (!selected || !site) return <div className="glass-panel p-8 text-center text-xs text-slate-500">This workspace has no website yet.</div>;

  const stage = STAGES.find((s) => (cadence >= 5 ? s.n === 3 : cadence >= 3 ? s.n === 2 : s.n === 1))!;
  const color = on ? stage.color : "#64748b";
  const Emblem = on ? stage.icon : PauseCircle;
  const queue = items.filter((i) => i.status === "approved");
  const drafts = items.filter((i) => i.status === "drafted");
  const waiting = [...queue, ...drafts];

  return (
    <div className="flex flex-col gap-4">
      {note && <div className={`break-all rounded-lg px-3 py-2 text-xs ${note.ok ? "bg-emerald-500/10 text-emerald-300" : "bg-rose-500/10 text-rose-300"}`}>{note.text}</div>}
      {!connected && (
        <Link href="/seo/blog/connection" className="rounded-lg bg-amber-500/10 px-3 py-2 text-xs text-amber-200 hover:bg-amber-500/15">Your website is not connected yet. Set up the connection →</Link>
      )}

      {/* The one control */}
      <div className="glass-panel p-6" style={{ boxShadow: `inset 0 0 0 1px ${color}55` }}>
        <div className="flex flex-wrap items-center gap-4">
          <span className="grid h-16 w-16 shrink-0 place-items-center rounded-full" style={{ background: `${color}1f`, boxShadow: `0 0 0 2px ${color}, 0 0 24px ${color}55` }}>
            <Emblem size={28} style={{ color }} />
          </span>
          <div className="min-w-0 flex-1">
            <div className="text-2xl font-black" style={{ color }}>{on ? stage.name : "Automatic publishing is off"}</div>
            <div className="text-xs text-slate-400">{on ? `${cadence || 2} articles a week, written and published for you at about 09:00 WIB.` : "Turn it on and articles are written and published for you."}</div>
          </div>
          <button type="button" role="switch" aria-checked={on} aria-label="Automatic publishing" onClick={toggle} disabled={busy !== ""} className={`relative h-9 w-16 shrink-0 rounded-full transition-colors disabled:opacity-50 ${on ? "bg-emerald-500" : "bg-white/[0.15]"}`}>
            <span className={`absolute top-1 h-7 w-7 rounded-full bg-white transition-all ${on ? "left-8" : "left-1"}`} />
          </button>
        </div>

        {on && (
          <div className="mt-5 grid grid-cols-3 gap-2">
            {STAGES.map((s) => {
              const active = s.n === stage.n;
              return (
                <button key={s.n} type="button" onClick={() => apply(true, s.perWeek)} disabled={busy !== ""} className="rounded-xl p-3 text-left transition hover:bg-white/[0.08]" style={{ background: active ? `${s.color}22` : "rgba(255,255,255,0.03)", boxShadow: `inset 0 0 0 1px ${active ? s.color : "rgba(255,255,255,0.08)"}` }}>
                  <div className="flex items-center gap-1.5 text-xs font-bold text-slate-100"><s.icon size={13} style={{ color: s.color }} /> {s.name}</div>
                  <div className="mt-0.5 text-[11px] text-slate-500">{s.perWeek} a week · {s.when}</div>
                </button>
              );
            })}
          </div>
        )}
        {setting?.last_run_at && setting.last_status !== "ok" && <div className="mt-3 text-[11px] text-rose-300">Last run had a problem: {setting.last_message}</div>}
      </div>

      {/* Waiting */}
      {waiting.length > 0 && (
        <div className="glass-panel p-5">
          <div className="mb-2 text-sm font-semibold text-slate-100">Waiting <span className="text-slate-500">({waiting.length})</span></div>
          <div className="flex flex-col divide-y divide-white/[0.05]">
            {waiting.map((i) => (
              <div key={i.id} className="flex items-center gap-3 py-2.5 text-xs">
                <span className="min-w-0 flex-1 truncate font-medium text-slate-100">{i.draft_title || i.keyword}</span>
                {i.status === "approved" && <span className="shrink-0 text-[10px] font-bold text-cyan-300">Goes out automatically</span>}
                <Link href={`/seo/blog/content?open=${i.id}`} className="shrink-0 text-[11px] text-slate-400 hover:text-slate-200">Read</Link>
                <button onClick={() => publish(i)} disabled={busy !== ""} className="inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-emerald-500/15 px-3 py-1.5 text-[11px] font-semibold text-emerald-300 hover:bg-emerald-500/25 disabled:opacity-40">
                  {busy === i.id && <Loader2 size={12} className="animate-spin" />} Publish
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Published */}
      <div className="glass-panel p-5">
        <div className="mb-2 flex flex-wrap items-center gap-2">
          <div className="text-sm font-semibold text-slate-100">Published <span className="text-slate-500">({articles.length})</span></div>
          {google && articles.length > 0 && (
            <button onClick={checkIndex} disabled={busy !== ""} className="ml-auto inline-flex items-center gap-1.5 text-[11px] font-semibold text-cyan-300 hover:underline disabled:opacity-50">
              {busy === "index" ? <Loader2 size={12} className="animate-spin" /> : <Search size={12} />} Check Google index
            </button>
          )}
        </div>
        {articles.length === 0 ? (
          <div className="py-4 text-center text-xs text-slate-500">Nothing published yet.</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[640px] text-xs">
              <thead>
                <tr className="text-left text-[10px] uppercase tracking-wider text-slate-500">
                  <th className="py-2 pr-3">Title</th>
                  <th className="px-3 py-2">Date</th>
                  <th className="px-3 py-2 text-right" title="Times shown in Google results, last 90 days">Seen</th>
                  <th className="px-3 py-2 text-right">Clicks</th>
                  <th className="px-3 py-2 text-right" title="Average position in Google">Position</th>
                  <th className="px-3 py-2">Google</th>
                </tr>
              </thead>
              <tbody>
                {articles.map((a) => (
                  <tr key={a.id} className="border-t border-white/[0.05]">
                    <td className="max-w-[360px] py-2.5 pr-3">
                      <a href={a.url ?? undefined} target="_blank" rel="noopener noreferrer" className="inline-flex max-w-full items-center gap-1.5 font-medium text-slate-100 hover:text-cyan-300"><span className="truncate">{a.title}</span>{a.url && <ExternalLink size={11} className="shrink-0" />}</a>
                    </td>
                    <td className="whitespace-nowrap px-3 py-2.5 text-slate-400">{a.publishedAt ? date(a.publishedAt) : "—"}</td>
                    <td className="px-3 py-2.5 text-right text-slate-200">{a.impressions?.toLocaleString("en-US") ?? "—"}</td>
                    <td className="px-3 py-2.5 text-right font-bold text-slate-100">{a.clicks?.toLocaleString("en-US") ?? "—"}</td>
                    <td className="px-3 py-2.5 text-right text-slate-300">{a.position ? a.position.toFixed(1) : "—"}</td>
                    <td className={`whitespace-nowrap px-3 py-2.5 ${INDEX_LABEL[states[a.id]]?.cls ?? "text-slate-600"}`}>{INDEX_LABEL[states[a.id]]?.text ?? "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {log.length > 0 && (
        <details className="group glass-panel p-4">
          <summary className="flex cursor-pointer list-none items-center gap-2 text-xs font-semibold text-slate-400">
            <ChevronDown size={14} className="transition-transform group-open:rotate-180" /> Upload history
            {log[0].status === "failed" && <span className="rounded-full bg-rose-500/15 px-2 py-0.5 text-[10px] font-bold text-rose-300">last one failed</span>}
          </summary>
          <div className="mt-3 flex flex-col divide-y divide-white/[0.05]">
            {log.slice(0, 30).map((r) => (
              <div key={r.id} className="py-2 text-xs">
                <div className="flex items-center gap-3">
                  <span className="w-14 shrink-0 text-slate-500">{date(r.created_at)}</span>
                  <span className="min-w-0 flex-1 truncate text-slate-200">{r.title || r.keyword || "—"}</span>
                  <span className={`shrink-0 text-[11px] font-semibold ${r.status === "failed" ? "text-rose-300" : "text-emerald-300"}`}>{r.status === "failed" ? "Failed" : r.status === "received" ? "Received" : "Uploaded"}</span>
                </div>
                {r.error && <div className="ml-[68px] text-[11px] text-rose-300">{r.error}</div>}
              </div>
            ))}
          </div>
        </details>
      )}
    </div>
  );
}
