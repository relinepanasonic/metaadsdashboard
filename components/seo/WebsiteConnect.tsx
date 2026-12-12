"use client";

import { useCallback, useEffect, useState } from "react";
import { useSeoSite } from "./SeoSiteProvider";
import { AlertTriangle, Check, CheckCircle2, Copy, ExternalLink, Eye, EyeOff, KeyRound, Loader2, Plug, Rocket, XCircle } from "lucide-react";
import CustomSelect from "@/components/CustomSelect";
import { genericSitePrompt, profesorSitePrompt } from "@/lib/seo/websitePrompts";
import type { ConnectionState } from "@/lib/seo/classifyPublish";

interface Site {
  id: string;
  domain: string;
  label: string;
  publish_url: string | null;
  publish_secret: string | null;
  publish_cadence_per_week: number;
  parent_site_id: string | null;
  path_prefix: string | null;
}

interface TestResult {
  state: ConnectionState;
  message: string;
  httpStatus?: number;
  ms?: number;
  detail?: string;
}

interface History {
  counts: Record<string, number>;
  recent: { keyword: string; draft_title: string | null; published_url: string | null; published_at: string | null }[];
  cadencePerWeek: number;
  lastAutoPublishedAt: string | null;
}

const inputCls = "w-full rounded-lg border border-white/[0.12] bg-[#0b0e14] px-3 py-2 text-xs text-slate-100 placeholder:text-slate-600 focus:border-cyan-500/50 focus:outline-none";
const label = "mb-1.5 block text-[11px] font-semibold uppercase tracking-wider text-slate-500";

const GOOD: ConnectionState[] = ["ok", "ok-no-dryrun"];

function CopyButton({ text, children }: { text: string; children?: React.ReactNode }) {
  const [done, setDone] = useState(false);
  return (
    <button
      type="button"
      onClick={() => { navigator.clipboard?.writeText(text); setDone(true); setTimeout(() => setDone(false), 1600); }}
      className="inline-flex items-center gap-1.5 rounded-lg bg-white/[0.06] px-3 py-1.5 text-[11px] font-semibold text-slate-200 hover:bg-white/[0.1]"
    >
      {done ? <Check size={12} className="text-emerald-300" /> : <Copy size={12} />}
      {done ? "Copied" : children ?? "Copy"}
    </button>
  );
}

