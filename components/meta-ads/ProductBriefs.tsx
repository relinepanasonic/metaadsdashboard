"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { AlertTriangle, Check, CheckCircle2, Copy, Loader2, Plus, Save, Sparkles, Trash2 } from "lucide-react";
import CustomSelect from "@/components/CustomSelect";
import MoneyInput from "@/components/MoneyInput";
import { useWorkspace } from "@/components/WorkspaceProvider";
import { formatIDR, formatNumber } from "@/lib/format";
import { adCopy, briefTargets, campaignName, unknownNumbers, type AdPlan, type PlanAd, type ProductBrief } from "@/lib/meta/productBrief";

interface Product { name: string; price_idr: number; margin_pct: number }
interface Campaign { id: string; name: string; status: string; briefId: string | null }

const TEXT = ["name", "audience", "problem", "offer", "proof", "avoid", "link"] as const;
const NUM = ["price_idr", "margin_pct", "closing_rate_pct", "custom_target_idr", "daily_budget_idr"] as const;
type Form = Record<(typeof TEXT)[number] | (typeof NUM)[number], string> & { id: string; sell_by: "whatsapp" | "website" };

const EMPTY: Form = {
  id: "", sell_by: "whatsapp", name: "", audience: "", problem: "", offer: "", proof: "", avoid: "", link: "",
  price_idr: "", margin_pct: "35", closing_rate_pct: "10", custom_target_idr: "", daily_budget_idr: "",
};
const toForm = (b: ProductBrief): Form => ({
  ...EMPTY, id: b.id, sell_by: b.sell_by,
  ...Object.fromEntries(TEXT.map((k) => [k, b[k]])),
  ...Object.fromEntries(NUM.map((k) => [k, Number(b[k]) ? String(Number(b[k])) : ""])),
});
const toNumbers = (f: Form) => ({
  sell_by: f.sell_by, price_idr: Number(f.price_idr), margin_pct: Number(f.margin_pct) || 35, closing_rate_pct: Number(f.closing_rate_pct) || 10,
  custom_target_idr: Number(f.custom_target_idr), daily_budget_idr: Number(f.daily_budget_idr),
});

const inputCls = "w-full rounded-lg border border-white/[0.12] bg-[#0b0e14] px-3 py-2 text-xs text-slate-100 placeholder:text-slate-600 focus:border-cyan-500/50 focus:outline-none";
const ghost = "inline-flex items-center gap-1.5 rounded-lg border border-white/[0.1] bg-white/[0.04] px-3 py-2 text-xs font-semibold text-slate-200 hover:bg-white/[0.08] disabled:opacity-40";
const primary = "inline-flex items-center gap-1.5 rounded-lg bg-cyan-500/20 px-3.5 py-2 text-xs font-bold text-cyan-200 ring-1 ring-cyan-400/40 hover:bg-cyan-500/30 disabled:opacity-40";

async function api(url: string, method = "GET", body?: unknown) {
  const r = await fetch(url, { method, cache: "no-store", ...(body ? { headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) } : {}) });
  const json = await r.json().catch(() => ({ ok: false, error: r.status === 504 ? "This took too long. Please try again." : `Something went wrong (${r.status}).` }));
  if (!json.ok) throw new Error(json.error || "Something went wrong.");
  return json;
}

function Field({ label, hint, wide, children }: { label: string; hint?: string; wide?: boolean; children: ReactNode }) {
  return (
    <label className={`block ${wide ? "sm:col-span-2" : ""}`}>
      <span className="mb-1 block text-xs font-semibold text-slate-300">{label}</span>
      {children}
      {hint && <span className="mt-1 block text-[11px] text-slate-500">{hint}</span>}
    </label>
  );
}

