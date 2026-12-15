// Навигация по слайдам (клавиатура, кликер, свайпы) — маленькое внешнее хранилище без ререндеров сцены
import { S, clamp } from "./store";
import { SLIDES, N_SLIDES } from "./slides";

type L = () => void;
const ls = new Set<L>();
export const nav = { cur: 0, rev: new Set<number>(), notes: false, ver: 0 };
const emit = () => { nav.ver++; ls.forEach((l) => l()); };
export const subscribe = (l: L) => { ls.add(l); return () => { ls.delete(l); }; };
export const snap = () => nav.ver;
let hook: ((i: number) => void) | null = null;
/** Experience подставляет сюда смену слайда (в reduced-motion — через кроссфейд) */
export function setGoHook(h: (i: number) => void) { hook = h; }
export function go(i: number) {
  const j = clamp(Math.round(i), 0, N_SLIDES - 1);
  if (j === nav.cur && S.target === j) return;
  nav.cur = j;
  if (hook) hook(j); else S.target = j;
  if (typeof history !== "undefined") history.replaceState(null, "", "#" + (j + 1));
  emit();
}
export function reveal(i = nav.cur) { if (SLIDES[i]?.question && !nav.rev.has(i)) { nav.rev.add(i); S.reveal[i] = true; emit(); return true; } return false; }
export function next() { if (!reveal()) go(nav.cur + 1); }
export function prev() { go(nav.cur - 1); }
export function toggleNotes() { nav.notes = !nav.notes; emit(); }
export function setCur(i: number) { nav.cur = i; emit(); }
export function revealAll() { SLIDES.forEach((s, i) => { if (s.question) { nav.rev.add(i); S.reveal[i] = true; } }); emit(); }
