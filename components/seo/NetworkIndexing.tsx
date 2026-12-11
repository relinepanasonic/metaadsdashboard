"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { AlertTriangle, CheckCircle2, ChevronDown, ChevronRight, Copy, Check, ExternalLink, Link2, Loader2, RefreshCw, ShieldAlert } from "lucide-react";

type PageState = "indexed" | "crawled" | "discovered" | "unknown" | "other" | "error" | "unchecked";

interface PageRow {
  url: string;
  kind: "home" | "article";
  title: string;
  clientLink: boolean;
  state: PageState;
  coverage: string | null;
  lastCrawl: string | null;
  checkedAt: string | null;
  error: string | null;
}
interface SiteRow {
  id: string;
  domain: string;
  brand: string;
  isActive: boolean;
  gsc: { property: string | null; access: boolean; error: string | null; sitemapSubmitted: boolean; sitemapLastRead: string | null; sitemapUrls: number | null; sitemapErrors: number | null; checkedAt: string } | null;
  pages: PageRow[];
}

const STATE: Record<PageState, { label: string; cls: string; hint: string }> = {
  indexed: { label: "Indexed", cls: "bg-emerald-500/15 text-emerald-300", hint: "In Google. A link on this page can count." },
  crawled: { label: "Crawled, not indexed", cls: "bg-amber-500/15 text-amber-300", hint: "Google read it and chose not to keep it. Improve the article instead of resubmitting." },
  discovered: { label: "Discovered, not indexed", cls: "bg-amber-500/15 text-amber-300", hint: "Google knows the URL but has not visited it yet. Request indexing and wait." },
  unknown: { label: "Unknown to Google", cls: "bg-rose-500/15 text-rose-300", hint: "Google has not found this page. Check the sitemap and request indexing." },
  other: { label: "Not indexed", cls: "bg-rose-500/15 text-rose-300", hint: "Excluded for another reason; see Google's wording on hover." },
  error: { label: "Check failed", cls: "bg-slate-500/20 text-slate-300", hint: "The inspection call failed." },
  unchecked: { label: "Not checked yet", cls: "bg-white/[0.05] text-slate-400", hint: "Press Check to ask Google." },
};

const when = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short" }) : "—");
const inspectLink = (property: string | null, url: string) =>
  `https://search.google.com/search-console/inspect?resource_id=${encodeURIComponent(property ?? "")}&id=${encodeURIComponent(url)}`;

function Stat({ label, value, sub, tone }: { label: string; value: string; sub?: string; tone: string }) {
  return (
    <div className="glass-panel p-4">
      <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">{label}</div>
      <div className={`mt-1 text-2xl font-black ${tone}`}>{value}</div>
      {sub && <div className="text-[11px] text-slate-500">{sub}</div>}
    </div>
  );
}

