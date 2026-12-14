"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { CalendarClock, ChevronDown, ExternalLink, Loader2, Search } from "lucide-react";
import { useSeoSite } from "@/components/seo/SeoSiteProvider";

interface Article { id: string; title: string; publishedAt: string | null; url: string | null; clicks: number | null; impressions: number | null; position: number | null }
interface Item { id: string; keyword: string; status: string; draft_title: string | null }
interface LogRow { id: string; created_at: string; title: string | null; keyword: string | null; status: "success" | "failed" | "received"; error: string | null }
interface Slot { at: number; id: string | null; title: string }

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

const DAY = 86_400_000;
const HOUR = 3_600_000;

// The coming two weeks, worked out with the same rules the daily 09:00 WIB run uses.
function upcoming(cadence: number, autopilot: boolean, published: number[], queued: Item[]): Slot[] {
  const perWeek = cadence || (autopilot ? 2 : 0);
  if (!perWeek) return [];
  const gap = Math.floor(7 / perWeek);
  const past = [...published];
  const queue = cadence > 0 ? [...queued] : [];
  const slots: Slot[] = [];
  let at = new Date().setUTCHours(2, 0, 0, 0); // 09:00 WIB
  if (at <= Date.now()) at += DAY;
  for (let d = 0; d < 14; d++, at += DAY) {
    const inWeek = past.filter((t) => at - t < 7 * DAY - HOUR).length;
    const last = past.length ? Math.max(...past) : 0;
    if (inWeek >= perWeek || (last && at - last < gap * DAY - HOUR)) continue;
    const next = queue.shift();
    if (next) slots.push({ at, id: next.id, title: next.draft_title || next.keyword });
    else if (autopilot) slots.push({ at, id: null, title: "A new article, written that morning" });
    else break;
    past.push(at);
  }
  return slots;
}

// What is going out, what went out, and how it is doing.
export default function BlogLog() {
  const { selected, loading: loadingSites } = useSeoSite();
  const [cadence, setCadence] = useState(0);
  const [autopilot, setAutopilot] = useState(false);
  const [items, setItems] = useState<Item[]>([]);
  const [articles, setArticles] = useState<Article[]>([]);
  const [log, setLog] = useState<LogRow[]>([]);
  const [google, setGoogle] = useState(false);
  const [states, setStates] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState("");
  const [note, setNote] = useState("");

  const load = useCallback(async () => {
    if (!selected) return;
    const [auto, content, pub, history] = await Promise.all([
      api("/api/autopilot"),
      api(`/api/seo/content?siteId=${selected}`),
      api(`/api/seo/blog/articles?siteId=${selected}`),
      api(`/api/seo/blog/log?siteId=${selected}`),
    ]);
    if (auto.ok) setAutopilot(Boolean((auto.settings as { key: string; enabled: boolean }[]).find((s) => s.key === `blog:${selected}`)?.enabled));
    if (content.ok) setItems(content.items);
    if (pub.ok) {
      setArticles(pub.articles);
      setGoogle(pub.google);
      setCadence(pub.cadence);
    } else setNote(pub.error || "Could not load the articles.");
    if (history.ok) setLog(history.rows);
    setLoading(false);
  }, [selected]);

  useEffect(() => {
    setLoading(true);
    setNote("");
    setItems([]);
    setArticles([]);
    setLog([]);
    try { setStates(JSON.parse(localStorage.getItem(`blog-index:${selected}`) || "{}")); } catch { setStates({}); }
    load();
  }, [load, selected]);

  async function checkIndex() {
    setBusy("index");
    const j = await api("/api/seo/blog/articles", "POST", { siteId: selected });
    setBusy("");
    if (!j.ok) return setNote(j.error || "Could not check.");
    setStates(j.states);
    try { localStorage.setItem(`blog-index:${selected}`, JSON.stringify(j.states)); } catch { /* private window */ }
  }

  if (loadingSites || (loading && selected)) return <div className="glass-panel grid place-items-center p-10"><Loader2 size={18} className="animate-spin text-cyan-400" /></div>;
  if (!selected) return <div className="glass-panel p-8 text-center text-xs text-slate-500">This workspace has no website yet.</div>;

  const slots = upcoming(cadence, autopilot, articles.filter((a) => a.publishedAt).map((a) => Date.parse(a.publishedAt!)), items.filter((i) => i.status === "approved"));

  return (
    <div className="flex flex-col gap-4">
      {note && <div className="rounded-lg bg-rose-500/10 px-3 py-2 text-xs text-rose-300">{note}</div>}

      <div className="glass-panel p-5">
        <div className="mb-2 flex items-center gap-2 text-sm font-semibold text-slate-100"><CalendarClock size={15} className="text-cyan-300" /> Scheduled <span className="text-[11px] font-normal text-slate-500">next 14 days, about 09:00 WIB</span></div>
        {slots.length === 0 ? (
          <div className="py-4 text-center text-xs text-slate-500">Nothing is scheduled. <Link href="/seo/blog/publish" className="text-cyan-300 hover:underline">Turn on automatic publishing or schedule a draft</Link>.</div>
        ) : (
          <div className="flex flex-col divide-y divide-white/[0.05]">
            {slots.map((s) => (
              <div key={s.at} className="flex items-center gap-3 py-2.5 text-xs">
                <span className="w-24 shrink-0 font-semibold text-slate-300">{new Date(s.at).toLocaleDateString("en-GB", { timeZone: "Asia/Jakarta", weekday: "short", day: "2-digit", month: "short" })}</span>
                <span className={`min-w-0 flex-1 truncate ${s.id ? "font-medium text-slate-100" : "text-slate-500"}`}>{s.title}</span>
                {s.id && <Link href={`/seo/blog/content?open=${s.id}`} className="shrink-0 text-[11px] text-slate-400 hover:text-slate-200">Read</Link>}
              </div>
            ))}
          </div>
        )}
      </div>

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
