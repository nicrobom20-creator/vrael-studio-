// Общее изменяемое состояние сцены (без React-ререндеров на каждый кадр)
export type Tier = "high" | "low";
export const S = {
  target: 0, // прогресс из скролла 0..1
  p: 0, // сглаженный прогресс (камера с инерцией)
  t: 0, // время сцены, с
  dt: 0.016,
  tier: "high" as Tier,
  reduced: false,
  capture: false,
  vitals: { temp: 35, pulse: 190, breath: 50 },
  audioOn: false,
  fps: 0,
  mobile: false, // телефон/планшет (по UA и касанию)
  lvl: 0, // авто-понижение качества при просадке fps: 0 — штатно, 1 — легче, 2 — минимум
};

export const clamp = (x: number, a = 0, b = 1) => Math.min(b, Math.max(a, x));
export const seg = (p: number, a: number, b: number) => clamp((p - a) / (b - a));
export const ease = (x: number) => (x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2);
export const smooth = (x: number) => x * x * (3 - 2 * x);
export const lerp = (a: number, b: number, k: number) => a + (b - a) * k;
/** окно: 0 → 1 → 0 с плавными краями */
export const win = (p: number, a: number, b: number, f = 0.02) => smooth(seg(p, a - f, a + f)) * (1 - smooth(seg(p, b - f, b + f)));

/** Главы пролёта (позиция по прогрессу). Используются клавиатурой и reduced-motion. */
export const CHAPTERS = [
  { id: "title", at: 0.03, label: "Титул" },
  { id: "forest", at: 0.17, label: "Лес зимой" },
  { id: "chain", at: 0.29, label: "Цепочка" },
  { id: "morph", at: 0.43, label: "Глубокая спячка" },
  { id: "section", at: 0.56, label: "Разрез: гнездо" },
  { id: "thermal", at: 0.72, label: "Тепловизор" },
  { id: "regulate", at: 0.85, label: "Регулируется" },
  { id: "teaser", at: 0.97, label: "Дальше: медведь" },
] as const;

/** Физиология ежа: значения только из content.md (Wildlife Online; BBC Autumnwatch).
 *  Активен: ≈35 °C (33–37), пульс ≈190–280, дыхание ≈50.
 *  Глубокая спячка: ≈+2…+5 °C, пульс ≈14, дыхание ≤13. Сердце не останавливается. */
export function vitalsAt(p: number) {
  const k = smooth(seg(p, 0.62, 0.82));
  return { k, temp: lerp(35, 5, k), pulse: lerp(190, 14, k), breath: lerp(50, 13, k) };
}
