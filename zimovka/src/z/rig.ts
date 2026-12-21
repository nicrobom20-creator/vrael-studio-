import * as THREE from "three";
import { seg, smooth, ease, lerp, win, clamp } from "./store";
import { SLIDES, N_SLIDES, oldP } from "./slides";

/** Мир: гнездо ежа под корнями пня, в центре. Плоскость разреза z = 0. */
export const NEST = new THREE.Vector3(0, -0.37, -0.05);
export const DEN = new THREE.Vector3(-9.0, 0.55, 2.2); // намёк на берлогу (тизер)
export const SUN_DIR = new THREE.Vector3(-0.62, 0.2, -1).normalize();

const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

// Пролёт снежинки: спираль с неба к пню
function fallPos(k: number, t: number) {
  const y = 22 * Math.pow(1 - k, 1.6) + 0.22 + 1.1 * (1 - smooth(k)) * 0; // высота
  const r = lerp(2.6, 0.38, smooth(k));
  const a = 0.6 + k * 7.5 + Math.sin(t * 0.7) * 0.05;
  return v(Math.cos(a) * r * 0.9 + 0.1, y, Math.sin(a) * r * 0.7 + 0.35);
}

const DIVE = new THREE.CatmullRomCurve3([v(0.14, 0.05, 0.36), v(0.1, 0.02, 0.3), v(0.05, -0.12, 0.2), v(0.02, -0.26, 0.05), v(0.0, -0.285, -0.03)]);
const TEASE = new THREE.CatmullRomCurve3([v(0.0, -0.285, -0.03), v(0.15, -0.2, 0.35), v(0.3, 0.35, 0.9), v(-1.5, 0.9, 1.6), v(-3.6, 0.85, 2.1), v(-5.0, 0.55, 1.9), v(-5.9, 0.35, 1.85)]);

/** Позиция героя-снежинки */
export function flakeAt(p: number, t: number, out = new THREE.Vector3()) {
  if (p < 0.1) {
    out.set(0.1 + Math.sin(t * 0.4) * 0.01, 22.22 + Math.sin(t * 0.9) * 0.01, 0.35 + 2.6 * 0.7 * Math.sin(0.6));
    const s = fallPos(0, t); out.copy(s); out.y += Math.sin(t * 0.9) * 0.01;
    return out;
  }
  if (p < 0.34) return out.copy(fallPos(seg(p, 0.1, 0.34), t));
  if (p < 0.5) {
    const a = fallPos(1, t), b = DIVE.getPoint(0);
    const k = smooth(seg(p, 0.34, 0.5));
    out.lerpVectors(a, b, k);
    out.x += Math.sin(t * 0.8) * 0.01 * (1 - k); out.y += Math.sin(t * 1.3) * 0.006;
    return out;
  }
  if (p < 0.9) return out.copy(DIVE.getPoint(ease(seg(p, 0.5, 0.575))));
  return out.copy(TEASE.getPoint(ease(seg(p, 0.9, 0.99))));
}

const tmpA = new THREE.Vector3(), tmpB = new THREE.Vector3();
type Pose = { pos: THREE.Vector3; look: THREE.Vector3; fov: number };
const P = (pos: THREE.Vector3, look: THREE.Vector3, fov = 40): Pose => ({ pos, look, fov });
function mixPose(a: Pose, b: Pose, k: number) {
  a.pos.lerp(b.pos, k); a.look.lerp(b.look, k); a.fov = lerp(a.fov, b.fov, k);
}