export default function NetworkIndexing() {
  const [sites, setSites] = useState<SiteRow[] | null>(null);
  const [serviceAccount, setServiceAccount] = useState("");
  const [configured, setConfigured] = useState(true);
  const [error, setError] = useState("");
  const [needsMigration, setNeedsMigration] = useState(false);
  const [open, setOpen] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null); // site id, or "__all__"
  const [progress, setProgress] = useState("");
  const [onlyClient, setOnlyClient] = useState(false);
  const [copied, setCopied] = useState(false);

  const load = useCallback(async () => {
    const j = await fetch("/api/seo/network/indexing", { cache: "no-store" }).then((r) => r.json()).catch(() => ({ ok: false, error: "Network error" }));
    if (j.ok) {
      setSites(j.sites);
      setServiceAccount(j.serviceAccount || "");
      setConfigured(j.configured);
      setError("");
      setNeedsMigration(false);
    } else {
      setSites((s) => s ?? []);
      setError(j.error || "Could not load.");
      setNeedsMigration(Boolean(j.needsMigration));
    }
  }, []);
  useEffect(() => { load(); }, [load]);

  // Ask Google about one site, a batch at a time, until every page has an answer.
  async function checkSite(id: string, label: string, rounds = 6) {
    for (let i = 0; i < rounds; i++) {
      setProgress(`${label}…`);
      const j = await fetch("/api/seo/network/indexing", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ siteId: id, limit: 25 }) }).then((r) => r.json()).catch(() => ({ ok: false, error: "Network error" }));
      if (!j.ok) { setError(j.error || "Check failed."); return false; }
      if (j.firstError && j.checked > 0 && !j.access) break;
      if (j.firstError) setError(`${label}: ${j.firstError}`);
      if (!j.access || !j.remaining) break;
    }
    return true;
  }
  async function checkOne(s: SiteRow) {
    setBusy(s.id); setError("");
    await checkSite(s.id, s.domain);
    await load();
    setBusy(null); setProgress("");
  }
  async function checkAll() {
    if (!sites) return;
    setBusy("__all__"); setError("");
    for (let i = 0; i < sites.length; i++) {
      await checkSite(sites[i].id, `Checking ${i + 1}/${sites.length}: ${sites[i].domain}`, 3);
    }
    await load();
    setBusy(null); setProgress("");
  }

  const summary = useMemo(() => {
    const list = sites ?? [];
    const pages = list.flatMap((s) => s.pages);
    const checked = pages.filter((p) => p.state !== "unchecked");
    const client = pages.filter((p) => p.clientLink);
    return {
      access: list.filter((s) => s.gsc?.access).length,
      total: list.length,
      pages: pages.length,
      checked: checked.length,
      indexed: pages.filter((p) => p.state === "indexed").length,
      clientTotal: client.length,
      clientIndexed: client.filter((p) => p.state === "indexed").length,
      lastCheck: checked.map((p) => p.checkedAt).filter(Boolean).sort().pop() ?? null,
    };
  }, [sites]);

  if (sites === null) return <div className="glass-panel p-6 text-center text-xs text-slate-500">Loading indexing status…</div>;
  if (needsMigration) {
    return (
      <div className="glass-panel flex items-start gap-3 p-5 text-sm text-amber-200" style={{ boxShadow: "inset 0 0 0 1px rgba(251,191,36,0.3)" }}>
        <AlertTriangle size={18} className="mt-0.5 shrink-0" />
        <div>Run <b>migration 0042_network_index_status.sql</b> in the Supabase SQL Editor, then reload this tab.</div>
      </div>
    );
  }

  const noAccess = sites.filter((s) => s.gsc && !s.gsc.access);
  const neverChecked = sites.filter((s) => !s.gsc);

  return (
    <div className="flex flex-col gap-4">
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <Stat label="Sites Google can see" value={`${summary.access}/${summary.total}`} sub="Search Console access" tone={summary.access === summary.total && summary.total > 0 ? "text-emerald-300" : "text-amber-300"} />
        <Stat label="Pages checked" value={`${summary.checked}/${summary.pages}`} sub={summary.lastCheck ? `Last check ${when(summary.lastCheck)}` : "Not checked yet"} tone="text-cyan-300" />
        <Stat label="Indexed" value={summary.checked ? `${Math.round((summary.indexed / summary.checked) * 100)}%` : "—"} sub={`${summary.indexed} of ${summary.checked} checked pages`} tone="text-violet-300" />
        <Stat label="Pages with a client link, indexed" value={`${summary.clientIndexed}/${summary.clientTotal}`} sub="These are the backlinks that count" tone={summary.clientTotal > 0 && summary.clientIndexed === summary.clientTotal ? "text-emerald-300" : "text-fuchsia-300"} />
      </div>

      {(!configured || noAccess.length > 0) && (
        <div className="glass-panel flex items-start gap-3 p-4 text-xs" style={{ boxShadow: "inset 0 0 0 1px rgba(251,191,36,0.3)" }}>
          <ShieldAlert size={18} className="mt-0.5 shrink-0 text-amber-400" />
          <div className="min-w-0 text-slate-300">
            {!configured ? (
              <b className="text-amber-200">The Search Console service account is not configured on the server.</b>
            ) : (
              <>
                <b className="text-amber-200">{noAccess.length} site{noAccess.length === 1 ? "" : "s"} need one more step.</b> In Search Console open each property → <b>Settings → Users and permissions → Add user</b>, paste this email, set permission to <b>Restricted</b> (Full also works):
                <div className="mt-2 flex flex-wrap items-center gap-2">
                  <code className="rounded-md bg-black/40 px-2 py-1 text-[11px] text-cyan-200">{serviceAccount || "(email not available)"}</code>
                  {serviceAccount && (
                    <button onClick={() => { navigator.clipboard.writeText(serviceAccount); setCopied(true); setTimeout(() => setCopied(false), 1500); }} className="flex items-center gap-1 rounded-md bg-white/[0.06] px-2 py-1 text-[11px] hover:bg-white/[0.12]">
                      {copied ? <Check size={11} /> : <Copy size={11} />} {copied ? "Copied" : "Copy"}
                    </button>
                  )}
                </div>
                <div className="mt-2 text-slate-500">Waiting for access: {noAccess.map((s) => s.domain).join(", ")}</div>
              </>
            )}
          </div>
        </div>
      )}

      <div className="glass-panel flex flex-wrap items-center gap-3 p-3">
        <button onClick={checkAll} disabled={busy !== null || !configured} className="flex items-center gap-2 rounded-lg bg-cyan-500/20 px-4 py-2 text-xs font-bold text-cyan-200 hover:bg-cyan-500/30 disabled:opacity-50">
          {busy === "__all__" ? <Loader2 size={13} className="animate-spin" /> : <RefreshCw size={13} />} Check all sites
        </button>
        <label className="flex cursor-pointer items-center gap-2 text-xs text-slate-400">
          <input type="checkbox" checked={onlyClient} onChange={(e) => setOnlyClient(e.target.checked)} className="accent-fuchsia-400" /> Only pages with a client link
        </label>
        {progress && <span className="text-xs text-slate-400">{progress}</span>}
        <span className="ml-auto text-[10px] text-slate-500">Google data is a few days behind. Asking Google to index a page is done in Search Console (use the link on each page).</span>
      </div>

      {error && <div className="glass-panel p-3 text-xs text-rose-300">{error}</div>}
      {neverChecked.length > 0 && !busy && <div className="text-[11px] text-slate-500">{neverChecked.length} site{neverChecked.length === 1 ? "" : "s"} not checked yet. Press &ldquo;Check all sites&rdquo;.</div>}

      <div className="glass-panel overflow-x-auto p-2 sm:p-3">
        <table className="w-full min-w-[860px] border-collapse text-xs">
          <thead>
            <tr className="text-left text-[10px] uppercase tracking-wider text-slate-500">
              <th className="w-6 px-2 py-2.5" />
              <th className="px-3 py-2.5">Website</th>
              <th className="px-3 py-2.5">Search Console</th>
              <th className="px-3 py-2.5">Sitemap</th>
              <th className="px-3 py-2.5">Indexed</th>
              <th className="px-3 py-2.5">Client-link pages</th>
              <th className="px-3 py-2.5" />
            </tr>
          </thead>
          <tbody>
            {sites.map((s) => {
              const checked = s.pages.filter((p) => p.state !== "unchecked");
              const indexed = s.pages.filter((p) => p.state === "indexed").length;
              const client = s.pages.filter((p) => p.clientLink);
              const clientIdx = client.filter((p) => p.state === "indexed").length;
              const isOpen = open === s.id;
              const rows = s.pages.filter((p) => !onlyClient || p.clientLink);
              return (
                <FragmentRow key={s.id}>
                  <tr className="cursor-pointer border-t border-white/[0.05] hover:bg-white/[0.03]" onClick={() => setOpen(isOpen ? null : s.id)}>
                    <td className="px-2 py-2.5 text-slate-500">{isOpen ? <ChevronDown size={14} /> : <ChevronRight size={14} />}</td>
                    <td className="px-3 py-2.5">
                      <div className="font-semibold text-slate-100">{s.domain}</div>
                      <div className="text-[10px] text-slate-500">{s.brand}{!s.isActive && " · paused"}</div>
                    </td>
                    <td className="px-3 py-2.5">
                      {!s.gsc ? <span className="text-slate-600">not checked</span> : s.gsc.access
                        ? <span className="inline-flex items-center gap-1 text-emerald-300"><CheckCircle2 size={12} /> Connected</span>
                        : <span className="inline-flex items-center gap-1 text-amber-300"><AlertTriangle size={12} /> Needs access</span>}
                    </td>
                    <td className="px-3 py-2.5 text-slate-300">
                      {!s.gsc?.access ? <span className="text-slate-600">—</span> : s.gsc.sitemapSubmitted
                        ? <>Submitted{s.gsc.sitemapLastRead ? <span className="text-slate-500"> · read {when(s.gsc.sitemapLastRead)}</span> : <span className="text-amber-300"> · not read yet</span>}{(s.gsc.sitemapErrors ?? 0) > 0 && <span className="text-rose-300"> · {s.gsc.sitemapErrors} errors</span>}</>
                        : <span className="text-amber-300">Not submitted</span>}
                    </td>
                    <td className="px-3 py-2.5">
                      {checked.length === 0 ? <span className="text-slate-600">—</span> : (
                        <div className="min-w-[110px]">
                          <div className="text-slate-200"><b>{indexed}</b> / {s.pages.length}</div>
                          <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-white/[0.06]"><div className="h-full rounded-full bg-emerald-400" style={{ width: `${(indexed / s.pages.length) * 100}%` }} /></div>
                        </div>
                      )}
                    </td>
                    <td className="px-3 py-2.5 text-slate-300">
                      {client.length === 0 ? <span className="text-slate-600">none yet</span> : <span className={clientIdx === client.length ? "text-emerald-300" : "text-fuchsia-300"}><b>{clientIdx}</b> / {client.length} indexed</span>}
                    </td>
                    <td className="px-3 py-2.5 text-right">
                      <button onClick={(e) => { e.stopPropagation(); checkOne(s); }} disabled={busy !== null || !configured} className="inline-flex items-center gap-1 rounded-md bg-white/[0.06] px-2.5 py-1 text-[11px] font-semibold text-slate-200 hover:bg-white/[0.12] disabled:opacity-40">
                        {busy === s.id ? <Loader2 size={11} className="animate-spin" /> : <RefreshCw size={11} />} Check
                      </button>
                    </td>
                  </tr>
                  {isOpen && (
                    <tr className="bg-black/20">
                      <td />
                      <td colSpan={6} className="px-3 py-3">
                        {s.gsc && !s.gsc.access ? (
                          <div className="text-xs text-amber-200">Google cannot read this property yet. Add the service account email (see the yellow box above) as a user on <b>{s.domain}</b>, then press Check.</div>
                        ) : rows.length === 0 ? (
                          <div className="text-xs text-slate-500">No pages match.</div>
                        ) : (
                          <ul className="divide-y divide-white/[0.05]">
                            {rows.map((p) => {
                              const st = STATE[p.state];
                              return (
                                <li key={p.url} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2">
                                  <span title={p.coverage ? `${st.hint}\n\nGoogle says: ${p.coverage}` : p.error ? p.error : st.hint} className={`rounded-md px-2 py-0.5 text-[10px] font-semibold ${st.cls}`}>{st.label}</span>
                                  {p.clientLink && <span className="inline-flex items-center gap-1 rounded-md bg-fuchsia-500/15 px-2 py-0.5 text-[10px] font-semibold text-fuchsia-300"><Link2 size={10} /> client link</span>}
                                  <span className="min-w-0 flex-1 truncate text-slate-200" title={p.title}>{p.kind === "home" ? "Homepage" : p.title}</span>
                                  <span className="text-[10px] text-slate-500">{p.lastCrawl ? `crawled ${when(p.lastCrawl)}` : p.checkedAt ? `checked ${when(p.checkedAt)}` : ""}</span>
                                  <a href={p.url} target="_blank" rel="noreferrer" onClick={(e) => e.stopPropagation()} className="text-slate-500 hover:text-cyan-300" title="Open the page"><ExternalLink size={12} /></a>
                                  {p.state !== "indexed" && s.gsc?.property && (
                                    <a href={inspectLink(s.gsc.property, p.url)} target="_blank" rel="noreferrer" onClick={(e) => e.stopPropagation()} className="rounded-md bg-cyan-500/15 px-2 py-0.5 text-[10px] font-semibold text-cyan-300 hover:bg-cyan-500/25">Request indexing</a>
                                  )}
                                </li>
                              );
                            })}
                          </ul>
                        )}
                      </td>
                    </tr>
                  )}
                </FragmentRow>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}

// A keyed fragment for a table row pair.
function FragmentRow({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}
