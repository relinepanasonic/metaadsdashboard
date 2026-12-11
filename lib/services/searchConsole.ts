// ============================================================================
// GOOGLE SEARCH CONSOLE SERVICE  — service-account auth, zero extra deps.
// ----------------------------------------------------------------------------
// Uses the standard Google "JWT Bearer" service-account flow: we sign a JWT
// with the service account's private key (RS256, via Node's built-in crypto),
// exchange it for an access token, then call the Search Console REST API.
//
// One shared service account serves every connected property — staff never
// see or handle a key. They just add the service account's email as a
// Restricted user on their site in Search Console, then paste the site URL
// into our app.
//
// Env vars (server-side only, set once by a Superadmin):
//   GOOGLE_SC_SERVICE_ACCOUNT_EMAIL   the service account's email
//   GOOGLE_SC_PRIVATE_KEY             its PEM private key, \n escaped
// ============================================================================

const SA_EMAIL = process.env.GOOGLE_SC_SERVICE_ACCOUNT_EMAIL;
const SA_KEY_RAW = process.env.GOOGLE_SC_PRIVATE_KEY;

export const SEARCH_CONSOLE_CONFIGURED = Boolean(SA_EMAIL && SA_KEY_RAW);

const TOKEN_URL = "https://oauth2.googleapis.com/token";
const API_BASE = "https://www.googleapis.com/webmasters/v3";
const SCOPE = "https://www.googleapis.com/auth/webmasters.readonly";

function base64url(input: Buffer | string): string {
  return Buffer.from(input as string)
    .toString("base64")
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
}

async function getAccessToken(): Promise<string> {
  if (!SA_EMAIL || !SA_KEY_RAW) {
    throw new Error("Search Console service account not configured.");
  }
  const privateKey = SA_KEY_RAW.replace(/\\n/g, "\n");

  const now = Math.floor(Date.now() / 1000);
  const header = { alg: "RS256", typ: "JWT" };
  const claims = {
    iss: SA_EMAIL,
    scope: SCOPE,
    aud: TOKEN_URL,
    iat: now,
    exp: now + 3600,
  };

  const unsigned = `${base64url(JSON.stringify(header))}.${base64url(JSON.stringify(claims))}`;

  const crypto = await import("node:crypto");
  const signer = crypto.createSign("RSA-SHA256");
  signer.update(unsigned);
  signer.end();
  const signature = signer
    .sign(privateKey)
    .toString("base64")
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");

  const jwt = `${unsigned}.${signature}`;

  const res = await fetch(TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
      assertion: jwt,
    }),
  });

  if (!res.ok) {
    const body = await res.text();
    throw new Error(`Google token exchange failed: ${body.slice(0, 300)}`);
  }
  const json = (await res.json()) as { access_token: string };
  return json.access_token;
}

