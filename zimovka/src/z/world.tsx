"use client";
import { useEffect, useMemo, useRef } from "react";
import { useFrame, useThree, type ThreeElements } from "@react-three/fiber";
import { useGLTF, useTexture } from "@react-three/drei";
import * as THREE from "three";
import { GroundedSkybox } from "three/examples/jsm/objects/GroundedSkybox.js";
import { patch } from "./patch";
import { DEN, SUN_DIR } from "./rig";
import { S, seg } from "./store";
import type { Tex } from "./textures";

function rng(seed: number) { let s = seed >>> 0; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); }

/** Фото-фон: HDRI «snowy_forest_path_01» (Poly Haven, CC0), спроецированный на землю */
export function Backdrop({ hi }: { hi: boolean }) {
  const scene = useThree((s) => s.scene);
  const tex = useTexture(hi ? "/tex/bg_4k.webp" : "/tex/bg_2k.webp");
  useEffect(() => {
    tex.mapping = THREE.EquirectangularReflectionMapping;
    tex.colorSpace = THREE.SRGBColorSpace;
    const sky = new GroundedSkybox(tex, 3.2, 110, 96);
    sky.position.y = 3.2 - 0.012;
    sky.rotation.y = 0.0;
    const m = sky.material as THREE.MeshBasicMaterial;
    m.fog = false;
    m.color = new THREE.Color(0.66, 0.69, 0.75); // в линейном пространстве, чтобы фото легло под AgX
    patch(m, { cut: true });
    scene.add(sky);
    return () => { scene.remove(sky); sky.geometry.dispose(); };
  }, [tex, scene]);
  return null;
}

/** Снежный покров вокруг пня: PBR-снег, сугробы, мягкий край переходит в фото */
export function SnowGround({ tex }: { tex: Tex }) {
  const { geo, mat } = useMemo(() => {
    const geo = new THREE.PlaneGeometry(30, 30, 220, 220);
    geo.rotateX(-Math.PI / 2);
    const pos = geo.getAttribute("position");
    const col = new Float32Array(pos.count * 4);
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i), z = pos.getZ(i);
      const r = Math.hypot(x, z);
      const trench = Math.max(Math.abs(x) - 0.95, 0) + Math.max(-z, 0) * 0 + Math.max(z - 1.75, 0);
      const flat = Math.min(1, Math.max(0, (Math.hypot(Math.max(Math.abs(x) - 0.9, 0), Math.max(z - 1.7, 0, -z - 0.6)) - 0.05) / 0.9));
      let h = 0.05 * Math.sin(x * 0.9 + z * 0.4) + 0.035 * Math.sin(x * 2.3 - z * 1.7) + 0.012 * Math.sin(x * 7.1 + z * 5.3);
      h += 0.14 * Math.exp(-((x + 0.9) ** 2 + (z + 0.7) ** 2) / 0.5); // сугроб у бревна
      h *= flat; void trench;
      pos.setY(i, h);
      const a = 1 - Math.min(1, Math.max(0, (r - 7) / 6));
      col.set([1, 1, 1, a * a * (3 - 2 * a)], i * 4);
    }
    geo.setAttribute("color", new THREE.BufferAttribute(col, 4));
    geo.computeVertexNormals();
    const rep = (t: THREE.Texture) => { const c = t.clone(); c.repeat.set(9, 9); c.needsUpdate = true; return c; };
    const mat = new THREE.MeshStandardMaterial({
      map: rep(tex.snow), normalMap: rep(tex.snowN), roughnessMap: rep(tex.snowArm), aoMap: rep(tex.snowArm),
      normalScale: new THREE.Vector2(0.8, 0.8), roughness: 1, color: "#f4f7fb", vertexColors: true, transparent: true, depthWrite: true,
    });
    patch(mat, { cut: true, glints: true });
    return { geo, mat };
  }, [tex]);
  return <mesh geometry={geo} material={mat} receiveShadow renderOrder={1} />;
}

/** Ловец теней поверх фото-земли */
export function ShadowCatcher() {
  const mat = useMemo(() => patch(new THREE.ShadowMaterial({ opacity: 0.32, color: new THREE.Color("#1e2a40") }), { cut: true }), []);
  return (
    <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.003, 0]} material={mat} receiveShadow renderOrder={0}>
      <ringGeometry args={[9.5, 60, 96, 1]} />
    </mesh>
  );
}

