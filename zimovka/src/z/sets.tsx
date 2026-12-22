"use client";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { useGLTF, useTexture, Html } from "@react-three/drei";
import { MeshSurfaceSampler } from "three/examples/jsm/math/MeshSurfaceSampler.js";
import * as THREE from "three";
import { patch } from "./patch";
import { useAnimal } from "./fur";
import { hedgehogSilhouette } from "./hedgehog";
import { S, seg, smooth, clamp } from "./store";
import { SUS, DEN_B, DEN_S, SQ, AC, GLOBE, GR } from "./rig";
import { idx } from "./slides";
import type { Tex } from "./textures";

const v3 = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
function rng(seed: number) { let s = seed >>> 0; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); }

/** Видимость по слайдам: [от, до) в единицах слайдов. Невидимое не рисуется и не идёт в теневой проход. */
export function GateG({ on, children }: { on: [number, number][]; children: ReactNode }) {
  const g = useRef<THREE.Group>(null!);
  useFrame(() => { if (g.current) { const x = S.g; g.current.visible = on.some(([a, b]) => x >= a && x < b); } });
  return <group ref={g}>{children}</group>;
}

/** Подпись-этикетка в 3D (как на диораме), видна на указанных слайдах */
function Tag({ p, t, side = "r", at }: { p: [number, number, number]; t: string; side?: "l" | "r"; at: [number, number] }) {
  const el = useRef<HTMLDivElement>(null);
  useFrame(() => {
    const on = S.g > at[0] && S.g < at[1] && S.fade < 0.3;
    if (el.current && el.current.classList.contains("on") !== on) el.current.classList.toggle("on", on);
  });
  return (
    <Html position={p} zIndexRange={[4, 0]} style={{ pointerEvents: "none" }}>
      <div ref={el} className={"lbl lbl-" + side}><i /><span>{t}</span></div>
    </Html>
  );
}
/** Монтируем подписи только рядом с нужными слайдами (drei Html пересчитывает проекцию каждый кадр) */
function Near({ at, children }: { at: [number, number]; children: ReactNode }) {
  const [m, setM] = useState(false);
  useFrame(() => { const n = S.g > at[0] - 0.6 && S.g < at[1] + 0.6; if (n !== m) setM(n); });
  return m ? <>{children}</> : null;
}

/** Трипланарная фототекстура по мировым координатам (для объектов без UV: берлога) */
const SOIL_GL = "float h31(vec3 p){ p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }\nfloat vn3(vec3 x){ vec3 i = floor(x); vec3 f = fract(x); f = f * f * (3.0 - 2.0 * f); return mix(mix(mix(h31(i), h31(i + vec3(1.0,0.0,0.0)), f.x), mix(h31(i + vec3(0.0,1.0,0.0)), h31(i + vec3(1.0,1.0,0.0)), f.x), f.y), mix(mix(h31(i + vec3(0.0,0.0,1.0)), h31(i + vec3(1.0,0.0,1.0)), f.x), mix(h31(i + vec3(0.0,1.0,1.0)), h31(i + vec3(1.0,1.0,1.0)), f.x), f.y), f.z); }\nfloat fb3(vec3 p){ return vn3(p) * 0.5 + vn3(p * 2.03) * 0.25 + vn3(p * 4.1) * 0.125 + vn3(p * 8.3) * 0.0625; }\n";
const SOIL_BODY = "\n { vec3 P = vCutW; float n = fb3(P * 3.0);\n   vec3 L = (P - vec3(__CX__, 0.0, __CZ__)) / vec3(1.66, 1.23, 1.49); float d = length(L) + (n - 0.5) * 0.2;\n   vec3 c2 = texture2D(tTri, wp.zy * 0.31).rgb * bw.x + texture2D(tTri, wp.xz * 0.31).rgb * bw.y + texture2D(tTri, wp.xy * 0.31).rgb * bw.z;\n   vec3 tx = c * 0.55 + c2 * 0.45;\n   vec3 humus = vec3(0.15, 0.11, 0.085), loam = vec3(0.34, 0.255, 0.18), clay = vec3(0.47, 0.385, 0.29);\n   vec3 lay = mix(clay, loam, smoothstep(0.5, 0.7, d)); lay = mix(lay, humus, smoothstep(0.8, 0.93, d));\n   lay *= 0.94 + 0.06 * sin(d * 85.0 + n * 7.0);\n   lay *= 0.75 + 0.5 * fb3(P * 9.0);\n   vec3 sc = P * 10.0; vec3 si = floor(sc); float sh = h31(si + 0.37); vec3 so = vec3(h31(si + 7.1), h31(si + 3.3), h31(si + 5.7)) * 0.5 + 0.25;\n   float stone = step(0.88, sh) * smoothstep(0.2, 0.13, length(fract(sc) - so) * (0.8 + sh * 0.4)) * smoothstep(0.45, 0.6, d);\n   float rt = fb3(P * vec3(4.0, 1.6, 4.0) + 3.0); float rl = (1.0 - smoothstep(0.0, 0.014, abs(rt - 0.5))) * smoothstep(0.55, 0.85, d);\n   float rt2 = fb3(P * vec3(9.0, 3.5, 9.0) + 11.0); rl = max(rl, (1.0 - smoothstep(0.0, 0.01, abs(rt2 - 0.5))) * 0.7);\n   vec3 col = lay * tx * 0.90; col = mix(vec3(dot(col, vec3(0.333))), col, 0.7);\n   col = mix(col, vec3(0.40, 0.38, 0.35) * (0.6 + 0.6 * tx.r), stone);\n   col = mix(col, vec3(0.085, 0.06, 0.045), rl * 0.85);\n   diffuseColor.rgb = col; }\n";
function triMat(map: THREE.Texture, nrm: THREE.Texture, tint: string, scale: number, dissolve: boolean, soil = false) {
  const m = new THREE.MeshStandardMaterial({ color: soil ? "#ffffff" : tint, roughness: 0.95, normalMap: nrm, normalScale: new THREE.Vector2(0.6, 0.6) });
  const uni = { tTri: { value: map }, uDis: { value: 0 } };
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, uni);
    sh.fragmentShader = "uniform sampler2D tTri;\nuniform float uDis;\n" + (soil ? SOIL_GL : "") + sh.fragmentShader
      .replace("#include <map_fragment>", "{ vec3 wp = vCutW * " + scale.toFixed(3) + "; vec3 bw = pow(abs(vWN), vec3(4.0)); bw /= (bw.x + bw.y + bw.z);\n vec3 c = texture2D(tTri, wp.zy).rgb * bw.x + texture2D(tTri, wp.xz).rgb * bw.y + texture2D(tTri, wp.xy).rgb * bw.z;\n diffuseColor.rgb *= c;" + (soil ? SOIL_BODY.replace("__CX__", DEN_B.x.toFixed(3)).replace("__CZ__", DEN_B.z.toFixed(3)) : "") + " }")
      .replace("void main() {", "void main() {\n" + (dissolve ? " if (uDis > 0.0) { float n = zhash(floor(vCutW.yz * 9.0)) * 0.55 + zhash(floor(vCutW.xz * 23.0)) * 0.25 + clamp((vCutW.y) * 0.18, 0.0, 0.2); if (n < uDis * 1.05) discard; }\n" : ""));
  };
  patch(m, {});
  m.customProgramCacheKey = () => "tri" + scale + dissolve + soil;
  return { m, uni };
}

