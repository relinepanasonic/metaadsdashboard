// The printable report (Bahasa Indonesia). Everything read from the audited website is escaped.
import type { Audit, Owner } from "@/lib/services/siteAudit";

const esc = (s: string) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
const WHO: Record<Owner, string> = { developer: "Developer website", tim: "Tim kami", klien: "Klien" };
const tone = (ratio: number) => (ratio >= 0.8 ? "#15803d" : ratio >= 0.55 ? "#b45309" : "#b91c1c");

export function reportHtml(a: Audit): string {
  const date = new Date(a.checkedAt).toLocaleDateString("id-ID", { day: "numeric", month: "long", year: "numeric", timeZone: "Asia/Jakarta" });
  const verdict = a.score >= 80 ? "Fondasi SEO sudah baik" : a.score >= 55 ? "Ada dasar yang baik, tetapi banyak yang perlu diperbaiki" : "Perlu perbaikan besar";
  const top = [...a.findings].sort((x, y) => y.lost - x.lost).slice(0, 3);
  const months = ["Bulan 1: perbaikan dasar", "Bulan 2: isi dan struktur", "Bulan 3: pertumbuhan"];
  const extra = ["Daftarkan website di Google Search Console dan lengkapi Google Business Profile tiap cabang.", "Minta ulasan pelanggan secara rutin di Google Business Profile.", "Audit ulang untuk membandingkan skor sebelum dan sesudah."];
  return `<!doctype html><html lang="id"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Audit SEO ${esc(a.domain)}</title><style>
*{box-sizing:border-box}body{font:14px/1.55 system-ui,"Segoe UI",sans-serif;color:#0f172a;background:#fff;margin:0;padding:32px;max-width:860px;margin-inline:auto}
h1{font-size:24px;margin:0}h2{font-size:17px;margin:28px 0 10px;border-bottom:2px solid #e2e8f0;padding-bottom:6px}
.muted{color:#64748b;font-size:12px}.score{display:flex;gap:20px;align-items:center;margin:20px 0;flex-wrap:wrap}
.big{font-size:52px;font-weight:800;line-height:1}.cat{border:1px solid #e2e8f0;border-radius:8px;padding:8px 14px;min-width:130px}.cat b{font-size:20px}
table{width:100%;border-collapse:collapse;font-size:13px}th,td{text-align:left;padding:7px 8px;border-bottom:1px solid #e2e8f0;vertical-align:top;overflow-wrap:anywhere}th{font-size:11px;text-transform:uppercase;color:#64748b}
.f{border:1px solid #e2e8f0;border-left:4px solid #b45309;border-radius:8px;padding:12px 14px;margin-bottom:10px;break-inside:avoid}.f h3{font-size:14px;margin:0 0 4px}.f p{margin:2px 0}
.tag{display:inline-block;font-size:11px;background:#f1f5f9;border-radius:99px;padding:1px 9px;margin-right:6px;color:#334155}
@media print{body{padding:0}h2{break-after:avoid}}
</style></head><body>
<div class="muted">Laporan Audit SEO Website · ${esc(date)}</div><h1>${esc(a.domain)}</h1>
<div class="score"><div><div class="big" style="color:${tone(a.score / 100)}">${a.score}</div><div class="muted">dari 100</div></div>
${a.categories.map((c) => `<div class="cat"><div class="muted">${esc(c.name)}</div><b style="color:${tone(c.max ? c.score / c.max : 1)}">${c.score}</b> / ${c.max}</div>`).join("")}</div>
<p><b>${verdict}.</b> ${top.length ? `Tiga hal yang paling berpengaruh: ${top.map((f) => esc(f.title.toLowerCase())).join("; ")}.` : ""}</p>
<table>${a.facts.map((f) => `<tr><td class="muted">${esc(f.label)}</td><td>${esc(f.value)}</td></tr>`).join("")}</table>
<h2>Temuan (${a.findings.length})</h2>
${[...a.findings].sort((x, y) => y.lost - x.lost).map((f) => `<div class="f" style="border-left-color:${f.lost >= 5 ? "#b91c1c" : "#b45309"}"><h3>${esc(f.title)}</h3><p><span class="tag">${esc(f.category)}</span><span class="tag">${WHO[f.owner]}</span><span class="tag">${f.lost ? `−${f.lost} poin` : "keamanan"}</span></p>${f.detail ? `<p><b>${esc(f.detail)}</b></p>` : ""}<p>${esc(f.why)}</p><p><b>Perbaikan:</b> ${esc(f.fix)}</p>${f.pages?.length ? `<p class="muted">${f.pages.map(esc).join(" · ")}</p>` : ""}</div>`).join("") || "<p>Tidak ada masalah yang ditemukan.</p>"}
<h2>Rencana 3 bulan</h2>
${months.map((m, i) => `<h3>${m}</h3><table><tr><th>Pekerjaan</th><th style="width:150px">Dikerjakan oleh</th></tr>${a.findings.filter((f) => f.month === i + 1).map((f) => `<tr><td>${esc(f.fix)}</td><td>${WHO[f.owner]}</td></tr>`).join("")}<tr><td>${extra[i]}</td><td>Tim kami</td></tr></table>`).join("")}
<h2>Yang sudah baik</h2><p>${a.passed.map((p) => `✓ ${esc(p)}`).join("<br>")}</p>
<h2>Halaman yang diperiksa</h2><table><tr><th>Halaman</th><th>Judul</th><th>Kata</th></tr>${a.pages.map((p) => `<tr><td>${esc(new URL(p.url).pathname)}</td><td>${esc(p.title || "(kosong)")}</td><td>${p.words}</td></tr>`).join("")}</table>
<p class="muted">Audit dilakukan dari luar website, tanpa akses ke server atau data pengunjung. Jumlah kata tidak termasuk menu dan footer. Laporan ini belum mencakup peringkat kata kunci, pesaing, dan posisi Google Maps.</p>
</body></html>`;
}