type GLTFNodes = { scene: THREE.Group };

function prepModel(root: THREE.Object3D, snowCap: number | undefined, cut: boolean) {
  root.traverse((o) => {
    const m = o as THREE.Mesh;
    if (m.isMesh) {
      m.castShadow = true; m.receiveShadow = true;
      const mat = (m.material as THREE.MeshStandardMaterial).clone();
      mat.envMapIntensity = 1.25; mat.metalness = 0; mat.metalnessMap = null; mat.side = THREE.FrontSide; mat.shadowSide = THREE.BackSide; mat.aoMap = null;
      patch(mat, { snowCap, cut });
      m.material = mat;
    }
  });
}

/** Ели-подросты (fir_sapling, Poly Haven CC0) и высокие ели из тех же моделей */
export function Firs({ big, small }: { big: number; small: number }) {
  const g = useGLTF("/models/fir_sapling.glb", false, true) as unknown as GLTFNodes;
  const variants = useMemo(() => {
    const root = g.scene.clone(true);
    prepModel(root, 0.5, true);
    const list: THREE.Object3D[] = [];
    root.updateMatrixWorld(true);
    // каждая модель-подрост — отдельный вариант; центрируем по основанию
    const tops = root.children.length === 1 ? root.children[0].children : root.children;
    for (const c of tops) {
      const box = new THREE.Box3().setFromObject(c);
      const wrap = new THREE.Group();
      const cc = c.clone(true);
      cc.position.sub(new THREE.Vector3((box.min.x + box.max.x) / 2, box.min.y, (box.min.z + box.max.z) / 2));
      wrap.add(cc);
      wrap.userData.h = box.max.y - box.min.y;
      list.push(wrap);
    }
    return list.filter((w) => w.userData.h > 0.3);
  }, [g]);
  const items = useMemo(() => {
    const r = rng(7);
    const out: { p: [number, number, number]; s: number; ry: number; v: number }[] = [];
    // подрост у гнезда (1–1,4 м)
    const near: [number, number, number, number][] = [[1.05, 0, -0.85, 1.1], [-1.55, 0, 0.15, 1.3], [1.9, 0, 1.2, 0.9], [-2.4, 0, -1.4, 1.5], [0.4, 0, -2.0, 1.2]];
    near.slice(0, small).forEach(([x, y, z, s], i) => out.push({ p: [x, y, z], s, ry: r() * 6.28, v: i % 3 }));
    // высокие ели 8–12 м по кругу, коридор камеры свободен
    let tries = 0;
    while (out.length < small + big && tries++ < 400) {
      const a = r() * Math.PI * 2, d = 4.5 + r() * 13;
      const x = Math.cos(a) * d, z = Math.sin(a) * d;
      if (x > -1.5 && x < 5 && z > -0.5 && z < 10) continue;
      if (Math.hypot(x - DEN.x, z - DEN.z) < 3) continue;
      if (out.some((o) => Math.hypot(o.p[0] - x, o.p[2] - z) < 2.6)) continue;
      out.push({ p: [x, 0, z], s: 6.5 + r() * 3, ry: r() * 6.28, v: Math.floor(r() * 3) });
    }
    return out;
  }, [big, small]);
  if (!variants.length) return null;
  return (
    <group>
      {items.map((it, i) => {
        const base = variants[it.v % variants.length];
        const k = it.s / Math.max(0.5, base.userData.h);
        return <primitive key={i} object={base.clone(true)} position={it.p} scale={k} rotation={[0, it.ry, 0]} />;
      })}
    </group>
  );
}

function Model({ url, snowCap, cut = true, ...props }: { url: string; snowCap?: number; cut?: boolean } & ThreeElements["group"]) {
  const g = useGLTF(url, false, true) as unknown as GLTFNodes;
  const obj = useMemo(() => { const c = g.scene.clone(true); prepModel(c, snowCap, cut); return c; }, [g, snowCap, cut]);
  return <primitive object={obj} {...props} />;
}

