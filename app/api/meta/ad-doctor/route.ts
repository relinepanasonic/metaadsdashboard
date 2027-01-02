import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/supabase/db";
import { getCurrentUser, hasFullAccess } from "@/lib/auth/currentUser";
import { usableAccountIds } from "@/lib/services/metaBusiness";
import { DEFAULT_AD_TARGET, projectedMonth, scaleBlock, type WorkspaceAdTarget } from "@/lib/meta/adRules";
import {
  buildAutoPlan,
  fetchAdDiagnosticsForWorkspace,
  fetchBudgetStatus,
  recentActions,
  setMetaAdStatus,
  setMetaDailyBudget,
} from "@/lib/services/metaAdDoctor";
import { loadBriefs } from "@/lib/services/productBriefs";

export const maxDuration = 60;

async function requireStaff() {
  const me = await getCurrentUser();
  if (!me || me.role === "client") return null;
  return me;
}

export async function GET(req: NextRequest) {
  try {
    const me = await requireStaff();
    if (!me) return NextResponse.json({ ok: false, error: "Forbidden" }, { status: 403 });

    const sp = req.nextUrl.searchParams;
    const clientId = (sp.get("clientId") ?? "").trim();
    const clientName = (sp.get("clientName") ?? "").trim();
    const preset = (sp.get("preset") ?? "last_7d").trim();

    let target: WorkspaceAdTarget = {
      client_id: clientId,
      client_name: clientName,
      ...DEFAULT_AD_TARGET,
    };
    let logs: unknown[] = [];
    let needsMigration = false;

    if (db && clientId) {
      const [tRes, lRes] = await Promise.all([
        db.from("meta_ad_targets").select("*").eq("client_id", clientId).maybeSingle(),
        db
          .from("meta_rule_actions_log")
          .select("*")
          .eq("client_id", clientId)
          .order("created_at", { ascending: false })
          .limit(20),
      ]);
      if (tRes.error && /meta_ad_targets|does not exist|schema cache/i.test(tRes.error.message)) {
        needsMigration = true;
      } else if (tRes.data) {
        target = tRes.data as WorkspaceAdTarget;
      }
      if (!lRes.error && lRes.data) logs = lRes.data;
    }

    // ?plan=1: what Auto-Pilot would do now, without doing it. It covers every account, so full access only.
    if (sp.get("plan")) {
      if (!hasFullAccess(me.role)) return NextResponse.json({ ok: false, error: "Forbidden" }, { status: 403 });
      if (!clientId || needsMigration) return NextResponse.json({ ok: false, error: "Save the rules for this workspace first." }, { status: 400 });
      const plan = await buildAutoPlan({ ...target, client_name: target.client_name || clientName });
      return NextResponse.json({
        ok: true,
        warning: plan.warning,
        actions: plan.actions.map((a) => ({ id: a.ad.id, name: a.ad.name, type: a.type, reason: a.reason, blocked: a.blocked })),
      });
    }

    const allowedAccounts = hasFullAccess(me.role) ? await usableAccountIds() : me.adAccountIds;
    const budgetRun = clientName ? fetchBudgetStatus(allowedAccounts, clientName).catch(() => null) : Promise.resolve(null);
    const { briefs } = await loadBriefs(clientId);
    const ads = await fetchAdDiagnosticsForWorkspace({
      briefs,
      accountIds: allowedAccounts,
      clientName: clientName || null,
      range: { preset },
      target,
    });

    const budget = await budgetRun;
    return NextResponse.json({
      ok: true, target, ads, logs, needsMigration,
      budget: budget && { spent: budget.spentThisMonth, daily: budget.dailyTotal, projected: projectedMonth(budget) },
    });
  } catch (e) {
    return NextResponse.json({ ok: false, error: (e as Error).message || "Failed to load Ad Doctor" }, { status: 500 });
  }
}

