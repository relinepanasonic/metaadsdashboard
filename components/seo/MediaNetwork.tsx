"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  ArrowLeftRight,
  Check,
  Copy,
  ExternalLink,
  Globe2,
  Link2,
  Loader2,
  Plus,
  Send,
  Sparkles,
  Trash2,
  CheckCircle2,
  AlertCircle,
  Search,
  Server,
  X,
  Zap,
  Bot,
} from "lucide-react";
import CustomSelect from "@/components/CustomSelect";
import { useWorkspace } from "@/components/WorkspaceProvider";

const PREVIEW_HOST = "https://publisher-web-two.vercel.app";

interface NetworkSiteRow {
  id: string;
  domain: string;
  brand_name: string;
  tagline: string;
  niche: string;
  language: string;
  template: "newsroom" | "magazine" | "minimal" | "guide";
  accent_color: string;
  author_name: string;
  contact_email: string;
  categories: string[];
  warmup_until: string | null;
  is_active: boolean;
  autopilot_enabled?: boolean;
  last_autopublished_at?: string | null;
  last_autopublish_error?: string | null;
  article_count: number;
  backlink_count: number;
}

interface BacklinkRow {
  id: string;
  site_id: string;
  article_id: string;
  client_name: string | null;
  target_url: string;
  anchor_text: string;
  rel_attr: string;
  created_at: string;
  domain: string;
  brand_name: string;
  article_title: string;
  article_slug: string;
}

const TEMPLATES = [
  { value: "newsroom", label: "Newsroom (Portal Berita)" },
  { value: "magazine", label: "Magazine (Editorial)" },
  { value: "minimal", label: "Minimal Blog (Substack)" },
  { value: "guide", label: "Guide Hub (Reviews & GEO)" },
];

const ACCENT_PRESETS = ["#b91c1c", "#0f766e", "#2563eb", "#d97706", "#7c3aed", "#059669"];

const inputCls =
  "w-full rounded-lg border border-white/[0.12] bg-[#0b0e14] px-3 py-2 text-xs text-slate-100 placeholder:text-slate-600 focus:border-cyan-500/50 focus:outline-none";
const labelCls = "mb-1 block text-[10px] font-semibold uppercase tracking-wider text-slate-500";

function CopyChip({ value, label }: { value: string; label?: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <button
      type="button"
      onClick={() => {
        navigator.clipboard?.writeText(value);
        setCopied(true);
        setTimeout(() => setCopied(false), 1500);
      }}
      className="inline-flex items-center gap-1.5 rounded-md border border-white/[0.1] bg-[#0b0e14] px-2.5 py-1 font-mono text-[11px] text-cyan-300 hover:border-cyan-500/40"
    >
      <span>{label ?? value}</span>
      {copied ? <Check size={11} className="text-emerald-400" /> : <Copy size={11} className="text-slate-500" />}
    </button>
  );
}

