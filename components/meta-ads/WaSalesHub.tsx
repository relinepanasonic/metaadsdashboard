"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  Bot,
  Calculator,
  Check,
  CheckCircle2,
  Copy,
  Loader2,
  Package,
  Plus,
  Receipt,
  Save,
  Sparkles,
  Trash2,
} from "lucide-react";
import { useWorkspace } from "@/components/WorkspaceProvider";
import CustomSelect from "@/components/CustomSelect";
import MoneyInput from "@/components/MoneyInput";
import { formatIDR, formatNumber } from "@/lib/format";
import { roasPlan } from "@/lib/waSales/roasTarget";
import { DEFAULT_SUCCESS_STAGE, isFromAd, isSuccessStage, pipelineNumbers, stageLabel, SUCCESS_STAGES } from "@/lib/waSales/pipeline";

interface ProductRow {
  id: string;
  name: string;
  sku: string | null;
  price_idr: number;
  margin_pct: number;
}

interface GoalRow {
  client_id: string;
  client_name: string;
  monthly_revenue_idr: number;
  est_closing_rate_pct: number;
  est_aov_idr: number;
  est_margin_pct: number;
  webhook_secret: string;
  success_stage?: string; // missing until migration 0050 is run
}

interface DealRow {
  id: string;
  source: "manual" | "chatbot";
  customer_name: string | null;
  customer_phone: string | null;
  product_name: string;
  quantity: number;
  amount_idr: number;
  status: "lead" | "quoted" | "closed" | "lost";
  ad_ref: string | null;
  notes: string | null;
  closed_at: string;
  stage?: string | null;
  reached?: Record<string, string> | null;
  lead_channel?: string | null;
}

type SalesPath = "chat" | "direct"; // bought through WhatsApp, or straight on a website / marketplace

const LIST_MAX = 100; // rows drawn in the deals list; the numbers use every deal

const STATUS_BADGE: Record<DealRow["status"], string> = {
  closed: "bg-emerald-500/15 text-emerald-300",
  quoted: "bg-cyan-500/15 text-cyan-300",
  lead: "bg-amber-500/15 text-amber-300",
  lost: "bg-white/[0.06] text-slate-500",
};

const inputCls =
  "w-full rounded-xl border border-white/[0.12] bg-[#0b0e14] px-3.5 py-2.5 text-sm sm:text-xs text-slate-100 placeholder:text-slate-600 focus:border-cyan-500/50 focus:outline-none";
const labelCls = "mb-1.5 block text-[11px] font-semibold uppercase tracking-wider text-slate-500";

function CopyBtn({ text, label }: { text: string; label?: string }) {
  const [done, setDone] = useState(false);
  return (
    <button
      type="button"
      onClick={() => {
        navigator.clipboard?.writeText(text);
        setDone(true);
        setTimeout(() => setDone(false), 1600);
      }}
      className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-white/[0.1] bg-white/[0.05] px-3 py-1.5 text-xs font-semibold text-slate-200 hover:bg-white/[0.1]"
    >
      {done ? <Check size={12} className="text-emerald-400" /> : <Copy size={12} />}
      {done ? "Copied" : label ?? "Copy"}
    </button>
  );
}