function CopyButton({ text, label = "Copy" }: { text: string; label?: string }) {
  const [done, setDone] = useState(false);
  return (
    <button
      type="button"
      className="inline-flex items-center gap-1 text-[11px] font-semibold text-cyan-300 hover:text-cyan-200"
      onClick={async () => {
        try { await navigator.clipboard.writeText(text); setDone(true); setTimeout(() => setDone(false), 1500); } catch { /* the text stays selectable */ }
      }}
    >
      {done ? <Check size={12} /> : <Copy size={12} />} {done ? "Copied" : label}
    </button>
  );
}

function Editable({ label, value, onChange, rows = 1 }: { label: string; value: string; onChange: (v: string) => void; rows?: number }) {
  return (
    <div>
      <div className="mb-1 flex items-center justify-between gap-2">
        <span className="text-[11px] font-semibold text-slate-400">{label}</span>
        <CopyButton text={value} />
      </div>
      <textarea aria-label={label} value={value} rows={rows} onChange={(e) => onChange(e.target.value)} className={`${inputCls} resize-y leading-relaxed`} />
    </div>
  );
}

export default function ProductBriefs() {
  const ws = useWorkspace();
  const clientId = ws.workspaceId;
  const clientName = ws.workspace?.name ?? "";

  const [briefs, setBriefs] = useState<ProductBrief[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [defaults, setDefaults] = useState({ closing: 10, margin: 35 });
  const [needsMigration, setNeedsMigration] = useState(false);
  const [loading, setLoading] = useState(true);
  const [form, setForm] = useState<Form>(EMPTY);
  const [plan, setPlan] = useState<AdPlan | null>(null);
  const [formDirty, setFormDirty] = useState(false);
  const [planDirty, setPlanDirty] = useState(false);
  const [source, setSource] = useState("");
  const [busy, setBusy] = useState<"" | "fill" | "save" | "plan" | "save-plan" | "delete" | "campaign">("");
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null);
  const [campaigns, setCampaigns] = useState<Campaign[] | null>(null);
  const [campaignError, setCampaignError] = useState("");
  const current = useRef(clientId); // an answer for a workspace the user has left is dropped
  current.current = clientId;

  const brief = briefs.find((b) => b.id === form.id) ?? null;
  const t = useMemo(() => briefTargets(toNumbers(form)), [form]);
  const unit = form.sell_by === "whatsapp" ? "chat" : "sale";
  const dirty = formDirty || planDirty;

  const open = useCallback((b: ProductBrief | null, d: { closing: number; margin: number }) => {
    setForm(b ? toForm(b) : { ...EMPTY, closing_rate_pct: String(d.closing), margin_pct: String(d.margin) });
    setPlan(b?.plan ?? null);
    setFormDirty(false);
    setPlanDirty(false);
    setSource("");
  }, []);

  const loadCampaigns = useCallback(async () => {
    setCampaignError("");
    try {
      const r = await api(`/api/meta/briefs?${new URLSearchParams({ clientId, clientName, campaigns: "1" })}`);
      if (current.current === clientId) setCampaigns(r.campaigns);
    } catch (e) {
      if (current.current === clientId) setCampaignError((e as Error).message);
    }
  }, [clientId, clientName]);

  useEffect(() => {
    if (ws.loading) return;
    setBriefs([]); setCampaigns(null); setNote(null);
    open(null, { closing: 10, margin: 35 });
    if (!clientId) { setLoading(false); return; }
    setLoading(true);
    api(`/api/meta/briefs?${new URLSearchParams({ clientId })}`)
      .then((r) => {
        if (current.current !== clientId) return;
        setBriefs(r.briefs); setProducts(r.products); setDefaults(r.defaults); setNeedsMigration(r.needsMigration);
        open(r.briefs[0] ?? null, r.defaults);
        if (r.briefs.length > 0) loadCampaigns();
      })
      .catch((e) => current.current === clientId && setNote({ ok: false, text: (e as Error).message }))
      .finally(() => current.current === clientId && setLoading(false));
  }, [ws.loading, clientId, open, loadCampaigns]);

  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  const set = (change: Partial<Form>) => { setForm((f) => ({ ...f, ...change })); setFormDirty(true); };
  const keep = (b: ProductBrief) => setBriefs((list) => (list.some((x) => x.id === b.id) ? list.map((x) => (x.id === b.id ? b : x)) : [...list, b]));
  const leave = () => !dirty || window.confirm("You have changes that are not saved. Leave them?");

  async function run(kind: typeof busy, work: () => Promise<string>) {
    setBusy(kind); setNote(null);
    try {
      const text = await work();
      if (current.current === clientId) setNote({ ok: true, text });
    } catch (e) {
      if (current.current === clientId) setNote({ ok: false, text: (e as Error).message });
    } finally {
      setBusy("");
    }
  }

  async function saveBrief(): Promise<ProductBrief> {
    const { brief: b } = await api("/api/meta/briefs", "PUT", { ...form, ...toNumbers(form), id: form.id || undefined, client_id: clientId, client_name: clientName });
    if (current.current === clientId) {
      keep(b); setForm(toForm(b)); setFormDirty(false);
      if (!campaigns) loadCampaigns();
    }
    return b;
  }

  const fill = () => run("fill", async () => {
    const { fields } = await api("/api/meta/briefs", "POST", { kind: "fill", source });
    if (current.current !== clientId) return "";
    const change: Partial<Form> = {};
    for (const k of TEXT) if (typeof fields[k] === "string" && fields[k].trim()) change[k] = fields[k].trim();
    if (Number(fields.price_idr) > 0) change.price_idr = String(Math.round(Number(fields.price_idr)));
    if (fields.sell_by === "website" || fields.sell_by === "whatsapp") change.sell_by = fields.sell_by;
    set(change);
    return "The AI filled in what it found. Check every field, above all the price, then save.";
  });

  const writeAds = () => {
    if (plan && !window.confirm("Write new ads? They replace the ones below, with your edits.")) return;
    run("plan", async () => {
      const saved = formDirty || !form.id ? await saveBrief() : brief!;
      const { brief: b } = await api("/api/meta/briefs", "POST", { kind: "plan", id: saved.id, clientId });
      if (current.current === clientId) { keep(b); setPlan(b.plan); setPlanDirty(false); }
      return "Your ads are ready. Read them before you use them.";
    });
  };

  const savePlan = (approve: boolean) => run("save-plan", async () => {
    const { brief: b } = await api("/api/meta/briefs", "POST", { kind: "save-plan", id: form.id, clientId, plan, approve });
    if (current.current === clientId) { keep(b); setPlan(b.plan); setPlanDirty(false); }
    return approve ? "Approved. Nothing was created in Meta." : "Ads saved.";
  });

  const remove = () => {
    if (!window.confirm(`Delete the brief "${form.name}" and its ads? This cannot be undone. Your Meta campaigns stay as they are.`)) return;
    run("delete", async () => {
      await api(`/api/meta/briefs?${new URLSearchParams({ id: form.id, clientId })}`, "DELETE");
      const rest = briefs.filter((b) => b.id !== form.id);
      if (current.current === clientId) { setBriefs(rest); open(rest[0] ?? null, defaults); loadCampaigns(); }
      return "Brief deleted.";
    });
  };

  const assign = (campaignId: string, id: string) => run("campaign", async () => {
    await api("/api/meta/briefs", "POST", { kind: "campaign", campaignId, id, clientId });
    await loadCampaigns();
    return "Saved. Ad Doctor now uses this product's target for that campaign.";
  });

  const editAd = (i: number, change: Partial<PlanAd>) => {
    setPlan((p) => p && { ...p, ads: p.ads.map((a, n) => (n === i ? { ...a, ...change } : a)) });
    setPlanDirty(true);
  };

  if (ws.loading || loading) return <div className="flex items-center gap-2 p-6 text-xs text-slate-400"><Loader2 size={14} className="animate-spin" /> Loading briefs…</div>;
  if (!clientId) return <div className="glass-panel p-6 text-sm text-slate-400">Choose a workspace in the sidebar first.</div>;

  const stale = !!brief?.plan_at && Date.parse(brief.updated_at) > Date.parse(brief.plan_at);
  const settings: [string, string][] = t
    ? [
        ["Campaign name", campaignName({ client_name: clientName, name: form.name || "Product", sell_by: form.sell_by })],
        ["Goal", form.sell_by === "whatsapp" ? "Engagement → WhatsApp → maximise conversations" : "Sales → website → maximise purchases"],
        ["Daily budget", Number(form.daily_budget_idr) > 0 ? `${formatIDR(Number(form.daily_budget_idr))}, in one ad set` : "Not filled in yet"],
        ["Audience", plan ? `${plan.audience.locations}, age ${plan.audience.age_min} to ${plan.audience.age_max}. ${plan.audience.summary}` : ""],
        ["Button", form.sell_by === "whatsapp" ? "Send WhatsApp message" : "Shop now"],
        ["Stop an ad", `After ${formatIDR(t.target * 3)} with no ${unit}`],
      ]
    : [];

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center gap-2">
        {briefs.map((b) => (
          <button
            key={b.id}
            type="button"
            disabled={!!busy}
            onClick={() => b.id !== form.id && leave() && (setNote(null), open(b, defaults))}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-xs font-semibold ${b.id === form.id ? "bg-cyan-500/15 text-cyan-300 ring-1 ring-cyan-400/35" : "bg-white/[0.04] text-slate-300 hover:bg-white/[0.08]"}`}
          >
            {b.approved_at && <CheckCircle2 size={13} className="text-emerald-400" />} {b.name}
          </button>
        ))}
        <button type="button" disabled={!!busy} onClick={() => leave() && (setNote(null), open(null, defaults))} className={ghost}><Plus size={13} /> New brief</button>
      </div>

      {needsMigration && (
        <div className="glass-panel flex items-start gap-3 p-4 text-xs text-amber-200">
          <AlertTriangle size={16} className="mt-0.5 shrink-0 text-amber-400" />
          <span>Run <strong>supabase/migrations/0053_product_briefs.sql</strong> in the Supabase SQL Editor to save briefs.</span>
        </div>
      )}
      {note?.text && <div role="status" className={`rounded-xl px-4 py-3 text-xs ${note.ok ? "bg-emerald-500/10 text-emerald-200" : "bg-rose-500/10 text-rose-200"}`}>{note.text}</div>}

      <section className="glass-panel p-5">
        <h2 className="text-sm font-black text-white">{form.id ? form.name : "New product or service"}</h2>
        <p className="mt-1 text-xs text-slate-500">The AI uses only what you write here, so add real facts.</p>

        {!form.id && (
          <div className="mt-4 rounded-xl border border-white/[0.08] bg-white/[0.02] p-4">
            <Field label="Start quickly: paste a web page link or your notes">
              <textarea value={source} rows={2} onChange={(e) => setSource(e.target.value)} placeholder="https://… or anything you know about the product" className={`${inputCls} resize-y`} />
            </Field>
            <div className="mt-2 flex flex-wrap items-center gap-2">
              <button type="button" onClick={fill} disabled={!!busy || source.trim().length < 10} className={ghost}>
                {busy === "fill" ? <Loader2 size={13} className="animate-spin" /> : <Sparkles size={13} />} {busy === "fill" ? "Reading…" : "Fill in with AI"}
              </button>
              {products.length > 0 && (
                <div className="w-56">
                  <CustomSelect
                    size="sm" value="" placeholder="Or pick from your catalog"
                    options={products.map((p) => ({ value: p.name, label: `${p.name} (${formatIDR(Number(p.price_idr))})` }))}
                    onChange={(v) => { const p = products.find((x) => x.name === v); if (p) set({ name: p.name, price_idr: String(Number(p.price_idr)), margin_pct: String(Number(p.margin_pct)) }); }}
                  />
                </div>
              )}
            </div>
          </div>
        )}

        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          <Field label="Product or service"><input value={form.name} maxLength={120} onChange={(e) => set({ name: e.target.value })} className={inputCls} /></Field>
          <Field label="Customers buy through">
            <CustomSelect value={form.sell_by} onChange={(v) => set({ sell_by: v as Form["sell_by"], custom_target_idr: "" })} options={[{ value: "whatsapp", label: "WhatsApp chat" }, { value: "website", label: "Website or shop" }]} />
          </Field>
          <Field label="Price"><MoneyInput value={form.price_idr} onChange={(v) => set({ price_idr: v })} className={inputCls} /></Field>
          <Field label="Daily ad budget"><MoneyInput value={form.daily_budget_idr} onChange={(v) => set({ daily_budget_idr: v })} className={inputCls} /></Field>
          <Field label="Profit margin (%)" hint="What you keep of the price before ads."><input type="number" min={1} max={100} value={form.margin_pct} onChange={(e) => set({ margin_pct: e.target.value })} className={inputCls} /></Field>
          {form.sell_by === "whatsapp" && (
            <Field label="Closing rate (%)" hint="How many of 100 chats buy."><input type="number" min={0.5} max={100} step={0.5} value={form.closing_rate_pct} onChange={(e) => set({ closing_rate_pct: e.target.value })} className={inputCls} /></Field>
          )}
          <Field wide label="Who is it for?"><textarea rows={2} value={form.audience} onChange={(e) => set({ audience: e.target.value })} className={`${inputCls} resize-y`} /></Field>
          <Field label="What problem does it solve?"><textarea rows={3} value={form.problem} onChange={(e) => set({ problem: e.target.value })} className={`${inputCls} resize-y`} /></Field>
          <Field label="What does the customer get?"><textarea rows={3} value={form.offer} onChange={(e) => set({ offer: e.target.value })} className={`${inputCls} resize-y`} /></Field>
          <Field label="Real proof" hint="Results, reviews, number of clients. Leave empty if you have none."><textarea rows={3} value={form.proof} onChange={(e) => set({ proof: e.target.value })} className={`${inputCls} resize-y`} /></Field>
          <Field label="Never claim" hint="For example: guaranteed profit."><textarea rows={3} value={form.avoid} onChange={(e) => set({ avoid: e.target.value })} className={`${inputCls} resize-y`} /></Field>
          <Field label={form.sell_by === "website" ? "Website link" : "Web page (optional)"}><input value={form.link} onChange={(e) => set({ link: e.target.value })} className={inputCls} /></Field>
          <Field label={`Your own target cost per ${unit} (optional)`} hint="Leave empty to use the calculated target."><MoneyInput value={form.custom_target_idr} onChange={(v) => set({ custom_target_idr: v })} className={inputCls} /></Field>
        </div>

        {t && (
          <div className="mt-5 rounded-xl bg-white/[0.03] p-4">
            <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
              {([
                [`Target cost per ${unit}`, formatIDR(t.target)],
                [`Break-even per ${unit}`, formatIDR(t.breakEven)],
                ["Target ROAS", `${t.roas.toLocaleString("id-ID")}×`],
                ["Best budget for learning", `${formatIDR(t.learningBudget)} a day`],
              ] as const).map(([k, v]) => (
                <div key={k}><div className="text-[11px] text-slate-500">{k}</div><div className="mt-0.5 text-sm font-bold text-white">{v}</div></div>
              ))}
            </div>
            {t.losesMoney && <p className="mt-3 text-xs text-rose-300">Your own target is above break-even, so these ads would lose money.</p>}
            {t.budget === "low" && <p className="mt-3 text-xs text-amber-300">This budget is too small: it buys fewer than 3 {unit}s a day, so Meta can hardly learn. Raise it, or wait with this product.</p>}
            {t.budget === "slow" && <p className="mt-3 text-xs text-slate-400">This budget works, but Meta learns slowly with it. Use one ad set only.</p>}
            {t.budget !== "none" && (
              <p className="mt-3 text-xs text-slate-400">
                At the target, 30 days cost {formatIDR(t.month.adSpend)} and bring about {form.sell_by === "whatsapp" ? `${formatNumber(t.month.results)} chats and ` : ""}{formatNumber(t.month.sales)} sales: {formatIDR(t.month.revenue)} revenue and {formatIDR(t.month.profit)} profit after ads. This is an estimate.
              </p>
            )}
          </div>
        )}

        <div className="mt-5 flex flex-wrap items-center gap-2">
          <button type="button" onClick={writeAds} disabled={!!busy || needsMigration || !t || !form.name.trim()} className={primary}>
            {busy === "plan" ? <Loader2 size={13} className="animate-spin" /> : <Sparkles size={13} />}
            {busy === "plan" ? "Writing your ads, up to 2 minutes…" : plan ? "Write new ads" : "Save and write the ads"}
          </button>
          <button type="button" onClick={() => run("save", async () => { await saveBrief(); return "Brief saved."; })} disabled={!!busy || needsMigration || !formDirty} className={ghost}>
            {busy === "save" ? <Loader2 size={13} className="animate-spin" /> : <Save size={13} />} Save brief
          </button>
          {form.id && <button type="button" onClick={remove} disabled={!!busy} className={`${ghost} ml-auto text-rose-300`}><Trash2 size={13} /> Delete</button>}
        </div>
      </section>

      {plan && (
        <section className="glass-panel p-5">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-sm font-black text-white">Campaign plan</h2>
            {brief?.approved_at && !planDirty && <span className="text-xs font-semibold text-emerald-300">Approved by {brief.approved_by}</span>}
            <div className="ml-auto flex gap-2">
              <button type="button" onClick={() => savePlan(false)} disabled={!!busy || !planDirty} className={ghost}><Save size={13} /> Save ads</button>
              <button type="button" onClick={() => savePlan(true)} disabled={!!busy || formDirty || (!!brief?.approved_at && !planDirty)} className={primary}>
                {busy === "save-plan" ? <Loader2 size={13} className="animate-spin" /> : <CheckCircle2 size={13} />} Approve
              </button>
            </div>
          </div>
          <p className="mt-1 text-xs text-slate-500">Copy these into Ads Manager. Nothing here changes your Meta account.</p>
          {(stale || formDirty) && <p className="mt-3 text-xs text-amber-300">The brief changed after these ads were written. Check them, or write new ones.</p>}

          {plan.questions.length > 0 && (
            <div className="mt-4 rounded-xl bg-amber-500/10 p-4 text-xs text-amber-100">
              <strong>The AI needs these facts to make the ads better</strong>
              <ul className="mt-2 list-disc space-y-1 pl-4">{plan.questions.map((q) => <li key={q}>{q}</li>)}</ul>
            </div>
          )}

          <dl className="mt-4 grid gap-x-6 gap-y-2 text-xs sm:grid-cols-[140px_1fr]">
            {settings.map(([k, v]) => (
              <div key={k} className="contents">
                <dt className="text-slate-500">{k}</dt>
                <dd className="mb-1 flex flex-wrap items-center gap-2 text-slate-200">{v}{k === "Campaign name" && <CopyButton text={v} />}</dd>
              </div>
            ))}
          </dl>
          <p className="mt-2 text-[11px] text-slate-500">Use exactly this campaign name, and Ad Doctor will know which product it sells.</p>

          <div className="mt-5 space-y-4">
            {plan.ads.map((a, i) => {
              const unknown = unknownNumbers(adCopy(a), { ...form, price_idr: Number(form.price_idr) });
              return (
                <div key={i} className="rounded-xl border border-white/[0.08] bg-white/[0.02] p-4">
                  <h3 className="text-sm font-bold text-white">Ad {i + 1}: {a.angle}</h3>
                  {a.why && <p className="mt-1 text-xs text-slate-400">{a.why}</p>}
                  {unknown.length > 0 && <p className="mt-2 text-xs text-amber-300">Check before you use it: {unknown.join(", ")} {unknown.length > 1 ? "are" : "is"} not in your brief.</p>}
                  <div className="mt-3 grid gap-4 lg:grid-cols-2">
                    <div className="space-y-3">
                      <Editable label="Say in the first 3 seconds" value={a.hook_say} rows={2} onChange={(v) => editAd(i, { hook_say: v })} />
                      <Editable label="Text on screen" value={a.hook_screen} onChange={(v) => editAd(i, { hook_screen: v })} />
                      <Editable label="Rest of the video" value={a.script} rows={6} onChange={(v) => editAd(i, { script: v })} />
                      {a.filming && <p className="text-xs text-slate-400"><strong className="text-slate-300">What to film:</strong> {a.filming}</p>}
                    </div>
                    <div className="space-y-3">
                      <Editable label="Headline" value={a.headline} onChange={(v) => editAd(i, { headline: v })} />
                      <Editable label="Primary text" value={a.primary_text} rows={12} onChange={(v) => editAd(i, { primary_text: v })} />
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          {plan.whatsapp && (
            <div className="mt-4 rounded-xl border border-white/[0.08] bg-white/[0.02] p-4">
              <h3 className="mb-3 text-sm font-bold text-white">WhatsApp messages</h3>
              <div className="space-y-3">
                {([["ready_message", "Customer's ready-made message", 2], ["first_reply", "Your first reply", 5], ["follow_up", "If they go quiet, the next day", 3]] as const).map(([k, label, rows]) => (
                  <Editable key={k} label={label} rows={rows} value={plan.whatsapp![k]} onChange={(v) => { setPlan((p) => p && p.whatsapp && { ...p, whatsapp: { ...p.whatsapp, [k]: v } }); setPlanDirty(true); }} />
                ))}
              </div>
            </div>
          )}
        </section>
      )}

      {briefs.length > 0 && (
        <section className="glass-panel p-5">
          <h2 className="text-sm font-black text-white">Which product does each campaign sell?</h2>
          <p className="mt-1 text-xs text-slate-500">Ad Doctor judges a campaign on its product&apos;s target. Without a product, it uses the workspace target.</p>
          {campaignError ? <p className="mt-3 text-xs text-rose-300">{campaignError}</p>
            : !campaigns ? <p className="mt-3 flex items-center gap-2 text-xs text-slate-400"><Loader2 size={13} className="animate-spin" /> Loading campaigns…</p>
            : campaigns.length === 0 ? <p className="mt-3 text-xs text-slate-400">This workspace has no campaigns in Meta yet.</p>
            : (
              <ul className="mt-3 divide-y divide-white/[0.06]">
                {campaigns.map((c) => (
                  <li key={c.id} className="flex flex-wrap items-center gap-3 py-2.5 text-xs">
                    <span className="min-w-0 flex-1 truncate text-slate-200" title={c.name}>{c.name}</span>
                    <span className={c.status === "ACTIVE" ? "text-emerald-300" : "text-slate-500"}>{c.status === "ACTIVE" ? "On" : "Off"}</span>
                    <div className="w-52"><CustomSelect size="sm" value={c.briefId ?? ""} onChange={(v) => assign(c.id, v)} options={[{ value: "", label: "No product" }, ...briefs.map((b) => ({ value: b.id, label: b.name }))]} /></div>
                  </li>
                ))}
              </ul>
            )}
        </section>
      )}
    </div>
  );
}
