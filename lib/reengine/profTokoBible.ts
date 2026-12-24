// Series Bible for Professor Toko Online: Prof Herlan (main) and Prof Nico. Looks taken from their own photos,
// brand facts from the company deck (March 2026). Everything can be edited in the app.

import { LITE_BIBLE } from "./liteBible";
import type { SeriesBible, BibleProduct } from "./types";

const service = (key: string, name: string, claims: string): BibleProduct => ({
  key, name, claims, source: "Professor Toko Online deck, Mar 2026", note: "Service, not a physical product", usable: true,
  profile: `SERVICE: ${name} by Professor Toko Online. No physical object; show it as a laptop or phone screen with a simple sales dashboard.`,
});

export const PROF_TOKO_BIBLE: SeriesBible = {
  ...LITE_BIBLE,
  seriesName: "Professor Toko Online",
  hostName: "Prof Herlan",
  lite: false,
  host: "MAIN CHARACTER — PROF HERLAN: match the attached reference photo named PROF HERLAN exactly. Indonesian man in his early-to-mid thirties, round friendly face, warm light-tan skin, narrow eyes that curve when he smiles, wide open smile. Short black hair, faded sides, top swept to one side. Clean shaven, no glasses, medium solid build. Natural skin texture with visible pores, do not over-smooth.",
  location: "LOCATION — the Professor Toko Online studio office: a tidy desk with a laptop showing a sales chart, a phone on a stand, shelves of parcels and packing material, light grey wall, navy blue and gold accents. Soft daylight. The same room in every video.",
  hostVoice: "PROF HERLAN's VOICE: Indonesian man, energetic and warm, confident like a friendly lecturer. Casual Bahasa Indonesia, talks straight to online sellers, never hard-selling.",
  taglines: { main: "Toko Online Boncos Terus?", long: "Professor Toko Online. Kami diagnosa penyebabnya dan racik strateginya.", signoff: "" },
  outfits: [
    { key: "denim_signature", label: "Signature denim jacket", text: "Prof Herlan: dark navy denim jacket with 'Herlan' embroidered in white on the chest and a small navy-and-gold shield pin, over a white t-shirt. Prof Nico: navy polo shirt, silver wristwatch" },
    { key: "casual", label: "Casual", text: "Prof Herlan: loose olive-khaki crew-neck t-shirt. Prof Nico: navy polo shirt, silver wristwatch" },
  ],
  products: [
    service("optimasi_shopee", "Optimasi Shopee", "Merapikan etalase, riset kata kunci, mengelola iklan harian, manajemen produk dan laporan. Seller fokus urus stok dan kiriman."),
    service("new_store", "Paket New Store", "Untuk toko baru Shopee / TikTok: foto produk, optimasi, dan laporan."),
    service("tiktok_tokped", "Optimasi TikTok dan Tokopedia", "Optimasi toko plus konten video: ide, skrip, syuting, editing."),
    service("meta_ads", "Meta Ads", "Merancang dan mengelola iklan di Facebook dan Instagram. Budget iklan terpisah."),
  ],
  guests: [
    {
      key: "nico",
      name: "Prof Nico",
      role: "partner Prof Herlan; membawa pertanyaan atau masalah seller, atau menambah penjelasan",
      profile: "PROF NICO: match the attached reference photo named PROF NICO exactly. Indonesian man in his forties, oval face, warm tan skin, short black hair receding at the temples and neatly combed, clean shaven, calm genuine smile, slim-to-medium build. CLEARLY a different person from Prof Herlan: older, longer face, higher hairline.",
      voice: "PROF NICO's VOICE: Indonesian man, calm and measured, deeper and slower than Prof Herlan, dry sense of humour. Casual Bahasa Indonesia.",
    },
  ],
  blocks: {
    ...LITE_BIBLE.blocks,
    identityLock: "IDENTITY LOCK: {HOST} and {GUESTS} are different people with their own face, hair, age and clothing. Never swap or blend their features.",
    mood: "MOOD — friendly, practical and a little funny, like two mentors helping a seller. Brand safe: no fear framing, no competitor mentions, no promised sales numbers.",
    referenceNote: "REFERENCE: attach one clear photo of each character who appears (PROF HERLAN, PROF NICO).",
    mandatory: "MANDATORY: the characters clearly say the service or topic name in the dialogue: {SPOKEN_NAMES}.",
    multiCharNote: "TWO CHARACTERS: only one person speaks at a time; the other keeps the mouth closed and reacts with eyes and small nods.",
  },
  rules: [
    "Prof Herlan dan Prof Nico tampil bersama di setiap konten (guest wajib: nico).",
    "Niche: seller online (Shopee, TikTok Shop, Tokopedia, Meta Ads): iklan boncos, etalase, stok, admin, pesanan.",
    "Jangan menjanjikan angka penjualan, ROAS, atau keuntungan. Jangan sebut harga paket kecuali diminta.",
    ...LITE_BIBLE.rules,
  ],
};
