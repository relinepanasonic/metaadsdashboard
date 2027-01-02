// Display formatters (IDR currency, compact numbers, percentages).

// Every Rupiah amount in the app is written by this function, in full: "Rp 4,500,000".
// To switch to dots ("Rp 4.500.000"), change MONEY_LOCALE to "id-ID".
export const MONEY_LOCALE = "en-US";

export function groupThousands(n: number): string {
  return Math.round(n).toLocaleString(MONEY_LOCALE);
}

export function formatIDR(n: number): string {
  return "Rp " + groupThousands(n);
}

// The whole Rupiah in a money box, digits only: "Rp 4.500.000" -> "4500000". Empty stays empty.
// A pasted amount can end in cents ("4,500,000.00"); those are dropped, not read as more digits.
export function moneyDigits(text: string, pasted = false): string {
  const t = pasted ? text.trim().replace(/[.,]\d{1,2}$/, "") : text;
  return t.replace(/\D/g, "").replace(/^0+(?=\d)/, "");
}

export function compactNumber(n: number): string {
  const abs = Math.abs(n);
  if (abs >= 1_000_000_000) return (n / 1_000_000_000).toFixed(1) + "B";
  if (abs >= 1_000_000) return (n / 1_000_000).toFixed(1) + "M";
  if (abs >= 1_000) return (n / 1_000).toFixed(1) + "K";
  return String(Math.round(n).toLocaleString("en-US"));
}

export function formatPct(fraction: number, dp = 1): string {
  return (fraction * 100).toLocaleString("en-US", { minimumFractionDigits: dp, maximumFractionDigits: dp }) + "%";
}

export function formatNumber(n: number): string {
  return Math.round(n).toLocaleString("en-US");
}