/** Камера: «дрон / стедикам». Позы смешиваются по прогрессу, затем сверху — плавное дыхание камеры. */
export function cameraAt(p: number, t: number, flake: THREE.Vector3): Pose {
  // 1) макро-сопровождение снежинки
  const k = seg(p, 0.1, 0.34);
  const side = v(Math.sin(t * 0.13) * 0.02 + 0.05, -0.035 + k * 0.05, 0.11);
  const pose = P(flake.clone().add(side), flake.clone().add(v(0, -0.004, 0)), 38);
  if (p < 0.1) { pose.look.x -= 0.035; pose.look.y -= 0.01; pose.fov = 34; }
  // 2) общий план леса (контровое солнце)
  const wide = P(v(2.6 + Math.sin(t * 0.05) * 0.2, 1.9, 7.8), v(-0.4, 3.4 + (1 - seg(p, 0.13, 0.25)) * 4.0, -3), 46);
  mixPose(pose, wide, smooth(win(p, 0.135, 0.235, 0.035)));
  // 3) низкий план у пня: снег собирается в ежа
  const morph = P(v(0.3, 0.3, 1.5), v(0.04, 0.17, 0.03), 36);
  mixPose(pose, morph, smooth(seg(p, 0.325, 0.37)));
  // 4) спуск в разрез
  const sec = P(v(0.32, -0.28, 1.45), v(0.0, -0.44, 0), 40);
  mixPose(pose, sec, ease(seg(p, 0.5, 0.585)));
  // 5) медленный наезд на ежа с облётом
  const a = seg(p, 0.585, 0.83);
  const orb = 0.28 - a * 0.42;
  const dist = lerp(1.45, 0.78, smooth(a));
  const close = P(v(Math.sin(orb) * dist, lerp(-0.3, -0.34, a), Math.cos(orb) * dist), new THREE.Vector3(0, lerp(-0.47, -0.47, smooth(a)), -0.02), lerp(40, 36, a));
  mixPose(pose, close, smooth(seg(p, 0.585, 0.62)));
  // 6) отъезд: весь разрез
  const wideSec = P(v(0.55, -0.02, 1.75), v(0, -0.42, 0), 40);
  mixPose(pose, wideSec, ease(seg(p, 0.835, 0.895)));
  // 7) тизер: следом за снежинкой к берлоге
  if (p > 0.9) {
    const kt = ease(seg(p, 0.9, 0.99));
    const ahead = TEASE.getPoint(Math.min(1, kt + 0.04));
    const dir = tmpA.copy(ahead).sub(flake).normalize();
    const follow = P(flake.clone().sub(dir.multiplyScalar(1.1)).add(v(0.1, 0.3, 0.35)), tmpB.copy(flake).lerp(v(-6.9, 0.3, 1.85), 0.35).clone(), 42);
    mixPose(pose, follow, smooth(seg(p, 0.9, 0.93)));
  }
  // дыхание стедикама
  const d = pose.pos.distanceTo(pose.look);
  const amp = 0.004 * Math.min(d, 6);
  pose.pos.x += Math.sin(t * 0.71) * amp + Math.sin(t * 1.93) * amp * 0.3;
  pose.pos.y += Math.sin(t * 0.53 + 1.3) * amp * 0.8;
  return pose;
}

/** Точка фокуса (глубина резкости) */
export function focusAt(p: number, flake: THREE.Vector3, out: THREE.Vector3) {
  out.copy(flake);
  if (p > 0.135 && p < 0.235) out.lerp(v(0, 1.5, -1), smooth(win(p, 0.135, 0.235, 0.035)));
  if (p > 0.33 && p < 0.5) out.lerp(v(0, 0.16, 0.05), smooth(seg(p, 0.33, 0.37)) * (1 - smooth(seg(p, 0.47, 0.5))));
  if (p > 0.56 && p < 0.9) out.lerp(NEST, smooth(seg(p, 0.56, 0.6)));
  return out;
}

// ───────── Новые сцены сценария: места действия ─────────
export const SUS = new THREE.Vector3(0.56, -0.8, -0.07); // камера-нора суслика в той же стенке разреза
export const DEN_B = new THREE.Vector3(-9.0, 0, 1.6); // основание берлоги (разрез по плоскости x = DEN_B.x, срез смотрит на +x)
export const DEN_S = 0.85;
export const SQ = new THREE.Vector3(3.0, 0, 1.6); // белка и тайники
export const AC = new THREE.Vector3(1.4, 0, 5.0); // лиса, заяц, синицы
export const GLOBE = new THREE.Vector3(0, 200, 0); // «музейный зал» над миром: глобус
export const GR = new THREE.Vector3(40, 200, 0); // сравнение: снег собирается в 5 групп