/** Подстилка из сухой травы и веточек (общий генератор для норы суслика и берлоги) */
function Bedding({ n, c, r, y, seed = 3, blade = 0.09, wide = 0.0025, ring = 0 }: { n: number; c: THREE.Vector3; r: [number, number]; y: number; seed?: number; blade?: number; wide?: number; ring?: number }) {
  const mesh = useMemo(() => {
    const gg = new THREE.PlaneGeometry(wide, blade, 1, 4); gg.translate(0, blade / 2, 0);
    const gp = gg.getAttribute("position");
    for (let i = 0; i < gp.count; i++) { const yy = gp.getY(i); gp.setZ(i, yy * yy * (2.5 / blade)); }
    gg.computeVertexNormals();
    const mat = new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, roughness: 0.8, color: "#ffffff" });
    const im = new THREE.InstancedMesh(gg, mat, n);
    const R = rng(seed), M = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), s = new THREE.Vector3();
    const straw = ["#a89466", "#8b7a52", "#c2ad7c", "#6f6244", "#5a4a34"].map((x) => new THREE.Color(x));
    for (let i = 0; i < n; i++) {
      const a = R() * Math.PI * 2, rr = ring + (1 - ring) * Math.sqrt(R());
      const p = v3(c.x + Math.cos(a) * r[0] * rr, y + R() * blade * 0.25, c.z + Math.sin(a) * r[1] * rr);
      e.set(Math.PI / 2 - 0.25 + R() * 0.5, R() * 6.28, R() * 0.6 - 0.3); q.setFromEuler(e);
      const k = 0.6 + R() * 0.7; s.set(k, k, k);
      M.compose(p, q, s); im.setMatrixAt(i, M);
      im.setColorAt(i, straw[Math.floor(R() * straw.length)].clone().multiplyScalar(0.6 + R() * 0.5));
    }
    im.castShadow = false; im.receiveShadow = true;
    return im;
  }, [n, c, r, y, seed, blade, wide, ring]);
  return <primitive object={mesh} />;
}

// ───────── Суслик: зимовочная камера в той же стенке разреза ─────────
export function SuslikBurrow({ tex }: { tex: Tex }) {
  const sus = useAnimal("/models/suslik.glb", { len: 0.012, density: 320, comb: [0, -0.3, 0], shells: [10, 6], tip: 1.25, bright: 1.65 });
  const { hollowM, tun } = useMemo(() => {
    const soil = tex.soil.clone(); soil.repeat.set(3, 3); soil.needsUpdate = true;
    const hollowM = new THREE.MeshStandardMaterial({ map: soil, normalMap: tex.soilN, roughness: 1, side: THREE.BackSide, color: "#7a6352" });
    // лаз: от камеры вверх-вправо к поверхности
    const a = v3(SUS.x + 0.1, SUS.y + 0.03, 0), b = v3(0.9, -0.33, 0);
    const d = b.clone().sub(a); const len = d.length();
    return { hollowM, tun: { mid: a.clone().add(b).multiplyScalar(0.5), len, ang: Math.atan2(d.y, d.x) - Math.PI / 2 } };
  }, [tex]);
  const lamp = useRef<THREE.PointLight>(null!);
  useFrame(() => { const i = idx("suslik"); lamp.current.intensity = 3.2 * clamp(1 - Math.abs(S.g - i - 0.5) / 1.4); });
  return (
    <group>
      <mesh material={hollowM} position={[SUS.x, SUS.y, 0]} scale={[0.17, 0.11, 0.18]} receiveShadow>
        <sphereGeometry args={[1, 36, 20, Math.PI, Math.PI]} />
      </mesh>
      <mesh material={hollowM} position={[tun.mid.x, tun.mid.y, 0]} rotation={[0, 0, tun.ang]} receiveShadow>
        <cylinderGeometry args={[0.042, 0.048, tun.len, 18, 1, true, Math.PI / 2, Math.PI]} />
      </mesh>
      <Bedding n={S.tier === "high" ? 220 : 90} c={v3(SUS.x, 0, -0.08)} r={[0.15, 0.12]} y={SUS.y - 0.108} seed={11} blade={0.035} wide={0.0013} ring={0.55} />
      <primitive object={sus} position={[SUS.x - 0.005, SUS.y - 0.1, -0.075]} rotation={[0, 0.5, 0]} scale={1.05} />
      <Near at={[idx("suslik"), idx("suslik")]}>
        <Tag p={[SUS.x - 0.1, SUS.y + 0.02, 0.0]} t="Суслик · свернулся в клубок" side="l" at={[idx("suslik") - 0.3, idx("suslik") + 0.4]} />
      </Near>
      <pointLight ref={lamp} position={[SUS.x + 0.15, SUS.y + 0.12, 0.35]} color="#ffd9b0" intensity={0} distance={1.2} decay={1.5} />
    </group>
  );
}

