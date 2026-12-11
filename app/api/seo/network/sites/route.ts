import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { getCurrentUser } from "@/lib/auth/currentUser";

function adminDb() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return null;
  return createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
}

async function requireStaff() {
  const me = await getCurrentUser();
  return me && me.role !== "client" ? me : null;
}

function cleanDomain(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/^https?:\/\//, "")
    .replace(/^www\./, "")
    .replace(/\/.*$/, "");
}

export async function GET() {
  if (!(await requireStaff())) return NextResponse.json({ ok: false, error: "Forbidden" }, { status: 403 });
  const db = adminDb();
  if (!db) return NextResponse.json({ ok: false, error: "SUPABASE_SERVICE_ROLE_KEY is not configured" }, { status: 500 });

  const [sitesRes, articlesRes, backlinksRes] = await Promise.all([
    db.from("network_sites").select("*").order("created_at", { ascending: false }),
    db
      .from("network_articles")
      .select("id,site_id,slug,title,category,status,published_at")
      .order("published_at", { ascending: false })
      .limit(100),
    db
      .from("network_backlinks")
      .select("id,site_id,article_id,client_name,target_url,anchor_text,rel_attr,created_at")
      .order("created_at", { ascending: false })
      .limit(200),
  ]);

  if (sitesRes.error) {
    return NextResponse.json({ ok: false, error: sitesRes.error.message }, { status: 500 });
  }

  const sites = (sitesRes.data ?? []).filter((s) => (s as { kind?: string }).kind !== "client");
  const articles = articlesRes.data ?? [];
  const backlinks = backlinksRes.data ?? [];

  const articleCountBySite: Record<string, number> = {};
  const articleMap = new Map<string, { title: string; slug: string; site_id: string }>();
  for (const a of articles) {
    articleCountBySite[a.site_id] = (articleCountBySite[a.site_id] ?? 0) + 1;
    articleMap.set(a.id, { title: a.title, slug: a.slug, site_id: a.site_id });
  }

  const backlinkCountBySite: Record<string, number> = {};
  const siteMap = new Map<string, { domain: string; brand_name: string }>();
  for (const s of sites) siteMap.set(s.id, { domain: s.domain, brand_name: s.brand_name });
  for (const b of backlinks) {
    backlinkCountBySite[b.site_id] = (backlinkCountBySite[b.site_id] ?? 0) + 1;
  }

  return NextResponse.json({
    ok: true,
    sites: sites.map((s) => ({
      ...s,
      article_count: articleCountBySite[s.id] ?? 0,
      backlink_count: backlinkCountBySite[s.id] ?? 0,
    })),
    articles: articles.slice(0, 30).map((a) => ({
      ...a,
      domain: siteMap.get(a.site_id)?.domain ?? "",
      brand_name: siteMap.get(a.site_id)?.brand_name ?? "",
    })),
    backlinks: backlinks.map((b) => {
      const art = articleMap.get(b.article_id);
      const site = siteMap.get(b.site_id);
      return {
        ...b,
        domain: site?.domain ?? "",
        brand_name: site?.brand_name ?? "",
        article_title: art?.title ?? "",
        article_slug: art?.slug ?? "",
      };
    }),
  });
}