const C = (pos: THREE.Vector3, look: THREE.Vector3, fov: number): Pose => ({ pos, look, fov });
const add = (a: THREE.Vector3, x: number, y: number, z: number) => a.clone().add(v(x, y, z));
const CUSTOM: Record<string, Pose> = {
  suslik: C(v(0.9, -0.56, 1.05), v(0.5, -0.8, -0.05), 30),
  q2: C(v(0.62, -0.42, 1.25), v(0.35, -0.62, -0.05), 38),
  den: C(v(-6.55, 1.05, 2.75), v(-9.15, 0.42, 1.5), 40),
  compare: C(v(-7.05, 0.76, 2.15), v(-8.82, 0.38, 1.48), 38),
  q3: C(v(-6.2, 1.35, 3.3), v(-9.0, 0.5, 1.55), 42),
  stores: C(add(SQ, 0.86, 0.38, 1.24), add(SQ, -0.16, 0.11, 0.06), 33),
  sprout: C(add(SQ, 0.4, 0.6, 0.95), add(SQ, -0.06, 0.03, 0.02), 36),
  migration: C(add(GLOBE, 0.15, 0.25, 3.9), add(GLOBE, -0.75, 0.05, 0), 36),
  q4: C(add(GLOBE, 0.0, 0.7, 4.7), add(GLOBE, 0, 0.12, 0), 40),
  active: C(add(AC, 0.4, 0.62, 1.75), add(AC, 0.05, 0.08, 0), 38),
  groups: C(add(GR, 0, 0.3, 5.6), add(GR, 0, 0.1, 0), 40),
  nobest: C(add(GR, 0, 0.55, 6.6), add(GR, 0, 0.35, 0), 40),
  outro: C(v(5.4, 2.5, 11.8), v(0.2, 1.0, 1.0), 42),
  q5: C(v(4.6, 2.0, 10.2), v(0.0, 1.15, 0.5), 40),
};
const CUT_IN = new Set(["stores"]);
const pc = (p: Pose): Pose => ({ pos: p.pos.clone(), look: p.look.clone(), fov: p.fov });

function poseAt(k: number, g: number, t: number, flake: THREE.Vector3): Pose {
  const s = SLIDES[k];
  const c = CUSTOM[s.id];
  if (c) return pc(c);
  return cameraAt(oldP(g), t, flake);
}
export function isCut(i: number) {
  if (i < 0 || i >= N_SLIDES - 1) return false;
  const a = SLIDES[i], b = SLIDES[i + 1];
  return a.set !== b.set || CUT_IN.has(b.id);
}

/** Камера по слайдам: старый пролёт (лес → ёж → берлога) + позы новых сцен; дальние переходы — монтажная склейка через затемнение */
export function cameraG(g: number, t: number, flake: THREE.Vector3, out: { fade: number; custom: boolean }): Pose {
  const gg = clamp(g, 0, N_SLIDES - 1);
  const i = Math.min(N_SLIDES - 2, Math.floor(gg)), f = gg - i;
  const A = SLIDES[i], B = SLIDES[i + 1];
  let pose: Pose;
  out.fade = 0; out.custom = !!(CUSTOM[A.id] || CUSTOM[B.id]);
  if (isCut(i)) {
    pose = f < 0.5 ? poseAt(i, i, t, flake) : poseAt(i + 1, i + 1, t, flake);
    out.fade = smooth(clamp(1 - Math.abs(f - 0.5) / 0.3));
    out.custom = f < 0.5 ? !!CUSTOM[A.id] : !!CUSTOM[B.id];
  } else if (!CUSTOM[A.id] && !CUSTOM[B.id]) {
    return cameraAt(oldP(gg), t, flake);
  } else {
    pose = poseAt(i, gg, t, flake);
    const pb = poseAt(i + 1, gg, t, flake);
    mixPose(pose, pb, ease(f));
  }
  if (out.custom) {
    // дыхание стедикама + медленный дрейф (кадр живой, даже когда докладчик говорит)
    const d = pose.pos.distanceTo(pose.look);
    const amp = 0.0045 * Math.min(d, 6);
    pose.pos.x += Math.sin(t * 0.37) * amp * 2.2 + Math.sin(t * 1.71) * amp * 0.3;
    pose.pos.y += Math.sin(t * 0.29 + 1.3) * amp;
    pose.pos.z += Math.sin(t * 0.23 + 0.4) * amp * 1.5;
  }
  return pose;
}
