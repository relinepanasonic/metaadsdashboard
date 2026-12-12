import { NextRequest, NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth/currentUser";
import { aiComplete, parseJsonAnswer } from "@/lib/services/ai";

export const maxDuration = 60;

// POST { about, domain, keywords: string[] } -> { unrelated: string[] }
// Asks the AI which competitor keywords have nothing to do with what this website sells.
export async function POST(req: NextRequest) {
  const me = await getCurrentUser();
  if (!me || me.role === "client") return NextResponse.json({ ok: false, error: "Forbidden" }, { status: 403 });
  const b = (await req.json().catch(() => ({}))) as { about?: string; domain?: string; keywords?: string[] };
  const keywords = (b.keywords ?? []).map((k) => String(k).trim()).filter(Boolean).slice(0, 150);
  const about = (b.about ?? "").trim().slice(0, 600);
  if (!keywords.length) return NextResponse.json({ ok: true, unrelated: [] });
  if (!about) return NextResponse.json({ ok: false, error: "Describe what this website sells first." }, { status: 400 });
  try {
    const list = keywords.map((k, i) => `${i + 1}. ${k}`).join("\n");
    const a = await aiComplete({
      system: `You clean keyword lists for an SEO team. The website sells: "${about}"${b.domain ? ` (${b.domain})` : ""}. A keyword is RELATED if a person searching it could plausibly become a customer, or is looking for information that this business could answer with a useful page (the product, its category, brands it sells, how to choose or use it, local or buying intent). It is UNRELATED if it is about a different industry or topic (gambling, banking, games, adult, random brand names, apps, news, etc.) or is just a competitor's brand name that does not fit. When unsure, keep it. Answer with one JSON object and nothing else.`,
      user: `Keywords:\n${list}\n\nReturn {"unrelated": [numbers of the unrelated keywords]}`,
      maxTokens: 800,
      claudeModel: "claude-haiku-4-5-20251001",
      adaptiveThinking: false,
    });
    const j = parseJsonAnswer<{ unrelated?: number[] }>(a.text);
    const idx = Array.isArray(j.unrelated) ? j.unrelated.map(Number).filter((n) => Number.isInteger(n) && n >= 1 && n <= keywords.length) : [];
    return NextResponse.json({ ok: true, unrelated: idx.map((n) => keywords[n - 1]) });
  } catch (e) {
    return NextResponse.json({ ok: false, error: (e as Error).message }, { status: 500 });
  }
}
