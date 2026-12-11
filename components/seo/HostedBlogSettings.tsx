"use client";

import { useCallback, useEffect, useState } from "react";
import { AlertTriangle, Check, CheckCircle2, Copy, ExternalLink, Globe2, Loader2, PlugZap, Power } from "lucide-react";
import { useSeoSite } from "./SeoSiteProvider";

interface Profile {
  audience?: string;
  voice?: string;
  services?: string;
  avoid?: string;
  cta_label?: string;
  cta_url?: string;
  author_role?: string;
  internal_links?: { label: string; url: string }[];
}
interface Blog {
  id: string;
  domain: string;
  brand: string;
  language: "id" | "en";
  tagline: string;
  description: string;
  mainSiteUrl: string;
  accent: string;
  secondary: string;
  authorName: string;
  authorBio: string;
  contactEmail: string;
  categories: string[];
  profile: Profile;
}

const input = "w-full rounded-lg border border-white/[0.12] bg-[#0b0e14] px-3 py-2 text-xs text-slate-100 placeholder:text-slate-600 focus:border-cyan-500/50 focus:outline-none";
const lab = "mb-1 block text-[10px] font-semibold uppercase tracking-wider text-slate-500";

function Copy1({ text }: { text: string }) {
  const [done, setDone] = useState(false);
  return (
    <button type="button" onClick={() => { navigator.clipboard?.writeText(text); setDone(true); setTimeout(() => setDone(false), 1500); }} className="inline-flex items-center gap-1 rounded-md bg-white/[0.07] px-2 py-1 text-[11px] text-slate-200 hover:bg-white/[0.14]">
      {done ? <Check size={11} className="text-emerald-300" /> : <Copy size={11} />} {done ? "Copied" : "Copy"}
    </button>
  );
}