export default function MediaNetwork() {
  const ws = useWorkspace();
  const [subTab, setSubTab] = useState<"sites" | "publish" | "ledger">("sites");
  const [sites, setSites] = useState<NetworkSiteRow[]>([]);
  const [backlinks, setBacklinks] = useState<BacklinkRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [toast, setToast] = useState<{ ok: boolean; text: string } | null>(null);
  const [search, setSearch] = useState("");

  // DNS helper drawer
  const [dnsSite, setDnsSite] = useState<NetworkSiteRow | null>(null);

  // Add site form
  const [showAdd, setShowAdd] = useState(false);
  const [newDomain, setNewDomain] = useState("");
  const [newBrand, setNewBrand] = useState("");
  const [newTagline, setNewTagline] = useState("");
  const [newNiche, setNewNiche] = useState("bisnis-umkm");
  const [newTemplate, setNewTemplate] = useState("newsroom");
  const [newAccent, setNewAccent] = useState("#b91c1c");
  const [newWarmupDays, setNewWarmupDays] = useState("14");
  const [savingSite, setSavingSite] = useState(false);

  // Swap / Edit domain modal state
  const [editing, setEditing] = useState<NetworkSiteRow | null>(null);
  const [editDomain, setEditDomain] = useState("");
  const [editBrand, setEditBrand] = useState("");
  const [editTemplate, setEditTemplate] = useState("newsroom");
  const [editAccent, setEditAccent] = useState("#0f766e");
  const [savingEdit, setSavingEdit] = useState(false);

  // AI Article + Backlink Publisher state
  const [pubSiteId, setPubSiteId] = useState("");
  const [pubMode, setPubMode] = useState<"ai" | "manual">("ai");
  const [pubTopic, setPubTopic] = useState("");
  const [pubTitle, setPubTitle] = useState("");
  const [pubHtml, setPubHtml] = useState("");
  const [pubCategory, setPubCategory] = useState("");
  const [includeBacklink, setIncludeBacklink] = useState(true);
  const [targetUrl, setTargetUrl] = useState("");
  const [anchorText, setAnchorText] = useState("");
  const [relAttr, setRelAttr] = useState<"dofollow" | "nofollow" | "sponsored">("dofollow");
  const [publishing, setPublishing] = useState(false);
  const [warmingId, setWarmingId] = useState<string | null>(null); // site id or "__all__"
  const [togglingId, setTogglingId] = useState<string | null>(null);

  // Backlink ledger filter
  const [ledgerScope, setLedgerScope] = useState<"workspace" | "all">("all");

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const res = await fetch("/api/seo/network/sites", { cache: "no-store" }).then((r) => r.json());
      if (!res.ok) throw new Error(res.error || "Failed to load network");
      const list = (res.sites ?? []) as NetworkSiteRow[];
      setSites(list);
      setBacklinks((res.backlinks ?? []) as BacklinkRow[]);
      setPubSiteId((prev) => (prev && list.some((s) => s.id === prev) ? prev : list[0]?.id ?? ""));
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const selectedPubSite = useMemo(() => sites.find((s) => s.id === pubSiteId) ?? null, [sites, pubSiteId]);
  const inWarmup = Boolean(selectedPubSite?.warmup_until && new Date(selectedPubSite.warmup_until).getTime() > Date.now());

  const filteredSites = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return sites;
    return sites.filter(
      (s) =>
        s.domain.toLowerCase().includes(q) ||
        s.brand_name.toLowerCase().includes(q) ||
        s.niche.toLowerCase().includes(q) ||
        s.template.toLowerCase().includes(q)
    );
  }, [sites, search]);

  const visibleBacklinks = useMemo(() => {
    if (ledgerScope === "all" || !ws.workspace?.name) return backlinks;
    const want = ws.workspace.name.toLowerCase();
    return backlinks.filter((b) => (b.client_name ?? "").toLowerCase() === want);
  }, [backlinks, ledgerScope, ws.workspace?.name]);

  const totalArticles = useMemo(() => sites.reduce((a, s) => a + s.article_count, 0), [sites]);

  async function addSite() {
    if (!newDomain.trim() || !newBrand.trim()) return;
    setSavingSite(true);
    setToast(null);
    try {
      const res = await fetch("/api/seo/network/sites", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          domain: newDomain,
          brand_name: newBrand,
          tagline: newTagline,
          niche: newNiche,
          template: newTemplate,
          accent_color: newAccent,
          warmup_days: Number(newWarmupDays) || 0,
        }),
      }).then((r) => r.json());
      if (!res.ok) throw new Error(res.error);
      setNewDomain("");
      setNewBrand("");
      setNewTagline("");
      setShowAdd(false);
      setDnsSite(res.site as NetworkSiteRow);
      setToast({ ok: true, text: `Added ${res.site.domain}. Follow the 2-step DNS guide to point your domain.` });
      await load();
    } catch (e) {
      setToast({ ok: false, text: (e as Error).message });
    } finally {
      setSavingSite(false);
    }
  }

  function startEdit(s: NetworkSiteRow) {
    setEditing(s);
    setEditDomain(s.domain);
    setEditBrand(s.brand_name);
    setEditTemplate(s.template);
    setEditAccent(s.accent_color);
  }

  async function saveEdit() {
    if (!editing) return;
    setSavingEdit(true);
    setToast(null);
    try {
      const res = await fetch("/api/seo/network/sites", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: editing.id,
          domain: editDomain,
          brand_name: editBrand,
          template: editTemplate,
          accent_color: editAccent,
        }),
      }).then((r) => r.json());
      if (!res.ok) throw new Error(res.error);
      setEditing(null);
      setToast({ ok: true, text: `Updated ${res.site.domain} (all articles preserved).` });
      await load();
    } catch (e) {
      setToast({ ok: false, text: (e as Error).message });
    } finally {
      setSavingEdit(false);
    }
  }

  async function deleteSite(s: NetworkSiteRow) {
    if (!window.confirm(`Delete "${s.brand_name}" (${s.domain}) and all ${s.article_count} articles on it?`)) return;
    setToast(null);
    const res = await fetch(`/api/seo/network/sites?id=${s.id}`, { method: "DELETE" }).then((r) => r.json());
    if (!res.ok) setToast({ ok: false, text: res.error || "Delete failed" });
    else {
      setToast({ ok: true, text: `Deleted ${s.domain}.` });
      await load();
    }
  }

  async function toggleAutopilot(s: NetworkSiteRow) {
    setTogglingId(s.id);
    setToast(null);
    const next = !Boolean(s.autopilot_enabled);
    try {
      const res = await fetch("/api/seo/network/sites", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: s.id, autopilot_enabled: next }),
      }).then((r) => r.json());
      if (!res.ok) throw new Error(res.error || "Could not update Auto-Warmup");
      setSites((prev) => prev.map((x) => (x.id === s.id ? { ...x, autopilot_enabled: next } : x)));
      setToast({ ok: true, text: `${s.domain}: Auto-Warmup ${next ? "ON (1 article/day at 09:00 WIB)" : "OFF"}.` });
    } catch (e) {
      setToast({ ok: false, text: (e as Error).message });
    } finally {
      setTogglingId(null);
    }
  }

  async function runWarmup(siteId?: string) {
    setWarmingId(siteId ?? "__all__");
    setToast(null);
    try {
      const res = await fetch("/api/seo/network/warmup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(siteId ? { siteId } : {}),
      }).then((r) => r.json());
      if (!res.ok) throw new Error(res.error || "Warmup run failed");
      if (siteId && res.result) {
        setToast({ ok: true, text: `Published warmup article "${res.result.title}" on ${res.result.domain}` });
      } else {
        const list = (res.results ?? []) as { domain: string; ok: boolean; title?: string; skipped?: string }[];
        const pub = list.filter((r) => r.ok && r.title).length;
        const skip = list.filter((r) => r.skipped).length;
        setToast({ ok: true, text: `Warmup finished: ${pub} published, ${skip} skipped.` });
      }
      await load();
    } catch (e) {
      setToast({ ok: false, text: (e as Error).message });
    } finally {
      setWarmingId(null);
    }
  }

  async function handlePublish() {
    if (!pubSiteId) return;
    setPublishing(true);
    setToast(null);
    try {
      const res = await fetch("/api/seo/network/publish", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          siteId: pubSiteId,
          mode: pubMode,
          topic: pubTopic,
          title: pubTitle,
          contentHtml: pubHtml,
          category: pubCategory || selectedPubSite?.categories?.[0] || "Berita",
          includeBacklink,
          clientName: ws.workspace?.name ?? "",
          targetUrl,
          anchorText,
          relAttr,
        }),
      }).then((r) => r.json());
      if (!res.ok) throw new Error(res.error || "Publish failed");
      setPubTopic("");
      setPubTitle("");
      setPubHtml("");
      setToast({ ok: true, text: `Published "${res.article.title}" on ${selectedPubSite?.domain}` });
      await load();
    } catch (e) {
      setToast({ ok: false, text: (e as Error).message });
    } finally {
      setPublishing(false);
    }
  }

  return (
    <div className="flex flex-col gap-5">
      {/* Clean 3-tab sub-navigation */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.07] pb-3">
        <div className="flex flex-wrap items-center gap-2">
          {[
            { id: "sites" as const, label: "Websites", count: sites.length, icon: Globe2 },
            { id: "publish" as const, label: "Write & Publish", count: totalArticles, icon: Sparkles },
            { id: "ledger" as const, label: "Backlink Ledger", count: backlinks.length, icon: Link2 },
          ].map((t) => {
            const Icon = t.icon;
            const active = subTab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setSubTab(t.id)}
                className={`inline-flex items-center gap-2 rounded-lg px-3.5 py-2 text-xs font-semibold transition-all ${
                  active ? "bg-cyan-500/15 text-cyan-200" : "text-slate-400 hover:bg-white/[0.04] hover:text-slate-200"
                }`}
                style={active ? { boxShadow: "inset 0 0 0 1px rgba(34,211,238,0.35)" } : undefined}
              >
                <Icon size={14} />
                {t.label}
                <span className="rounded-full bg-white/[0.08] px-1.5 py-0.5 text-[10px] text-slate-300">{t.count}</span>
              </button>
            );
          })}
        </div>

        {subTab === "sites" && (
          <div className="flex flex-wrap items-center gap-2">
            {sites.some((s) => s.autopilot_enabled) && (
              <button
                type="button"
                onClick={() => runWarmup()}
                disabled={warmingId !== null}
                className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-500/15 px-3 py-2 text-xs font-bold text-emerald-300 hover:bg-emerald-500/25 disabled:opacity-40"
                style={{ boxShadow: "inset 0 0 0 1px rgba(52,211,153,0.35)" }}
              >
                {warmingId === "__all__" ? <Loader2 size={13} className="animate-spin" /> : <Zap size={13} />}
                {warmingId === "__all__" ? "Warming up…" : "Run Auto-Warmup Now"}
              </button>
            )}
            <a
              href={PREVIEW_HOST}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 rounded-lg border border-white/[0.08] px-3 py-2 text-xs font-semibold text-slate-300 hover:bg-white/[0.05]"
            >
              Templates <ExternalLink size={12} />
            </a>
            <button
              onClick={() => setShowAdd((v) => !v)}
              className="inline-flex items-center gap-1.5 rounded-lg bg-cyan-500/20 px-3.5 py-2 text-xs font-bold text-cyan-200 hover:bg-cyan-500/30"
              style={{ boxShadow: "inset 0 0 0 1px rgba(34,211,238,0.35)" }}
            >
              <Plus size={14} /> Add Website
            </button>
          </div>
        )}
      </div>

      {toast && (
        <div
          className={`flex items-center gap-2 rounded-xl px-4 py-3 text-xs ${
            toast.ok ? "bg-emerald-500/10 text-emerald-300" : "bg-rose-500/10 text-rose-300"
          }`}
        >
          {toast.ok ? <CheckCircle2 size={15} /> : <AlertCircle size={15} />}
          <span>{toast.text}</span>
        </div>
      )}

      {error && (
        <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-4 text-xs text-rose-200">{error}</div>
      )}

      {/* 2-Step DNS Connection Guide Drawer */}
      {dnsSite && (
        <div className="glass-panel border-cyan-500/30 p-5" style={{ boxShadow: "inset 0 0 0 1px rgba(34,211,238,0.3)" }}>
          <div className="flex items-start justify-between gap-3">
            <div>
              <div className="flex items-center gap-2 text-sm font-black text-cyan-200">
                <Server size={15} /> Connect <span className="text-white">{dnsSite.domain}</span> in 2 Steps
              </div>
              <p className="mt-1 text-xs text-slate-400">
                Point this domain in Rumahweb / Cloudflare DNS, then add it to your host (Vercel or Cloudflare Pages).
              </p>
            </div>
            <button onClick={() => setDnsSite(null)} className="rounded-lg p-1 text-slate-400 hover:bg-white/[0.06] hover:text-white">
              <X size={16} />
            </button>
          </div>
          <div className="mt-4 grid gap-3 sm:grid-cols-2 text-xs">
            <div className="rounded-xl border border-white/[0.08] bg-white/[0.02] p-3.5">
              <div className="font-bold text-white mb-2">Step 1 — Add DNS in Rumahweb / Cloudflare</div>
              <div className="space-y-2 text-slate-300">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-slate-500 w-16">A Record:</span>
                  <CopyChip value="@" />
                  <span className="text-slate-500">→</span>
                  <CopyChip value="76.76.21.21" />
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-slate-500 w-16">CNAME:</span>
                  <CopyChip value="www" />
                  <span className="text-slate-500">→</span>
                  <CopyChip value="cname.vercel-dns.com" />
                </div>
              </div>
            </div>
            <div className="rounded-xl border border-white/[0.08] bg-white/[0.02] p-3.5">
              <div className="font-bold text-white mb-2">Step 2 — Attach Domain in Vercel</div>
              <p className="text-slate-400 leading-relaxed">
                Open Vercel → <strong className="text-slate-200">publisher-web</strong> → Settings → Domains → Add{" "}
                <CopyChip value={dnsSite.domain} />. SSL activates automatically in ~1 minute.
              </p>
            </div>
          </div>
        </div>
      )}

      {/* ==================================================================== */}
      {/* TAB 1: WEBSITES                                                      */}
      {/* ==================================================================== */}
      {subTab === "sites" && (
        <div className="flex flex-col gap-4">
          {showAdd && (
            <div className="glass-panel grid gap-3 p-4 sm:grid-cols-3" style={{ boxShadow: "inset 0 0 0 1px rgba(34,211,238,0.25)" }}>
              <div>
                <span className={labelCls}>Domain</span>
                <input value={newDomain} onChange={(e) => setNewDomain(e.target.value)} placeholder="wawasanbisnis.asia" className={inputCls} />
              </div>
              <div>
                <span className={labelCls}>Brand Name</span>
                <input value={newBrand} onChange={(e) => setNewBrand(e.target.value)} placeholder="Wawasan Bisnis" className={inputCls} />
              </div>
              <div>
                <span className={labelCls}>Template</span>
                <CustomSelect size="sm" value={newTemplate} onChange={setNewTemplate} options={TEMPLATES} />
              </div>
              <div>
                <span className={labelCls}>Niche</span>
                <input value={newNiche} onChange={(e) => setNewNiche(e.target.value)} placeholder="bisnis-umkm" className={inputCls} />
              </div>
              <div>
                <span className={labelCls}>Accent Color</span>
                <div className="flex items-center gap-2 pt-1.5">
                  {ACCENT_PRESETS.map((c) => (
                    <button
                      key={c}
                      type="button"
                      onClick={() => setNewAccent(c)}
                      className={`h-5 w-5 rounded-full border-2 ${newAccent === c ? "border-white scale-110" : "border-transparent"}`}
                      style={{ backgroundColor: c }}
                    />
                  ))}
                </div>
              </div>
              <div>
                <span className={labelCls}>Warmup (days)</span>
                <input type="number" min={0} max={90} value={newWarmupDays} onChange={(e) => setNewWarmupDays(e.target.value)} className={inputCls} />
              </div>
              <div className="sm:col-span-2">
                <span className={labelCls}>Tagline (optional)</span>
                <input value={newTagline} onChange={(e) => setNewTagline(e.target.value)} placeholder="Berita Ekonomi Digital & Strategi UMKM" className={inputCls} />
              </div>
              <div className="flex items-end justify-end gap-2">
                <button onClick={() => setShowAdd(false)} className="rounded-lg px-3 py-2 text-xs text-slate-400 hover:text-white">
                  Cancel
                </button>
                <button
                  onClick={addSite}
                  disabled={savingSite || !newDomain.trim() || !newBrand.trim()}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-cyan-500/20 px-4 py-2 text-xs font-bold text-cyan-200 hover:bg-cyan-500/30 disabled:opacity-40"
                >
                  {savingSite && <Loader2 size={13} className="animate-spin" />} Save Website
                </button>
              </div>
            </div>
          )}

          {editing && (
            <div className="rounded-xl border border-amber-500/30 bg-amber-500/[0.06] p-4">
              <div className="mb-3 flex items-center justify-between">
                <span className="text-xs font-bold text-amber-200">
                  Swap Domain / Edit — {editing.brand_name} ({editing.article_count} articles stay intact)
                </span>
                <button onClick={() => setEditing(null)} className="text-xs text-slate-400 hover:text-white">
                  Close
                </button>
              </div>
              <div className="grid gap-3 sm:grid-cols-4">
                <div>
                  <span className={labelCls}>Domain</span>
                  <input value={editDomain} onChange={(e) => setEditDomain(e.target.value)} className={inputCls} />
                </div>
                <div>
                  <span className={labelCls}>Brand Name</span>
                  <input value={editBrand} onChange={(e) => setEditBrand(e.target.value)} className={inputCls} />
                </div>
                <div>
                  <span className={labelCls}>Template</span>
                  <CustomSelect size="sm" value={editTemplate} onChange={setEditTemplate} options={TEMPLATES} />
                </div>
                <div className="flex items-end">
                  <button
                    onClick={saveEdit}
                    disabled={savingEdit}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-amber-500/20 px-4 py-2 text-xs font-bold text-amber-200 hover:bg-amber-500/30 disabled:opacity-40"
                  >
                    {savingEdit && <Loader2 size={13} className="animate-spin" />} Save Changes
                  </button>
                </div>
              </div>
            </div>
          )}

          {sites.length > 3 && (
            <div className="relative max-w-xs">
              <Search size={13} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-500" />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Filter domains, niche, or template…"
                className="w-full rounded-lg border border-white/[0.1] bg-[#0b0e14] py-2 pl-8 pr-3 text-xs text-slate-200 placeholder:text-slate-600 focus:border-cyan-500/50 focus:outline-none"
              />
            </div>
          )}

          {loading ? (
            <div className="glass-panel py-10 text-center text-xs text-slate-500">Loading websites…</div>
          ) : filteredSites.length === 0 ? (
            <div className="glass-panel p-8 text-center text-xs text-slate-400">
              No websites found. Click <strong className="text-cyan-300">+ Add Website</strong> to register a domain.
            </div>
          ) : (
            <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-3">
              {filteredSites.map((s) => {
                const warming = Boolean(s.warmup_until && new Date(s.warmup_until).getTime() > Date.now());
                return (
                  <div key={s.id} className="glass-panel flex flex-col justify-between p-4">
                    <div>
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                          <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ backgroundColor: s.accent_color }} />
                          <div className="truncate text-sm font-bold text-white">{s.brand_name}</div>
                        </div>
                        <span className="shrink-0 rounded-full bg-white/[0.06] px-2 py-0.5 text-[10px] font-semibold uppercase text-slate-300">
                          {s.template}
                        </span>
                      </div>
                      <div className="mt-1 flex items-center gap-1.5 text-xs text-cyan-300">
                        <a href={`https://${s.domain}`} target="_blank" rel="noopener noreferrer" className="truncate hover:underline">
                          {s.domain}
                        </a>
                        <ExternalLink size={11} className="shrink-0 opacity-60" />
                      </div>
                      <div className="mt-2 flex flex-wrap items-center gap-2 text-[11px] text-slate-400">
                        <span>{s.article_count} articles</span>
                        <span>·</span>
                        <span>{s.backlink_count} backlinks</span>
                        {warming && (
                          <span className="rounded bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-amber-300">
                            Warmup
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="mt-3 flex items-center justify-between rounded-lg border border-white/[0.06] bg-white/[0.02] px-2.5 py-2">
                      <button
                        type="button"
                        onClick={() => toggleAutopilot(s)}
                        disabled={togglingId === s.id}
                        className={`inline-flex items-center gap-1.5 text-[11px] font-semibold ${
                          s.autopilot_enabled ? "text-emerald-300" : "text-slate-500 hover:text-slate-300"
                        }`}
                      >
                        <Bot size={12} />
                        Auto-Warmup: {s.autopilot_enabled ? "ON" : "OFF"}
                      </button>
                      <button
                        type="button"
                        onClick={() => runWarmup(s.id)}
                        disabled={warmingId !== null}
                        title="Generate & publish 1 helpful warmup article now"
                        className="inline-flex items-center gap-1 rounded bg-white/[0.06] px-2 py-1 text-[10px] font-semibold text-slate-300 hover:bg-emerald-500/20 hover:text-emerald-200 disabled:opacity-40"
                      >
                        {warmingId === s.id ? <Loader2 size={10} className="animate-spin" /> : <Zap size={10} />}
                        {warmingId === s.id ? "Writing…" : "Run 1"}
                      </button>
                    </div>

                    <div className="mt-3 flex flex-wrap items-center gap-1.5 border-t border-white/[0.06] pt-3">
                      <button
                        type="button"
                        onClick={() => {
                          setPubSiteId(s.id);
                          setSubTab("publish");
                        }}
                        className="rounded-lg bg-cyan-500/15 px-2.5 py-1.5 text-[11px] font-semibold text-cyan-200 hover:bg-cyan-500/25"
                      >
                        Write
                      </button>
                      <button
                        type="button"
                        onClick={() => setDnsSite(s)}
                        className="rounded-lg bg-white/[0.05] px-2.5 py-1.5 text-[11px] font-semibold text-slate-300 hover:bg-white/[0.1]"
                      >
                        DNS
                      </button>
                      <button
                        type="button"
                        onClick={() => startEdit(s)}
                        className="inline-flex items-center gap-1 rounded-lg bg-white/[0.05] px-2.5 py-1.5 text-[11px] font-semibold text-slate-300 hover:bg-white/[0.1]"
                      >
                        <ArrowLeftRight size={11} /> Swap
                      </button>
                      <button
                        type="button"
                        onClick={() => deleteSite(s)}
                        className="ml-auto rounded-lg p-1.5 text-slate-500 hover:bg-rose-500/15 hover:text-rose-300"
                        title="Delete website"
                      >
                        <Trash2 size={13} />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* ==================================================================== */}
      {/* TAB 2: WRITE & PUBLISH                                               */}
      {/* ==================================================================== */}
      {subTab === "publish" && (
        <section className="glass-panel p-5">
          {sites.length === 0 ? (
            <div className="py-8 text-center text-xs text-slate-400">
              Add at least one website in the <strong className="text-cyan-300">Websites</strong> tab first.
            </div>
          ) : (
            <div className="grid gap-5 lg:grid-cols-12">
              {/* Left: Article Content */}
              <div className="flex flex-col gap-4 lg:col-span-7">
                <div className="flex items-center justify-between">
                  <h2 className="text-sm font-black text-white">1. Choose Site &amp; Topic</h2>
                  <div className="flex rounded-lg border border-white/[0.08] bg-[#0b0e14] p-0.5 text-[11px]">
                    {(["ai", "manual"] as const).map((m) => (
                      <button
                        key={m}
                        type="button"
                        onClick={() => setPubMode(m)}
                        className={`rounded-md px-2.5 py-1 font-semibold ${
                          pubMode === m ? "bg-cyan-500/20 text-cyan-200" : "text-slate-400 hover:text-white"
                        }`}
                      >
                        {m === "ai" ? "AI Writer" : "Manual HTML"}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <span className={labelCls}>Publish To</span>
                    <CustomSelect
                      size="sm"
                      value={pubSiteId}
                      onChange={setPubSiteId}
                      options={sites.map((s) => ({ value: s.id, label: `${s.brand_name} (${s.domain})` }))}
                    />
                  </div>
                  <div>
                    <span className={labelCls}>Category</span>
                    <input
                      value={pubCategory}
                      onChange={(e) => setPubCategory(e.target.value)}
                      placeholder={selectedPubSite?.categories?.[0] ?? "Berita"}
                      className={inputCls}
                    />
                  </div>
                </div>

                {pubMode === "ai" ? (
                  <div>
                    <span className={labelCls}>Topic / Keyword</span>
                    <input
                      value={pubTopic}
                      onChange={(e) => setPubTopic(e.target.value)}
                      placeholder="e.g. Cara meningkatkan penjualan toko online di Shopee tahun 2026"
                      className={inputCls}
                    />
                  </div>
                ) : (
                  <>
                    <div>
                      <span className={labelCls}>Article Title</span>
                      <input value={pubTitle} onChange={(e) => setPubTitle(e.target.value)} placeholder="Judul artikel…" className={inputCls} />
                    </div>
                    <div>
                      <span className={labelCls}>HTML Content</span>
                      <textarea rows={6} value={pubHtml} onChange={(e) => setPubHtml(e.target.value)} placeholder="<p>Isi artikel…</p>" className={inputCls} />
                    </div>
                  </>
                )}
              </div>

              {/* Right: Backlink Control */}
              <div className="flex flex-col justify-between gap-4 rounded-xl border border-white/[0.08] bg-white/[0.02] p-4 lg:col-span-5">
                <div className="flex flex-col gap-3">
                  <h2 className="text-sm font-black text-white">2. Backlink Control</h2>

                  <label className="flex cursor-pointer items-center gap-2 text-xs font-semibold text-slate-200">
                    <input
                      type="checkbox"
                      checked={includeBacklink}
                      onChange={(e) => setIncludeBacklink(e.target.checked)}
                      className="h-4 w-4 rounded accent-cyan-400"
                    />
                    Include link to <span className="text-cyan-300">{ws.workspace?.name ?? "Client"}</span>
                  </label>

                  {inWarmup && includeBacklink && (
                    <div className="rounded-lg bg-amber-500/10 px-3 py-2 text-[11px] text-amber-200">
                      This site is in its 14-day warmup. Uncheck the backlink box for pure warmup articles.
                    </div>
                  )}

                  {includeBacklink && (
                    <>
                      <div>
                        <span className={labelCls}>Target URL</span>
                        <input
                          value={targetUrl}
                          onChange={(e) => setTargetUrl(e.target.value)}
                          placeholder="https://profesoronline.id/..."
                          className={inputCls}
                        />
                      </div>
                      <div>
                        <span className={labelCls}>Natural Anchor Text</span>
                        <input
                          value={anchorText}
                          onChange={(e) => setAnchorText(e.target.value)}
                          placeholder="strategi iklan marketplace"
                          className={inputCls}
                        />
                      </div>
                      <div>
                        <span className={labelCls}>Link Type</span>
                        <CustomSelect
                          size="sm"
                          value={relAttr}
                          onChange={(v) => setRelAttr(v as "dofollow" | "nofollow" | "sponsored")}
                          options={[
                            { value: "dofollow", label: "dofollow (default)" },
                            { value: "nofollow", label: "nofollow" },
                            { value: "sponsored", label: "sponsored" },
                          ]}
                        />
                      </div>
                    </>
                  )}
                </div>

                <button
                  onClick={handlePublish}
                  disabled={publishing || (pubMode === "ai" ? !pubTopic.trim() : !pubTitle.trim() || !pubHtml.trim())}
                  className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-cyan-500/20 px-5 py-2.5 text-xs font-bold text-cyan-200 hover:bg-cyan-500/30 disabled:opacity-40"
                  style={{ boxShadow: "inset 0 0 0 1px rgba(34,211,238,0.4)" }}
                >
                  {publishing ? <Loader2 size={14} className="animate-spin" /> : <Send size={14} />}
                  {publishing ? "Writing & Publishing…" : pubMode === "ai" ? "AI Write & Publish Now" : "Publish Article"}
                </button>
              </div>
            </div>
          )}
        </section>
      )}

      {/* ==================================================================== */}
      {/* TAB 3: BACKLINK LEDGER                                               */}
      {/* ==================================================================== */}
      {subTab === "ledger" && (
        <section className="glass-panel p-5">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-sm font-black text-white">Placed Backlinks</h2>
            <div className="flex rounded-lg border border-white/[0.08] bg-[#0b0e14] p-0.5 text-xs">
              <button
                type="button"
                onClick={() => setLedgerScope("all")}
                className={`rounded-md px-3 py-1 font-semibold ${
                  ledgerScope === "all" ? "bg-cyan-500/20 text-cyan-200" : "text-slate-400 hover:text-white"
                }`}
              >
                All ({backlinks.length})
              </button>
              <button
                type="button"
                onClick={() => setLedgerScope("workspace")}
                className={`rounded-md px-3 py-1 font-semibold ${
                  ledgerScope === "workspace" ? "bg-cyan-500/20 text-cyan-200" : "text-slate-400 hover:text-white"
                }`}
              >
                {ws.workspace?.name ?? "Workspace"}
              </button>
            </div>
          </div>

          {visibleBacklinks.length === 0 ? (
            <div className="rounded-xl border border-dashed border-white/[0.08] p-8 text-center text-xs text-slate-500">
              No backlinks placed yet. Use <strong className="text-cyan-300">Write &amp; Publish</strong> to create your first one.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-white/[0.08] text-[10px] uppercase tracking-wider text-slate-500">
                  <tr>
                    <th className="py-2 pr-3">Source Article</th>
                    <th className="py-2 pr-3">Client</th>
                    <th className="py-2 pr-3">Anchor</th>
                    <th className="py-2 pr-3">Target URL</th>
                    <th className="py-2 pr-3">Type</th>
                    <th className="py-2">Date</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/[0.05] text-slate-300">
                  {visibleBacklinks.map((b) => (
                    <tr key={b.id}>
                      <td className="py-2.5 pr-3">
                        <a
                          href={`https://${b.domain}/artikel/${b.article_slug}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="font-semibold text-cyan-300 hover:underline"
                        >
                          {b.article_title || b.article_slug}
                        </a>
                        <div className="text-[10px] text-slate-500">{b.domain}</div>
                      </td>
                      <td className="py-2.5 pr-3">{b.client_name ?? "—"}</td>
                      <td className="py-2.5 pr-3 font-medium text-white">{b.anchor_text}</td>
                      <td className="max-w-[220px] truncate py-2.5 pr-3">
                        <a href={b.target_url} target="_blank" rel="noopener noreferrer" className="text-slate-400 hover:text-cyan-300 hover:underline">
                          {b.target_url}
                        </a>
                      </td>
                      <td className="py-2.5 pr-3">
                        <span className="rounded bg-white/[0.06] px-1.5 py-0.5 text-[10px] font-semibold uppercase text-slate-300">
                          {b.rel_attr}
                        </span>
                      </td>
                      <td className="py-2.5 text-slate-500">{new Date(b.created_at).toLocaleDateString("en-GB")}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}
    </div>
  );
}
