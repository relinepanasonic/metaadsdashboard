import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/supabase/db";
import { getCurrentUser } from "@/lib/auth/currentUser";
import { aiComplete, parseJsonAnswer } from "@/lib/services/ai";
import type { Decoded } from "@/lib/radar/decode";
import type { ShootScript } from "@/lib/radar/topics";

export const maxDuration = 120;

const WINNER = 1.5; // beat that account's usual by at least this much
const staff = async () => { const me = await getCurrentUser(); return me && me.role !== "client" ? me : null; };
const fail = (error: string, status = 400) => NextResponse.json({ ok: false, error }, { status });
const needsMigration = (m: string) => /radar_scripts|topic|schema cache|does not exist/i.test(m);
const MIGRATION = "Run supabase/migrations/0049_topic_bank.sql in Supabase first.";

const winners = (accountId: string) =>
  db!.from("radar_reels").select("id,handle,caption,permalink,views,outlier,posted_at,decode,topic").eq("account_id", accountId)
    .gte("outlier", WINNER).gte("posted_at", new Date(Date.now() - 120 * 86_400_000).toISOString())
    .order("outlier", { ascending: false }).limit(150);

export async function GET(req: NextRequest) {
  if (!(await staff())) return fail("Forbidden", 403);
  if (!db) return fail("Database not configured", 500);
  const accountId = req.nextUrl.searchParams.get("accountId");
  if (!accountId) return fail("accountId is required");
  const [reels, scripts] = await Promise.all([
    winners(accountId),
    db.from("radar_scripts").select("id,topic,data,created_at").eq("account_id", accountId).order("created_at", { ascending: false }).limit(30),
  ]);
  const error = reels.error?.message ?? scripts.error?.message;
  if (error) return fail(needsMigration(error) ? MIGRATION : error, 500);
  return NextResponse.json({
    ok: true,
    reels: (reels.data ?? []).map(({ decode, ...r }) => ({ ...r, hookType: (decode as Decoded | null)?.hookType ?? "" })),
    scripts: scripts.data ?? [],
  });
}