// ───────── Берлога в разрезе ─────────
type DenNodes = { nodes: Record<string, THREE.Mesh> };
export function DenSet({ tex }: { tex: Tex }) {
  const g = useGLTF("/models/den.glb", "/draco/", true) as unknown as DenNodes;
  const bear = useAnimal("/models/bear.glb", { len: 0.072, density: 68, comb: [-0.25, -0.4, 0], shells: [12, 7], tip: 1.4, bright: 2.4 });
  const cubA = useAnimal("/models/cub.glb", { len: 0.024, density: 195, comb: [-0.2, -0.3, 0], shells: [10, 6], tip: 1.35, bright: 2.15 });
  const cubB = useMemo(() => cubA.clone(true), [cubA]);
  const mats = useMemo(() => {
    const snowB = triMat(tex.snow, tex.snowN, "#eef2f7", 0.9, false);
    const snowF = triMat(tex.snow, tex.snowN, "#eef2f7", 0.9, true);
    const earthB = triMat(tex.soil, tex.soilN, "#5a4c41", 2.4, false, true);
    const earthF = triMat(tex.soil, tex.soilN, "#5a4c41", 2.4, true, true);
    return { snowB, snowF, earthB, earthF };
  }, [tex]);
  const parts = useMemo(() => {
    const pick = (n: string) => Object.values(g.nodes).find((o) => (o as THREE.Mesh).isMesh && o.name.startsWith(n)) as THREE.Mesh | undefined;
    return { sb: pick("snow_back"), sf: pick("snow_front"), eb: pick("earth_back"), ef: pick("earth_front") };
  }, [g]);
  const front = useRef<THREE.Group>(null!);
  const animals = useRef<THREE.Group>(null!);
  const breath = useRef<THREE.Group>(null!);
  const lamp = useRef<THREE.SpotLight>(null!);
  const warm = useRef<THREE.PointLight>(null!);
  const rim = useRef<THREE.PointLight>(null!);
  useEffect(() => { lamp.current.target.position.set(DEN_B.x - 0.3, 0.35, DEN_B.z); lamp.current.target.updateMatrixWorld(); }, []);
  useFrame(() => {
    const i = idx("den");
    const inDen = S.g > i - 1.2 && S.g < i + 3.4;
    const d = S.g > i + 3.4 ? 0 : smooth(seg(S.g, i - 0.85, i - 0.15));
    mats.snowF.uni.uDis.value = d; mats.earthF.uni.uDis.value = d;
    front.current.visible = d < 0.999;
    animals.current.visible = inDen;
    const kL = smooth(seg(S.g, i - 0.8, i)) * (1 - smooth(seg(S.g, i + 2.5, i + 3)));
    lamp.current.intensity = 28 * kL;
    warm.current.intensity = 2.8 * kL;
    rim.current.intensity = 2.9 * kL;
    // медленное дыхание медведицы: ~8–10 вдохов в минуту в покое ниже обычного
    const b = Math.sin(S.t * 0.9) * 0.5 + 0.5;
    breath.current.scale.set(1, 1 + b * 0.025, 1 + b * 0.012);
  });
  const bedC = useMemo(() => v3(DEN_B.x - 0.35, 0, DEN_B.z), []);
  return (
    <group>
      <group position={[DEN_B.x, 0, DEN_B.z]} scale={DEN_S}>
        {parts.sb && <mesh geometry={parts.sb.geometry} material={mats.snowB.m} castShadow receiveShadow />}
        {parts.eb && <mesh geometry={parts.eb.geometry} material={mats.earthB.m} receiveShadow />}
        <group ref={front}>
          {parts.sf && <mesh geometry={parts.sf.geometry} material={mats.snowF.m} castShadow receiveShadow />}
          {parts.ef && <mesh geometry={parts.ef.geometry} material={mats.earthF.m} receiveShadow />}
        </group>
      </group>
      <group ref={animals}>
        <Bedding n={S.tier === "high" ? 700 : 260} c={bedC} r={[0.72, 0.6]} y={0.03} seed={5} blade={0.1} wide={0.004} ring={0.62} />
        <group position={[DEN_B.x - 0.5, 0.045, DEN_B.z - 0.05]} rotation={[0, 0.3, 0]} scale={0.72}>
          <group ref={breath}><primitive object={bear} /></group>
          <primitive object={cubA} position={[0.62, 0, 0.5]} rotation={[0, -0.5, 0]} scale={1.0} />
          <primitive object={cubB} position={[0.2, 0, 0.55]} rotation={[0, 0.35, 0]} scale={0.95} />
        </group>
      </group>
      <DenRoots />
      <DenRootlets />
      <pointLight ref={warm} position={[DEN_B.x + 0.05, 0.65, DEN_B.z + 0.55]} color="#ffd5a6" intensity={0} distance={2.5} decay={1.3} />
      <pointLight ref={rim} position={[DEN_B.x - 0.85, 0.88, DEN_B.z - 0.35]} color="#ffe6c8" intensity={0} distance={2.2} decay={1.3} />
      <spotLight ref={lamp} position={[DEN_B.x + 2.6, 2.3, DEN_B.z + 1.9]} angle={0.5} penumbra={0.9} decay={1.2} distance={9} color="#ffd8b0" intensity={0} castShadow={false} />
      <Near at={[idx("den"), idx("compare")]}>
        <Tag p={[DEN_B.x - 0.75, 0.75, DEN_B.z - 0.2]} t="Медведица" side="l" at={[idx("den") - 0.3, idx("den") + 0.35]} />
        <Tag p={[DEN_B.x - 0.35, 0.28, DEN_B.z - 0.35]} t="Медвежата" side="r" at={[idx("den") - 0.3, idx("den") + 0.35]} />
        <Tag p={[DEN_B.x, 1.2, DEN_B.z + 0.2]} t="Снег — теплоизоляция" side="r" at={[idx("den") - 0.3, idx("den") + 0.35]} />
      </Near>
    </group>
  );
}

/** Тонкие корешки, свисающие со свода камеры (процедурные трубки, один draw call) */
function DenRootlets() {
  const mesh = useMemo(() => {
    const R = rng(21), geos: THREE.BufferGeometry[] = [];
    const C = v3(DEN_B.x, 0.5 * DEN_S, DEN_B.z), rx = 1.0 * DEN_S, ry = 0.64 * DEN_S, rz = 0.8 * DEN_S;
    for (let i = 0; i < 46; i++) {
      // точка на своде (только задняя половина x<0, верхняя часть)
      const th = R() * 0.95, ph = Math.PI * (0.5 + R());
      const dir = v3(Math.sin(th) * Math.cos(ph), Math.cos(th), Math.sin(th) * Math.sin(ph));
      const p0 = v3(C.x + dir.x * rx * 0.98, C.y + dir.y * ry * 0.98, C.z + dir.z * rz * 0.98);
      if (p0.x > DEN_B.x - 0.02) continue;
      const len = 0.06 + R() * 0.21, pts: THREE.Vector3[] = [];
      const wob = v3(R() - 0.5, 0, R() - 0.5).multiplyScalar(0.12);
      for (let k = 0; k <= 6; k++) { const t = k / 6; pts.push(v3(p0.x + wob.x * t * t + Math.sin(t * 7 + i) * 0.01, p0.y - len * t, p0.z + wob.z * t * t + Math.cos(t * 6 + i) * 0.01)); }
      const tg = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 10, 0.004 + R() * 0.005, 5, false);
      // сужение к кончику
      const pa = tg.getAttribute("position"), segs = 11;
      for (let v = 0; v < pa.count; v++) { const ring = Math.floor(v / 6); const t = ring / (segs - 1); const k = 1 - t * 0.8; const cpt = new THREE.CatmullRomCurve3(pts).getPoint(t); pa.setXYZ(v, cpt.x + (pa.getX(v) - cpt.x) * k, cpt.y + (pa.getY(v) - cpt.y) * k, cpt.z + (pa.getZ(v) - cpt.z) * k); }
      geos.push(tg);
    }
    const merged = mergeGeometries(geos)!; merged.computeVertexNormals();
    const m = new THREE.Mesh(merged, new THREE.MeshStandardMaterial({ color: "#1a120d", roughness: 0.97, envMapIntensity: 0.25 }));
    m.castShadow = true; m.receiveShadow = true;
    return m;
  }, []);
  return <primitive object={mesh} />;
}