function SiteCard({ site, onChanged }: { site: Site; onChanged: () => void }) {
  const [url, setUrl] = useState(site.publish_url ?? "");
  const [secret, setSecret] = useState(site.publish_secret ?? "");
  const [reveal, setReveal] = useState(false);
  const [busy, setBusy] = useState<"" | "save" | "secret" | "test">("");
  const [msg, setMsg] = useState("");
  const [test, setTest] = useState<TestResult | null>(null);
  const [history, setHistory] = useState<History | null>(null);
  const isSub = Boolean(site.parent_site_id);

  const dirty = url.trim() !== (site.publish_url ?? "") || secret.trim() !== (site.publish_secret ?? "");
  const configured = Boolean(site.publish_url && site.publish_secret);
  const [open, setOpen] = useState(!configured);
  const [showPrompt, setShowPrompt] = useState(false);

  useEffect(() => {
    fetch(`/api/seo/website/history?siteId=${site.id}`, { cache: "no-store" }).then((r) => r.json()).then((j) => j.ok && setHistory(j)).catch(() => {});
  }, [site.id]);

  async function save() {
    setBusy("save");
    setMsg("");
    const res = await fetch(`/api/seo/gsc/sites/${site.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ publish_url: url.trim(), publish_secret: secret.trim() }),
    }).then((r) => r.json()).catch(() => ({ ok: false, error: "Network error" }));
    setBusy("");
    if (!res.ok) return setMsg(res.error || "Could not save.");
    setMsg("Saved.");
    setTest(null);
    onChanged();
  }

  async function generate() {
    if (secret && !window.confirm("Make a NEW secret? The old one stops working, so you must give the new one to the website (PUBLISH_SECRET) before publishing again.")) return;
    setBusy("secret");
    setMsg("");
    const res = await fetch("/api/seo/website/secret", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ siteId: site.id }),
    }).then((r) => r.json()).catch(() => ({ ok: false, error: "Network error" }));
    setBusy("");
    if (!res.ok) return setMsg(res.error || "Could not make a secret.");
    setSecret(res.secret);
    setReveal(true);
    setTest(null);
    setMsg("New secret saved. Copy it into the website as PUBLISH_SECRET.");
    onChanged();
  }

  async function runTest() {
    setBusy("test");
    setTest(null);
    const res = await fetch("/api/seo/website/test", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ siteId: site.id }),
    }).then((r) => r.json()).catch(() => ({ ok: false, error: "Network error" }));
    setBusy("");
    if (!res.ok) return setTest({ state: "unknown", message: res.error || "Test failed." });
    setTest(res as TestResult);
  }

  const connected = test ? GOOD.includes(test.state) : null;
  const rootDomain = site.domain.split("/")[0];
  // The Profesor Toko site has its own written spec; every other website gets the general prompt.
  const prompt = !isSub && /^profesoronline\.id$/i.test(rootDomain) ? profesorSitePrompt(rootDomain) : genericSitePrompt(rootDomain, site.path_prefix);
  const published = history?.counts.published ?? 0;

  return (
    <div className={`glass-panel p-5 sm:p-6 ${isSub ? "ml-4 border-l-2 border-l-cyan-500/30 sm:ml-8" : ""}`}>
      {/* Header */}
      <div className="flex flex-wrap items-center gap-3">
        <span className="grid h-10 w-10 place-items-center rounded-xl" style={{ background: "rgba(34,211,238,0.1)", boxShadow: "0 0 0 1px rgba(34,211,238,0.3)" }}>
          <Plug size={18} className="text-cyan-300" />
        </span>
        <div className="min-w-0">
          <div className="text-sm font-semibold text-slate-100">{site.label}</div>
          <a href={`https://${site.domain}${isSub ? "blog" : ""}`} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-[11px] text-slate-500 hover:text-cyan-300">
            {isSub ? `Sub-website · ${site.domain}blog` : site.domain} <ExternalLink size={10} />
          </a>
        </div>
        <span
          className={`ml-auto rounded-full px-3 py-1 text-[11px] font-bold ${
            connected === true ? "bg-emerald-500/15 text-emerald-300" : connected === false ? "bg-rose-500/15 text-rose-300" : configured ? "bg-amber-500/15 text-amber-300" : "bg-white/[0.06] text-slate-400"
          }`}
        >
          {connected === true ? "Connected" : connected === false ? "Not working" : configured ? "Saved — not tested yet" : "Not set up"}
        </span>
      </div>

      {/* Once connected, the setup folds away. */}
      {configured && (
        <button type="button" onClick={() => setOpen((v) => !v)} className="mt-4 text-[11px] font-semibold text-cyan-300 hover:underline">{open ? "Hide setup" : "Edit connection / test again"}</button>
      )}

      {open && (
        <div className="mt-5 flex flex-col gap-3">
          <Step n={1} title="Make a secret" done={Boolean(secret)} hint="Add it to your website's hosting as an environment variable named PUBLISH_SECRET.">
            {secret ? (
              <div className="flex flex-wrap items-center gap-2">
                <input type={reveal ? "text" : "password"} readOnly value={secret} className={`${inputCls} max-w-md font-mono`} onFocus={(e) => e.currentTarget.select()} />
                <button type="button" onClick={() => setReveal((v) => !v)} className="rounded-lg bg-white/[0.06] p-2 text-slate-300 hover:bg-white/[0.1]" title={reveal ? "Hide" : "Show"}>{reveal ? <EyeOff size={14} /> : <Eye size={14} />}</button>
                <CopyButton text={secret} />
                <button type="button" onClick={generate} disabled={busy !== ""} className="text-[11px] text-slate-500 hover:text-slate-300">Make a new one</button>
              </div>
            ) : (
              <button type="button" onClick={generate} disabled={busy !== ""} className="inline-flex items-center gap-2 rounded-lg bg-cyan-500/20 px-4 py-2 text-xs font-bold text-cyan-200 hover:bg-cyan-500/30 disabled:opacity-40">
                {busy === "secret" ? <Loader2 size={13} className="animate-spin" /> : <KeyRound size={13} />} Make a secret
              </button>
            )}
          </Step>

          <Step n={2} title="Let your AI build the website side" done={Boolean(site.publish_url)} hint={`Paste the prompt into the ${rootDomain} project (Claude Code, Antigravity or similar)${isSub ? `, the one with the ${site.path_prefix} section` : ""}. It gives you back an address.`}>
            <div className="flex flex-wrap items-center gap-3">
              <CopyButton text={prompt}>Copy prompt</CopyButton>
              <button type="button" onClick={() => setShowPrompt((v) => !v)} className="text-[11px] text-slate-500 hover:text-slate-300">{showPrompt ? "Hide the text" : "Read the text"}</button>
            </div>
            {showPrompt && <textarea readOnly value={prompt} rows={10} className={`${inputCls} mt-2 resize-y font-mono text-[11px] leading-relaxed`} onFocus={(e) => e.currentTarget.select()} />}
          </Step>

          <Step n={3} title="Paste the address, save and test" done={connected === true} hint="The test publishes nothing.">
            <div className="flex flex-wrap items-center gap-2">
              <input value={url} onChange={(e) => setUrl(e.target.value)} placeholder={`https://${rootDomain}/api/publish`} className={`${inputCls} min-w-[240px] flex-1`} />
              <button onClick={save} disabled={busy !== "" || !dirty} className="rounded-lg bg-emerald-500/15 px-4 py-2 text-xs font-semibold text-emerald-300 hover:bg-emerald-500/25 disabled:opacity-40">{busy === "save" ? "Saving…" : "Save"}</button>
              <button onClick={runTest} disabled={busy !== "" || dirty || !configured} title={dirty ? "Save first" : !configured ? "Add the address and a secret, then save" : "Checks the connection without publishing anything"} className="inline-flex items-center gap-2 rounded-lg bg-cyan-500/15 px-4 py-2 text-xs font-semibold text-cyan-300 hover:bg-cyan-500/25 disabled:opacity-40">
                {busy === "test" ? <Loader2 size={13} className="animate-spin" /> : <Rocket size={13} />} Test connection
              </button>
            </div>
          </Step>
          {msg && <span className="text-[11px] text-slate-400">{msg}</span>}
        </div>
      )}

      {test && (
        <div className={`mt-4 rounded-xl p-4 text-xs ${connected ? "bg-emerald-500/10 text-emerald-200" : "bg-rose-500/10 text-rose-200"}`}>
          <div className="flex items-start gap-2">
            {connected ? <CheckCircle2 size={16} className="mt-0.5 shrink-0" /> : test.state === "no-target" ? <AlertTriangle size={16} className="mt-0.5 shrink-0" /> : <XCircle size={16} className="mt-0.5 shrink-0" />}
            <div>
              <div className="font-semibold">{test.message}</div>
              {(test.httpStatus || test.detail) && (
                <div className="mt-1 text-[11px] opacity-70">{test.httpStatus ? `HTTP ${test.httpStatus}` : ""}{test.ms ? ` · ${test.ms} ms` : ""}{test.detail ? ` · “${test.detail}”` : ""}</div>
              )}
            </div>
          </div>
        </div>
      )}

      {published > 0 && history && history.recent.length > 0 && (
        <div className="mt-4">
          <span className={label}>Recently published</span>
          <div className="flex flex-col divide-y divide-white/[0.05] rounded-lg bg-white/[0.03]">
            {history.recent.map((r, i) => (
              <div key={i} className="flex items-center gap-3 px-3 py-2 text-xs">
                <span className="min-w-0 flex-1 truncate text-slate-200">{r.draft_title || r.keyword}</span>
                <span className="shrink-0 text-[10px] text-slate-500">{r.published_at ? new Date(r.published_at).toLocaleDateString("en-GB", { day: "2-digit", month: "short" }) : ""}</span>
                {r.published_url && <a href={r.published_url} target="_blank" rel="noopener noreferrer" className="shrink-0 text-cyan-300 hover:underline"><ExternalLink size={12} /></a>}
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

function Step({ n, title, hint, done, children }: { n: number; title: string; hint: string; done: boolean; children: React.ReactNode }) {
  return (
    <div className="flex gap-3 rounded-xl border border-white/[0.07] bg-white/[0.02] p-3">
      <span className={`grid h-6 w-6 shrink-0 place-items-center rounded-full text-[11px] font-bold ${done ? "bg-emerald-500/20 text-emerald-300" : "bg-white/10 text-slate-300"}`}>{done ? <Check size={12} /> : n}</span>
      <div className="min-w-0 flex-1">
        <div className="text-xs font-semibold text-slate-100">{title}</div>
        <div className="mb-2 text-[11px] text-slate-500">{hint}</div>
        {children}
      </div>
    </div>
  );
}

// A sub-website is one section of a main site (nanocare.id/ac-tipe-hu/) with its own blog, queue and publish target.
function AddSubsite({ roots, onAdded }: { roots: Site[]; onAdded: () => void }) {
  const [open, setOpen] = useState(false);
  const [parent, setParent] = useState(roots[0]?.id ?? "");
  const [prefix, setPrefix] = useState("/");
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");

  async function add() {
    setBusy(true);
    setErr("");
    const res = await fetch("/api/seo/gsc/sites", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ parentSiteId: parent, pathPrefix: prefix, label: name }),
    }).then((r) => r.json()).catch(() => ({ ok: false, error: "Network error" }));
    setBusy(false);
    if (!res.ok) return setErr(res.error || "Could not add the sub-website.");
    setOpen(false);
    setName("");
    setPrefix("/");
    onAdded();
  }

  if (!open) {
    return (
      <button onClick={() => setOpen(true)} className="self-start rounded-lg bg-white/[0.05] px-4 py-2 text-xs font-semibold text-cyan-300 hover:bg-white/[0.09]">
        + Add a sub-website (a section with its own blog, like /ac-tipe-hu/)
      </button>
    );
  }
  const valid = parent && prefix.replace(/\//g, "").trim() !== "" && name.trim() !== "";
  return (
    <div className="glass-panel p-5">
      <div className="mb-3 text-sm font-semibold text-slate-100">Add a sub-website</div>
      <div className="grid gap-3 sm:grid-cols-3">
        <div>
          <span className={label}>Main website</span>
          <CustomSelect value={parent} onChange={setParent} options={roots.map((r) => ({ value: r.id, label: r.domain }))} />
        </div>
        <div>
          <span className={label}>Path of the section</span>
          <input value={prefix} onChange={(e) => setPrefix(e.target.value)} placeholder="/ac-tipe-hu/" className={inputCls} />
        </div>
        <div>
          <span className={label}>Name</span>
          <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Nanocare — AC Tipe HU" className={inputCls} />
        </div>
      </div>
      <p className="mt-2 text-[11px] text-slate-500">Its blog would be at <span className="text-slate-300">{roots.find((r) => r.id === parent)?.domain ?? "domain"}{"/" + prefix.replace(/^\/+|\/+$/g, "")}/blog</span>. It gets its own queue of posts and its own publish endpoint.</p>
      <div className="mt-3 flex items-center gap-2">
        <button onClick={add} disabled={busy || !valid} className="rounded-lg bg-emerald-500/15 px-4 py-2 text-xs font-semibold text-emerald-300 hover:bg-emerald-500/25 disabled:opacity-40">{busy ? "Adding…" : "Add sub-website"}</button>
        <button onClick={() => setOpen(false)} className="text-xs text-slate-500 hover:text-slate-300">Cancel</button>
        {err && <span className="text-[11px] text-rose-300">{err}</span>}
      </div>
    </div>
  );
}

export default function WebsiteConnect() {
  const [allSites, setSites] = useState<Site[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  // Only the websites of the workspace picked in the sidebar.
  const { sitesForSelectedBrand } = useSeoSite();
  const mine = new Set(sitesForSelectedBrand.map((x) => x.id));
  const sites = allSites.filter((x) => mine.has(x.id));

  const load = useCallback(async () => {
    const j = await fetch("/api/seo/gsc/sites", { cache: "no-store" }).then((r) => r.json()).catch(() => ({ ok: false, error: "Network error" }));
    if (j.ok) {
      setSites(j.sites as Site[]);
      setError("");
    } else setError(j.error || "Could not load websites");
    setLoading(false);
  }, []);

  useEffect(() => { load(); }, [load]);

  if (loading) return <div className="glass-panel grid place-items-center p-10 text-xs text-slate-500"><Loader2 size={18} className="mb-2 animate-spin text-cyan-400" />Loading…</div>;
  if (error) return <div className="glass-panel p-4 text-xs text-rose-300">{error}</div>;

  return (
    <div className="flex flex-col gap-4">
      {sites.length === 0 ? (
        <div className="glass-panel p-8 text-center text-xs text-slate-500">No website for this workspace yet. Add one in Setup → Websites.</div>
      ) : (
        <>
          {/* each main site, followed by its sub-websites */}
          {sites.filter((s) => !s.parent_site_id).flatMap((root) => [root, ...sites.filter((c) => c.parent_site_id === root.id)]).map((s) => (
            <SiteCard key={s.id} site={s} onChanged={load} />
          ))}
          <AddSubsite roots={sites.filter((s) => !s.parent_site_id)} onAdded={load} />
        </>
      )}
    </div>
  );
}
