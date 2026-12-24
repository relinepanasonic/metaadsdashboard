// Series Bibles for the Panasonic digital characters Son (AC) and Koh Primus (refrigerators). Looks taken from
// their Instagram profiles; content rules from the BOD report of Nov 2026. Miss Pan has her own file.

import { LITE_BIBLE } from "./liteBible";
import type { SeriesBible } from "./types";

const shared = (name: string): SeriesBible["blocks"] => ({
  ...LITE_BIBLE.blocks,
  identityLock: "IDENTITY LOCK: {HOST} and {GUESTS} are different people with their own face, hair, age and clothing. Never swap or blend their features.",
  referenceNote: `REFERENCE: attach the reference photo of ${name} and the real Panasonic product photo of whatever is shown. Face, outfit and product must match exactly.`,
  multiCharNote: "Only one person speaks per shot; the other stays silent with the mouth closed.",
});

const WINNING_RULES = [
  "Kalimat pertama menyapa seseorang (Pa, Mas, Bu, Dek) dalam situasi rumah yang relate.",
  "Satu adegan, satu masalah, satu bukti. Buang semua sebelum poinnya.",
  "Semua produk yang tampil adalah Panasonic. Jangan menyebut SKU, harga, atau spesifikasi yang tidak diberikan.",
];

export const SON_BIBLE: SeriesBible = {
  ...LITE_BIBLE,
  seriesName: "Son Pawang AC (Panasonic)",
  hostName: "Son",
  lite: false,
  requireBrand: "Panasonic",
  host: "SON — Indonesian male AC technician, about 33 years old, warm tan skin, oval face, short neat black hair brushed up and to the side, thick natural eyebrows, clean shaven, big friendly smile, medium athletic build. Natural skin texture, do not over-smooth.",
  location: "LOCATION — an ordinary tidy Indonesian home: living room or bedroom with a Panasonic split AC on the wall, warm daylight, light curtains. One room per video.",
  hostVoice: "SON's VOICE: Indonesian man, 33, cheerful, clear and helpful neighbourhood technician. Casual Bahasa Indonesia, light humour, explains simply.",
  taglines: { main: "Adem pol, paham pol", long: "Son Pawang AC, pahlawan pembawa hawa sejuk", signoff: "" },
  outfits: [{ key: "uniform", label: "Technician uniform", text: "a royal-blue short-sleeve technician work shirt with a white Panasonic chest patch and the name embroidered, dark work trousers" }],
  guests: [
    { key: "bu_rumah", name: "Bu", role: "ibu rumah tangga, pemilik rumah yang punya masalah AC", profile: "BU — Indonesian woman around 40, soft round face, modest hijab and long-sleeve home dress.", voice: "BU's VOICE: Indonesian woman, 40, expressive and a bit worried." },
    { key: "pak_rumah", name: "Pak", role: "bapak pemilik rumah", profile: "PAK — Indonesian man around 50, short greying hair, moustache, plain grey t-shirt.", voice: "PAK's VOICE: Indonesian man, 50, relaxed and a little sceptical." },
  ],
  blocks: shared("SON"),
  rules: [...WINNING_RULES, ...LITE_BIBLE.rules],
};

export const PRIMUS_BIBLE: SeriesBible = {
  ...LITE_BIBLE,
  seriesName: "Koh Primus, Sultan Kulkas (Panasonic)",
  hostName: "Koh Primus",
  lite: false,
  requireBrand: "Panasonic",
  host: "KOH PRIMUS — Chinese-Indonesian man, about 60 years old, warm tan lined face with smile creases, salt-and-pepper hair swept back, thin rimless reading glasses pushed up on his forehead, relaxed confident smile, slim build. Natural aged skin texture, do not smooth wrinkles.",
  location: "LOCATION — a modern Indonesian kitchen or a bright appliance showroom with a Panasonic refrigerator clearly in frame. One location per video.",
  hostVoice: "KOH PRIMUS's VOICE: Indonesian man, 60, warm, slightly gravelly, confident shop-veteran wisdom with playful 'sultan' humour.",
  taglines: { main: "Rajanya Kulkas, Kulkasnya Para Sultan", long: "Mantan meleleh, kulkas tetap freeze. Dinginnya konsisten.", signoff: "" },
  outfits: [{ key: "batik", label: "Batik shirt", text: "a grey-brown diagonal-pattern short-sleeve batik shirt, open collar over a white singlet, dark trousers" }],
  guests: [
    { key: "ibu_pelanggan", name: "Ibu", role: "pelanggan yang bingung memilih atau mengeluh soal kulkas lama", profile: "IBU — Indonesian woman around 35, long black hair tied back, cream t-shirt and light trousers.", voice: "IBU's VOICE: Indonesian woman, 35, practical and curious." },
    { key: "ayah", name: "Ayah", role: "kepala keluarga yang merasa kulkas lama masih bagus", profile: "AYAH — Indonesian man around 45, short black hair, thin moustache, green t-shirt.", voice: "AYAH's VOICE: Indonesian man, 45, stubborn but friendly." },
  ],
  blocks: shared("KOH PRIMUS"),
  rules: [...WINNING_RULES, "Sudut praktis: ukuran kulkas, penyimpanan makanan, kebutuhan keluarga atau usaha kecil.", ...LITE_BIBLE.rules],
};