/** Корни в своде берлоги (Poly Haven pine_roots, CC0): берлога вырыта под вывороченным деревом */
function DenRoots() {
  const g = useGLTF(S.tier === "high" ? "/models/pine_roots.glb" : "/models/pine_roots_lo.glb", false, true) as unknown as { scene: THREE.Group };
  const items = useMemo(() => {
    const list: { p: [number, number, number]; r: [number, number, number]; s: number }[] = [
      { p: [DEN_B.x - 0.75, 1.0, DEN_B.z - 0.5], r: [-0.2, 2.2, 0.2], s: 0.6 },
      { p: [DEN_B.x - 0.7, 0.95, DEN_B.z + 0.75], r: [0.25, -1.2, -0.2], s: 0.55 },
    ];
    return list.map((it) => {
      const c = g.scene.clone(true);
      c.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh) { const mat = (m.material as THREE.MeshStandardMaterial).clone(); mat.color = new THREE.Color("#a89484"); mat.metalness = 0; mat.metalnessMap = null; mat.aoMap = null; m.material = mat; m.castShadow = true; m.receiveShadow = true; } });
      return { obj: c, ...it };
    });
  }, [g]);
  return <group>{items.map((it, i) => <primitive key={i} object={it.obj} position={it.p} rotation={it.r} scale={it.s} />)}</group>;
}

// ───────── Белка и тайники; весной часть семян прорастает ─────────
export function SquirrelSet({ tex }: { tex: Tex }) {
  const sq = useAnimal("/models/squirrel.glb", { len: 0.024, density: 185, comb: [0, -0.22, 0], shells: [11, 6], tip: 1.35, bright: 1.25 });
  const caches = useMemo(() => [[0.18, 0.1], [-0.25, 0.22], [0.32, -0.2], [-0.12, -0.28], [0.05, 0.35], [-0.38, -0.05]].map(([x, z]) => v3(SQ.x + x, 0, SQ.z + z)), []);
  const acorn = useGLTF("/specimens/acorn.glb", false);
  const { nuts, holes, litter } = useMemo(() => {
    const R = rng(7);
    const ng = (acorn.scene.children[0] as THREE.Mesh).geometry;
    const nm = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.58 });
    const nuts = new THREE.InstancedMesh(ng, nm, 14);
    const M = new THREE.Matrix4(), q = new THREE.Quaternion();
    for (let i = 0; i < 14; i++) {
      const c = caches[i % caches.length];
      const p = i < 6 ? v3(c.x + (R() - 0.5) * 0.03, 0.006, c.z + (R() - 0.5) * 0.03) : v3(SQ.x + 0.06 + (R() - 0.5) * 0.1, 0.008, SQ.z + 0.08 + (R() - 0.5) * 0.1);
      q.setFromEuler(new THREE.Euler(R() * 3, R() * 3, R() * 3)); M.compose(p, q, v3(1, 1, 1)); nuts.setMatrixAt(i, M);
      nuts.setColorAt(i, new THREE.Color().setScalar(0.8 + R() * 0.25));
    }
    nuts.castShadow = true; nuts.receiveShadow = true;
    // ямки в снегу
    const hg = new THREE.CircleGeometry(1, 20); hg.rotateX(-Math.PI / 2);
    const hm = new THREE.MeshStandardMaterial({ color: "#56657a", roughness: 1, transparent: true, opacity: 0.75, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3 });
    hm.onBeforeCompile = (sh) => {
      sh.vertexShader = "varying vec2 vQ;\n" + sh.vertexShader.replace("#include <begin_vertex>", "#include <begin_vertex>\n vQ = position.xz;");
      sh.fragmentShader = "varying vec2 vQ;\n" + sh.fragmentShader.replace("#include <opaque_fragment>", "#include <opaque_fragment>\n gl_FragColor.a *= smoothstep(1.0, 0.25, length(vQ));");
    };
    const holes = new THREE.InstancedMesh(hg, hm, caches.length);
    caches.forEach((c, i) => { M.compose(v3(c.x, 0.01, c.z), new THREE.Quaternion(), v3(0.05, 1, 0.04)); holes.setMatrixAt(i, M); });
    holes.renderOrder = 2;
    // весна: проталина с лесной подстилкой
    const lit = tex.litter.clone(); lit.repeat.set(2.2, 2.2); lit.needsUpdate = true;
    const lm = new THREE.MeshStandardMaterial({ map: lit, normalMap: tex.litterN, roughness: 0.9, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, color: "#c9bfa8" });
    const lu = { uMelt: { value: 0 } };
    lm.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, lu);
      sh.vertexShader = "varying vec2 vQ;\n" + sh.vertexShader.replace("#include <begin_vertex>", "#include <begin_vertex>\n vQ = position.xy;");
      sh.fragmentShader = "uniform float uMelt;\nvarying vec2 vQ;\nfloat lh(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }\n" + sh.fragmentShader.replace("#include <opaque_fragment>", "#include <opaque_fragment>\n { vec2 qn = vQ * 7.0; vec2 iq = floor(qn); vec2 fq = fract(qn); fq = fq * fq * (3.0 - 2.0 * fq); float nn = mix(mix(lh(iq), lh(iq + vec2(1.0, 0.0)), fq.x), mix(lh(iq + vec2(0.0, 1.0)), lh(iq + vec2(1.0, 1.0)), fq.x), fq.y); float r = length(vQ) + (nn - 0.5) * 0.22 + sin(atan(vQ.y, vQ.x) * 5.0) * 0.04; gl_FragColor.a *= smoothstep(uMelt, uMelt - 0.25, r) * 0.95; }");
    };
    const litter = { m: lm, u: lu };
    return { nuts, holes, litter };
  }, [acorn, caches, tex]);
  const sprouts = useMemo(() => {
    // проростки: стебель + две семядоли + пара настоящих листьев
    const grp = new THREE.Group();
    const stemM = new THREE.MeshStandardMaterial({ color: "#7d8a4a", roughness: 0.6 });
    const leafM = new THREE.MeshStandardMaterial({ color: "#5f8a34", roughness: 0.55, side: THREE.DoubleSide });
    const leafS = new THREE.Shape(); leafS.moveTo(0, 0); leafS.bezierCurveTo(0.012, 0.006, 0.014, 0.022, 0, 0.034); leafS.bezierCurveTo(-0.014, 0.022, -0.012, 0.006, 0, 0);
    const lg = new THREE.ShapeGeometry(leafS, 6);
    caches.slice(0, 4).forEach((c, i) => {
      const s = new THREE.Group(); s.position.set(c.x, 0.004, c.z); s.rotation.y = i * 1.7;
      const h = 0.06 + (i % 2) * 0.03;
      const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.0016, 0.0022, h, 6), stemM); stem.position.y = h / 2; s.add(stem);
      for (let k = 0; k < 4; k++) {
        const l = new THREE.Mesh(lg, leafM); l.position.y = h - (k < 2 ? 0 : 0.012); l.rotation.set(-1.0 + (k < 2 ? 0 : 0.3), (k * Math.PI) / 2 + (k > 1 ? 0.8 : 0), 0); l.scale.setScalar(k < 2 ? 0.8 : 1.15); s.add(l);
      }
      s.userData.h = i; grp.add(s);
    });
    grp.traverse((o) => { (o as THREE.Mesh).castShadow = true; });
    return grp;
  }, [caches]);
  const tail = useRef<THREE.Group>(null!);
  const sqRim = useRef<THREE.PointLight>(null!);
  useFrame(() => {
    const i = idx("sprout");
    const k = smooth(seg(S.g, i - 0.7, i - 0.05));
    litter.u.uMelt.value = k * 0.95;
    sprouts.children.forEach((c, n) => { const kk = smooth(seg(k, 0.25 + n * 0.12, 0.75 + n * 0.08)); c.scale.setScalar(Math.max(0.001, kk)); c.visible = kk > 0.01; });
    holes.visible = k < 0.5;
    // белка «живая»: подёргивания головой/телом
    const t = S.t;
    tail.current.rotation.y = 0.35 + Math.sin(t * 0.7) * 0.06 + (Math.sin(t * 3.1) > 0.97 ? 0.08 : 0);
    tail.current.position.y = Math.max(0, Math.sin(t * 5.0) * 0.002);
    sqRim.current.intensity = 1.6 * clamp(1 - Math.abs(S.g - idx("stores") - 0.5) / 1.4);
  });
  return (
    <group>
      <primitive object={holes} />
      <mesh material={litter.m} position={[SQ.x, 0.012, SQ.z]} rotation={[-Math.PI / 2, 0, 0]} renderOrder={3} receiveShadow>
        <circleGeometry args={[1, 48]} />
      </mesh>
      <primitive object={nuts} />
      <primitive object={sprouts} />
      <pointLight ref={sqRim} position={[SQ.x - 0.35, 0.55, SQ.z - 0.45]} color="#ffe2bd" intensity={0} distance={2.2} decay={1.4} />
      <group ref={tail} position={[SQ.x, 0, SQ.z]} rotation={[0, 0.35, 0]}>
        <primitive object={sq} scale={1.3} />
      </group>
      <Near at={[idx("stores"), idx("sprout")]}>
        <Tag p={[SQ.x + 0.18, 0.05, SQ.z + 0.1]} t="Тайник" side="r" at={[idx("stores") - 0.3, idx("stores") + 0.3]} />
        <Tag p={[SQ.x + 0.18, 0.1, SQ.z + 0.1]} t="Проросток" side="r" at={[idx("sprout") - 0.25, idx("sprout") + 0.4]} />
      </Near>
    </group>
  );
}

