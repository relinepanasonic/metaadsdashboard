"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  ArrowLeftRight,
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
  { value: "guide", label: "Guide Hub (GEO / Reviews)" },
];

const ACCENT_PRESETS = ["#b91c1c", "#0f766e", "#2563eb", "#d97706", "#7c3aed", "#059669"];

const inputCls =
  "w-full rounded-lg border border-white/[0.12] bg-[#0b0e14] px-3 py-2 text-xs text-slate-100 placeholder:text-slate-600 focus:border-cyan-500/50 focus:outline-none";
const labelCls = "mb-1 block text-[10px] font-semibold uppercase tracking-wider text-slate-500";

export default function MediaNetwork() {
  const ws = useWorkspace();
  const [sites, setSites] = useState<NetworkSiteRow[]>([]);
  const [backlinks, setBacklinks] = useState<BacklinkRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [toast, setToast] = useState<{ ok: boolean; text: string } | null>(null);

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

  const visibleBacklinks = useMemo(() => {
    if (ledgerScope === "all" || !ws.workspace?.name) return backlinks;
    const want = ws.workspace.name.toLowerCase();
    return backlinks.filter((b) => (b.client_name ?? "").toLowerCase() === want);
  }, [backlinks, ledgerScope, ws.workspace?.name]);

  const totals = useMemo(() => {
    return {
      sites: sites.length,
      active: sites.filter((s) => s.is_active).length,
      articles: sites.reduce((a, s) => a + s.article_count, 0),
      backlinks: backlinks.length,
    };
  }, [sites, backlinks]);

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
      setToast({ ok: true, text: `Added ${res.site.domain}. Point DNS to Vercel/Cloudflare to go live.` });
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
      setToast({ ok: true, text: `Published "${res.article.title}" (${res.url})` });
      await load();
    } catch (e) {
      setToast({ ok: false, text: (e as Error).message });
    } finally {
      setPublishing(false);
    }
  }

  return (
    <div className="flex flex-col gap-5">
      {/* KPI Summary Strip */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {[
          { label: "Network Websites", value: totals.sites, sub: `${totals.active} active` },
          { label: "Published Articles", value: totals.articles, sub: "across all domains" },
          { label: "Backlinks Placed", value: totals.backlinks, sub: "tracked in ledger" },
          { label: "Active Workspace", value: ws.workspace?.name ?? "—", sub: "default backlink target" },
        ].map((k) => (
          <div key={k.label} className="glass-panel p-4">
            <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">{k.label}</div>
            <div className="mt-1 truncate text-xl font-black text-white">{k.value}</div>
            <div className="text-[11px] text-slate-500">{k.sub}</div>
          </div>
        ))}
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

      {/* 1. Publisher Websites Registry */}
      <section className="glass-panel p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="flex items-center gap-2 text-sm font-black text-white">
              <Globe2 size={16} className="text-cyan-400" /> Publisher Websites
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">
              All news &amp; blog domains powered by your multi-tenant storefront. Swap a domain anytime without losing articles.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <a
              href={PREVIEW_HOST}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 rounded-lg border border-white/[0.1] px-3 py-2 text-xs font-semibold text-slate-300 hover:bg-white/[0.05]"
            >
              Template Preview <ExternalLink size={12} />
            </a>
            <button
              onClick={() => setShowAdd((v) => !v)}
              className="inline-flex items-center gap-1.5 rounded-lg bg-cyan-500/20 px-3.5 py-2 text-xs font-bold text-cyan-200 hover:bg-cyan-500/30"
              style={{ boxShadow: "inset 0 0 0 1px rgba(34,211,238,0.35)" }}
            >
              <Plus size={14} /> Add Website
            </button>
          </div>
        </div>

        {/* Add Website Form */}
        {showAdd && (
          <div className="mt-4 grid gap-3 rounded-xl border border-cyan-500/20 bg-white/[0.02] p-4 sm:grid-cols-3">
            <div>
              <span className={labelCls}>Domain</span>
              <input value={newDomain} onChange={(e) => setNewDomain(e.target.value)} placeholder="wawasanbisnis.my.id" className={inputCls} />
            </div>
            <div>
              <span className={labelCls}>Brand Name</span>
              <input value={newBrand} onChange={(e) => setNewBrand(e.target.value)} placeholder="Wawasan Bisnis" className={inputCls} />
            </div>
            <div>
              <span className={labelCls}>Niche</span>
              <input value={newNiche} onChange={(e) => setNewNiche(e.target.value)} placeholder="bisnis-umkm / home-care" className={inputCls} />
            </div>
            <div className="sm:col-span-2">
              <span className={labelCls}>Tagline</span>
              <input value={newTagline} onChange={(e) => setNewTagline(e.target.value)} placeholder="Berita Ekonomi Digital & Strategi UMKM" className={inputCls} />
            </div>
            <div>
              <span className={labelCls}>Template</span>
              <CustomSelect size="sm" value={newTemplate} onChange={setNewTemplate} options={TEMPLATES} />
            </div>
            <div>
              <span className={labelCls}>Accent Color</span>
              <div className="flex items-center gap-2 pt-1">
                {ACCENT_PRESETS.map((c) => (
                  <button
                    key={c}
                    type="button"
                    onClick={() => setNewAccent(c)}
                    className={`h-6 w-6 rounded-full border-2 ${newAccent === c ? "border-white scale-110" : "border-transparent"}`}
                    style={{ backgroundColor: c }}
                  />
                ))}
              </div>
            </div>
            <div>
              <span className={labelCls}>Warmup Period (days)</span>
              <input type="number" min={0} max={90} value={newWarmupDays} onChange={(e) => setNewWarmupDays(e.target.value)} className={inputCls} />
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

        {/* Swap / Edit Domain Inline Box */}
        {editing && (
          <div className="mt-4 rounded-xl border border-amber-500/30 bg-amber-500/[0.06] p-4">
            <div className="mb-3 flex items-center justify-between">
              <span className="text-xs font-bold text-amber-200">
                Swap Domain / Edit — {editing.brand_name} (all {editing.article_count} articles stay intact)
              </span>
              <button onClick={() => setEditing(null)} className="text-xs text-slate-400 hover:text-white">
                Close
              </button>
            </div>
            <div className="grid gap-3 sm:grid-cols-4">
              <div>
                <span className={labelCls}>New Domain</span>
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
              <div className="flex items-end gap-2">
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

        {/* Sites List */}
        {loading ? (
          <div className="py-8 text-center text-xs text-slate-500">Loading websites…</div>
        ) : sites.length === 0 ? (
          <div className="mt-4 rounded-xl border border-dashed border-white/[0.1] p-8 text-center text-xs text-slate-400">
            No websites added yet. Click <strong className="text-cyan-300">+ Add Website</strong> above to register your first domain (e.g.{" "}
            <code className="text-slate-200">wawasanbisnis.my.id</code>).
          </div>
        ) : (
          <div className="mt-4 grid gap-3 md:grid-cols-2 lg:grid-cols-3">
            {sites.map((s) => {
              const warming = Boolean(s.warmup_until && new Date(s.warmup_until).getTime() > Date.now());
              return (
                <div key={s.id} className="flex flex-col justify-between rounded-xl border border-white/[0.08] bg-[#0e1420]/70 p-4">
                  <div>
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="h-3 w-3 shrink-0 rounded-full" style={{ backgroundColor: s.accent_color }} />
                        <div className="truncate text-sm font-bold text-white">{s.brand_name}</div>
                      </div>
                      <span className="shrink-0 rounded-full bg-white/[0.06] px-2 py-0.5 text-[10px] font-semibold uppercase text-slate-300">
                        {s.template}
                      </span>
                    </div>
                    <div className="mt-1 flex items-center gap-2 text-xs text-cyan-300">
                      <a href={`https://${s.domain}`} target="_blank" rel="noopener noreferrer" className="truncate hover:underline">
                        {s.domain}
                      </a>
                      <ExternalLink size={11} className="shrink-0 opacity-70" />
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
                  <div className="mt-4 flex items-center gap-1.5 border-t border-white/[0.06] pt-3">
                    <a
                      href={`${PREVIEW_HOST}/?site=${encodeURIComponent(s.domain)}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="rounded-lg bg-white/[0.05] px-2.5 py-1.5 text-[11px] font-semibold text-slate-300 hover:bg-white/[0.1]"
                    >
                      Preview
                    </a>
                    <button
                      onClick={() => startEdit(s)}
                      className="inline-flex items-center gap-1 rounded-lg bg-white/[0.05] px-2.5 py-1.5 text-[11px] font-semibold text-slate-300 hover:bg-white/[0.1]"
                    >
                      <ArrowLeftRight size={11} /> Swap / Edit
                    </button>
                    <button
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
      </section>

      {/* 2. AI Article & Backlink Publisher */}
      {sites.length > 0 && (
        <section className="glass-panel p-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="flex items-center gap-2 text-sm font-black text-white">
                <Sparkles size={16} className="text-cyan-400" /> Publish Article &amp; Backlink
              </h2>
              <p className="mt-0.5 text-xs text-slate-500">
                Publish a GEO-ready article to any network site and optionally weave in a tracked backlink to{" "}
                <strong className="text-slate-300">{ws.workspace?.name ?? "your client"}</strong>.
              </p>
            </div>
            <div className="flex rounded-lg border border-white/[0.08] bg-[#0b0e14] p-0.5 text-xs">
              {(["ai", "manual"] as const).map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setPubMode(m)}
                  className={`rounded-md px-3 py-1 font-semibold ${
                    pubMode === m ? "bg-cyan-500/20 text-cyan-200" : "text-slate-400 hover:text-white"
                  }`}
                >
                  {m === "ai" ? "AI Writer" : "Manual HTML"}
                </button>
              ))}
            </div>
          </div>

          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            <div>
              <span className={labelCls}>Target Publisher Website</span>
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

            {pubMode === "ai" ? (
              <div className="sm:col-span-2">
                <span className={labelCls}>Topic / Target Keyword</span>
                <input
                  value={pubTopic}
                  onChange={(e) => setPubTopic(e.target.value)}
                  placeholder="e.g. Cara meningkatkan penjualan toko online di Shopee tahun 2026"
                  className={inputCls}
                />
              </div>
            ) : (
              <>
                <div className="sm:col-span-2">
                  <span className={labelCls}>Article Title</span>
                  <input value={pubTitle} onChange={(e) => setPubTitle(e.target.value)} placeholder="Judul artikel..." className={inputCls} />
                </div>
                <div className="sm:col-span-2">
                  <span className={labelCls}>Content HTML</span>
                  <textarea
                    rows={5}
                    value={pubHtml}
                    onChange={(e) => setPubHtml(e.target.value)}
                    placeholder="<p>Isi artikel...</p>"
                    className={inputCls}
                  />
                </div>
              </>
            )}

            {/* Backlink Control Box */}
            <div className="sm:col-span-2 rounded-xl border border-white/[0.08] bg-white/[0.02] p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label className="flex cursor-pointer items-center gap-2 text-xs font-bold text-slate-200">
                  <input
                    type="checkbox"
                    checked={includeBacklink}
                    onChange={(e) => setIncludeBacklink(e.target.checked)}
                    className="h-4 w-4 rounded accent-cyan-400"
                  />
                  <Link2 size={14} className="text-cyan-400" />
                  Include Backlink to {ws.workspace?.name ?? "Client Website"}
                </label>
                {inWarmup && includeBacklink && (
                  <span className="rounded bg-amber-500/15 px-2 py-0.5 text-[10px] font-semibold text-amber-300">
                    Site is in warmup — consider publishing without a backlink first
                  </span>
                )}
              </div>

              {includeBacklink && (
                <div className="mt-3 grid gap-3 sm:grid-cols-3">
                  <div>
                    <span className={labelCls}>Target Client URL</span>
                    <input
                      value={targetUrl}
                      onChange={(e) => setTargetUrl(e.target.value)}
                      placeholder="https://profesoronline.com/..."
                      className={inputCls}
                    />
                  </div>
                  <div>
                    <span className={labelCls}>Anchor Text (Natural)</span>
                    <input
                      value={anchorText}
                      onChange={(e) => setAnchorText(e.target.value)}
                      placeholder="panduan iklan toko online"
                      className={inputCls}
                    />
                  </div>
                  <div>
                    <span className={labelCls}>Rel Attribute</span>
                    <CustomSelect
                      size="sm"
                      value={relAttr}
                      onChange={(v) => setRelAttr(v as "dofollow" | "nofollow" | "sponsored")}
                      options={[
                        { value: "dofollow", label: "dofollow (standard)" },
                        { value: "nofollow", label: "nofollow" },
                        { value: "sponsored", label: "sponsored" },
                      ]}
                    />
                  </div>
                </div>
              )}
            </div>

            <div className="sm:col-span-2 flex items-center gap-3">
              <button
                onClick={handlePublish}
                disabled={publishing || (pubMode === "ai" ? !pubTopic.trim() : !pubTitle.trim() || !pubHtml.trim())}
                className="inline-flex items-center gap-2 rounded-lg bg-cyan-500/20 px-5 py-2.5 text-xs font-bold text-cyan-200 hover:bg-cyan-500/30 disabled:opacity-40"
                style={{ boxShadow: "inset 0 0 0 1px rgba(34,211,238,0.4)" }}
              >
                {publishing ? <Loader2 size={14} className="animate-spin" /> : <Send size={14} />}
                {publishing ? "Writing & Publishing…" : pubMode === "ai" ? "AI Write & Publish Now" : "Publish Article"}
              </button>
            </div>
          </div>
        </section>
      )}

      {/* 3. Backlink Ledger */}
      <section className="glass-panel p-5">
        <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
          <div>
            <h2 className="flex items-center gap-2 text-sm font-black text-white">
              <Link2 size={16} className="text-cyan-400" /> Backlink Ledger
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">
              Every contextual link placed across your media network.
            </p>
          </div>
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
          <div className="rounded-xl border border-dashed border-white/[0.08] p-6 text-center text-xs text-slate-500">
            No backlinks logged yet.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-white/[0.08] text-[10px] uppercase tracking-wider text-slate-500">
                <tr>
                  <th className="py-2 pr-3">Source Article</th>
                  <th className="py-2 pr-3">Client</th>
                  <th className="py-2 pr-3">Anchor Text</th>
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
                    <td className="py-2.5 pr-3 text-slate-300">{b.client_name ?? "—"}</td>
                    <td className="py-2.5 pr-3 font-medium text-white">{b.anchor_text}</td>
                    <td className="py-2.5 pr-3 max-w-[220px] truncate">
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
    </div>
  );
}