export async function POST(req: NextRequest) {
  if (!(await requireStaff())) return NextResponse.json({ ok: false, error: "Forbidden" }, { status: 403 });
  const db = adminDb();
  if (!db) return NextResponse.json({ ok: false, error: "SUPABASE_SERVICE_ROLE_KEY is not configured" }, { status: 500 });

  const body = (await req.json().catch(() => ({}))) as {
    domain?: string;
    brand_name?: string;
    tagline?: string;
    description?: string;
    niche?: string;
    language?: string;
    template?: string;
    accent_color?: string;
    secondary_color?: string;
    author_name?: string;
    contact_email?: string;
    categories?: string[];
    warmup_days?: number;
  };

  const domain = cleanDomain(body.domain ?? "");
  const brandName = (body.brand_name ?? "").trim();
  if (!domain || !domain.includes(".")) {
    return NextResponse.json({ ok: false, error: "Enter a valid domain (e.g. wawasanbisnis.my.id)" }, { status: 400 });
  }
  if (!brandName) {
    return NextResponse.json({ ok: false, error: "Brand name is required" }, { status: 400 });
  }

  const warmupDays = Number(body.warmup_days ?? 0);
  const warmupUntil = warmupDays > 0 ? new Date(Date.now() + warmupDays * 86_400_000).toISOString() : null;

  const { data, error } = await db
    .from("network_sites")
    .insert({
      domain,
      brand_name: brandName,
      tagline: (body.tagline ?? "").trim(),
      description: (body.description ?? "").trim(),
      niche: (body.niche ?? "general").trim(),
      language: body.language === "en" ? "en" : "id",
      template: ["newsroom", "magazine", "minimal", "guide"].includes(body.template ?? "") ? body.template : "newsroom",
      accent_color: body.accent_color || "#0f766e",
      secondary_color: body.secondary_color || "#0f172a",
      author_name: (body.author_name ?? "Tim Redaksi").trim() || "Tim Redaksi",
      contact_email: (body.contact_email ?? `redaksi@${domain}`).trim(),
      categories: Array.isArray(body.categories) && body.categories.length > 0 ? body.categories : ["Berita", "Panduan", "Analisis", "Tips"],
      warmup_until: warmupUntil,
      is_active: true,
    })
    .select("*")
    .single();

  if (error) {
    return NextResponse.json({ ok: false, error: error.message }, { status: 400 });
  }

  return NextResponse.json({ ok: true, site: data });
}

export async function PATCH(req: NextRequest) {
  if (!(await requireStaff())) return NextResponse.json({ ok: false, error: "Forbidden" }, { status: 403 });
  const db = adminDb();
  if (!db) return NextResponse.json({ ok: false, error: "SUPABASE_SERVICE_ROLE_KEY is not configured" }, { status: 500 });

  const body = (await req.json().catch(() => ({}))) as {
    id?: string;
    domain?: string;
    brand_name?: string;
    tagline?: string;
    niche?: string;
    template?: string;
    accent_color?: string;
    author_name?: string;
    contact_email?: string;
    is_active?: boolean;
    autopilot_enabled?: boolean;
    warmup_until?: string | null;
  };

  if (!body.id) return NextResponse.json({ ok: false, error: "Missing site id" }, { status: 400 });

  const patch: Record<string, unknown> = { updated_at: new Date().toISOString() };
  if (body.domain !== undefined) {
    const d = cleanDomain(body.domain);
    if (!d || !d.includes(".")) return NextResponse.json({ ok: false, error: "Invalid domain" }, { status: 400 });
    patch.domain = d;
  }
  if (body.brand_name !== undefined) patch.brand_name = body.brand_name.trim();
  if (body.tagline !== undefined) patch.tagline = body.tagline.trim();
  if (body.niche !== undefined) patch.niche = body.niche.trim();
  if (body.template && ["newsroom", "magazine", "minimal", "guide"].includes(body.template)) patch.template = body.template;
  if (body.accent_color) patch.accent_color = body.accent_color;
  if (body.author_name !== undefined) patch.author_name = body.author_name.trim();
  if (body.contact_email !== undefined) patch.contact_email = body.contact_email.trim();
  if (typeof body.is_active === "boolean") patch.is_active = body.is_active;
  if (typeof body.autopilot_enabled === "boolean") patch.autopilot_enabled = body.autopilot_enabled;
  if (body.warmup_until !== undefined) patch.warmup_until = body.warmup_until;

  const { data, error } = await db.from("network_sites").update(patch).eq("id", body.id).select("*").single();
  if (error) return NextResponse.json({ ok: false, error: error.message }, { status: 400 });

  return NextResponse.json({ ok: true, site: data });
}

export async function DELETE(req: NextRequest) {
  if (!(await requireStaff())) return NextResponse.json({ ok: false, error: "Forbidden" }, { status: 403 });
  const db = adminDb();
  if (!db) return NextResponse.json({ ok: false, error: "SUPABASE_SERVICE_ROLE_KEY is not configured" }, { status: 500 });

  const id = req.nextUrl.searchParams.get("id");
  if (!id) return NextResponse.json({ ok: false, error: "Missing site id" }, { status: 400 });

  const { error } = await db.from("network_sites").delete().eq("id", id);
  if (error) return NextResponse.json({ ok: false, error: error.message }, { status: 400 });

  return NextResponse.json({ ok: true });
}