// ───────── Активная зимовка: лиса, заяц-беляк, синицы ─────────
export function ActiveSet({ tex }: { tex: Tex }) {
  const fox = useAnimal("/models/fox.glb", { len: 0.046, density: 115, comb: [-0.3, -0.25, 0], shells: [12, 7], tip: 1.3, bright: 1.15 });
  const hare = useAnimal("/models/hare.glb", { len: 0.032, density: 135, comb: [-0.35, -0.2, 0], shells: [11, 6], tip: 1.12, bright: 1.05 });
  const tit = useGLTF("/specimens/great-tit.glb", false);
  const titA = useMemo(() => {
    const geometry = (tit.scene.children[0] as THREE.Mesh).geometry;
    const bird = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.75 }));
    bird.receiveShadow = true;
    return bird;
  }, [tit]);
  const titB = useMemo(() => titA.clone(true), [titA]);
  const titC = useMemo(() => titA.clone(true), [titA]);
  const { tracks, branch } = useMemo(() => {
    // следы зайца: «двоеточие» передних и длинные задние впереди
    const g = new THREE.CircleGeometry(1, 16); g.rotateX(-Math.PI / 2);
    const m = new THREE.MeshStandardMaterial({ color: "#6f8199", roughness: 1, transparent: true, opacity: 0.62, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 });
    m.onBeforeCompile = (sh) => {
      sh.vertexShader = "varying vec2 vQ;\n" + sh.vertexShader.replace("#include <begin_vertex>", "#include <begin_vertex>\n vQ = position.xz;");
      sh.fragmentShader = "varying vec2 vQ;\n" + sh.fragmentShader.replace("#include <opaque_fragment>", "#include <opaque_fragment>\n gl_FragColor.a *= smoothstep(1.0, 0.3, length(vQ));");
    };
    const N = 9 * 4; const im = new THREE.InstancedMesh(g, m, N);
    const M = new THREE.Matrix4(), q = new THREE.Quaternion();
    let n = 0;
    const start = v3(AC.x + 0.62, 0, AC.z + 0.12), dir = v3(1, 0, -0.55).normalize(), side = v3(-dir.z, 0, dir.x);
    q.setFromAxisAngle(v3(0, 1, 0), Math.atan2(dir.x, dir.z));
    for (let i = 0; i < 9; i++) {
      const base = start.clone().addScaledVector(dir, 0.18 + i * 0.42);
      const parts: [number, number, number, number][] = [[0.045, 0.16, 0.03, 0.075], [-0.045, 0.16, 0.03, 0.075], [0.0, 0.0, 0.022, 0.026], [0.01, -0.07, 0.022, 0.026]];
      for (const [sx, fz, rx, rz] of parts) { const p = base.clone().addScaledVector(side, sx).addScaledVector(dir, -fz); p.y = 0.011; M.compose(p, q, v3(rx, 1, rz)); im.setMatrixAt(n++, M); }
    }
    im.renderOrder = 2; im.receiveShadow = true;
    // ветка для синиц
    const curve = new THREE.CatmullRomCurve3([v3(AC.x - 1.65, 0.60, AC.z - 0.65), v3(AC.x - 0.75, 0.48, AC.z - 0.35), v3(AC.x + 0.05, 0.43, AC.z - 0.16), v3(AC.x + 0.52, 0.48, AC.z - 0.08)]);
    const bg = new THREE.TubeGeometry(curve, 60, 0.02, 8, false);
    { const pp = bg.getAttribute("position"); const n = 61, rs = 9; for (let i = 0; i < n; i++) { const k = 1 - (i / (n - 1)) * 0.6; for (let j = 0; j < rs; j++) { const id = i * rs + j; const c = curve.getPointAt(i / (n - 1)); pp.setXYZ(id, c.x + (pp.getX(id) - c.x) * k, c.y + (pp.getY(id) - c.y) * k, c.z + (pp.getZ(id) - c.z) * k); } } bg.computeVertexNormals(); }
    const bark = tex.bark.clone(); bark.repeat.set(4, 0.4); bark.needsUpdate = true;
    const bm = new THREE.MeshStandardMaterial({ map: bark, normalMap: tex.barkN, roughness: 0.9, color: "#9a8f86" });
    patch(bm, { snowCap: 0.55 });
    const branch = new THREE.Mesh(bg, bm); branch.castShadow = true; branch.receiveShadow = true;
    return { tracks: im, branch, curve };
  }, [tex]);
  const birds = useRef<THREE.Group>(null!);
  useFrame(() => {
    // синицы подвижны: короткие повороты головы и наклоны
    const t = S.t;
    birds.current.children.forEach((b, i) => { b.rotation.y = (b.userData.ry as number) + Math.sin(t * (1.3 + i * 0.4) + i) * 0.25 + (Math.sin(t * 2.7 + i * 2) > 0.9 ? 0.4 : 0); b.rotation.z = Math.sin(t * 1.9 + i) * 0.08; });
  });
  const tp = (k: number) => { const c = (branch.geometry as THREE.TubeGeometry).parameters.path.getPointAt(k); return [c.x, c.y + 0.016, c.z] as [number, number, number]; };
  return (
    <group>
      <primitive object={tracks} />
      <primitive object={branch} />
      <primitive object={fox} position={[AC.x - 0.5, 0, AC.z + 0.05]} rotation={[0, -1.0, 0]} scale={1.05} />
      <primitive object={hare} position={[AC.x + 0.42, 0, AC.z + 0.22]} rotation={[0, -2.45, 0]} scale={1.3} />
      <group ref={birds}>
        <group position={tp(0.62)} userData={{ ry: 0.4 }} scale={1.6}><primitive object={titA} /></group>
        <group position={tp(0.82)} userData={{ ry: 2.5 }} scale={1.55}><primitive object={titB} /></group>
        <group position={[AC.x + 0.06, 0.004, AC.z + 0.52]} userData={{ ry: 1.2 }} scale={1.45}><primitive object={titC} /></group>
      </group>
      <Near at={[idx("active"), idx("active")]}>
        <Tag p={[AC.x - 0.55, 0.22, AC.z + 0.1]} t="Лиса · мех + хвост-«одеяло»" side="l" at={[idx("active") - 0.3, idx("active") + 0.4]} />
        <Tag p={[AC.x + 0.5, 0.42, AC.z + 0.2]} t="Заяц-беляк · белый мех" side="r" at={[idx("active") - 0.3, idx("active") + 0.4]} />
        <Tag p={[AC.x + 0.26, 0.58, AC.z - 0.12]} t="Синица · перья, ищет корм" side="r" at={[idx("active") - 0.3, idx("active") + 0.4]} />
      </Near>
    </group>
  );
}

