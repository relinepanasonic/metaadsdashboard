import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { getCurrentUser } from "@/lib/auth/currentUser";

export const maxDuration = 60;

function adminDb() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return null;
  return createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
}

function normUrl(u: string): string {
  return u.trim().toLowerCase().replace(/\/+$/, "");
}

function inspectHtmlForLink(html: string, targetUrl: string): { found: boolean; actualRel: "dofollow" | "nofollow" | "sponsored" | null } {
  const want = normUrl(targetUrl);
  const anchorRegex = /<a\s+([^>]+)>/gi;
  let m: RegExpExecArray | null;
  while ((m = anchorRegex.exec(html))) {
    const attrs = m[1];
    const hrefMatch = attrs.match(/\bhref\s*=\s*(?:"([^"]+)"|'([^']+)')/i);
    const href = hrefMatch ? normUrl(hrefMatch[1] || hrefMatch[2] || "") : "";
    if (!href) continue;
    if (href === want || href.startsWith(want + "?") || href.startsWith(want + "#")) {
      const relMatch = attrs.match(/\brel\s*=\s*(?:"([^"]*)"|'([^']*)')/i);
      const relVal = (relMatch ? relMatch[1] || relMatch[2] || "" : "").toLowerCase();
      if (/\bsponsored\b/.test(relVal)) return { found: true, actualRel: "sponsored" };
      if (/\bnofollow\b/.test(relVal)) return { found: true, actualRel: "nofollow" };
      return { found: true, actualRel: "dofollow" };
    }
  }
  return { found: false, actualRel: null };
}

export async function POST(req: NextRequest) {
  const me = await getCurrentUser();
  if (!me || me.role === "client") {
    return NextResponse.json({ ok: false, error: "Forbidden" }, { status: 403 });
  }

  const db = adminDb();
  if (!db) return NextResponse.json({ ok: false, error: "SUPABASE_SERVICE_ROLE_KEY not configured" }, { status: 500 });

  const body = (await req.json().catch(() => ({}))) as { ids?: string[] };

  let q = db
    .from("network_backlinks")
    .select("id,site_id,article_id,target_url,rel_attr")
    .order("created_at", { ascending: false })
    .limit(30);

  if (Array.isArray(body.ids) && body.ids.length > 0) {
    q = q.in("id", body.ids.slice(0, 30));
  }

  const { data: rows, error } = await q;
  if (error) return NextResponse.json({ ok: false, error: error.message }, { status: 500 });
  if (!rows || rows.length === 0) return NextResponse.json({ ok: true, results: {} });

  const siteIds = [...new Set(rows.map((r) => r.site_id))];
  const articleIds = [...new Set(rows.map((r) => r.article_id))];

  const [sitesRes, articlesRes] = await Promise.all([
    db.from("network_sites").select("id,domain").in("id", siteIds),
    db.from("network_articles").select("id,slug").in("id", articleIds),
  ]);

  const domainMap = new Map((sitesRes.data ?? []).map((s) => [s.id as string, s.domain as string]));
  const slugMap = new Map((articlesRes.data ?? []).map((a) => [a.id as string, a.slug as string]));

  const results: Record<
    string,
    { httpStatus: number; found: boolean; actualRel: "dofollow" | "nofollow" | "sponsored" | null; checkedAt: string; error?: string }
  > = {};

  await Promise.all(
    rows.map(async (r) => {
      const domain = domainMap.get(r.site_id);
      const slug = slugMap.get(r.article_id);
      const checkedAt = new Date().toISOString();
      if (!domain || !slug) {
        results[r.id] = { httpStatus: 0, found: false, actualRel: null, checkedAt, error: "Missing site or slug" };
        return;
      }
      const pageUrl = `https://${domain}/artikel/${slug}`;
      try {
        const res = await fetch(pageUrl, {
          signal: AbortSignal.timeout(8000),
          headers: { "User-Agent": "RelineBacklinkVerifier/1.0" },
          cache: "no-store",
        });
        const html = res.ok ? await res.text() : "";
        const check = res.ok ? inspectHtmlForLink(html, r.target_url) : { found: false, actualRel: null };
        results[r.id] = {
          httpStatus: res.status,
          found: check.found,
          actualRel: check.actualRel,
          checkedAt,
        };
      } catch (e) {
        results[r.id] = {
          httpStatus: 0,
          found: false,
          actualRel: null,
          checkedAt,
          error: (e as Error).message.slice(0, 80),
        };
      }
    })
  );

  return NextResponse.json({ ok: true, results });
}
