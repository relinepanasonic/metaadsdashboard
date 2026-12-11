import { NextRequest, NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth/currentUser";
import { DNS_A, DNS_TARGET, adminDb, cleanHost, getHostedBlog, isHost, type BlogProfile } from "@/lib/services/clientBlog";

export const maxDuration = 30;

async function requireStaff() {
  const me = await getCurrentUser();
  return me && me.role !== "client" ? me : null;
}

const MIGRATION = "Run migration 0043_client_blogs.sql in the Supabase SQL Editor first.";
const needsMigration = (m: string) => /blog_mode|blog_site_id|kind|main_site_url|blog_profile|client_id/i.test(m);

// GET ?siteId=  -> the hosted blog of that website (or null) + the DNS record to add.
export async function GET(req: NextRequest) {
  if (!(await requireStaff())) return NextResponse.json({ ok: false, error: "Forbidden" }, { status: 403 });
  const siteId = req.nextUrl.searchParams.get("siteId");
  if (!siteId) return NextResponse.json({ ok: false, error: "Missing siteId" }, { status: 400 });
  const db = adminDb();
  if (!db) return NextResponse.json({ ok: false, error: "SUPABASE_SERVICE_ROLE_KEY is not configured" }, { status: 500 });
  const probe = await db.from("search_console_sites").select("blog_mode").eq("id", siteId).maybeSingle();
  if (probe.error) return NextResponse.json({ ok: false, needsMigration: needsMigration(probe.error.message), error: needsMigration(probe.error.message) ? MIGRATION : probe.error.message }, { status: needsMigration(probe.error.message) ? 400 : 500 });
  const blog = await getHostedBlog(siteId);
  let articles = 0;
  if (blog) {
    const { count } = await db.from("network_articles").select("id", { count: "exact", head: true }).eq("site_id", blog.id).eq("status", "published");
    articles = count ?? 0;
  }
  return NextResponse.json({ ok: true, blog, articles, dns: { type: "A", target: DNS_A, altType: "CNAME", altTarget: DNS_TARGET } });
}

interface SaveBody {
  siteId?: string;
  action?: "save" | "check-dns" | "disable" | "add-domain";
  host?: string;
  brand?: string;
  mainSiteUrl?: string;
  tagline?: string;
  description?: string;
  language?: string;
  accent?: string;
  secondary?: string;
  authorName?: string;
  authorBio?: string;
  contactEmail?: string;
  categories?: string[];
  profile?: BlogProfile;
}

const color = (v: string | undefined, fallback: string) => (v && /^#[0-9a-fA-F]{6}$/.test(v) ? v : fallback);
const url = (v: string | undefined) => (v && /^https?:\/\/\S+$/i.test(v.trim()) ? v.trim() : "");

export async function POST(req: NextRequest) {
  const me = await requireStaff();
  if (!me) return NextResponse.json({ ok: false, error: "Forbidden" }, { status: 403 });
  const db = adminDb();
  if (!db) return NextResponse.json({ ok: false, error: "SUPABASE_SERVICE_ROLE_KEY is not configured" }, { status: 500 });
  const b = (await req.json().catch(() => ({}))) as SaveBody;
  if (!b.siteId) return NextResponse.json({ ok: false, error: "Missing siteId" }, { status: 400 });

  const { data: site, error: siteErr } = await db.from("search_console_sites").select("id,label,client_id,domain").eq("id", b.siteId).maybeSingle();
  if (siteErr || !site) return NextResponse.json({ ok: false, error: siteErr?.message ?? "Website not found" }, { status: 404 });

  // ---- stop using the hosted blog (articles stay; the website goes back to the FTP publisher) ----
  if (b.action === "disable") {
    const { error } = await db.from("search_console_sites").update({ blog_mode: "ftp" }).eq("id", site.id);
    if (error) return NextResponse.json({ ok: false, error: error.message }, { status: 500 });
    return NextResponse.json({ ok: true });
  }

  // ---- attach the blog address to the publisher project on Vercel (no command line needed) ----
  if (b.action === "add-domain") {
    const blog = await getHostedBlog(site.id);
    if (!blog) return NextResponse.json({ ok: false, error: "Save the blog settings first." }, { status: 400 });
    const token = process.env.VERCEL_API_TOKEN;
    if (!token) {
      return NextResponse.json({ ok: true, state: "manual", message: `Automatic setup is not switched on. Ask the developer to run: vercel domains add ${blog.domain} --project publisher-web` });
    }
    const project = process.env.PUBLISHER_VERCEL_PROJECT_ID || "prj_cFOc898XUzncSb38rTjwc13m5TP7";
    const team = process.env.PUBLISHER_VERCEL_TEAM_ID || "team_ChCOaR3r6u6mSB4ov0Sp1hCY";
    const r = await fetch(`https://api.vercel.com/v10/projects/${project}/domains?teamId=${team}`, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: JSON.stringify({ name: blog.domain }),
    }).catch(() => null);
    const j = (await r?.json().catch(() => ({}))) as { error?: { code?: string; message?: string } };
    if (r && (r.ok || j.error?.code === "domain_already_in_use" || /already/i.test(j.error?.message ?? ""))) return NextResponse.json({ ok: true, state: "added", message: `${blog.domain} is attached to the publisher. It goes live as soon as the DNS record is in place.` });
    return NextResponse.json({ ok: false, error: j.error?.message || "Vercel did not accept the domain." }, { status: 502 });
  }

  // ---- is the DNS record in place and is our publisher answering on that host? ----
  if (b.action === "check-dns") {
    const blog = await getHostedBlog(site.id);
    if (!blog) return NextResponse.json({ ok: false, error: "Save the blog settings first." }, { status: 400 });
    const host = blog.domain;
    const dns = await fetch(`https://dns.google/resolve?name=${encodeURIComponent(host)}&type=CNAME`, { cache: "no-store" }).then((r) => r.json()).catch(() => null);
    const dnsA = await fetch(`https://dns.google/resolve?name=${encodeURIComponent(host)}&type=A`, { cache: "no-store" }).then((r) => r.json()).catch(() => null);
    const cname = ((dns?.Answer ?? []) as { type: number; data: string }[]).filter((a) => a.type === 5).map((a) => a.data.replace(/\.$/, ""));
    const ips = ((dnsA?.Answer ?? []) as { type: number; data: string }[]).filter((a) => a.type === 1).map((a) => a.data);
    if (!cname.length && !ips.length) {
      return NextResponse.json({ ok: true, state: "no-dns", message: `No DNS record for ${host} yet. Add: A  ${host.split(".")[0]}  →  ${DNS_A}  (or CNAME → ${DNS_TARGET})`, cname, ips });
    }
    let status = 0;
    let robots = "";
    try {
      const r = await fetch(`https://${host}/robots.txt`, { cache: "no-store", signal: AbortSignal.timeout(12000) });
      status = r.status;
      robots = (await r.text()).slice(0, 400);
    } catch {
      // not reachable yet (DNS still spreading, or no certificate yet)
    }
    if (status === 200 && robots.includes(`https://${host}/sitemap.xml`)) return NextResponse.json({ ok: true, state: "live", message: `${host} is live and served by the publisher.`, cname, ips });
    if (status === 404 || status === 0 || status === 403) {
      return NextResponse.json({ ok: true, state: "not-added", message: `The DNS record exists (${cname[0] ?? ips[0]}), but the publisher is not serving ${host} yet. The domain still has to be added to the publisher project on Vercel. Tell the developer to run: vercel domains add ${host} --project publisher-web  (or add it in Vercel → publisher-web → Settings → Domains).`, cname, ips });
    }
    return NextResponse.json({ ok: true, state: "unknown", message: `${host} answered with status ${status}, but not as the publisher. Check the DNS target is ${DNS_TARGET}.`, cname, ips });
  }

  // ---- save the blog (creates it the first time) ----
  const host = cleanHost(b.host ?? "");
  if (!isHost(host)) return NextResponse.json({ ok: false, error: "Enter the blog address, for example blog.client.com" }, { status: 400 });
  if (host.split(".").length < 3) return NextResponse.json({ ok: false, error: "Use a subdomain such as blog.client.com. The main domain stays with the client's website." }, { status: 400 });
  if (!b.brand?.trim()) return NextResponse.json({ ok: false, error: "Brand name is required" }, { status: 400 });
  const categories = (b.categories ?? []).map((c) => c.trim()).filter(Boolean).slice(0, 8);
  if (categories.length === 0) return NextResponse.json({ ok: false, error: "Add at least one category" }, { status: 400 });

  const existing = await getHostedBlog(site.id);
  const profile: BlogProfile = {
    audience: b.profile?.audience?.trim() || undefined,
    voice: b.profile?.voice?.trim() || undefined,
    services: b.profile?.services?.trim() || undefined,
    avoid: b.profile?.avoid?.trim() || undefined,
    cta_label: b.profile?.cta_label?.trim() || undefined,
    cta_url: url(b.profile?.cta_url) || undefined,
    author_role: b.profile?.author_role?.trim() || undefined,
    internal_links: (b.profile?.internal_links ?? []).filter((l) => l && l.label?.trim() && url(l.url)).map((l) => ({ label: l.label.trim(), url: url(l.url) })).slice(0, 8),
  };
  const fields = {
    domain: host,
    brand_name: b.brand.trim(),
    tagline: (b.tagline ?? "").trim(),
    description: (b.description ?? "").trim(),
    niche: "general",
    language: b.language === "en" ? "en" : "id",
    template: "minimal",
    accent_color: color(b.accent, "#2563eb"),
    secondary_color: color(b.secondary, "#0f172a"),
    author_name: (b.authorName ?? "").trim() || `Tim ${b.brand.trim()}`,
    author_bio: (b.authorBio ?? "").trim() || `Tim ${b.brand.trim()} menulis panduan praktis berdasarkan pengalaman melayani pelanggan.`,
    contact_email: (b.contactEmail ?? "").trim() || "redaksi@example.com",
    categories,
    kind: "client",
    client_id: site.client_id ?? null,
    main_site_url: url(b.mainSiteUrl) || null,
    blog_profile: profile,
    is_active: true,
    autopilot_enabled: false, // the 15-site network warm-up must never touch a client's blog
    updated_at: new Date().toISOString(),
  };

  let blogId = existing?.id;
  if (blogId) {
    const { error } = await db.from("network_sites").update(fields).eq("id", blogId);
    if (error) return NextResponse.json({ ok: false, error: needsMigration(error.message) ? MIGRATION : /duplicate|unique/i.test(error.message) ? `${host} is already used by another blog.` : error.message }, { status: 500 });
  } else {
    const { data, error } = await db.from("network_sites").insert(fields).select("id").single();
    if (error || !data) return NextResponse.json({ ok: false, error: error && needsMigration(error.message) ? MIGRATION : error && /duplicate|unique/i.test(error.message) ? `${host} is already used by another blog.` : error?.message ?? "Could not save" }, { status: 500 });
    blogId = data.id as string;
  }
  const { error: linkErr } = await db.from("search_console_sites").update({ blog_mode: "hosted", blog_site_id: blogId }).eq("id", site.id);
  if (linkErr) return NextResponse.json({ ok: false, error: needsMigration(linkErr.message) ? MIGRATION : linkErr.message }, { status: 500 });

  return NextResponse.json({ ok: true, blog: await getHostedBlog(site.id), dns: { type: "A", target: DNS_A, altType: "CNAME", altTarget: DNS_TARGET } });
}