async function gscFetch<T>(path: string, init?: RequestInit): Promise<T> {
  const token = await getAccessToken();
  const res = await fetch(`${API_BASE}${path}`, {
    ...init,
    headers: { ...init?.headers, Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
  });
  if (!res.ok) {
    const body = await res.text();
    throw new Error(`Search Console API ${res.status}: ${body.slice(0, 400)}`);
  }
  return (await res.json()) as T;
}

// Verifies the service account actually has access to a property yet
// (i.e. staff completed the "add as user" step). Throws a clear error if not.
export async function verifySiteAccess(siteUrl: string): Promise<void> {
  await gscFetch(`/sites/${encodeURIComponent(siteUrl)}`);
}

// Turns a raw verifySiteAccess() failure into staff-facing guidance. Google's
// Search Console API returns 404 for BOTH "this property doesn't exist" and
// "you have no access to it" — it's not a reliable "wrong URL" signal, so the
// message has to cover both causes rather than asserting one.
export function explainSiteAccessError(rawMessage: string): string {
  if (rawMessage.includes("403") || rawMessage.includes("Forbidden")) {
    return "Access denied — make sure you've added our service account as a user on this property in Search Console, then click Retest.";
  }
  if (rawMessage.includes("404")) {
    return "No access yet, or the URL format is wrong. Google's API returns this same 404 for both cases — most often it means the service account hasn't been added as a user on this exact property yet (or was just added and needs a minute + Retest). Also double-check whether this property is verified as a Domain property (sc-domain:example.com) or a URL-prefix property (https://example.com/) in Search Console — the URL here must match exactly.";
  }
  return rawMessage;
}

export interface SearchAnalyticsRow {
  date: string; // YYYY-MM-DD
  clicks: number;
  impressions: number;
  ctr: number;
  position: number;
}

// Sub-sites scope a parent property's data down to one page path (e.g. a
// product line living at nanocare.id/product-a/) rather than needing their
// own verified GSC property. "contains" is used instead of a prefix regex so
// this works uniformly regardless of whether the parent property is verified
// as sc-domain: or https://, with/without www — those all produce different
// URL shapes in GSC's "page" dimension that a hand-built prefix regex would
// have to special-case.
function pagePathFilter(pathPrefix?: string) {
  if (!pathPrefix) return {};
  return {
    dimensionFilterGroups: [
      { filters: [{ dimension: "page", operator: "contains", expression: pathPrefix }] },
    ],
  };
}

// Daily search performance for a date range (used to build the traffic chart
// and month-over-month comparisons).
export async function fetchSearchAnalytics(
  siteUrl: string,
  startDate: string,
  endDate: string,
  pagePathPrefix?: string
): Promise<SearchAnalyticsRow[]> {
  const json = await gscFetch<{ rows?: Array<{ keys: string[]; clicks: number; impressions: number; ctr: number; position: number }> }>(
    `/sites/${encodeURIComponent(siteUrl)}/searchAnalytics/query`,
    {
      method: "POST",
      body: JSON.stringify({
        startDate,
        endDate,
        dimensions: ["date"],
        rowLimit: 1000,
        ...pagePathFilter(pagePathPrefix),
      }),
    }
  );
  return (json.rows ?? []).map((r) => ({
    date: r.keys[0],
    clicks: r.clicks,
    impressions: r.impressions,
    ctr: r.ctr,
    position: r.position,
  }));
}

export interface QueryRow {
  query: string;
  clicks: number;
  impressions: number;
  ctr: number;
  position: number;
}

// Real queries your site already gets impressions for (used by the Research
// tab). This is NOT keyword research (no search volume / difficulty — GSC
// doesn't expose that for terms you don't already rank on); it's an honest
// "what are people actually finding you for" view.
export async function fetchTopQueries(
  siteUrl: string,
  startDate: string,
  endDate: string,
  rowLimit = 250,
  pagePathPrefix?: string
): Promise<QueryRow[]> {
  const json = await gscFetch<{ rows?: Array<{ keys: string[]; clicks: number; impressions: number; ctr: number; position: number }> }>(
    `/sites/${encodeURIComponent(siteUrl)}/searchAnalytics/query`,
    {
      method: "POST",
      body: JSON.stringify({
        startDate,
        endDate,
        dimensions: ["query"],
        rowLimit,
        ...pagePathFilter(pagePathPrefix),
      }),
    }
  );
  return (json.rows ?? [])
    .map((r) => ({ query: r.keys[0], clicks: r.clicks, impressions: r.impressions, ctr: r.ctr, position: r.position }))
    .sort((a, b) => b.clicks - a.clicks || b.impressions - a.impressions);
}

export interface IndexCoverageSummary {
  indexed: number;
  notIndexed: number;
}

// Search Console's Inspection API is per-URL only (no bulk "how many pages
// indexed" endpoint) — for a dashboard-level number we approximate using the
// sitemaps report, which does return indexed/submitted counts per sitemap.
export async function fetchSitemapCoverage(siteUrl: string): Promise<IndexCoverageSummary> {
  const json = await gscFetch<{ sitemap?: Array<{ contents?: Array<{ submitted?: string; indexed?: string }> }> }>(
    `/sites/${encodeURIComponent(siteUrl)}/sitemaps`
  );
  let submitted = 0;
  let indexed = 0;
  for (const sm of json.sitemap ?? []) {
    for (const c of sm.contents ?? []) {
      submitted += Number(c.submitted) || 0;
      indexed += Number(c.indexed) || 0;
    }
  }
  return { indexed, notIndexed: Math.max(0, submitted - indexed) };
}

export interface DimensionRow {
  key: string;
  clicks: number;
  impressions: number;
  ctr: number;
  position: number;
}

// Search performance grouped by one dimension (page, device, country, query).
export async function fetchByDimension(
  siteUrl: string,
  startDate: string,
  endDate: string,
  dimension: "page" | "device" | "country" | "query",
  rowLimit = 25,
  pagePathPrefix?: string
): Promise<DimensionRow[]> {
  const json = await gscFetch<{ rows?: Array<{ keys: string[]; clicks: number; impressions: number; ctr: number; position: number }> }>(
    `/sites/${encodeURIComponent(siteUrl)}/searchAnalytics/query`,
    { method: "POST", body: JSON.stringify({ startDate, endDate, dimensions: [dimension], rowLimit, ...pagePathFilter(pagePathPrefix) }) }
  );
  return (json.rows ?? [])
    .map((r) => ({ key: r.keys[0], clicks: r.clicks, impressions: r.impressions, ctr: r.ctr, position: r.position }))
    .sort((a, b) => b.clicks - a.clicks || b.impressions - a.impressions);
}

// One keyword's own numbers: filters the report to that exact search query
// (and, for a sub-site, to its page path).
function keywordFilter(keyword: string, pagePathPrefix?: string) {
  const filters: { dimension: string; operator: string; expression: string }[] = [
    { dimension: "query", operator: "equals", expression: keyword.toLowerCase().trim() },
  ];
  if (pagePathPrefix) filters.push({ dimension: "page", operator: "contains", expression: pagePathPrefix });
  return { dimensionFilterGroups: [{ filters }] };
}

// Daily position / clicks / impressions for one exact search query.
export async function fetchKeywordDaily(siteUrl: string, startDate: string, endDate: string, keyword: string, pagePathPrefix?: string): Promise<SearchAnalyticsRow[]> {
  const json = await gscFetch<{ rows?: Array<{ keys: string[]; clicks: number; impressions: number; ctr: number; position: number }> }>(
    `/sites/${encodeURIComponent(siteUrl)}/searchAnalytics/query`,
    { method: "POST", body: JSON.stringify({ startDate, endDate, dimensions: ["date"], rowLimit: 500, ...keywordFilter(keyword, pagePathPrefix) }) }
  );
  return (json.rows ?? []).map((r) => ({ date: r.keys[0], clicks: r.clicks, impressions: r.impressions, ctr: r.ctr, position: r.position })).sort((a, b) => a.date.localeCompare(b.date));
}

// Which pages Google shows for one exact search query.
export async function fetchKeywordPages(siteUrl: string, startDate: string, endDate: string, keyword: string, pagePathPrefix?: string, rowLimit = 5): Promise<DimensionRow[]> {
  const json = await gscFetch<{ rows?: Array<{ keys: string[]; clicks: number; impressions: number; ctr: number; position: number }> }>(
    `/sites/${encodeURIComponent(siteUrl)}/searchAnalytics/query`,
    { method: "POST", body: JSON.stringify({ startDate, endDate, dimensions: ["page"], rowLimit, ...keywordFilter(keyword, pagePathPrefix) }) }
  );
  return (json.rows ?? []).map((r) => ({ key: r.keys[0], clicks: r.clicks, impressions: r.impressions, ctr: r.ctr, position: r.position })).sort((a, b) => b.impressions - a.impressions);
}

// ---- Backlink Network indexing checks ---------------------------------------
export const SEARCH_CONSOLE_SA_EMAIL = SA_EMAIL ?? "";

// The property a domain was verified as: a Domain property, or (fallback) a URL-prefix one.
export async function resolveProperty(domain: string): Promise<string | null> {
  for (const p of [`sc-domain:${domain}`, `https://${domain}/`, `https://www.${domain}/`]) {
    try {
      await verifySiteAccess(p);
      return p;
    } catch {
      // try the next form
    }
  }
  return null;
}

export interface SitemapInfo {
  path: string;
  lastSubmitted: string | null;
  lastDownloaded: string | null;
  isPending: boolean;
  errors: number;
  warnings: number;
  urls: number | null;
}

export async function listSitemaps(siteUrl: string): Promise<SitemapInfo[]> {
  const json = await gscFetch<{ sitemap?: Array<{ path: string; lastSubmitted?: string; lastDownloaded?: string; isPending?: boolean; errors?: string; warnings?: string; contents?: { submitted?: string }[] }> }>(
    `/sites/${encodeURIComponent(siteUrl)}/sitemaps`
  );
  return (json.sitemap ?? []).map((s) => ({
    path: s.path,
    lastSubmitted: s.lastSubmitted ?? null,
    lastDownloaded: s.lastDownloaded ?? null,
    isPending: Boolean(s.isPending),
    errors: Number(s.errors) || 0,
    warnings: Number(s.warnings) || 0,
    urls: s.contents?.length ? s.contents.reduce((a, c) => a + (Number(c.submitted) || 0), 0) : null,
  }));
}

export interface InspectResult {
  verdict: string | null;
  coverageState: string | null;
  indexingState: string | null;
  lastCrawlTime: string | null;
  googleCanonical: string | null;
}

// Google's own answer for one URL (URL Inspection API; about 2,000 inspections a day per property).
export async function inspectUrl(siteUrl: string, url: string): Promise<InspectResult> {
  const token = await getAccessToken();
  const res = await fetch("https://searchconsole.googleapis.com/v1/urlInspection/index:inspect", {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify({ inspectionUrl: url, siteUrl, languageCode: "en-US" }),
  });
  if (!res.ok) throw new Error(`URL Inspection API ${res.status}: ${(await res.text()).slice(0, 300)}`);
  const j = (await res.json()) as { inspectionResult?: { indexStatusResult?: { verdict?: string; coverageState?: string; indexingState?: string; lastCrawlTime?: string; googleCanonical?: string } } };
  const r = j.inspectionResult?.indexStatusResult ?? {};
  return { verdict: r.verdict ?? null, coverageState: r.coverageState ?? null, indexingState: r.indexingState ?? null, lastCrawlTime: r.lastCrawlTime ?? null, googleCanonical: r.googleCanonical ?? null };
}

// Plain-words bucket for Google's coverage wording.
export function indexState(r: InspectResult): "indexed" | "crawled" | "discovered" | "unknown" | "other" {
  const c = (r.coverageState ?? "").toLowerCase();
  if (r.verdict === "PASS" || /^submitted and indexed|^indexed/.test(c)) return "indexed";
  if (c.includes("crawled")) return "crawled";
  if (c.includes("discovered")) return "discovered";
  if (c.includes("unknown to google")) return "unknown";
  return "other";
}
