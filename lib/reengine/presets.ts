// The built-in character sets that can be picked per generation, without overwriting the workspace's saved Bible.

import { MISS_PAN_BIBLE } from "./missPanBible";
import { PRIMUS_BIBLE, SON_BIBLE } from "./panasonicBibles";
import { PROF_TOKO_BIBLE } from "./profTokoBible";
import type { SeriesBible } from "./types";

export const PRESETS: { key: string; label: string; bible: SeriesBible }[] = [
  { key: "prof_toko", label: "Prof Herlan & Prof Nico", bible: PROF_TOKO_BIBLE },
  { key: "son", label: "Son Pawang AC", bible: SON_BIBLE },
  { key: "primus", label: "Koh Primus (kulkas)", bible: PRIMUS_BIBLE },
  { key: "miss_pan", label: "Miss Pan", bible: MISS_PAN_BIBLE },
];

// A saved Bible for the same host wins, so edits made in the Series Bible tab are used.
export function presetBible(key: string | undefined, saved: SeriesBible | null | undefined): SeriesBible | null {
  const p = PRESETS.find((x) => x.key === key);
  if (!p) return null;
  return saved && saved.hostName === p.bible.hostName ? saved : p.bible;
}
