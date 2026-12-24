// Topic bank and shooting scripts: what the winning Reels are about, and a script a person can film.

export interface ShootScript {
  title: string;
  hook: string;
  duration: string;
  scenes: { time: string; shot: string; say: string; text: string }[];
  cta: string;
  caption: string;
  tips: string;
}

export function scriptToText(s: ShootScript): string {
  return [
    s.title,
    `Durasi: ${s.duration}`,
    `Hook: ${s.hook}`,
    "",
    ...s.scenes.map((c, i) => `${i + 1}. [${c.time}]\n   Kamera: ${c.shot}\n   Ucapkan: ${c.say}${c.text ? `\n   Teks di layar: ${c.text}` : ""}`),
    "",
    `Ajakan: ${s.cta}`,
    "",
    `Caption:\n${s.caption}`,
    s.tips ? `\nTips syuting: ${s.tips}` : "",
  ].join("\n");
}