// { action: "group", accountId } -> give every winner without a topic one.
// { action: "script", accountId, topic? | reelId?, direction? } -> write a script to film.
export async function POST(req: NextRequest) {
  const me = await staff();
  if (!me) return fail("Forbidden", 403);
  if (!db) return fail("Database not configured", 500);
  const b = (await req.json().catch(() => ({}))) as { action?: string; accountId?: string; topic?: string; reelId?: string; direction?: string };
  if (!b.accountId) return fail("accountId is required");
  const { data: cfg } = await db.from("radar_accounts").select("niche").eq("account_id", b.accountId).maybeSingle();
  const all = await winners(b.accountId);
  if (all.error) return fail(needsMigration(all.error.message) ? MIGRATION : all.error.message, 500);
  const rows = all.data ?? [];

  try {
    if (b.action === "group") {
      const todo = rows.filter((r) => !r.topic).slice(0, 80);
      if (!todo.length) return NextResponse.json({ ok: true, grouped: 0 });
      const known = [...new Set(rows.map((r) => r.topic).filter(Boolean))];
      const answer = await aiComplete({
        system: "Kamu mengelompokkan konten short-form berdasarkan topik. Jawab hanya dengan satu objek JSON.",
        user: `Niche: ${cfg?.niche || "(belum diisi)"}\nTopik yang sudah ada (pakai ulang kalau cocok): ${known.join("; ") || "belum ada"}\n\nBeri satu topik untuk tiap Reel. Topik = 2 sampai 5 kata, cukup umum supaya beberapa Reel bisa berkumpul (targetkan 5 sampai 12 topik seluruhnya).\n\n${todo.map((r, i) => `${i}. ${String(r.caption ?? "").replace(/\s+/g, " ").slice(0, 220) || "(tanpa caption)"}`).join("\n")}\n\nFormat: {"items":[{"i":0,"topic":"..."}]}`,
        maxTokens: 3000,
        claudeModel: "claude-haiku-4-5-20251001",
      });
      const items = parseJsonAnswer<{ items?: { i: number; topic: string }[] }>(answer.text).items ?? [];
      let grouped = 0;
      for (const it of items) {
        const reel = todo[it.i];
        const topic = String(it.topic ?? "").trim().slice(0, 60);
        if (!reel || !topic) continue;
        const { error } = await db.from("radar_reels").update({ topic }).eq("id", reel.id);
        if (!error) grouped++;
      }
      if (!grouped) return fail("The model did not return usable topics. Try again.", 500);
      return NextResponse.json({ ok: true, grouped });
    }

    if (b.action === "script") {
      const examples = b.reelId ? rows.filter((r) => r.id === b.reelId) : rows.filter((r) => r.topic === b.topic).slice(0, 3);
      if (!examples.length) return fail("No winning Reel found for that.");
      const sources = examples.map((r, i) => {
        const d = r.decode as Decoded | null;
        return `Contoh ${i + 1} (@${r.handle}, ${r.outlier}x dari biasanya):\nCaption: ${String(r.caption ?? "").slice(0, 400)}${d ? `\nRumus hook: ${d.hookType}\n3 detik pertama: ${d.firstThreeSeconds}\nStruktur: ${d.structure}\nPola: ${d.pattern}${d.transcript && !/^tidak tersedia/i.test(d.transcript) ? `\nTranskrip: ${d.transcript.slice(0, 900)}` : ""}` : ""}`;
      }).join("\n\n");
      const answer = await aiComplete({
        system: "Kamu penulis skrip video pendek berbahasa Indonesia yang akan difilmkan orang sungguhan dengan HP. Jawab hanya dengan satu objek JSON.",
        user: `Bisnis/niche kami: ${cfg?.niche || "(belum diisi)"}\n${b.topic ? `Topik: ${b.topic}\n` : ""}${b.direction ? `Arahan: ${String(b.direction).slice(0, 500)}\n` : ""}\n${sources}\n\nTulis SATU skrip baru untuk bisnis kami. Tiru rumus hook dan struktur contoh, tetapi jangan menyalin kalimat atau ide spesifiknya. Jangan mengarang harga, angka, atau janji hasil; tulis [isi harga] jika perlu. Bahasa lisan yang natural, adegan mudah difilmkan, 20 sampai 45 detik.\nFormat: {"title":"","hook":"","duration":"","scenes":[{"time":"0-3s","shot":"apa yang direkam","say":"kalimat yang diucapkan","text":"teks di layar"}],"cta":"","caption":"caption + hashtag","tips":""}`,
        maxTokens: 3000,
        claudeModel: "claude-sonnet-5",
      });
      const s = parseJsonAnswer<ShootScript>(answer.text);
      if (!s.title || !Array.isArray(s.scenes) || !s.scenes.length) return fail("The model did not return a usable script. Try again.", 500);
      const { error } = await db.from("radar_scripts").insert({ account_id: b.accountId, topic: b.topic ?? examples[0].topic ?? null, reel_id: b.reelId ?? null, data: s, created_by: me.username });
      if (error) return fail(needsMigration(error.message) ? MIGRATION : error.message, 500);
      return NextResponse.json({ ok: true });
    }
    return fail("Unknown action");
  } catch (e) {
    return fail(e instanceof Error ? e.message : String(e), 500);
  }
}

export async function DELETE(req: NextRequest) {
  if (!(await staff())) return fail("Forbidden", 403);
  if (!db) return fail("Database not configured", 500);
  const id = req.nextUrl.searchParams.get("id");
  if (!id) return fail("id is required");
  const { error } = await db.from("radar_scripts").delete().eq("id", id);
  return error ? fail(error.message, 500) : NextResponse.json({ ok: true });
}