export default function HostedBlogSettings() {
  const { selected, selectedSite, loading: loadingSites } = useSeoSite();
  const [loading, setLoading] = useState(true);
  const [exists, setExists] = useState(false);
  const [articles, setArticles] = useState(0);
  const [needsMigration, setNeedsMigration] = useState(false);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState("");
  const [dnsMsg, setDnsMsg] = useState<{ state: string; message: string } | null>(null);
  const [checking, setChecking] = useState(false);
  const [attaching, setAttaching] = useState(false);
  const [attachMsg, setAttachMsg] = useState("");

  const [host, setHost] = useState("");
  const [brand, setBrand] = useState("");
  const [mainSite, setMainSite] = useState("");
  const [language, setLanguage] = useState<"id" | "en">("id");
  const [tagline, setTagline] = useState("");
  const [description, setDescription] = useState("");
  const [accent, setAccent] = useState("#2563eb");
  const [secondary, setSecondary] = useState("#0f172a");
  const [authorName, setAuthorName] = useState("");
  const [authorBio, setAuthorBio] = useState("");
  const [email, setEmail] = useState("");
  const [categories, setCategories] = useState("");
  const [audience, setAudience] = useState("");
  const [voice, setVoice] = useState("");
  const [services, setServices] = useState("");
  const [avoid, setAvoid] = useState("");
  const [ctaLabel, setCtaLabel] = useState("");
  const [ctaUrl, setCtaUrl] = useState("");
  const [links, setLinks] = useState("");

  const fill = useCallback((b: Blog | null, domain: string, label: string) => {
    if (b) {
      setHost(b.domain); setBrand(b.brand); setMainSite(b.mainSiteUrl); setLanguage(b.language); setTagline(b.tagline); setDescription(b.description);
      setAccent(b.accent); setSecondary(b.secondary); setAuthorName(b.authorName); setAuthorBio(b.authorBio); setEmail(b.contactEmail.endsWith("@example.com") ? "" : b.contactEmail);
      setCategories(b.categories.join(", ")); setAudience(b.profile.audience ?? ""); setVoice(b.profile.voice ?? ""); setServices(b.profile.services ?? "");
      setAvoid(b.profile.avoid ?? ""); setCtaLabel(b.profile.cta_label ?? ""); setCtaUrl(b.profile.cta_url ?? "");
      setLinks((b.profile.internal_links ?? []).map((l) => `${l.label} | ${l.url}`).join("\n"));
    } else {
      const root = domain.split("/")[0].replace(/^www\./, "");
      setHost(root ? `blog.${root}` : ""); setBrand(label); setMainSite(root ? `https://${root}` : ""); setLanguage("id"); setTagline(""); setDescription("");
      setAccent("#2563eb"); setSecondary("#0f172a"); setAuthorName(""); setAuthorBio(""); setEmail(""); setCategories("Panduan, Tips, Berita"); setAudience(""); setVoice("");
      setServices(""); setAvoid(""); setCtaLabel(""); setCtaUrl(root ? `https://${root}` : ""); setLinks("");
    }
  }, []);

  useEffect(() => {
    if (!selected || !selectedSite) return;
    setLoading(true); setError(""); setSaved(""); setDnsMsg(null);
    fetch(`/api/seo/blog-hosted?siteId=${selected}`, { cache: "no-store" })
      .then((r) => r.json())
      .then((j) => {
        if (!j.ok) { setError(j.error || "Could not load."); setNeedsMigration(Boolean(j.needsMigration)); return; }
        setNeedsMigration(false);
        setExists(Boolean(j.blog)); setArticles(j.articles ?? 0);
        fill(j.blog, selectedSite.domain, selectedSite.label);
      })
      .catch(() => setError("Network error"))
      .finally(() => setLoading(false));
  }, [selected, selectedSite, fill]);

  async function post(body: Record<string, unknown>) {
    return fetch("/api/seo/blog-hosted", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ siteId: selected, ...body }) }).then((r) => r.json()).catch(() => ({ ok: false, error: "Network error" }));
  }

  async function save() {
    setSaving(true); setError(""); setSaved("");
    const internal_links = links.split("\n").map((l) => l.split("|").map((x) => x.trim())).filter((p) => p.length >= 2 && p[0] && p[1]).map((p) => ({ label: p[0], url: p[1] }));
    const j = await post({
      action: "save", host, brand, mainSiteUrl: mainSite, tagline, description, language, accent, secondary, authorName, authorBio, contactEmail: email,
      categories: categories.split(",").map((c) => c.trim()).filter(Boolean),
      profile: { audience, voice, services, avoid, cta_label: ctaLabel, cta_url: ctaUrl, internal_links },
    });
    setSaving(false);
    if (!j.ok) { setError(j.error || "Could not save."); return; }
    setExists(true); setSaved("Saved. Articles for this website now publish to this blog.");
  }

  async function checkDns() {
    setChecking(true); setDnsMsg(null);
    const j = await post({ action: "check-dns" });
    setChecking(false);
    setDnsMsg(j.ok ? { state: j.state, message: j.message } : { state: "error", message: j.error || "Check failed" });
  }

  async function attachDomain() {
    setAttaching(true); setAttachMsg("");
    const j = await post({ action: "add-domain" });
    setAttaching(false);
    setAttachMsg(j.ok ? j.message : j.error || "Failed");
  }

  async function disable() {
    if (!window.confirm("Stop using the hosted blog for this website? Published articles stay online; new articles go back to the FTP publisher.")) return;
    const j = await post({ action: "disable" });
    if (j.ok) { setExists(false); setSaved("Switched back to the FTP publisher."); } else setError(j.error || "Failed");
  }

  if (loadingSites || loading) return <div className="glass-panel p-6 text-center text-xs text-slate-500">Loading…</div>;
  if (!selectedSite) return <div className="glass-panel p-6 text-center text-xs text-slate-500">Choose a website in the Blog Engine first.</div>;
  if (needsMigration) {
    return (
      <div className="glass-panel flex items-start gap-3 p-5 text-sm text-amber-200" style={{ boxShadow: "inset 0 0 0 1px rgba(251,191,36,0.3)" }}>
        <AlertTriangle size={18} className="mt-0.5 shrink-0" />
        <div>Run <b>migration 0043_client_blogs.sql</b> in the Supabase SQL Editor, then reload this page.</div>
      </div>
    );
  }

  const sub = host.split(".")[0] || "blog";
  const stateTone = dnsMsg?.state === "live" ? "text-emerald-300" : dnsMsg?.state === "error" ? "text-rose-300" : "text-amber-300";

  return (
    <div className="flex flex-col gap-4">
      <div className="glass-panel flex flex-wrap items-center gap-3 p-4" style={{ boxShadow: "inset 0 0 0 1px rgba(34,211,238,0.25)" }}>
        <Globe2 size={18} className="text-cyan-400" />
        <div>
          <div className="text-sm font-semibold text-slate-100">Hosted blog for {selectedSite.label}</div>
          <div className="text-[11px] text-slate-500">We host and write the blog; the client adds one DNS record. Posts appear at <b className="text-slate-300">{host || "blog.client.com"}</b>.</div>
        </div>
        {exists && <span className="ml-auto rounded-md bg-emerald-500/15 px-2.5 py-1 text-[11px] font-semibold text-emerald-300">Active · {articles} article{articles === 1 ? "" : "s"}</span>}
      </div>

      {error && <div className="glass-panel p-3 text-xs text-rose-300">{error}</div>}
      {saved && <div className="glass-panel flex items-center gap-2 p-3 text-xs text-emerald-300"><CheckCircle2 size={14} /> {saved}</div>}

      <div className="grid gap-4 lg:grid-cols-3">
        <div className="flex flex-col gap-4 lg:col-span-2">
          <section className="glass-panel p-5">
            <h3 className="mb-3 text-sm font-semibold text-slate-100">1. The blog</h3>
            <div className="grid gap-3 sm:grid-cols-2">
              <div><label className={lab}>Blog address</label><input className={input} value={host} onChange={(e) => setHost(e.target.value)} placeholder="blog.client.com" /></div>
              <div><label className={lab}>Brand name</label><input className={input} value={brand} onChange={(e) => setBrand(e.target.value)} placeholder="Client Brand" /></div>
              <div><label className={lab}>Main website</label><input className={input} value={mainSite} onChange={(e) => setMainSite(e.target.value)} placeholder="https://client.com" /></div>
              <div><label className={lab}>Language</label>
                <select className={input} value={language} onChange={(e) => setLanguage(e.target.value as "id" | "en")}><option value="id">Bahasa Indonesia</option><option value="en">English</option></select>
              </div>
              <div className="sm:col-span-2"><label className={lab}>Tagline (shown as the blog headline)</label><input className={input} value={tagline} onChange={(e) => setTagline(e.target.value)} placeholder="Panduan praktis dari tim Client Brand" /></div>
              <div className="sm:col-span-2"><label className={lab}>Short description</label><textarea className={input} rows={2} value={description} onChange={(e) => setDescription(e.target.value)} /></div>
              <div><label className={lab}>Brand colour</label><div className="flex items-center gap-2"><input type="color" value={accent} onChange={(e) => setAccent(e.target.value)} className="h-8 w-10 cursor-pointer rounded border border-white/[0.12] bg-transparent" /><input className={input} value={accent} onChange={(e) => setAccent(e.target.value)} /></div></div>
              <div><label className={lab}>Dark colour (call-to-action box)</label><div className="flex items-center gap-2"><input type="color" value={secondary} onChange={(e) => setSecondary(e.target.value)} className="h-8 w-10 cursor-pointer rounded border border-white/[0.12] bg-transparent" /><input className={input} value={secondary} onChange={(e) => setSecondary(e.target.value)} /></div></div>
              <div><label className={lab}>Author name</label><input className={input} value={authorName} onChange={(e) => setAuthorName(e.target.value)} placeholder="Tim Client Brand" /></div>
              <div><label className={lab}>Contact email (optional)</label><input className={input} value={email} onChange={(e) => setEmail(e.target.value)} placeholder="hello@client.com" /></div>
              <div className="sm:col-span-2"><label className={lab}>Author bio</label><input className={input} value={authorBio} onChange={(e) => setAuthorBio(e.target.value)} placeholder="Who writes these articles, and why readers can trust them" /></div>
              <div className="sm:col-span-2"><label className={lab}>Categories (comma separated, up to 8)</label><input className={input} value={categories} onChange={(e) => setCategories(e.target.value)} /></div>
            </div>
          </section>

          <section className="glass-panel p-5">
            <h3 className="mb-1 text-sm font-semibold text-slate-100">2. How we write for this client</h3>
            <p className="mb-3 text-[11px] text-slate-500">The writer reads this before every article. The more concrete it is, the less editing later. It never invents numbers, customers or results.</p>
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="sm:col-span-2"><label className={lab}>Products / services</label><textarea className={input} rows={2} value={services} onChange={(e) => setServices(e.target.value)} placeholder="What the client sells or does, in plain words" /></div>
              <div><label className={lab}>Who the readers are</label><textarea className={input} rows={2} value={audience} onChange={(e) => setAudience(e.target.value)} placeholder="e.g. homeowners in Jakarta comparing air conditioners" /></div>
              <div><label className={lab}>Tone of voice</label><textarea className={input} rows={2} value={voice} onChange={(e) => setVoice(e.target.value)} placeholder="e.g. friendly, simple, no jargon" /></div>
              <div className="sm:col-span-2"><label className={lab}>Never write / claim</label><textarea className={input} rows={2} value={avoid} onChange={(e) => setAvoid(e.target.value)} placeholder="e.g. no discount prices, no medical claims, no competitor names" /></div>
              <div><label className={lab}>Call-to-action button text</label><input className={input} value={ctaLabel} onChange={(e) => setCtaLabel(e.target.value)} placeholder="Chat with us on WhatsApp" /></div>
              <div><label className={lab}>Call-to-action link</label><input className={input} value={ctaUrl} onChange={(e) => setCtaUrl(e.target.value)} placeholder="https://client.com/contact" /></div>
              <div className="sm:col-span-2"><label className={lab}>Pages to link to from articles (one per line: Name | https://…)</label><textarea className={input} rows={3} value={links} onChange={(e) => setLinks(e.target.value)} placeholder={"Product range | https://client.com/products\nContact | https://client.com/contact"} /></div>
            </div>
            <div className="mt-4 flex flex-wrap items-center gap-3">
              <button onClick={save} disabled={saving} className="flex items-center gap-2 rounded-lg bg-cyan-500/20 px-5 py-2 text-xs font-bold text-cyan-200 hover:bg-cyan-500/30 disabled:opacity-50">
                {saving ? <Loader2 size={13} className="animate-spin" /> : <PlugZap size={13} />} {exists ? "Save changes" : "Create hosted blog"}
              </button>
              {exists && (
                <button onClick={disable} className="flex items-center gap-1.5 rounded-lg bg-white/[0.05] px-3 py-2 text-xs font-semibold text-slate-400 hover:text-rose-300"><Power size={12} /> Switch back to FTP</button>
              )}
            </div>
          </section>
        </div>

        <aside className="flex flex-col gap-4">
          <section className="glass-panel p-5">
            <h3 className="mb-3 text-sm font-semibold text-slate-100">Connect the domain</h3>
            <ol className="space-y-3 text-xs text-slate-300">
              <li>
                <b>Step 1: the client&apos;s team adds one DNS record</b>
                <div className="mt-2 space-y-1.5 rounded-lg bg-black/30 p-3 font-mono text-[11px]">
                  <div className="flex items-center justify-between gap-2"><span className="text-slate-500">Type</span><span>A</span></div>
                  <div className="flex items-center justify-between gap-2"><span className="text-slate-500">Name</span><span className="flex items-center gap-2">{sub} <Copy1 text={sub} /></span></div>
                  <div className="flex items-center justify-between gap-2"><span className="text-slate-500">Value</span><span className="flex items-center gap-2">76.76.21.21 <Copy1 text="76.76.21.21" /></span></div>
                </div>
                <p className="mt-1.5 text-[11px] text-slate-500">A CNAME to <code>cname.vercel-dns.com</code> works too. If the DNS is on Cloudflare, set the record to &ldquo;DNS only&rdquo; (grey cloud). Do not touch any other record, especially email (MX).</p>
              </li>
              <li>
                <b>Step 2: attach the address to the publisher</b>
                <div className="mt-2 flex flex-wrap items-center gap-2">
                  <button onClick={attachDomain} disabled={!exists || attaching} className="flex items-center gap-1.5 rounded-lg bg-white/[0.07] px-3 py-1.5 text-[11px] font-semibold text-slate-200 hover:bg-white/[0.14] disabled:opacity-40">
                    {attaching && <Loader2 size={11} className="animate-spin" />} Attach automatically
                  </button>
                  <span className="text-[10px] text-slate-500">or run: <code>vercel domains add {host || "blog.client.com"} --project publisher-web</code></span>
                </div>
                {attachMsg && <p className="mt-1.5 text-[11px] text-slate-400">{attachMsg}</p>}
              </li>
              <li>
                <b>Step 3: check it</b>
                <div className="mt-2 flex items-center gap-2">
                  <button onClick={checkDns} disabled={!exists || checking} className="flex items-center gap-1.5 rounded-lg bg-white/[0.07] px-3 py-1.5 text-[11px] font-semibold text-slate-200 hover:bg-white/[0.14] disabled:opacity-40">
                    {checking ? <Loader2 size={11} className="animate-spin" /> : <CheckCircle2 size={11} />} Check DNS
                  </button>
                  {exists && <a href={`https://${host}`} target="_blank" rel="noreferrer" className="flex items-center gap-1 text-[11px] text-cyan-300 hover:underline">Open blog <ExternalLink size={11} /></a>}
                </div>
                {dnsMsg && <p className={`mt-2 text-[11px] ${stateTone}`}>{dnsMsg.message}</p>}
                {!exists && <p className="mt-2 text-[11px] text-slate-500">Create the blog on the left first.</p>}
              </li>
            </ol>
          </section>
          <section className="glass-panel p-5 text-[11px] leading-relaxed text-slate-400">
            <b className="text-slate-200">Then, as always:</b> add keywords on the Keywords tab, write the article in <b>2. Articles</b>, fill the &ldquo;From our experience&rdquo; part with the client&apos;s real facts, and publish. Articles go live on this blog straight away, with no FTP step.
          </section>
        </aside>
      </div>
    </div>
  );
}
