// ============================================================================
// DATAFORSEO SERVICE — keyword research + competitor SERP data.
// Simple pay-as-you-go REST API, Basic Auth (login:password, base64).
//
// Env vars (server-side only):
//   DATAFORSEO_LOGIN     API login (from the DataForSEO API Access page)
//   DATAFORSEO_PASSWORD  API password (from the same page)
//
// Location/language are pinned to Indonesia (location_code 2360, "id") since
// that's the market this app serves.
// ============================================================================

const LOGIN = process.env.DATAFORSEO_LOGIN;
const PASSWORD = process.env.DATAFORSEO_PASSWORD;

export const DATAFORSEO_CONFIGURED = Boolean(LOGIN && PASSWORD);

const API_BASE = "https://api.dataforseo.com/v3";
const LOCATION_CODE = 2360; // Indonesia
const LANGUAGE_CODE = "id";

function authHeader(): string {
  return "Basic " + Buffer.from(`${LOGIN}:${PASSWORD}`).toString("base64");
}

interface DfsEnvelope<T> {
  status_code: number;
  status_message: string;
  tasks?: Array<{
    status_code: number;
    status_message: string;
    result?: T[];
  }>;
}

async function dfsPost<T>(path: string, body: Record<string, unknown>[]): Promise<T[]> {
  if (!DATAFORSEO_CONFIGURED) throw new Error("DataForSEO is not configured yet.");

  const res = await fetch(`${API_BASE}${path}`, {
    method: "POST",
    headers: { Authorization: authHeader(), "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  if (!res.ok) {
    const text = await res.text();
    throw new Error(`DataForSEO API ${res.status}: ${text.slice(0, 400)}`);
  }

  const json = (await res.json()) as DfsEnvelope<T>;
  if (json.status_code !== 20000) {
    throw new Error(`DataForSEO: ${json.status_message}`);
  }
  const task = json.tasks?.[0];
  if (!task || task.status_code !== 20000) {
    throw new Error(`DataForSEO task failed: ${task?.status_message ?? "unknown error"}`);
  }
  return task.result ?? [];
}

export type KeywordIntent = "Commercial" | "Informational" | "Transactional" | "Navigational";

export interface KeywordIdea {
  keyword: string;
  volume: number;
  difficulty: number; // 0-100
  cpcUsd: number;
  intent: KeywordIntent;
}

const INTENT_MAP: Record<string, KeywordIntent> = {
  commercial: "Commercial",
  informational: "Informational",
  transactional: "Transactional",
  navigational: "Navigational",
};

interface KeywordIdeasResult {
  items?: Array<{
    keyword: string;
    keyword_info?: { search_volume?: number; cpc?: number };
    keyword_properties?: { keyword_difficulty?: number };
    search_intent_info?: { main_intent?: string } | null;
  }>;
}

// Real related-keyword ideas for a seed term (volume, difficulty, CPC, intent).
export async function fetchKeywordIdeas(seed: string, limit = 30): Promise<KeywordIdea[]> {
  const results = await dfsPost<KeywordIdeasResult>("/dataforseo_labs/google/keyword_ideas/live", [
    {
      keywords: [seed],
      location_code: LOCATION_CODE,
      language_code: LANGUAGE_CODE,
      limit,
    },
  ]);

  const items = results[0]?.items ?? [];
  return items
    .map((it) => ({
      keyword: it.keyword,
      volume: it.keyword_info?.search_volume ?? 0,
      difficulty: Math.round(it.keyword_properties?.keyword_difficulty ?? 0),
      cpcUsd: it.keyword_info?.cpc ?? 0,
      intent: INTENT_MAP[it.search_intent_info?.main_intent ?? ""] ?? "Informational",
    }))
    .sort((a, b) => b.volume - a.volume);
}

export interface SerpResult {
  rank: number;
  url: string;
}

interface SerpOrganicResult {
  items?: Array<{ type: string; rank_absolute?: number; url?: string }>;
}

// Real top-10 organic Google results for a keyword right now.
export async function fetchSerpTop10(keyword: string): Promise<SerpResult[]> {
  const results = await dfsPost<SerpOrganicResult>("/serp/google/organic/live/advanced", [
    {
      keyword,
      location_code: LOCATION_CODE,
      language_code: LANGUAGE_CODE,
      device: "desktop",
      depth: 10,
    },
  ]);

  const items = results[0]?.items ?? [];
  return items
    .filter((it) => it.type === "organic" && it.url)
    .slice(0, 10)
    .map((it, i) => ({
      rank: it.rank_absolute ?? i + 1,
      url: (it.url as string).replace(/^https?:\/\//, ""),
    }));
}

// Strips protocol / "sc-domain:" / "www." / trailing slash so a Search
// Console site_url or a user-typed URL becomes a bare domain DataForSEO expects.
export function bareDomain(input: string): string {
  return input
    .replace(/^sc-domain:/, "")
    .replace(/^https?:\/\//, "")
    .replace(/^www\./, "")
    .replace(/\/$/, "")
    .trim();
}

export interface DomainOverview {
  domain: string;
  organicKeywords: number;
  organicTrafficEst: number;
}

interface DomainRankOverviewResult {
  items?: Array<{ metrics?: { organic?: { count?: number; etv?: number } } }>;
}

// Ballpark organic footprint for a domain: how many keywords it ranks for,
// and roughly how much monthly organic traffic that's worth.
export async function fetchDomainRankOverview(domain: string): Promise<DomainOverview> {
  const results = await dfsPost<DomainRankOverviewResult>("/dataforseo_labs/google/domain_rank_overview/live", [
    { target: bareDomain(domain), location_code: LOCATION_CODE, language_code: LANGUAGE_CODE },
  ]);
  const item = results[0]?.items?.[0];
  return {
    domain: bareDomain(domain),
    organicKeywords: item?.metrics?.organic?.count ?? 0,
    organicTrafficEst: Math.round(item?.metrics?.organic?.etv ?? 0),
  };
}

export interface CompetitorDomain {
  domain: string;
  avgPosition: number;
  intersections: number;
  organicKeywords: number;
  organicTrafficEst: number;
}

interface CompetitorsDomainResult {
  items?: Array<{
    domain: string;
    avg_position?: number;
    intersections?: number;
    // "metrics" is the COMPETITOR's performance restricted to the keyword set
    // shared with your target — that's why its count always equals
    // `intersections` and its etv is 0. The competitor's true site-wide
    // organic footprint is in "full_domain_metrics" instead.
    full_domain_metrics?: { organic?: { count?: number; etv?: number } };
  }>;
}

// Huge generic platforms show up as an "overlap" for almost any domain
// (a blog post, a Wikipedia page, a YouTube video can rank next to you for
// one incidental keyword) without being real business competitors. Filtered
// out so the list stays actionable.
const NON_COMPETITOR_PLATFORMS = new Set([
  "youtube.com", "instagram.com", "facebook.com", "tiktok.com", "twitter.com", "x.com",
  "linkedin.com", "pinterest.com", "quora.com", "wikipedia.org", "reddit.com",
  "glints.com", "revou.co", "kumparan.com", "toffeedev.com",
]);

// Auto-discovers domains that overlap with yours the most in Google rankings
// — the real answer to "who are my competitors", no guessing required.
export async function fetchCompetitorsDomain(domain: string, limit = 10): Promise<CompetitorDomain[]> {
  const target = bareDomain(domain);
  const results = await dfsPost<CompetitorsDomainResult>("/dataforseo_labs/google/competitors_domain/live", [
    { target, location_code: LOCATION_CODE, language_code: LANGUAGE_CODE, limit: limit + NON_COMPETITOR_PLATFORMS.size + 1 },
  ]);

  const items = results[0]?.items ?? [];
  return items
    .filter((it) => it.domain && it.domain !== target && !NON_COMPETITOR_PLATFORMS.has(it.domain))
    .slice(0, limit)
    .map((it) => ({
      domain: it.domain,
      avgPosition: Math.round((it.avg_position ?? 0) * 10) / 10,
      intersections: it.intersections ?? 0,
      organicKeywords: it.full_domain_metrics?.organic?.count ?? 0,
      organicTrafficEst: Math.round(it.full_domain_metrics?.organic?.etv ?? 0),
    }));
}

export interface GapKeyword {
  keyword: string;
  volume: number;
  competitorPosition: number;
}

interface DomainIntersectionResult {
  items?: Array<{
    keyword_data?: { keyword?: string; keyword_info?: { search_volume?: number } };
    // NOTE: fields live directly on these objects — no ".serp_item" wrapper.
    first_domain_serp_element?: { rank_absolute?: number } | null;
    second_domain_serp_element?: { rank_absolute?: number } | null;
  }>;
}

// The content gap: real keywords the competitor ranks for that your domain
// currently does not. target1 = competitor, target2 = you. Sorted server-side
// by search volume so the most valuable gaps come back first, since a huge
// platform can share thousands of low-value incidental keywords.
export async function fetchKeywordGap(yourDomain: string, competitorDomain: string, limit = 50): Promise<GapKeyword[]> {
  const results = await dfsPost<DomainIntersectionResult>("/dataforseo_labs/google/domain_intersection/live", [
    {
      target1: bareDomain(competitorDomain),
      target2: bareDomain(yourDomain),
      location_code: LOCATION_CODE,
      language_code: LANGUAGE_CODE,
      limit,
      intersections: false, // false = union of both domains' rankings, not just overlap
      order_by: ["keyword_data.keyword_info.search_volume,desc"],
    },
  ]);

  const items = results[0]?.items ?? [];
  return items
    .filter((it) => it.keyword_data?.keyword && it.first_domain_serp_element && !it.second_domain_serp_element)
    .map((it) => ({
      keyword: it.keyword_data!.keyword as string,
      volume: it.keyword_data?.keyword_info?.search_volume ?? 0,
      competitorPosition: it.first_domain_serp_element!.rank_absolute ?? 0,
    }))
    .sort((a, b) => b.volume - a.volume);
}

export interface RankedKeyword {
  keyword: string;
  volume: number;
  difficulty: number;
  position: number;
  url: string;
}

interface RankedKeywordsResult {
  items?: Array<{
    keyword_data?: { keyword?: string; keyword_info?: { search_volume?: number } };
    ranked_serp_element?: {
      keyword_difficulty?: number;
      serp_item?: { rank_absolute?: number; url?: string };
    } | null;
  }>;
}

// Every real keyword a domain (yours or a competitor's) ranks for in Google,
// with volume and position — the full picture, not just the gap.
export async function fetchRankedKeywords(domain: string, limit = 50): Promise<RankedKeyword[]> {
  const results = await dfsPost<RankedKeywordsResult>("/dataforseo_labs/google/ranked_keywords/live", [
    {
      target: bareDomain(domain),
      location_code: LOCATION_CODE,
      language_code: LANGUAGE_CODE,
      limit,
      order_by: ["keyword_data.keyword_info.search_volume,desc"],
    },
  ]);

  const items = results[0]?.items ?? [];
  return items
    .filter((it) => it.keyword_data?.keyword && it.ranked_serp_element?.serp_item)
    .map((it) => ({
      keyword: it.keyword_data!.keyword as string,
      volume: it.keyword_data?.keyword_info?.search_volume ?? 0,
      difficulty: Math.round(it.ranked_serp_element?.keyword_difficulty ?? 0),
      position: it.ranked_serp_element!.serp_item!.rank_absolute ?? 0,
      url: (it.ranked_serp_element!.serp_item!.url ?? "").replace(/^https?:\/\//, ""),
    }));
}

export interface TrendPoint { date: string; values: number[] }
export interface TrendRelated { query: string; value: number | string }
export interface TrendsResult { keywords: string[]; points: TrendPoint[]; rising: TrendRelated[]; top: TrendRelated[] }

// Google Trends (Indonesia, last 12 months): interest over time for up to 5 terms
// (0-100, relative to each other) plus the related queries Google lists as top / rising.
export async function fetchGoogleTrends(keywords: string[]): Promise<TrendsResult> {
  const kws = keywords.map((k) => k.trim()).filter(Boolean).slice(0, 5);
  const results = await dfsPost<{ items?: Array<{ type: string; data?: unknown }> }>("/keywords_data/google_trends/explore/live", [
    { keywords: kws, location_code: LOCATION_CODE, language_code: LANGUAGE_CODE, time_range: "past_12_months", item_types: ["google_trends_graph", "google_trends_queries_list"] },
  ]);
  const items = results[0]?.items ?? [];
  const graph = items.find((i) => i.type === "google_trends_graph")?.data as Array<{ date_from: string; values: Array<number | null> }> | undefined;
  const lists = items.filter((i) => i.type === "google_trends_queries_list").map((i) => i.data as { top?: TrendRelated[]; rising?: TrendRelated[] });
  const merge = (k: "top" | "rising") => {
    const seen = new Set<string>();
    return lists.flatMap((l) => l?.[k] ?? []).filter((r) => r?.query && !seen.has(r.query) && seen.add(r.query)).slice(0, 12);
  };
  return {
    keywords: kws,
    points: (graph ?? []).map((p) => ({ date: p.date_from, values: p.values.map((v) => Number(v) || 0) })),
    top: merge("top"),
    rising: merge("rising"),
  };
}

export interface KeywordOverview { keyword: string; volume: number; difficulty: number; cpcUsd: number; competition: number; intent: KeywordIntent | null }

// Exact numbers for a list of keywords (up to 100 per call): volume, difficulty, CPC, intent.
export async function fetchKeywordOverview(keywords: string[]): Promise<KeywordOverview[]> {
  const kws = [...new Set(keywords.map((k) => k.trim()).filter(Boolean))].slice(0, 100);
  if (!kws.length) return [];
  const results = await dfsPost<{
    items?: Array<{
      keyword?: string;
      keyword_info?: { search_volume?: number; cpc?: number; competition?: number };
      keyword_properties?: { keyword_difficulty?: number };
      search_intent_info?: { main_intent?: string } | null;
    }>;
  }>("/dataforseo_labs/google/keyword_overview/live", [{ keywords: kws, location_code: LOCATION_CODE, language_code: LANGUAGE_CODE }]);
  const byKw = new Map<string, KeywordOverview>();
  for (const it of results[0]?.items ?? []) {
    if (!it.keyword) continue;
    byKw.set(it.keyword.toLowerCase(), {
      keyword: it.keyword,
      volume: it.keyword_info?.search_volume ?? 0,
      difficulty: Math.round(it.keyword_properties?.keyword_difficulty ?? 0),
      cpcUsd: it.keyword_info?.cpc ?? 0,
      competition: it.keyword_info?.competition ?? 0,
      intent: INTENT_MAP[it.search_intent_info?.main_intent ?? ""] ?? null,
    });
  }
  // Keep every keyword that was asked for, even when Google has no data for it.
  return kws.map((k) => byKw.get(k.toLowerCase()) ?? { keyword: k, volume: 0, difficulty: 0, cpcUsd: 0, competition: 0, intent: null });
}

export interface MapsPlace {
  rank: number;
  name: string;
  rating: number | null;
  reviews: number;
  category: string;
  address: string;
  domain: string;
  url: string;
}

interface MapsResult {
  items?: Array<{ type: string; rank_group?: number; title?: string; rating?: { value?: number; votes_count?: number } | null; category?: string; address?: string; domain?: string; url?: string }>;
}

// Google Maps results for a keyword, as seen from one point ("lat,lng").
export async function fetchMapsPlaces(keyword: string, coordinate: string): Promise<MapsPlace[]> {
  const results = await dfsPost<MapsResult>("/serp/google/maps/live/advanced", [
    { keyword, location_coordinate: `${coordinate},13z`, language_code: LANGUAGE_CODE, depth: 20 },
  ]);
  return (results[0]?.items ?? [])
    .filter((it) => it.type === "maps_search" && it.title)
    .map((it, i) => ({
      rank: it.rank_group ?? i + 1,
      name: it.title as string,
      rating: it.rating?.value ?? null,
      reviews: it.rating?.votes_count ?? 0,
      category: it.category ?? "",
      address: it.address ?? "",
      domain: (it.domain ?? "").replace(/^www\./, ""),
      url: it.url ?? "",
    }));
}
