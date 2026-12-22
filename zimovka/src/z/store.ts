// Общее изменяемое состояние сцены (без React-ререндеров на каждый кадр)
export type Tier = "high" | "low";
export const S = {
  target: 0, // целевой слайд (0..N-1, дробные значения допустимы)
  g: 0, // сглаженная позиция по слайдам (камера с инерцией)
  p: 0, // прогресс старого пролёта 0..1 (вычисляется из g)
  fade: 0, // монтажная склейка: затемнение 0..1
  focus: [0, 0, 0] as [number, number, number], // зона интереса (тени солнца)
  reveal: {} as Record<number, boolean>, // открытые ответы на вопросы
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


/** Физиология ежа — Wildlife Online «European Hedgehog Hibernation» (ЭКГ-исследования) и British Hedgehog Preservation Society:
 *  активен: 33–37 °C (≈35), пульс 190–280, дыхание ≈50; в спячке: ≈7–10 °C, «в пределах нескольких градусов от среды» (при +4 °C в гнезде),
 *  пульс в среднем ≈14, дыхание ≤13 с паузами (апноэ). Сердце не останавливается. Анимация доходит до ≈7 °C / 14 / 13. */
export function vitalsAt(p: number) {
  const k = smooth(seg(p, 0.59, 0.72));
  return { k, temp: lerp(35, 7, k), pulse: lerp(190, 14, k), breath: lerp(50, 13, k) };
}
