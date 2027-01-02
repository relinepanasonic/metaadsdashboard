// Target ROAS for clients whose customers buy directly (website, marketplace), without the chatbot.
// Pure: tested in roasTarget.test.ts.

export const PROFIT_KEPT = 0.4; // the share of the gross profit kept after ads, same as the WhatsApp target

export interface RoasPlan {
  breakEvenRoas: number;      // below this, ads cost more than the gross profit
  targetRoas: number;
  isAuto: boolean;            // no target typed in
  losesMoney: boolean;        // the typed target is below break-even
  ordersNeeded: number;
  maxAdSpend: number;         // most ad spend for the revenue goal at the target ROAS
  maxCostPerOrder: number;    // 0 = the order value is not known yet
}

const up2 = (n: number) => Math.ceil(n * 100 - 1e-9) / 100; // round up, so the target never falls short

export function roasPlan(o: { revenueGoal: number; orderValue: number; marginPct: number; customRoas: number }): RoasPlan {
  const margin = Math.min(95, Math.max(1, o.marginPct)) / 100;
  const breakEvenRoas = up2(1 / margin);
  const isAuto = !(o.customRoas > 0);
  const targetRoas = isAuto ? up2(1 / (margin * (1 - PROFIT_KEPT))) : Math.max(0.5, o.customRoas);
  return {
    breakEvenRoas,
    targetRoas,
    isAuto,
    losesMoney: targetRoas < breakEvenRoas,
    ordersNeeded: o.orderValue > 0 ? Math.ceil(o.revenueGoal / o.orderValue) : 0,
    maxAdSpend: Math.round(o.revenueGoal / targetRoas),
    maxCostPerOrder: o.orderValue > 0 ? Math.round(o.orderValue / targetRoas) : 0,
  };
}