export default function WaSalesHub() {
  const ws = useWorkspace();
  const [tab, setTab] = useState<"goal" | "catalog" | "sales">("goal");
  const [days, setDays] = useState("30");
  const [loading, setLoading] = useState(true);
  const [needsMigration, setNeedsMigration] = useState(false);
  const [toast, setToast] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState("");

  const [products, setProducts] = useState<ProductRow[]>([]);
  const [goal, setGoal] = useState<GoalRow | null>(null);
  const [deals, setDeals] = useState<DealRow[]>([]);
  const [adSpend, setAdSpend] = useState(0);
  const [metaRevenue, setMetaRevenue] = useState(0);
  const [waChats, setWaChats] = useState(0);
  const [successStage, setSuccessStage] = useState(DEFAULT_SUCCESS_STAGE);
  const [adsOnly, setAdsOnly] = useState(false);

  // Goal inputs
  const [monthlyRev, setMonthlyRev] = useState("50000000");
  const [closingRate, setClosingRate] = useState("12");
  const [customAov, setCustomAov] = useState("0");
  const [estMargin, setEstMargin] = useState("35");
  const [salesPath, setSalesPath] = useState<SalesPath>("chat");
  const [customRoas, setCustomRoas] = useState("");

  // New product inputs
  const [pName, setPName] = useState("");
  const [pSku, setPSku] = useState("");
  const [pPrice, setPPrice] = useState("");
  const [pMargin, setPMargin] = useState("35");

  // Quick WA Sale inputs
  const [dProductId, setDProductId] = useState("");
  const [dProductName, setDProductName] = useState("");
  const [dQty, setDQty] = useState("1");
  const [dAmount, setDAmount] = useState("");
  const [dCustomer, setDCustomer] = useState("");
  const [dPhone, setDPhone] = useState("");
  const [dStatus, setDStatus] = useState<DealRow["status"]>("closed");
  const [dAdRef, setDAdRef] = useState("");
  const [showChatbot, setShowChatbot] = useState(false);

  const clientId = ws.workspaceId;
  const clientName = ws.workspace?.name ?? "";

  const load = useCallback(async () => {
    if (ws.loading) return;
    if (!clientId) {
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const p = new URLSearchParams({ clientId, clientName, days });
      const res = await fetch(`/api/meta/wa-sales?${p}`, { cache: "no-store" }).then((r) => r.json());
      if (!res.ok) throw new Error(res.error || "Failed to load");
      setNeedsMigration(Boolean(res.needsMigration));
      setProducts((res.products ?? []) as ProductRow[]);
      setDeals((res.deals ?? []) as DealRow[]);
      setAdSpend(Number(res.adSpend ?? 0));
      setMetaRevenue(Number(res.metaRevenue ?? 0));
      setWaChats(Number(res.waChats ?? 0));
      const g = res.goal as GoalRow | null;
      setGoal(g);
      if (g) {
        setMonthlyRev(String(g.monthly_revenue_idr));
        setClosingRate(String(g.est_closing_rate_pct));
        setCustomAov(String(g.est_aov_idr));
        setEstMargin(String(g.est_margin_pct));
      }
      setSuccessStage(isSuccessStage(g?.success_stage) ? g.success_stage : DEFAULT_SUCCESS_STAGE);
    } catch (e) {
      setToast({ ok: false, text: (e as Error).message });
    } finally {
      setLoading(false);
    }
  }, [ws.loading, clientId, clientName, days]);

  useEffect(() => {
    load();
  }, [load]);

  // How this client sells, and its own target ROAS, are remembered in this browser.
  useEffect(() => {
    let saved: { path?: string; roas?: string } = {};
    try { saved = JSON.parse(localStorage.getItem(`sales-path:${clientId}`) || "{}"); } catch { /* private window */ }
    setSalesPath(saved.path === "direct" ? "direct" : "chat");
    setCustomRoas(typeof saved.roas === "string" ? saved.roas : "");
  }, [clientId]);

  function rememberPath(path: SalesPath, roas: string) {
    setSalesPath(path);
    setCustomRoas(roas);
    try { localStorage.setItem(`sales-path:${clientId}`, JSON.stringify({ path, roas })); } catch { /* private window */ }
  }

  // Auto-calculated catalog averages + Estimate Goal math
  const metrics = useMemo(() => {
    const catalogAvgPrice =
      products.length > 0 ? Math.round(products.reduce((s, p) => s + Number(p.price_idr), 0) / products.length) : 0;
    const catalogAvgMargin =
      products.length > 0 ? Math.round(products.reduce((s, p) => s + Number(p.margin_pct), 0) / products.length) : 35;

    const aov = Number(customAov) > 0 ? Number(customAov) : catalogAvgPrice || 500000;
    const marginPct = Number(estMargin) > 0 ? Number(estMargin) : catalogAvgMargin;
    const revGoal = Math.max(0, Number(monthlyRev) || 0);
    const closePct = Math.min(100, Math.max(0.5, Number(closingRate) || 10));

    const dealsNeeded = aov > 0 ? Math.ceil(revGoal / aov) : 0;
    const chatsNeeded = closePct > 0 ? Math.ceil(dealsNeeded / (closePct / 100)) : 0;
    const grossProfitPerDeal = aov * (marginPct / 100);
    const breakEvenCostPerChat = Math.round(grossProfitPerDeal * (closePct / 100));
    const safeTargetCpa = Math.max(5000, Math.round(breakEvenCostPerChat * 0.6)); // keep 40% profit buffer

    const direct = roasPlan({
      revenueGoal: revGoal,
      orderValue: Number(customAov) > 0 ? Number(customAov) : catalogAvgPrice, // never the made-up default
      marginPct,
      customRoas: Number(customRoas) || 0,
    });

    const pipeline = pipelineNumbers(adsOnly ? deals.filter(isFromAd) : deals, {
      successStage,
      since: new Date(Date.now() - Number(days) * 86_400_000),
      adSpend,
      waChats,
    });
    const goalPct = revGoal > 0 ? Math.min(100, Math.round((pipeline.revenue / revGoal) * 100)) : 0;

    return {
      catalogAvgPrice,
      aov,
      marginPct,
      revGoal,
      dealsNeeded,
      chatsNeeded,
      breakEvenCostPerChat,
      safeTargetCpa,
      direct,
      ...pipeline,
      goalPct,
    };
  }, [products, customAov, estMargin, monthlyRev, closingRate, customRoas, deals, adSpend, waChats, successStage, adsOnly, days]);

  async function changeSuccessStage(next: string) {
    const before = successStage;
    setSuccessStage(next);
    setBusy("success");
    setToast(null);
    try {
      const res = await fetch("/api/meta/wa-sales", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ kind: "success_stage", clientId, clientName, successStage: next }),
      }).then((r) => r.json());
      if (!res.ok) throw new Error(res.error);
    } catch (e) {
      setSuccessStage(before);
      setToast({ ok: false, text: (e as Error).message });
    } finally {
      setBusy("");
    }
  }

  async function saveGoal() {
    setBusy("goal");
    setToast(null);
    try {
      const res = await fetch("/api/meta/wa-sales", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          kind: "goal",
          clientId,
          clientName,
          monthlyRevenueIdr: Number(monthlyRev) || 0,
          estClosingRatePct: Number(closingRate) || 12,
          estAovIdr: Number(customAov) || 0,
          estMarginPct: Number(estMargin) || 35,
        }),
      }).then((r) => r.json());
      if (!res.ok) throw new Error(res.error);
      setToast({ ok: true, text: `Saved estimate goal for ${clientName}.` });
      await load();
    } catch (e) {
      setToast({ ok: false, text: (e as Error).message });
    } finally {
      setBusy("");
    }
  }

  async function applyTargetToAdDoctor() {
    const direct = salesPath === "direct";
    const targetCpaIdr = direct ? metrics.direct.maxCostPerOrder : metrics.safeTargetCpa;
    setBusy("apply");
    setToast(null);
    try {
      const res = await fetch("/api/meta/wa-sales", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          kind: "apply_to_ad_doctor",
          clientId,
          clientName,
          targetCpaIdr,
          ...(direct ? { minRoas: metrics.direct.targetRoas } : {}),
        }),
      }).then((r) => r.json());
      if (!res.ok) throw new Error(res.error);
      setToast({
        ok: true,
        text: direct
          ? `Applied target ROAS ${metrics.direct.targetRoas}× and max ${formatIDR(targetCpaIdr)} per order to Ad Doctor for ${clientName}!`
          : `Applied Target CPA ${formatIDR(targetCpaIdr)} to Ad Doctor for ${clientName}!`,
      });
    } catch (e) {
      setToast({ ok: false, text: (e as Error).message });
    } finally {
      setBusy("");
    }
  }

  async function addProduct() {
    if (!pName.trim() || !Number(pPrice)) return;
    setBusy("product");
    setToast(null);
    try {
      const res = await fetch("/api/meta/wa-sales", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          kind: "product",
          clientId,
          clientName,
          name: pName,
          sku: pSku,
          priceIdr: Number(pPrice),
          marginPct: Number(pMargin) || 35,
        }),
      }).then((r) => r.json());
      if (!res.ok) throw new Error(res.error);
      setPName("");
      setPSku("");
      setPPrice("");
      setToast({ ok: true, text: `Added "${res.product.name}" to catalog.` });
      await load();
    } catch (e) {
      setToast({ ok: false, text: (e as Error).message });
    } finally {
      setBusy("");
    }
  }

  async function deleteProduct(id: string) {
    await fetch(`/api/meta/wa-sales?kind=product&id=${id}`, { method: "DELETE" });
    setProducts((prev) => prev.filter((p) => p.id !== id));
  }

  function pickCatalogProduct(prodId: string) {
    setDProductId(prodId);
    const prod = products.find((p) => p.id === prodId);
    if (prod) {
      setDProductName(prod.name);
      const q = Math.max(1, Number(dQty) || 1);
      setDAmount(String(Number(prod.price_idr) * q));
    }
  }

  async function addDeal() {
    if (!dProductName.trim() && !dAmount) return;
    setBusy("deal");
    setToast(null);
    try {
      const res = await fetch("/api/meta/wa-sales", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          kind: "deal",
          clientId,
          clientName,
          productId: dProductId || null,
          productName: dProductName || "WhatsApp Sale",
          quantity: Number(dQty) || 1,
          amountIdr: Number(dAmount) || 0,
          customerName: dCustomer,
          customerPhone: dPhone,
          status: dStatus,
          adRef: dAdRef,
        }),
      }).then((r) => r.json());
      if (!res.ok) throw new Error(res.error);
      setDCustomer("");
      setDPhone("");
      setDAdRef("");
      setDQty("1");
      setToast({ ok: true, text: "Saved WhatsApp deal." });
      await load();
    } catch (e) {
      setToast({ ok: false, text: (e as Error).message });
    } finally {
      setBusy("");
    }
  }

  async function deleteDeal(id: string) {
    await fetch(`/api/meta/wa-sales?kind=deal&id=${id}`, { method: "DELETE" });
    setDeals((prev) => prev.filter((d) => d.id !== id));
  }

  const webhookUrl =
    typeof window !== "undefined"
      ? `${window.location.origin}/api/meta/wa-sales/webhook`
      : "https://digitalads.profesoronline.id/api/meta/wa-sales/webhook";

  return (
    <div className="flex flex-col gap-6">
      {needsMigration && (
        <div
          className="glass-panel flex items-start gap-3 p-4 text-xs text-amber-200"
          style={{ boxShadow: "inset 0 0 0 1px rgba(251,191,36,0.35)" }}
        >
          <AlertTriangle size={16} className="mt-0.5 shrink-0 text-amber-400" />
          <span>
            Run <strong>supabase/migrations/0042_wa_sales_catalog.sql</strong> in Supabase SQL Editor first to enable the Product Catalog, Goal Estimator, and Oli Fefe Chatbot webhook.
          </span>
        </div>
      )}

      {!needsMigration && goal && goal.success_stage === undefined && (
        <div
          className="glass-panel flex items-start gap-3 p-4 text-xs text-amber-200"
          style={{ boxShadow: "inset 0 0 0 1px rgba(251,191,36,0.35)" }}
        >
          <AlertTriangle size={16} className="mt-0.5 shrink-0 text-amber-400" />
          <span>
            Run <strong>supabase/migrations/0050_wa_sales_pipeline.sql</strong> in Supabase SQL Editor to receive chatbot deals and save what counts as a success.
          </span>
        </div>
      )}

      {toast && (
        <div
          className={`flex items-center gap-2 rounded-xl px-4 py-3 text-xs ${
            toast.ok ? "bg-emerald-500/10 text-emerald-300" : "bg-rose-500/10 text-rose-300"
          }`}
        >
          {toast.ok ? <CheckCircle2 size={14} /> : <AlertTriangle size={14} />}
          <span>{toast.text}</span>
        </div>
      )}

      {/* 1. Clean 4-Card KPI Strip (2x2 on Phone, 4x1 on PC) */}
      <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
        <div className="glass-panel p-4 sm:p-5">
          <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">True WA ROAS</div>
          <div className="mt-1.5 text-2xl font-black text-emerald-300 sm:text-3xl">
            {metrics.roas > 0 ? `${metrics.roas.toFixed(2)}×` : "—"}
          </div>
          <div className="mt-1 text-[11px] text-slate-500">Paid deals ÷ Meta spend</div>
        </div>

        <div className="glass-panel p-4 sm:p-5">
          <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">WA Sales ({days}d)</div>
          <div className="mt-1.5 break-words text-base font-black tabular-nums text-white sm:text-xl xl:text-2xl">{formatIDR(metrics.revenue)}</div>
          <div className="mt-1 text-[11px] text-slate-500">{metrics.goalPct}% of monthly goal</div>
        </div>

        <div className="glass-panel p-4 sm:p-5">
          <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">Closed Deals</div>
          <div className="mt-1.5 text-2xl font-black text-cyan-300 sm:text-3xl">{formatNumber(metrics.closedCount)}</div>
          <div className="mt-1 text-[11px] text-slate-500">
            {metrics.closingRate > 0 ? `${metrics.closingRate.toFixed(1)}% close rate` : `${formatNumber(waChats)} WA chats`}
          </div>
        </div>

        <div className="glass-panel p-4 sm:p-5">
          <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">Meta Spend ({days}d)</div>
          <div className="mt-1.5 break-words text-base font-black tabular-nums text-white sm:text-xl xl:text-2xl">{formatIDR(adSpend)}</div>
          <div className="mt-1 text-[11px] text-slate-500">{clientName || "Workspace"}</div>
        </div>
      </div>

      {/* What counts as a success: a pipeline stage of Oli Fefe Chatbot */}
      <section className="glass-panel flex flex-col gap-5 p-4 sm:p-5">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div className="w-full sm:w-[260px]">
            <span className={labelCls}>Count as success from</span>
            <CustomSelect
              size="sm"
              value={successStage}
              onChange={changeSuccessStage}
              options={SUCCESS_STAGES.map((s) => ({ value: s, label: stageLabel(s) }))}
            />
          </div>
          <div role="group" aria-label="Which leads to count" className="inline-flex rounded-xl border border-white/[0.1] p-1">
            {[
              { ads: false, label: "All leads" },
              { ads: true, label: "Ads only" },
            ].map((o) => (
              <button
                key={o.label}
                type="button"
                aria-pressed={adsOnly === o.ads}
                onClick={() => setAdsOnly(o.ads)}
                className={`rounded-lg px-3.5 py-1.5 text-xs font-semibold ${
                  adsOnly === o.ads ? "bg-cyan-500/15 text-cyan-200" : "text-slate-400 hover:text-slate-200"
                }`}
              >
                {o.label}
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
          <div>
            <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">Successes ({days}d)</div>
            <div className="mt-1 text-xl font-black text-cyan-300 sm:text-2xl">{formatNumber(metrics.successCount)}</div>
            <div className="mt-1 text-[11px] text-slate-500">{stageLabel(successStage)} or further</div>
          </div>
          <div>
            <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">Cost per Success</div>
            <div className="mt-1 break-words text-base font-black tabular-nums text-white sm:text-xl xl:text-2xl">
              {metrics.costPerSuccess > 0 ? formatIDR(Math.round(metrics.costPerSuccess)) : "—"}
            </div>
            <div className="mt-1 text-[11px] text-slate-500">Meta spend ÷ successes</div>
          </div>
          <div>
            <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">Success Rate</div>
            <div className="mt-1 text-xl font-black text-white sm:text-2xl">
              {metrics.successRate > 0 ? `${metrics.successRate.toFixed(1)}%` : "—"}
            </div>
            <div className="mt-1 text-[11px] text-slate-500">of {formatNumber(waChats)} WA chats</div>
          </div>
          <div>
            <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">Invoiced ROAS</div>
            <div className="mt-1 text-xl font-black text-white sm:text-2xl">
              {metrics.invoicedRoas > 0 ? `${metrics.invoicedRoas.toFixed(2)}×` : "—"}
            </div>
            <div className="mt-1 truncate text-[11px] text-slate-500">{formatIDR(metrics.invoicedValue)} invoiced, paid or not</div>
          </div>
        </div>
        {adsOnly && (
          <p className="text-[11px] text-slate-500">
            Ads only: leads whose first message matched a Meta ad in the chat dashboard&apos;s sources, or carried a [REF-...] tag. It also applies to the cards above.
          </p>
        )}
      </section>

      {/* 2. Clean Sub-Tab Navigation + Period Picker */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.07] pb-3.5">
        <div className="flex flex-wrap items-center gap-2">
          {[
            { id: "goal" as const, label: "1. Estimate Goal", icon: Calculator },
            { id: "catalog" as const, label: `2. Price Catalog (${products.length})`, icon: Package },
            { id: "sales" as const, label: `3. WA Sales & Bot (${deals.length})`, icon: Receipt },
          ].map((t) => {
            const Icon = t.icon;
            const active = tab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setTab(t.id)}
                className={`inline-flex items-center gap-2 rounded-xl px-3.5 py-2 text-xs font-semibold transition-all ${
                  active ? "bg-cyan-500/15 text-cyan-200" : "text-slate-400 hover:bg-white/[0.04] hover:text-slate-200"
                }`}
                style={active ? { boxShadow: "inset 0 0 0 1px rgba(34,211,238,0.35)" } : undefined}
              >
                <Icon size={14} />
                {t.label}
              </button>
            );
          })}
        </div>

        <CustomSelect
          size="sm"
          className="w-[130px]"
          value={days}
          onChange={setDays}
          options={[
            { value: "7", label: "Last 7 days" },
            { value: "14", label: "Last 14 days" },
            { value: "30", label: "Last 30 days" },
          ]}
        />
      </div>

      {/* ================================================================== */}
      {/* TAB 1: ESTIMATE GOAL & BREAK-EVEN CALCULATOR                       */}
      {/* ================================================================== */}
      {tab === "goal" && (
        <div className="grid gap-6 lg:grid-cols-12">
          {/* Left: Simple Goal Inputs */}
          <section className="glass-panel flex flex-col gap-5 p-5 sm:p-6 lg:col-span-7">
            <div>
              <h2 className="text-base font-black text-white">Estimate Monthly Sales Goal</h2>
              <p className="mt-1 text-xs text-slate-400">
                {salesPath === "direct"
                  ? "For clients who sell without the chatbot. Your margin decides the ROAS your ads must reach."
                  : <>Set your revenue goal &amp; WA closing rate. We use your Product Catalog average price to calculate exact targets.</>}
              </p>
            </div>

            <div>
              <span className={labelCls}>How do customers buy?</span>
              <div role="group" aria-label="How do customers buy?" className="inline-flex flex-wrap rounded-xl border border-white/[0.1] p-1">
                {[
                  { id: "chat" as const, label: "WhatsApp chat" },
                  { id: "direct" as const, label: "Website / marketplace" },
                ].map((o) => (
                  <button
                    key={o.id}
                    type="button"
                    aria-pressed={salesPath === o.id}
                    onClick={() => rememberPath(o.id, customRoas)}
                    className={`rounded-lg px-3.5 py-1.5 text-xs font-semibold ${
                      salesPath === o.id ? "bg-cyan-500/15 text-cyan-200" : "text-slate-400 hover:text-slate-200"
                    }`}
                  >
                    {o.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label className={labelCls}>Monthly Revenue Goal (Rp)</label>
                <MoneyInput value={monthlyRev} onChange={setMonthlyRev} className={inputCls} />
              </div>
              {salesPath === "direct" ? (
                <div>
                  <label className={labelCls}>Target ROAS (empty = auto)</label>
                  <input
                    type="number"
                    step="0.1"
                    min={0}
                    value={customRoas}
                    onChange={(e) => rememberPath("direct", e.target.value)}
                    placeholder={metrics.direct.isAuto ? String(metrics.direct.targetRoas) : ""}
                    className={inputCls}
                  />
                  <p className="mt-1 text-[11px] text-slate-500">Auto keeps 40% of your gross profit after ads</p>
                </div>
              ) : (
                <div>
                  <label className={labelCls}>Estimated WA Closing Rate (%)</label>
                  <input type="number" step="0.5" value={closingRate} onChange={(e) => setClosingRate(e.target.value)} className={inputCls} />
                </div>
              )}
              <div>
                <label className={labelCls}>Avg. Order Value (0 = Auto Catalog)</label>
                <MoneyInput value={customAov} onChange={setCustomAov} className={inputCls} />
                <p className="mt-1 text-[11px] text-slate-500">
                  {metrics.catalogAvgPrice > 0
                    ? `Catalog avg: ${formatIDR(metrics.catalogAvgPrice)}`
                    : "Add products in Tab 2 for auto pricing"}
                </p>
              </div>
              <div>
                <label className={labelCls}>Gross Margin (%)</label>
                <input type="number" value={estMargin} onChange={(e) => setEstMargin(e.target.value)} className={inputCls} />
                {salesPath === "direct" && <p className="mt-1 text-[11px] text-slate-500">After marketplace fees and shipping you pay</p>}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-3 pt-1">
              <button
                type="button"
                onClick={saveGoal}
                disabled={busy !== "" || needsMigration}
                className="inline-flex items-center gap-2 rounded-xl bg-cyan-500/20 px-5 py-2.5 text-xs font-bold text-cyan-200 hover:bg-cyan-500/30 disabled:opacity-40"
                style={{ boxShadow: "inset 0 0 0 1px rgba(34,211,238,0.4)" }}
              >
                {busy === "goal" ? <Loader2 size={14} className="animate-spin" /> : <Save size={14} />}
                Save Estimate Goal
              </button>
            </div>
          </section>

          {/* Right: Live Calculated Breakdown */}
          <section
            className="glass-panel flex flex-col justify-between gap-5 p-5 sm:p-6 lg:col-span-5"
            style={{ boxShadow: "inset 0 0 0 1px rgba(34,211,238,0.25)" }}
          >
            <div>
              <div className="text-[11px] font-bold uppercase tracking-wider text-cyan-300">Goal Math · {clientName}</div>
              {salesPath === "direct" ? (
                <div className="mt-4 space-y-3.5 text-sm">
                  <div className="flex items-center justify-between gap-3 border-b border-white/[0.06] pb-3">
                    <span className="text-slate-400">Est. Orders Needed / Month</span>
                    <span className="text-right font-black text-white">{metrics.direct.ordersNeeded > 0 ? `${formatNumber(metrics.direct.ordersNeeded)} orders` : "—"}</span>
                  </div>
                  <div className="flex items-center justify-between gap-3 border-b border-white/[0.06] pb-3">
                    <span className="text-slate-400">Most Ad Spend / Month</span>
                    <span className="text-right font-black text-white">{formatIDR(metrics.direct.maxAdSpend)}</span>
                  </div>
                  <div className="flex items-center justify-between gap-3 border-b border-white/[0.06] pb-3">
                    <span className="text-slate-400">Most Cost / Order</span>
                    <span className="text-right font-black text-white">{metrics.direct.maxCostPerOrder > 0 ? formatIDR(metrics.direct.maxCostPerOrder) : "—"}</span>
                  </div>
                  <div className="flex items-center justify-between gap-3 border-b border-white/[0.06] pb-3">
                    <span className="text-slate-400">Break-Even ROAS</span>
                    <span className="text-right font-bold text-amber-300">{metrics.direct.breakEvenRoas.toFixed(2)}×</span>
                  </div>
                  <div className="flex items-center justify-between gap-3 border-b border-white/[0.06] pb-3">
                    <span className="text-slate-400">Real ROAS in Meta ({days}d)</span>
                    <span className="text-right font-black text-white">{metaRevenue > 0 && adSpend > 0 ? `${(metaRevenue / adSpend).toFixed(2)}×` : "No sales recorded"}</span>
                  </div>
                  <div className="flex items-center justify-between gap-3">
                    <span className="font-semibold text-slate-300">Target ROAS (Ad Doctor)</span>
                    <span className="text-right text-lg font-black text-emerald-300">{metrics.direct.targetRoas.toFixed(2)}×</span>
                  </div>
                  {metrics.direct.losesMoney && (
                    <p className="text-[11px] text-rose-300">This target is below break-even, so ads would lose money.</p>
                  )}
                  {metrics.direct.maxCostPerOrder === 0 && (
                    <p className="text-[11px] text-amber-300">Fill in the average order value, or add products in Tab 2, to apply this.</p>
                  )}
                </div>
              ) : (
                <div className="mt-4 space-y-3.5 text-sm">
                  <div className="flex items-center justify-between border-b border-white/[0.06] pb-3">
                    <span className="text-slate-400">Est. Deals Needed / Month</span>
                    <span className="font-black text-white">{formatNumber(metrics.dealsNeeded)} deals</span>
                  </div>
                  <div className="flex items-center justify-between border-b border-white/[0.06] pb-3">
                    <span className="text-slate-400">Est. WA Chats Needed</span>
                    <span className="font-black text-white">{formatNumber(metrics.chatsNeeded)} chats</span>
                  </div>
                  <div className="flex items-center justify-between border-b border-white/[0.06] pb-3">
                    <span className="text-slate-400">Break-Even Cost / Chat</span>
                    <span className="font-bold text-amber-300">{formatIDR(metrics.breakEvenCostPerChat)}</span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-slate-300 font-semibold">Safe Target CPA (Ad Doctor)</span>
                    <span className="text-lg font-black text-emerald-300">{formatIDR(metrics.safeTargetCpa)}</span>
                  </div>
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={applyTargetToAdDoctor}
              disabled={busy !== "" || needsMigration || (salesPath === "direct" && metrics.direct.maxCostPerOrder === 0)}
              className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-500/20 px-4 py-3 text-xs font-bold text-emerald-200 hover:bg-emerald-500/30 disabled:opacity-40"
              style={{ boxShadow: "inset 0 0 0 1px rgba(52,211,153,0.4)" }}
            >
              {busy === "apply" ? <Loader2 size={14} className="animate-spin" /> : <Sparkles size={14} />}
              Apply {salesPath === "direct" ? `${metrics.direct.targetRoas}× ROAS` : formatIDR(metrics.safeTargetCpa)} to Ad Doctor
            </button>
          </section>
        </div>
      )}

      {/* ================================================================== */}
      {/* TAB 2: PRODUCT PRICE CATALOG                                       */}
      {/* ================================================================== */}
      {tab === "catalog" && (
        <div className="flex flex-col gap-5">
          <section className="glass-panel p-5 sm:p-6">
            <h2 className="text-base font-black text-white">Add Product to Catalog · {clientName}</h2>
            <p className="mt-1 text-xs text-slate-400">
              Used to auto-price WhatsApp deals and sync live prices to Oli Fefe Chatbot.
            </p>

            <div className="mt-4 grid gap-3 sm:grid-cols-12">
              <div className="sm:col-span-4">
                <label className={labelCls}>Product / Service Name</label>
                <input value={pName} onChange={(e) => setPName(e.target.value)} placeholder="e.g. Paket Optimasi Shopee Pro" className={inputCls} />
              </div>
              <div className="sm:col-span-2">
                <label className={labelCls}>SKU / Code</label>
                <input value={pSku} onChange={(e) => setPSku(e.target.value)} placeholder="OPT-PRO" className={inputCls} />
              </div>
              <div className="sm:col-span-3">
                <label className={labelCls}>Price (Rp)</label>
                <MoneyInput value={pPrice} onChange={setPPrice} placeholder="2.500.000" className={inputCls} />
              </div>
              <div className="sm:col-span-1">
                <label className={labelCls}>Margin %</label>
                <input type="number" value={pMargin} onChange={(e) => setPMargin(e.target.value)} className={inputCls} />
              </div>
              <div className="flex items-end sm:col-span-2">
                <button
                  type="button"
                  onClick={addProduct}
                  disabled={busy !== "" || !pName.trim() || !Number(pPrice)}
                  className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-cyan-500/20 px-4 py-2.5 text-xs font-bold text-cyan-200 hover:bg-cyan-500/30 disabled:opacity-40"
                >
                  {busy === "product" ? <Loader2 size={13} className="animate-spin" /> : <Plus size={14} />} Add
                </button>
              </div>
            </div>
          </section>

          <section className="glass-panel p-5 sm:p-6">
            <h3 className="mb-4 text-sm font-black text-white">Active Catalog ({products.length})</h3>
            {loading ? (
              <div className="py-8 text-center text-xs text-slate-500">Loading catalog…</div>
            ) : products.length === 0 ? (
              <div className="rounded-xl border border-dashed border-white/[0.08] p-8 text-center text-xs text-slate-500">
                No products yet. Add your top products or service packages above.
              </div>
            ) : (
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {products.map((p) => {
                  const profit = Math.round(Number(p.price_idr) * (Number(p.margin_pct) / 100));
                  return (
                    <div key={p.id} className="flex items-start justify-between gap-3 rounded-xl border border-white/[0.08] bg-white/[0.02] p-4">
                      <div className="min-w-0">
                        <div className="truncate text-sm font-bold text-white">{p.name}</div>
                        {p.sku && <div className="mt-0.5 font-mono text-[10px] text-slate-500">{p.sku}</div>}
                        <div className="mt-2 text-base font-black text-cyan-300">{formatIDR(Number(p.price_idr))}</div>
                        <div className="mt-0.5 text-[11px] text-slate-400">
                          Margin {p.margin_pct}% · Profit {formatIDR(profit)}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => deleteProduct(p.id)}
                        className="rounded-lg p-1.5 text-slate-500 hover:bg-rose-500/15 hover:text-rose-300"
                        title="Remove product"
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </div>
      )}

      {/* ================================================================== */}
      {/* TAB 3: WA SALES LOG & OLI FEFE CHATBOT SYNC                        */}
      {/* ================================================================== */}
      {tab === "sales" && (
        <div className="flex flex-col gap-5">
          {/* Oli Fefe Chatbot Connection Bar */}
          <section className="glass-panel p-5 sm:p-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-cyan-500/15 text-cyan-300">
                  <Bot size={18} />
                </span>
                <div>
                  <h2 className="text-sm font-black text-white">Oli Fefe Chatbot Sync</h2>
                  <p className="text-xs text-slate-400">
                    Connect your chatbot to auto-sync closed WA deals &amp; read this workspace&apos;s price catalog.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowChatbot((v) => !v)}
                className="rounded-xl border border-white/[0.1] bg-white/[0.04] px-3.5 py-2 text-xs font-semibold text-cyan-200 hover:bg-white/[0.08]"
              >
                {showChatbot ? "Hide Webhook Keys" : "Show Webhook Keys"}
              </button>
            </div>

            {showChatbot && (
              <div className="mt-4 grid gap-3 rounded-xl border border-cyan-500/20 bg-white/[0.02] p-4 sm:grid-cols-2">
                <div>
                  <span className={labelCls}>Webhook Endpoint (GET Catalog / POST Deal)</span>
                  <div className="flex items-center gap-2">
                    <code className="flex-1 truncate rounded-lg border border-white/[0.08] bg-[#0b0e14] px-3 py-2 text-xs text-cyan-300">
                      {webhookUrl}
                    </code>
                    <CopyBtn text={webhookUrl} />
                  </div>
                </div>
                <div>
                  <span className={labelCls}>Workspace Secret (Bearer Token)</span>
                  <div className="flex items-center gap-2">
                    <code className="flex-1 truncate rounded-lg border border-white/[0.08] bg-[#0b0e14] px-3 py-2 text-xs text-emerald-300">
                      {goal?.webhook_secret || "Run migration 0042 first"}
                    </code>
                    {goal?.webhook_secret && <CopyBtn text={goal.webhook_secret} />}
                  </div>
                </div>
              </div>
            )}
          </section>

          {/* Quick Log WA Sale */}
          <section className="glass-panel p-5 sm:p-6">
            <h3 className="text-sm font-black text-white">Log WhatsApp Sale</h3>
            <div className="mt-4 grid gap-3 sm:grid-cols-12">
              {products.length > 0 && (
                <div className="sm:col-span-4">
                  <label className={labelCls}>Pick from Catalog</label>
                  <CustomSelect
                    size="sm"
                    value={dProductId}
                    onChange={pickCatalogProduct}
                    placeholder="Choose product…"
                    options={products.map((p) => ({ value: p.id, label: `${p.name} (${formatIDR(Number(p.price_idr))})` }))}
                  />
                </div>
              )}
              <div className={products.length > 0 ? "sm:col-span-4" : "sm:col-span-5"}>
                <label className={labelCls}>Product / Deal Name</label>
                <input value={dProductName} onChange={(e) => setDProductName(e.target.value)} placeholder="Product name…" className={inputCls} />
              </div>
              <div className="sm:col-span-1">
                <label className={labelCls}>Qty</label>
                <input
                  type="number"
                  min={1}
                  value={dQty}
                  onChange={(e) => {
                    setDQty(e.target.value);
                    const prod = products.find((p) => p.id === dProductId);
                    if (prod) setDAmount(String(Number(prod.price_idr) * Math.max(1, Number(e.target.value) || 1)));
                  }}
                  className={inputCls}
                />
              </div>
              <div className="sm:col-span-3">
                <label className={labelCls}>Total Amount (Rp)</label>
                <MoneyInput value={dAmount} onChange={setDAmount} placeholder="1.500.000" className={inputCls} />
              </div>
              <div className="sm:col-span-3">
                <label className={labelCls}>Customer Name</label>
                <input value={dCustomer} onChange={(e) => setDCustomer(e.target.value)} placeholder="Optional" className={inputCls} />
              </div>
              <div className="sm:col-span-3">
                <label className={labelCls}>WhatsApp Phone</label>
                <input value={dPhone} onChange={(e) => setDPhone(e.target.value)} placeholder="62812..." className={inputCls} />
              </div>
              <div className="sm:col-span-2">
                <label className={labelCls}>Ad Ref Tag</label>
                <input value={dAdRef} onChange={(e) => setDAdRef(e.target.value)} placeholder="REF-A1" className={inputCls} />
              </div>
              <div className="sm:col-span-2">
                <label className={labelCls}>Status</label>
                <select value={dStatus} onChange={(e) => setDStatus(e.target.value as DealRow["status"])} className={inputCls}>
                  <option value="closed">Closed (Paid)</option>
                  <option value="quoted">Quoted</option>
                  <option value="lead">Lead</option>
                  <option value="lost">Lost</option>
                </select>
              </div>
              <div className="flex items-end sm:col-span-2">
                <button
                  type="button"
                  onClick={addDeal}
                  disabled={busy !== "" || (!dProductName.trim() && !dAmount)}
                  className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-emerald-500/20 px-4 py-2.5 text-xs font-bold text-emerald-200 hover:bg-emerald-500/30 disabled:opacity-40"
                >
                  {busy === "deal" ? <Loader2 size={13} className="animate-spin" /> : <Plus size={14} />} Save Sale
                </button>
              </div>
            </div>
          </section>

          {/* Deals List — Card view on Phone, Clean Table on PC */}
          <section className="glass-panel p-5 sm:p-6">
            <h3 className="mb-4 text-sm font-black text-white">Recent WhatsApp Deals ({deals.length})</h3>
            {deals.length === 0 ? (
              <div className="rounded-xl border border-dashed border-white/[0.08] p-8 text-center text-xs text-slate-500">
                No WhatsApp sales logged in the last {days} days. Log one above or connect Oli Fefe Chatbot!
              </div>
            ) : (
              <>
                {/* Mobile Card Stack */}
                <div className="flex flex-col gap-3 sm:hidden">
                  {deals.slice(0, LIST_MAX).map((d) => (
                    <div key={d.id} className="rounded-xl border border-white/[0.08] bg-white/[0.02] p-3.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${STATUS_BADGE[d.status]}`}>
                          {d.stage ? stageLabel(d.stage) : d.status}
                        </span>
                        <span className="text-sm font-black text-white">{formatIDR(Number(d.amount_idr))}</span>
                      </div>
                      <div className="mt-2 text-xs font-semibold text-slate-100">
                        {d.product_name} {d.quantity > 1 ? `×${d.quantity}` : ""}
                      </div>
                      <div className="mt-1 flex flex-wrap items-center gap-2 text-[11px] text-slate-400">
                        <span>{d.customer_name || d.customer_phone || "Customer"}</span>
                        <span>·</span>
                        <span className="uppercase text-cyan-300">{d.source}</span>
                        {d.ad_ref && <span>· {d.ad_ref}</span>}
                      </div>
                    </div>
                  ))}
                </div>

                {/* Desktop Table */}
                <div className="hidden overflow-x-auto sm:block">
                  <table className="w-full text-left text-xs">
                    <thead className="border-b border-white/[0.08] text-[10px] uppercase tracking-wider text-slate-500">
                      <tr>
                        <th className="py-2 pr-3">Product / Deal</th>
                        <th className="py-2 px-3">Customer</th>
                        <th className="py-2 px-3">Source</th>
                        <th className="py-2 px-3">Status</th>
                        <th className="py-2 px-3 text-right">Amount</th>
                        <th className="py-2 px-3">Date</th>
                        <th className="py-2 pl-2 text-right" />
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-white/[0.05] text-slate-300">
                      {deals.slice(0, LIST_MAX).map((d) => (
                        <tr key={d.id} className="hover:bg-white/[0.02]">
                          <td className="py-3 pr-3 font-semibold text-white">
                            {d.product_name} {d.quantity > 1 ? <span className="text-slate-400">×{d.quantity}</span> : null}
                            {d.ad_ref && <div className="text-[10px] font-normal text-cyan-300">Ref: {d.ad_ref}</div>}
                          </td>
                          <td className="py-3 px-3">
                            <div>{d.customer_name || "—"}</div>
                            {d.customer_phone && <div className="text-[10px] text-slate-500">{d.customer_phone}</div>}
                          </td>
                          <td className="py-3 px-3">
                            <span className={`rounded px-1.5 py-0.5 text-[10px] font-bold uppercase ${d.source === "chatbot" ? "bg-cyan-500/15 text-cyan-300" : "bg-white/[0.06] text-slate-400"}`}>
                              {d.source}
                            </span>
                          </td>
                          <td className="py-3 px-3">
                            <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${STATUS_BADGE[d.status]}`}>
                              {d.stage ? stageLabel(d.stage) : d.status}
                            </span>
                          </td>
                          <td className="py-3 px-3 text-right font-bold tabular-nums text-white">{formatIDR(Number(d.amount_idr))}</td>
                          <td className="py-3 px-3 text-slate-500">{new Date(d.closed_at).toLocaleDateString("en-GB")}</td>
                          <td className="py-3 pl-2 text-right">
                            <button onClick={() => deleteDeal(d.id)} className="rounded p-1 text-slate-500 hover:bg-rose-500/15 hover:text-rose-300" title="Delete">
                              <Trash2 size={13} />
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                {deals.length > LIST_MAX && (
                  <p className="mt-3 text-[11px] text-slate-500">Showing the latest {LIST_MAX}. The numbers above count all {formatNumber(deals.length)}.</p>
                )}
              </>
            )}
          </section>
        </div>
      )}
    </div>
  );
}
