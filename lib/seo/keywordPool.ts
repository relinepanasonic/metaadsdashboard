// Pure helpers for the weekly keyword refill and the autopilot's choice of next keyword. No database in here, so they can be tested.

export const REFILL_BELOW = 21; // top up when fewer unused keywords than this
export const REFILL_TARGET = 60;
export const REFILL_CAP = 40; // never insert more than this per site per run
export const WARN_BELOW = 7;

const STOP = new Set([
  "di", "yang", "untuk", "dan", "dengan", "ke", "dari", "pada", "itu", "ini", "adalah", "apa", "cara", "bagaimana", "kenapa", "mengapa",
  "the", "a", "an", "of", "to", "for", "and", "how",
]);

function stem(w: string): string {
  // singular/plural: English "-s", and Indonesian repeats such as "toko-toko" are collapsed by the token set below.
  return w.length > 3 && w.endsWith("s") && !w.endsWith("ss") ? w.slice(0, -1) : w;
}

// lowercase, split into words, drop filler, singularise, remove repeats, sort: "cara jual di shopee" == "shopee jual"
export function keywordTokens(k: string): string[] {
  const words = k.toLowerCase().replace(/e-commerce/g, "ecommerce").split(/[^a-z0-9]+/).filter(Boolean);
  return [...new Set(words.filter((w) => !STOP.has(w)).map(stem))].sort();
}

export function keywordKey(k: string): string {
  return keywordTokens(k).join(" ");
}

// Same topic: same words in any order, or one only adds a single word to the other, or most words are shared.
export function isNearDuplicate(a: string, b: string): boolean {
  const A = keywordTokens(a), B = keywordTokens(b);
  if (!A.length || !B.length) return false;
  if (A.join(" ") === B.join(" ")) return true;
  const shared = A.filter((x) => B.includes(x)).length;
  const small = Math.min(A.length, B.length);
  if (small >= 2 && shared === small && Math.max(A.length, B.length) <= small + 1) return true;
  return small >= 2 && shared / (A.length + B.length - shared) >= 0.6;
}

export interface Candidate {
  keyword: string;
  volume: number | null;
  difficulty: number | null;
  cpcUsd: number | null;
  origin: "search-console" | "related" | "long-tail";
}
export interface Rejected { keyword: string; reason: string }

// Splits candidates into the ones worth inserting and the rejected, each with its reason.
// `existing` = every keyword the site already has in any status, plus titles/slugs of its articles.
export function filterCandidates(
  candidates: Candidate[],
  existing: string[],
  opts: { minVolume: number; blocklist: string[] }
): { keep: Candidate[]; rejected: Rejected[] } {
  const keep: Candidate[] = [];
  const rejected: Rejected[] = [];
  const seen = new Set(existing.map((e) => e.trim().toLowerCase()));
  const pool = [...existing];
  const block = opts.blocklist.map((b) => b.trim().toLowerCase()).filter(Boolean);
  for (const c of candidates) {
    const kw = c.keyword.trim();
    const low = kw.toLowerCase();
    if (!kw) continue;
    if (seen.has(low)) { rejected.push({ keyword: kw, reason: "same keyword already saved" }); continue; }
    const hit = block.find((b) => low.includes(b));
    if (hit) { rejected.push({ keyword: kw, reason: `blocklist word "${hit}"` }); continue; }
    const near = pool.find((p) => isNearDuplicate(kw, p));
    if (near) { rejected.push({ keyword: kw, reason: `near duplicate of "${near}"` }); continue; }
    if (c.origin !== "search-console" && (c.volume ?? 0) < opts.minVolume) { rejected.push({ keyword: kw, reason: `volume ${c.volume ?? 0} below ${opts.minVolume}` }); continue; }
    seen.add(low);
    pool.push(kw);
    keep.push(c);
  }
  return { keep, rejected };
}

export function needsRefill(unused: number): boolean {
  return unused < REFILL_BELOW;
}

export function howManyToAdd(unused: number): number {
  return needsRefill(unused) ? Math.min(REFILL_CAP, Math.max(0, REFILL_TARGET - unused)) : 0;
}

const INFORMATIONAL = /^(cara|apa itu|apa|kenapa|mengapa|bagaimana|contoh|tips|panduan)\b/i;
export const isInformational = (k: string) => INFORMATIONAL.test(k.trim());

// Order for the autopilot: big and easy first. Missing numbers count as the middle of the pool, never as zero.
export function rankIdeas<T extends { volume: number | null; difficulty: number | null }>(rows: T[]): T[] {
  const median = (xs: number[], fallback: number) => (xs.length ? [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)] : fallback);
  const vol = median(rows.map((r) => r.volume).filter((v): v is number => v != null && v > 0), 50);
  const dif = median(rows.map((r) => r.difficulty).filter((v): v is number => v != null && v > 0), 30);
  const score = (r: T) => (r.volume ?? vol) / ((r.difficulty ?? dif) + 10);
  return rows.map((r, i) => ({ r, i, s: score(r) })).sort((a, b) => b.s - a.s || a.i - b.i).map((x) => x.r);
}