// ───────── «Музейный зал» над миром: тёмный купол для глобуса и сравнения ─────────
export function MuseumVoid() {
  const mat = useMemo(() => new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: {},
    vertexShader: "varying vec3 vP; void main(){ vP = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
    fragmentShader: "varying vec3 vP; void main(){ float h = vP.y; vec3 top = vec3(0.045, 0.055, 0.068); vec3 mid = vec3(0.075, 0.08, 0.088); vec3 low = vec3(0.05, 0.045, 0.042); vec3 c = h > 0.0 ? mix(mid, top, smoothstep(0.0, 0.7, h)) : mix(mid, low, smoothstep(0.0, -0.5, h)); gl_FragColor = vec4(c, 1.0); }",
  }), []);
  return (
    <mesh material={mat} position={[20, 200, 0]} renderOrder={-1}>
      <sphereGeometry args={[70, 32, 16]} />
    </mesh>
  );
}

const D2R = Math.PI / 180;
/** точка на сфере по широте/долготе (в координатах SphereGeometry three.js: долгота 0 на +X, восток к −Z) */
function ll(lat: number, lon: number, r: number) {
  const la = lat * D2R, lo = lon * D2R;
  return v3(Math.cos(la) * Math.cos(lo) * r, Math.sin(la) * r, -Math.cos(la) * Math.sin(lo) * r);
}

