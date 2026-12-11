"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { AlertTriangle, ArrowRight, Check, CheckCircle2, Copy, Globe2, Loader2, Sparkles } from "lucide-react";
import { useWorkspace } from "@/components/WorkspaceProvider";
import { useSeoSite } from "./SeoSiteProvider";
import type { WebsiteScan } from "@/lib/services/websiteScan";

// "Type the website address and we do the rest." Three screens: type it, check what we found, done.
// Nothing here asks the user for anything technical; the two things only the website owner can do
// (let us see Search Console, add one DNS record) come as ready-to-send messages.

const DNS_A = "76.76.21.21";
const field = "w-full rounded-lg border border-white/[0.12] bg-[#0b0e14] px-3 py-2 text-xs text-slate-100 placeholder:text-slate-600 focus:border-cyan-500/50 focus:outline-none";
const lab = "mb-1 block text-[10px] font-semibold uppercase tracking-wider text-slate-500";

const SCAN_STEPS = ["Opening the website…", "Reading what the business does…", "Looking at its domain settings…", "Checking Google Search Console…", "Writing a first brief for the blog…"];

function CopyBtn({ text, label }: { text: string; label: string }) {
  const [done, setDone] = useState(false);
  return (
    <button type="button" onClick={() => { navigator.clipboard?.writeText(text); setDone(true); setTimeout(() => setDone(false), 1800); }} className="inline-flex items-center gap-1.5 rounded-lg bg-cyan-500/15 px-3 py-1.5 text-[11px] font-semibold text-cyan-200 hover:bg-cyan-500/25">
      {done ? <Check size={12} /> : <Copy size={12} />} {done ? "Copied" : label}
    </button>
  );
}

function Row({ ok, warn, children, sub }: { ok?: boolean; warn?: boolean; children: React.ReactNode; sub?: string }) {
  return (
    <li className="flex items-start gap-2.5 py-1.5">
      {ok ? <CheckCircle2 size={15} className="mt-0.5 shrink-0 text-emerald-400" /> : warn ? <AlertTriangle size={15} className="mt-0.5 shrink-0 text-amber-400" /> : <span className="mt-1 h-3 w-3 shrink-0 rounded-full bg-slate-600" />}
      <div className="min-w-0">
        <div className="text-xs text-slate-200">{children}</div>
        {sub && <div className="text-[11px] text-slate-500">{sub}</div>}
      </div>
    </li>
  );
}