/** Пень с корнями, поваленное бревно, наземные корни (Poly Haven, CC0) */
export function Props() {
  return (
    <group>
      <Model url="/models/tree_stump_01.glb" snowCap={0.55} position={[0.02, -0.06, -0.42]} scale={0.85} rotation={[0, 0.6, 0]} />
      <Model url="/models/pine_roots.glb" snowCap={0.6} position={[0.05, -0.05, -0.55]} scale={0.95} rotation={[0, 2.2, 0]} />
      <Model url="/models/dead_tree_trunk.glb" snowCap={0.45} position={[-1.35, 0.0, -0.9]} scale={1.0} rotation={[0, -0.35, 0.02]} />
      <Model url="/models/dead_tree_trunk.glb" snowCap={0.45} position={[DEN.x + 2.0, 0.55, DEN.z - 0.4]} scale={1.2} rotation={[0, Math.PI / 2 + 0.25, -0.35]} />
    </group>
  );
}

/** Намёк на берлогу для тизера: заснеженный холм под выворотнем с тёмным входом */
export function DenHint({ tex }: { tex: Tex }) {
  const { mat, geo, hole } = useMemo(() => {
    const rep = (t: THREE.Texture) => { const c = t.clone(); c.repeat.set(3, 2); c.needsUpdate = true; return c; };
    const mat = new THREE.MeshStandardMaterial({ map: rep(tex.snow), normalMap: rep(tex.snowN), roughness: 0.85, color: "#eef2f7" });
    const geo = new THREE.SphereGeometry(1, 96, 48, 0, Math.PI * 2, 0, Math.PI / 2);
    const pos = geo.getAttribute("position");
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
      const n = 1 + 0.06 * Math.sin(x * 5.1 + z * 3.3) + 0.04 * Math.sin(x * 11.0 - y * 7.0 + z * 5.0) + 0.02 * Math.sin(z * 19.0 + x * 13.0);
      pos.setXYZ(i, x * n, y * n, z * n);
    }
    geo.computeVertexNormals();
    // неровная арка входа
    const sh = new THREE.Shape();
    for (let i = 0; i <= 48; i++) {
      const a = (i / 48) * Math.PI; const r = 1 + 0.08 * Math.sin(a * 7.0 + 1.0) + 0.05 * Math.sin(a * 13.0);
      const x = Math.cos(a) * 0.36 * r, y = Math.sin(a) * 0.3 * r;
      if (i === 0) sh.moveTo(x, -0.04); sh.lineTo(x, y);
    }
    sh.lineTo(-0.36, -0.04);
    const hole = new THREE.ShapeGeometry(sh, 12);
    return { mat, geo, hole };
  }, [tex]);
  return (
    <group position={[DEN.x, 0, DEN.z]}>
      <mesh geometry={geo} material={mat} scale={[2.4, 1.15, 1.9]} position={[0, -0.25, -0.6]} castShadow receiveShadow />
      <mesh geometry={hole} position={[2.31, 0.0, -0.35]} rotation={[0, Math.PI / 2, -0.05]}>
        <meshStandardMaterial color="#080605" roughness={1} />
      </mesh>
    </group>
  );
}

/** Низкое зимнее солнце: свет, тени и «диск» для объёмных лучей */
export function Sun({ shadowSize, sunRef }: { shadowSize: number; sunRef: React.Ref<THREE.Mesh> }) {
  const light = useRef<THREE.DirectionalLight>(null!);
  const scene = useThree((s) => s.scene);
  useEffect(() => { scene.add(light.current.target); }, [scene]);
  useFrame(() => {
    // тень следует за зоной интереса
    const c = S.p > 0.88 ? new THREE.Vector3().lerpVectors(new THREE.Vector3(), DEN, seg(S.p, 0.9, 1)) : new THREE.Vector3(0, 0, 0);
    light.current.position.copy(c).addScaledVector(SUN_DIR, 30);
    light.current.target.position.copy(c);
  });
  const sp = SUN_DIR.clone().multiplyScalar(95);
  return (
    <group>
      <directionalLight ref={light} color="#ffd2a6" intensity={4.2} castShadow
        shadow-mapSize-width={shadowSize} shadow-mapSize-height={shadowSize} shadow-bias={-0.0004} shadow-normalBias={0.02}
        shadow-camera-left={-12} shadow-camera-right={12} shadow-camera-top={12} shadow-camera-bottom={-12} shadow-camera-near={1} shadow-camera-far={70} />
      <hemisphereLight args={["#aebfd6", "#4a4038", 0.22]} />
      <mesh ref={sunRef} position={sp}>
        <sphereGeometry args={[1.6, 24, 16]} />
        <meshBasicMaterial color={[5.0, 4.2, 3.3]} fog={false} />
      </mesh>
    </group>
  );
}