export async function PUT(req: NextRequest) {
  try {
    const me = await requireStaff();
    if (!me) return NextResponse.json({ ok: false, error: "Forbidden" }, { status: 403 });
    if (!db) return NextResponse.json({ ok: false, error: "Database not configured" }, { status: 500 });

    const body = (await req.json().catch(() => ({}))) as Partial<WorkspaceAdTarget>;
    const clientId = (body.client_id ?? "").trim();
    if (!clientId) return NextResponse.json({ ok: false, error: "Missing workspace client_id" }, { status: 400 });

    const monthly = Math.max(0, Number(body.monthly_budget_idr ?? 0));
    if (body.auto_execute && !(monthly > 0)) {
      return NextResponse.json({ ok: false, error: "Set a monthly budget limit before turning Auto-Pilot on." }, { status: 400 });
    }

    const row = {
      client_id: clientId,
      client_name: (body.client_name ?? "").trim(),
      target_cpa_idr: Math.max(1000, Number(body.target_cpa_idr ?? DEFAULT_AD_TARGET.target_cpa_idr)),
      min_roas: Math.max(0.5, Number(body.min_roas ?? DEFAULT_AD_TARGET.min_roas)),
      kill_spend_multiplier: Math.max(1, Number(body.kill_spend_multiplier ?? DEFAULT_AD_TARGET.kill_spend_multiplier)),
      max_frequency: Math.max(1.5, Number(body.max_frequency ?? DEFAULT_AD_TARGET.max_frequency)),
      scale_step_pct: Math.min(30, Math.max(5, Math.round(Number(body.scale_step_pct ?? DEFAULT_AD_TARGET.scale_step_pct)))),
      min_hook_rate: Math.max(5, Number(body.min_hook_rate ?? DEFAULT_AD_TARGET.min_hook_rate)),
      min_ctr: Math.max(0.2, Number(body.min_ctr ?? DEFAULT_AD_TARGET.min_ctr)),
      monthly_budget_idr: monthly,
      max_daily_budget_idr: Math.max(0, Number(body.max_daily_budget_idr ?? 0)),
      auto_execute: Boolean(body.auto_execute),
      updated_at: new Date().toISOString(),
    };

    const { data, error } = await db.from("meta_ad_targets").upsert(row, { onConflict: "client_id" }).select("*").single();
    if (error) {
      const missing = /max_daily_budget_idr/.test(error.message);
      return NextResponse.json({ ok: false, error: missing ? "Run supabase/migrations/0052_safe_auto_pilot.sql first." : error.message }, { status: 400 });
    }
    return NextResponse.json({ ok: true, target: data });
  } catch (e) {
    return NextResponse.json({ ok: false, error: (e as Error).message || "Could not save targets" }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const me = await requireStaff();
    if (!me) return NextResponse.json({ ok: false, error: "Forbidden" }, { status: 403 });

    const body = (await req.json().catch(() => ({}))) as {
      action?: "PAUSE_AD" | "ACTIVATE_AD" | "SCALE_BUDGET";
      objectId?: string;
      objectName?: string;
      adAccountId?: string;
      clientId?: string;
      clientName?: string;
      newDailyBudget?: number;
      currentBudget?: number;
      reason?: string;
    };

    const objectId = (body.objectId ?? "").trim();
    if (!/^\d+$/.test(objectId)) {
      return NextResponse.json({ ok: false, error: "Invalid Meta objectId" }, { status: 400 });
    }

    const allowedAccounts = hasFullAccess(me.role) ? await usableAccountIds() : me.adAccountIds;
    if (body.adAccountId && !allowedAccounts.includes(body.adAccountId)) {
      return NextResponse.json({ ok: false, error: "No access to this ad account." }, { status: 403 });
    }

    if (body.action === "PAUSE_AD") {
      await setMetaAdStatus(objectId, "PAUSED");
    } else if (body.action === "ACTIVATE_AD") {
      await setMetaAdStatus(objectId, "ACTIVE");
    } else if (body.action === "SCALE_BUDGET") {
      const next = Number(body.newDailyBudget);
      if (!Number.isFinite(next) || next < 15000) {
        return NextResponse.json({ ok: false, error: "Invalid daily budget." }, { status: 400 });
      }
      // The same limits as Auto-Pilot, checked here so a stale screen cannot get past them.
      if (!db || !body.clientId) return NextResponse.json({ ok: false, error: "Missing workspace." }, { status: 400 });
      const { data: saved, error: targetError } = await db.from("meta_ad_targets").select("*").eq("client_id", body.clientId).maybeSingle();
      if (targetError) return NextResponse.json({ ok: false, error: targetError.message }, { status: 500 });
      const target: WorkspaceAdTarget = { ...DEFAULT_AD_TARGET, client_id: body.clientId, client_name: body.clientName ?? "", ...(saved ?? {}) };
      const [budget, log] = await Promise.all([fetchBudgetStatus(allowedAccounts, target.client_name || body.clientName || ""), recentActions(body.clientId)]);
      const blocked = scaleBlock({ objectId, from: Number(body.currentBudget) || 0, to: next, target, budget, log });
      if (blocked) return NextResponse.json({ ok: false, error: blocked }, { status: 409 });
      await setMetaDailyBudget(objectId, next);
    } else {
      return NextResponse.json({ ok: false, error: "Invalid action." }, { status: 400 });
    }

    if (db && body.clientId) {
      await db
        .from("meta_rule_actions_log")
        .insert({
          client_id: body.clientId,
          client_name: body.clientName ?? "",
          ad_account_id: body.adAccountId ?? "",
          object_id: objectId,
          object_name: body.objectName ?? objectId,
          action_type: body.action,
          reason: body.reason ?? "Approved by staff",
          mode: "manual",
          acted_by: me.username,
          details:
            body.action === "SCALE_BUDGET"
              ? { from: body.currentBudget ?? null, to: body.newDailyBudget }
              : {},
        })
        .then(() => null, () => null);
    }

    return NextResponse.json({ ok: true });
  } catch (e) {
    const msg = (e as Error).message || "Meta action failed";
    const friendly = /code (10|200|294)\b|permission/i.test(msg)
      ? `Meta refused (${msg}). Make sure your System User token has ads_management permission.`
      : msg;
    return NextResponse.json({ ok: false, error: friendly }, { status: 500 });
  }
}