export default function AddWebsiteWizard({ onDone }: { onDone?: () => void }) {
  const ws = useWorkspace();
  const { reload } = useSeoSite();
  const [step, setStep] = useState<"enter" | "scanning" | "review" | "saving" | "done">("enter");
  const [input, setInput] = useState("");
  const [error, setError] = useState("");
  const [scan, setScan] = useState<WebsiteScan | null>(null);
  const [scanLine, setScanLine] = useState(0);

  // review form
  const [brand, setBrand] = useState("");
  const [clientId, setClientId] = useState("");
  const [withBlog, setWithBlog] = useState(true);
  const [blogHost, setBlogHost] = useState("");
  const [services, setServices] = useState("");
  const [audience, setAudience] = useState("");
  const [voice, setVoice] = useState("");

  // result
  const [siteId, setSiteId] = useState("");
  const [gscOk, setGscOk] = useState(false);
  const [gscChecking, setGscChecking] = useState(false);
  const [blogState, setBlogState] = useState<{ made: boolean; error?: string; domainMsg?: string; dnsMsg?: string; dnsState?: string }>({ made: false });
  const [checkingDns, setCheckingDns] = useState(false);
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);

  useEffect(() => () => { if (timer.current) clearInterval(timer.current); }, []);

  async function runScan() {
    if (!input.trim()) return;
    setError(""); setStep("scanning"); setScanLine(0);
    timer.current = setInterval(() => setScanLine((n) => Math.min(n + 1, SCAN_STEPS.length - 1)), 5000);
    const j = await fetch("/api/seo/website-scan", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ input }) }).then((r) => r.json()).catch(() => ({ ok: false, error: "Network error" }));
    if (timer.current) clearInterval(timer.current);
    if (!j.ok) { setError(j.error || "Could not check this website."); setStep("enter"); return; }
    const s = j.scan as WebsiteScan;
    setScan(s);
    if (!s.reachable) { setError(s.problem || "We could not open this website."); setStep("enter"); return; }
    setBrand(s.suggestion.brand); setServices(s.suggestion.services); setAudience(s.suggestion.audience); setVoice(s.suggestion.voice);
    setBlogHost(`blog.${s.domain}`);
    setClientId(ws.workspaceId || "");
    setStep("review");
  }

  async function post(url: string, body: Record<string, unknown>) {
    return fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }).then((r) => r.json()).catch(() => ({ ok: false, error: "Network error" }));
  }

  async function save() {
    if (!scan) return;
    setStep("saving"); setError("");
    // 1. the website itself (linked to Search Console straight away when we can already see it)
    const created = await post("/api/seo/gsc/sites", { domain: scan.domain, label: brand.trim() || scan.domain, clientId: clientId || undefined, siteUrl: scan.gsc.property || undefined });
    if (!created.ok) { setError(created.error || "Could not add the website."); setStep("review"); return; }
    const id = created.id as string;
    setSiteId(id);
    if (scan.gsc.property) {
      const t = await post(`/api/seo/gsc/sites/${id}`, {});
      setGscOk(t.status === "connected");
    }
    // 2. the blog (optional)
    if (withBlog) {
      const origin = (() => { try { return new URL(scan.url).origin; } catch { return `https://${scan.domain}`; } })();
      const b = await post("/api/seo/blog-hosted", {
        siteId: id, action: "save", host: blogHost, brand: brand.trim() || scan.domain, mainSiteUrl: origin, tagline: scan.suggestion.tagline, description: scan.description || scan.suggestion.services,
        language: scan.language, accent: scan.themeColor || "#2563eb", secondary: "#0f172a", authorName: `Tim ${brand.trim() || scan.domain}`, authorBio: "", contactEmail: scan.email || "",
        categories: scan.suggestion.categories, profile: { audience, voice, services, avoid: scan.suggestion.avoid, cta_label: scan.suggestion.ctaLabel, cta_url: scan.whatsapp || origin, internal_links: [] },
      });
      if (b.ok) {
        const d = await post("/api/seo/blog-hosted", { siteId: id, action: "add-domain" });
        setBlogState({ made: true, domainMsg: d.ok ? d.message : d.error });
      } else setBlogState({ made: false, error: b.error || "Could not set up the blog." });
    }
    reload();
    onDone?.();
    setStep("done");
  }

  async function checkGscAgain() {
    if (!scan) return;
    setGscChecking(true);
    const c = await post("/api/seo/gsc/sites", { domain: scan.domain, label: brand.trim() || scan.domain, siteUrl: `sc-domain:${scan.domain}` });
    if (c.ok) { const t = await post(`/api/seo/gsc/sites/${c.id}`, {}); setGscOk(t.status === "connected"); if (t.status === "connected") reload(); }
    setGscChecking(false);
  }

  async function checkDns() {
    setCheckingDns(true);
    const j = await post("/api/seo/blog-hosted", { siteId, action: "check-dns" });
    setBlogState((s) => ({ ...s, dnsMsg: j.ok ? j.message : j.error, dnsState: j.state }));
    setCheckingDns(false);
  }

  const gscMessage = useMemo(() => !scan ? "" : `Halo, tolong tambahkan satu akun sebagai pengguna di Google Search Console untuk website ${scan.domain}.

Akun: ${scan.gsc.serviceAccount || "(email akun layanan)"}
Izin: Restricted (hanya melihat data)

Caranya:
1. Buka https://search.google.com/search-console
2. Pilih properti ${scan.domain} (kalau belum ada, klik Add property → Domain → ${scan.domain}, lalu ikuti verifikasi)
3. Settings → Users and permissions → Add user
4. Tempel akun di atas, pilih Restricted, lalu Add.

Terima kasih!`, [scan]);

  const dnsMessage = useMemo(() => !scan ? "" : `Halo, tolong tambahkan SATU record DNS untuk ${scan.domain} supaya blog kita bisa tampil di ${blogHost}.

Type: A
Name / Host: ${blogHost.split(".")[0]}
Value / Points to: ${DNS_A}
TTL: biarkan default

Di mana: ${scan.dns.help}.
Mohon JANGAN mengubah atau menghapus record lain, terutama record email (MX).

Terima kasih!`, [scan, blogHost]);

  const sel = ws.workspaces.map((w) => ({ id: w.id, name: w.name }));

  return (
    <div className="glass-panel p-5 sm:p-6" style={{ boxShadow: "inset 0 0 0 1px rgba(34,211,238,0.3)" }}>
      {step === "enter" && (
        <div>
          <div className="flex items-center gap-2 text-base font-bold text-slate-100"><Globe2 size={18} className="text-cyan-400" /> Add a website</div>
          <p className="mt-1 text-xs text-slate-400">Just type the website address. We look at the website, work out the rest, and show you what we found before anything is saved.</p>
          <div className="mt-4 flex flex-wrap gap-2">
            <input autoFocus value={input} onChange={(e) => setInput(e.target.value)} onKeyDown={(e) => e.key === "Enter" && runScan()} placeholder="putrasinarmulia.com" className="min-w-[240px] flex-1 rounded-xl border border-white/[0.15] bg-[#0b0e14] px-4 py-3 text-sm text-slate-100 placeholder:text-slate-600 focus:border-cyan-500/60 focus:outline-none" />
            <button onClick={runScan} disabled={!input.trim()} className="flex items-center gap-2 rounded-xl bg-cyan-500/20 px-6 py-3 text-sm font-bold text-cyan-200 hover:bg-cyan-500/30 disabled:opacity-40">Check website <ArrowRight size={15} /></button>
          </div>
          <p className="mt-2 text-[11px] text-slate-500">Works with or without https:// or www. For the workspace: <b className="text-slate-300">{ws.workspace?.name ?? "none selected"}</b>.</p>
          {error && <div className="mt-3 rounded-lg bg-rose-500/10 p-3 text-xs text-rose-300">{error}</div>}
        </div>
      )}

      {step === "scanning" && (
        <div className="flex flex-col items-center gap-3 py-8 text-center">
          <Loader2 size={26} className="animate-spin text-cyan-400" />
          <div className="text-sm font-semibold text-slate-100">Checking {input.trim()}</div>
          <div className="text-xs text-slate-400">{SCAN_STEPS[scanLine]}</div>
          <div className="text-[11px] text-slate-600">This takes up to a minute.</div>
        </div>
      )}

      {(step === "review" || step === "saving") && scan && (
        <div className="grid gap-5 lg:grid-cols-2">
          <div>
            <div className="text-sm font-bold text-slate-100">We found this</div>
            <div className="mt-0.5 truncate text-[11px] text-slate-500">{scan.title || scan.domain}</div>
            <ul className="mt-3 divide-y divide-white/[0.05]">
              <Row ok>The website opens ({scan.platform})</Row>
              <Row ok={scan.sitemap.found} warn={!scan.sitemap.found} sub={scan.sitemap.found ? undefined : "Google finds pages more slowly without one. We can still work."}>{scan.sitemap.found ? `Sitemap found (${scan.sitemap.pages} pages)` : "No sitemap found"}</Row>
              <Row ok={scan.gsc.access} warn={!scan.gsc.access} sub={scan.gsc.access ? "Real traffic numbers will appear." : "Not a problem. After adding, we give you a message to send to the website owner."}>{scan.gsc.access ? "Google Search Console: we can see it" : "Google Search Console: needs one step from the owner"}</Row>
              <Row ok sub={scan.dns.provider === "Unknown" ? undefined : scan.dns.help}>Domain settings are at {scan.dns.provider}</Row>
              <Row ok={!scan.hasBlog} warn={scan.hasBlog} sub={scan.hasBlog ? "They already have a /blog. Our blog goes on a separate address, so nothing is replaced." : undefined}>{scan.hasBlog ? "The website already has a blog page" : "No blog yet: a good place to start"}</Row>
              {scan.whatsapp && <Row ok>WhatsApp contact found (used for the call-to-action button)</Row>}
            </ul>
            {scan.aiUsed && <p className="mt-3 flex items-center gap-1.5 text-[11px] text-slate-500"><Sparkles size={12} className="text-cyan-400" /> The suggestions on the right were written from the website&apos;s own text. Please read them once.</p>}
          </div>

          <div className="flex flex-col gap-3">
            <div><label className={lab}>Business name</label><input className={field} value={brand} onChange={(e) => setBrand(e.target.value)} /></div>
            <div>
              <label className={lab}>Workspace (which client this belongs to)</label>
              <select className={field} value={clientId} onChange={(e) => setClientId(e.target.value)}>
                <option value="">No client yet</option>
                {sel.map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}
              </select>
            </div>
            <label className="flex cursor-pointer items-start gap-2.5 rounded-lg border border-white/[0.08] p-3">
              <input type="checkbox" checked={withBlog} onChange={(e) => setWithBlog(e.target.checked)} className="mt-0.5 accent-cyan-400" />
              <span className="text-xs text-slate-300"><b className="text-slate-100">Also set up a blog for this client</b> (recommended)<br /><span className="text-slate-500">We host it and write for it. They add one DNS record.</span></span>
            </label>
            {withBlog && (
              <div className="grid gap-2.5 rounded-lg bg-black/20 p-3">
                <div><label className={lab}>Blog address</label><input className={field} value={blogHost} onChange={(e) => setBlogHost(e.target.value)} /></div>
                <div><label className={lab}>What the business does</label><textarea rows={2} className={field} value={services} onChange={(e) => setServices(e.target.value)} /></div>
                <div className="grid gap-2.5 sm:grid-cols-2">
                  <div><label className={lab}>Who the readers are</label><textarea rows={2} className={field} value={audience} onChange={(e) => setAudience(e.target.value)} /></div>
                  <div><label className={lab}>Tone</label><textarea rows={2} className={field} value={voice} onChange={(e) => setVoice(e.target.value)} /></div>
                </div>
              </div>
            )}
            {error && <div className="rounded-lg bg-rose-500/10 p-3 text-xs text-rose-300">{error}</div>}
            <div className="flex items-center gap-3">
              <button onClick={save} disabled={step === "saving" || !brand.trim()} className="flex items-center gap-2 rounded-xl bg-cyan-500/20 px-6 py-2.5 text-sm font-bold text-cyan-200 hover:bg-cyan-500/30 disabled:opacity-50">
                {step === "saving" ? <Loader2 size={14} className="animate-spin" /> : <CheckCircle2 size={14} />} Add website
              </button>
              <button onClick={() => { setStep("enter"); setScan(null); }} disabled={step === "saving"} className="text-xs text-slate-500 hover:text-slate-300">Start over</button>
            </div>
          </div>
        </div>
      )}

      {step === "done" && scan && (
        <div>
          <div className="flex items-center gap-2 text-base font-bold text-emerald-300"><CheckCircle2 size={18} /> {brand} is added</div>
          <p className="mt-1 text-xs text-slate-400">Here is what is done and what is left. Anything marked with a warning is one message to send.</p>
          <ul className="mt-4 divide-y divide-white/[0.06]">
            <li className="py-3"><Row ok>Website added to {ws.workspaces.find((w) => w.id === clientId)?.name ?? "the list"}</Row></li>

            <li className="py-3">
              <Row ok={gscOk} warn={!gscOk}>{gscOk ? "Google Search Console connected: real numbers are on the Overview" : "Google Search Console: waiting for the website owner"}</Row>
              {!gscOk && (
                <div className="ml-6 mt-1.5 flex flex-wrap items-center gap-2">
                  <CopyBtn text={gscMessage} label="Copy message for the owner" />
                  <button onClick={checkGscAgain} disabled={gscChecking} className="inline-flex items-center gap-1.5 rounded-lg bg-white/[0.07] px-3 py-1.5 text-[11px] font-semibold text-slate-200 hover:bg-white/[0.14] disabled:opacity-50">
                    {gscChecking && <Loader2 size={11} className="animate-spin" />} Check again
                  </button>
                </div>
              )}
            </li>

            {withBlog && (
              <li className="py-3">
                {blogState.made ? (
                  <>
                    <Row ok={blogState.dnsState === "live"} warn={blogState.dnsState !== "live"} sub={blogState.domainMsg}>{blogState.dnsState === "live" ? `The blog is live at ${blogHost}` : `Blog created. It goes live when this DNS record is added: A  ${blogHost.split(".")[0]}  →  ${DNS_A}`}</Row>
                    <div className="ml-6 mt-1.5 flex flex-wrap items-center gap-2">
                      <CopyBtn text={dnsMessage} label="Copy message for the DNS person" />
                      <button onClick={checkDns} disabled={checkingDns} className="inline-flex items-center gap-1.5 rounded-lg bg-white/[0.07] px-3 py-1.5 text-[11px] font-semibold text-slate-200 hover:bg-white/[0.14] disabled:opacity-50">
                        {checkingDns && <Loader2 size={11} className="animate-spin" />} Check blog address
                      </button>
                      <Link href="/seo/blog/hosted" className="text-[11px] text-cyan-300 hover:underline">Edit blog settings</Link>
                    </div>
                    {blogState.dnsMsg && <p className={`ml-6 mt-1.5 text-[11px] ${blogState.dnsState === "live" ? "text-emerald-300" : "text-amber-300"}`}>{blogState.dnsMsg}</p>}
                  </>
                ) : (
                  <Row warn sub={blogState.error}>The blog could not be set up yet. {blogState.error?.includes("migration") ? "" : "You can retry from Blog Engine → 1b. Hosted Blog."}</Row>
                )}
              </li>
            )}
          </ul>
          <div className="mt-4 flex flex-wrap items-center gap-3">
            <Link href="/seo/keywords" className="flex items-center gap-2 rounded-xl bg-cyan-500/20 px-5 py-2.5 text-sm font-bold text-cyan-200 hover:bg-cyan-500/30">Next: choose the keywords to push <ArrowRight size={14} /></Link>
            <button onClick={() => { setStep("enter"); setInput(""); setScan(null); setBlogState({ made: false }); setGscOk(false); }} className="text-xs text-slate-500 hover:text-slate-300">Add another website</button>
          </div>
          <input type="hidden" value={siteId} readOnly />
        </div>
      )}
    </div>
  );
}
