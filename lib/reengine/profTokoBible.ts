// Starting Series Bible for Prof Toko Online: two fixed characters (Prof Herland and Nico).
// Their faces come from the reference photos attached in Google Flow; everything here can be edited in the app.

import { LITE_BIBLE } from "./liteBible";
import type { SeriesBible } from "./types";

export const PROF_TOKO_BIBLE: SeriesBible = {
  ...LITE_BIBLE,
  seriesName: "Prof Toko Online",
  hostName: "Prof Herland",
  lite: false,
  host: "MAIN CHARACTER — PROF HERLAND: use the person in the attached reference photo named PROF HERLAND. Keep the face, hair, skin tone, body shape, glasses and accessories identical in every shot. Natural skin texture, do not over-smooth.",
  location: "LOCATION — a small, busy online-seller workspace: a desk with a laptop and phone, shelves of parcels and packing material. Warm daylight. The same room in every video.",
  hostVoice: "PROF HERLAND's VOICE: calm, confident, friendly mentor. Casual Bahasa Indonesia, unhurried, never salesy.",
  outfits: [{ key: "as_reference", label: "As in the reference photo", text: "Each character wears the same outfit as in their own reference photo" }],
  guests: [
    {
      key: "nico",
      name: "Nico",
      role: "partner Prof Herland, mewakili seller yang bertanya atau mengalami masalahnya",
      profile: "NICO: use the person in the attached reference photo named NICO. Keep the face, hair, skin tone, body shape and accessories identical in every shot.",
      voice: "NICO's VOICE: relaxed, curious, a little funny. Casual Bahasa Indonesia.",
    },
  ],
  blocks: {
    ...LITE_BIBLE.blocks,
    identityLock: "IDENTITY LOCK: {HOST} and {GUESTS} are different people. Each keeps their own face, hair and outfit from their own reference photo. Never swap or blend their features.",
    referenceNote: "REFERENCE: attach one clear photo of each character (name them PROF HERLAND and NICO) and the real product photo if a product is shown.",
    mandatory: "MANDATORY: the characters clearly say the product or topic name in the dialogue: {SPOKEN_NAMES}.",
    multiCharNote: "TWO CHARACTERS: only one person speaks at a time, and the lips move only for the person speaking.",
  },
  rules: [
    "Prof Herland dan Nico tampil bersama di setiap konten (guest wajib: nico).",
    "Nico membawa masalah atau situasinya, Prof Herland memberi jawaban atau solusinya.",
    "Niche: jualan online (marketplace, iklan, stok, admin, pesanan).",
    ...LITE_BIBLE.rules,
  ],
};