// ───────── Глобус: пути белого аиста; синица остаётся ─────────
type StorkG = { scene: THREE.Group; animations: THREE.AnimationClip[] };
export function GlobeSet() {
  const hi = S.tier === "high";
  const [map, rough] = useTexture([hi ? "/tex/earth_2k.webp" : "/tex/earth_1k.webp", "/tex/earth_rough.webp"]);
  useMemo(() => { map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 8; }, [map]);
  const stork = useGLTF("/models/stork.glb") as unknown as StorkG;
  const R = 1.2;
  // маршруты (схема): западный через Гибралтар, восточный через Босфор и долину Нила
  const routes = useMemo(() => [
    [[53, 10], [47, 4], [41, -2], [36, -5.5], [28, -9], [18, -10], [13, -6]],
    [[53, 21], [47, 25], [41, 29], [35, 33], [27, 32], [18, 33], [8, 33], [-2, 34], [-14, 32], [-25, 28]],
  ].map((pts) => new THREE.CatmullRomCurve3(pts.map(([la, lo]) => ll(la, lo, R * 1.012)))), []);
  const { tubes, flock, mixers, atm, pins } = useMemo(() => {
    const tm = new THREE.MeshBasicMaterial({ color: "#ecc87a", transparent: true, opacity: 0.95, fog: false });
    const tubes = routes.map((c) => { const g = new THREE.TubeGeometry(c, 160, 0.0095, 7, false); const m = new THREE.Mesh(g, tm); return m; });
    const flock: { o: THREE.Object3D; r: number; off: number; sp: number; h: number }[] = [];
    const mixers: THREE.AnimationMixer[] = [];
    const clip = stork.animations[0];
    for (let i = 0; i < (hi ? 9 : 6); i++) {
      const o = stork.scene.clone(true);
      o.traverse((x) => { const me = x as THREE.Mesh; if (me.isMesh) { const mm = (me.material as THREE.MeshStandardMaterial).clone(); mm.fog = false; mm.emissive = new THREE.Color("#2b323b"); mm.roughness = 0.45; me.material = mm; } });
      o.scale.setScalar(0.0011);
      const mx = new THREE.AnimationMixer(o); const a = mx.clipAction(clip); a.time = Math.random() * clip.duration; a.play(); mixers.push(mx);
      flock.push({ o, r: i % 2, off: (i * 0.137) % 1, sp: 0.035 + (i % 3) * 0.006, h: 0.045 + (i % 3) * 0.016 });
    }
    const atm = new THREE.ShaderMaterial({
      transparent: true, side: THREE.BackSide, depthWrite: false, fog: false, blending: THREE.NormalBlending,
      vertexShader: "varying vec3 vN; varying vec3 vV; void main(){ vec4 mv = modelViewMatrix * vec4(position, 1.0); vN = normalize(normalMatrix * normal); vV = normalize(-mv.xyz); gl_Position = projectionMatrix * mv; }",
      fragmentShader: "varying vec3 vN; varying vec3 vV; void main(){ float f = pow(1.0 - abs(dot(vN, vV)), 3.0); gl_FragColor = vec4(vec3(0.62, 0.72, 0.85), f * 0.35); }",
    });
    const pins = [ll(55.7, 37.6, R * 1.004), ll(52.5, 13.4, R * 1.004)];
    return { tubes, flock, mixers, atm, pins };
  }, [routes, stork, hi]);
  const root = useRef<THREE.Group>(null!);
  const lamp = useRef<THREE.PointLight>(null!);
  const tmp = useMemo(() => ({ p: v3(0, 0, 0), q: v3(0, 0, 0), up: v3(0, 0, 0), m: new THREE.Matrix4() }), []);
  useFrame((_, dt) => {
    const i = idx("migration");
    const on = S.g > i - 0.6 && S.g < i + 2;
    lamp.current.intensity = on ? 2.4 : 0;
    if (!on) return;
    // глобус медленно поворачивается к Европе/Африке
    root.current.rotation.set(0.5, -Math.PI / 2 - 22 * D2R + Math.sin(S.t * 0.05) * 0.06, 0, "XYZ");
    const draw = smooth(seg(S.g, i - 0.4, i + 0.05));
    tubes.forEach((t) => t.geometry.setDrawRange(0, Math.floor((t.geometry.index ? t.geometry.index.count : 0) * draw)));
    flock.forEach((f, n) => {
      mixers[n].update(Math.min(dt, 0.05));
      const c = routes[f.r];
      const k = (f.off + S.t * f.sp) % 1;
      const u = k * draw;
      c.getPointAt(Math.min(0.999, u), tmp.p);
      c.getPointAt(Math.min(1, u + 0.01), tmp.q);
      tmp.up.copy(tmp.p).normalize();
      f.o.position.copy(tmp.p).addScaledVector(tmp.up, f.h);
      tmp.q.addScaledVector(tmp.q.clone().normalize(), f.h);
      tmp.m.lookAt(tmp.q, f.o.position, tmp.up); // модель аиста смотрит вдоль −Z → разворачиваем
      f.o.quaternion.setFromRotationMatrix(tmp.m);
      f.o.visible = u > 0.01 && k < 0.97;
    });
  });
  return (
    <group position={GLOBE.toArray()}>
      <group ref={root}>
        <mesh>
          <sphereGeometry args={[R, 96, 64]} />
          <meshStandardMaterial map={map} roughnessMap={rough} roughness={1} metalness={0} fog={false} envMapIntensity={0.5} />
        </mesh>
        <mesh scale={1.06} material={atm}><sphereGeometry args={[R, 64, 32]} /></mesh>
        {tubes.map((t, i) => <primitive key={i} object={t} />)}
        {flock.map((f, i) => <primitive key={"s" + i} object={f.o} />)}
        {pins.map((p, i) => (
          <mesh key={"p" + i} position={p.toArray()}><sphereGeometry args={[0.012, 12, 8]} /><meshBasicMaterial color="#f3efe7" fog={false} /></mesh>
        ))}
        <Near at={[idx("migration"), idx("q4")]}>
          <Tag p={ll(12, 20, R * 1.02).toArray() as [number, number, number]} t="Зимовка аистов: Африка — есть корм" side="r" at={[idx("migration") - 0.2, idx("q4") + 0.4]} />
          <Tag p={ll(55.7, 37.6, R * 1.01).toArray() as [number, number, number]} t="Синицы, воробьи — остаются" side="r" at={[idx("migration") - 0.2, idx("q4") + 0.4]} />
          <Tag p={ll(50, 6, R * 1.02).toArray() as [number, number, number]} t="Белый аист — улетает" side="l" at={[idx("migration") - 0.2, idx("q4") + 0.4]} />
        </Near>
      </group>
      <pointLight ref={lamp} position={[3.5, 2.6, 5]} color="#fff1e0" intensity={0} distance={30} decay={0} />
    </group>
  );
}

// ───────── Сравнение: снег собирается в пять групп ─────────
const GROUP_V = /* glsl */ `
uniform float uT; uniform float uK; uniform float uPR; uniform float uPulse;
attribute vec3 aTarget; attribute vec4 aSeed; attribute float aGroup;
varying float vA; varying float vG;
void main(){
  vec3 drift = (aSeed.xyz - 0.5) * vec3(9.0, 4.0, 3.0);
  drift.y = mod(aSeed.y * 4.0 - uT * (0.18 + aSeed.w * 0.2), 4.0) - 1.8;
  drift.x += sin(uT * 0.5 + aSeed.w * 30.0) * 0.2;
  float d = aSeed.w * 0.4 + aGroup * 0.06;
  float m = clamp(uK * 1.5 - d, 0.0, 1.0); m = m * m * (3.0 - 2.0 * m);
  vec3 tgt = aTarget + vec3(sin(uT * 1.7 + aSeed.x * 40.0), cos(uT * 1.3 + aSeed.z * 30.0), 0.0) * 0.006 * (1.0 + uPulse);
  vec3 p = mix(drift, tgt, m);
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  gl_Position = projectionMatrix * mv;
  gl_PointSize = clamp(mix(0.02, 0.012, m) * (0.6 + aSeed.x * 0.8) * uPR * 900.0 / -mv.z, 0.0, 22.0 * uPR);
  vA = 0.55 + 0.45 * m; vG = step(0.985, fract(aSeed.z * 91.7 + uT * 0.3 * (0.5 + aSeed.w)));
}`;
const GROUP_F = /* glsl */ `
varying float vA; varying float vG;
void main(){ vec2 c = gl_PointCoord - 0.5; float a = smoothstep(0.5, 0.1, length(c)) * vA; if (a < 0.01) discard;
  gl_FragColor = vec4(mix(vec3(0.9, 0.93, 0.97), vec3(1.0, 0.96, 0.88) * 1.5, vG * 0.6), a * 0.9); }`;

function samplePoints(root: THREE.Object3D, n: number, size: number, filter?: (m: THREE.Mesh) => boolean) {
  const meshes: THREE.Mesh[] = [];
  root.updateMatrixWorld(true);
  root.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh && !(m as unknown as THREE.InstancedMesh).isInstancedMesh && (!filter || filter(m))) meshes.push(m); });
  const out = new Float32Array(n * 3);
  if (!meshes.length) return out;
  const box = new THREE.Box3();
  meshes.forEach((m) => box.expandByObject(m));
  const c = box.getCenter(v3(0, 0, 0)), s = box.getSize(v3(0, 0, 0));
  const k = size / Math.max(s.x, s.y, s.z);
  const tmp = v3(0, 0, 0);
  const samplers = meshes.map((m) => new MeshSurfaceSampler(m).build());
  for (let i = 0; i < n; i++) {
    const j = i % samplers.length;
    samplers[j].sample(tmp); tmp.applyMatrix4(meshes[j].matrixWorld);
    out.set([(tmp.x - c.x) * k, (tmp.y - box.min.y) * k, (tmp.z - c.z) * k], i * 3);
  }
  return out;
}

export function GroupsSet() {
  const hi = S.tier === "high";
  const per = hi ? 2600 : 900;
  const gl = useThree((s) => s.gl);
  const bear = useGLTF("/models/bear.glb", "/draco/", true) as unknown as { scene: THREE.Group };
  const sq = useGLTF("/models/squirrel.glb", "/draco/", true) as unknown as { scene: THREE.Group };
  const fox = useGLTF("/models/hare.glb", "/draco/", true) as unknown as { scene: THREE.Group };
  const stork = useGLTF("/models/stork.glb") as unknown as { scene: THREE.Group };
  const { geo, mat } = useMemo(() => {
    const X = [-2.6, -1.3, 0, 1.3, 2.6];
    const sets: Float32Array[] = [];
    // 1) ёж (силуэт), 2) медведь, 3) белка, 4) аист в полёте, 5) заяц-беляк
    const hh = hedgehogSilhouette(per, 1); { let mx = 0; for (let i = 0; i < per; i++) mx = Math.max(mx, Math.abs(hh[i * 3]) * 2); const k = 0.8 / mx; for (let i = 0; i < hh.length; i++) hh[i] *= k; }
    sets.push(hh);
    const bs = bear.scene.clone(true); bs.rotation.set(-Math.PI / 2 * 0, -0.6, 0); sets.push(samplePoints(bs, per, 0.95, (m) => m.name.startsWith("fur")));
    sets.push(samplePoints(sq.scene, per, 0.8, (m) => m.name.startsWith("fur")));
    const st = stork.scene.clone(true); st.rotation.set(0.55, 0.35, 0); sets.push(samplePoints(st, per, 1.25));
    const fs = fox.scene.clone(true); fs.rotation.set(0, -0.5, 0); sets.push(samplePoints(fs, per, 0.75, (m) => m.name.startsWith("fur")));
    const N = per * 5;
    const tgt = new Float32Array(N * 3), seed = new Float32Array(N * 4), grp = new Float32Array(N);
    for (let gI = 0; gI < 5; gI++) for (let i = 0; i < per; i++) {
      const j = gI * per + i; const s = sets[gI];
      tgt[j * 3] = s[i * 3] + X[gI]; tgt[j * 3 + 1] = s[i * 3 + 1] - 0.35 + (gI === 3 ? 0.15 : 0); tgt[j * 3 + 2] = s[i * 3 + 2]; grp[j] = gI;
    }
    for (let i = 0; i < N * 4; i++) seed[i] = Math.random();
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(new Float32Array(N * 3), 3));
    geo.setAttribute("aTarget", new THREE.BufferAttribute(tgt, 3));
    geo.setAttribute("aSeed", new THREE.BufferAttribute(seed, 4));
    geo.setAttribute("aGroup", new THREE.BufferAttribute(grp, 1));
    geo.boundingSphere = new THREE.Sphere(v3(0, 0, 0), 50);
    const mat = new THREE.ShaderMaterial({ vertexShader: GROUP_V, fragmentShader: GROUP_F, transparent: true, depthWrite: false, fog: false,
      uniforms: { uT: { value: 0 }, uK: { value: 0 }, uPR: { value: 1 }, uPulse: { value: 0 } } });
    return { geo, mat };
  }, [bear, sq, fox, stork, per]);
  const lbl = useRef<(HTMLDivElement | null)[]>([]);
  useFrame(() => {
    const i = idx("groups");
    const on = S.g > i - 0.2 && S.g < i + 1.45 && S.fade < 0.3;
    lbl.current.forEach((el) => { if (el && el.classList.contains("on") !== on) el.classList.toggle("on", on); });
    mat.uniforms.uT.value = S.t;
    mat.uniforms.uK.value = S.reduced ? (S.g > i - 0.5 ? 1 : 0) : smooth(seg(S.g, i - 0.45, i + 0.05));
    mat.uniforms.uPR.value = gl.getPixelRatio();
    mat.uniforms.uPulse.value = smooth(seg(S.g, i + 0.5, i + 1));
  });
  const names = [["Глубокая спячка", "ёж, суслик"], ["Зимний покой", "медведь"], ["Запасы", "белка"], ["Миграция", "перелётные птицы"], ["Активная зимовка", "заяц, лиса, синица"]];
  return (
    <group position={GR.toArray()}>
      <points geometry={geo} material={mat} frustumCulled={false} renderOrder={6} />
      <Near at={[idx("groups"), idx("nobest")]}>
        {names.map(([a, b], k) => (
          <Html key={a} position={[[-2.6, -1.3, 0, 1.3, 2.6][k], -0.62, 0]} center zIndexRange={[4, 0]} style={{ pointerEvents: "none" }}>
            <div ref={(el) => { lbl.current[k] = el; }} className="glbl" style={{ transitionDelay: k * 110 + "ms" }}><b>{"0" + (k + 1)}</b><span>{a}</span><em>{b}</em></div>
          </Html>
        ))}
      </Near>
    </group>
  );
}
