"use client";
import { useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { patch } from "./patch";
import { NEST } from "./rig";
import { S } from "./store";

/** Спящий европейский ёж (Erinaceus europaeus), свёрнутый в плотный клубок ~18 см.
 *  Процедурный: подшёрсток + тысячи инстанс-игл (кремовое основание, тёмно-бурая полоса, светлый кончик),
 *  у каждой иглы своя длина, толщина, наклон и оттенок. Мордочка спрятана внутрь клубка. */
function spineGeometry() {
  const L = 1; // длина нормирована, масштаб в матрице
  const g = new THREE.CylinderGeometry(0.0, 1, L, 5, 8, false); // острый кончик вверху
  g.translate(0, L / 2, 0);
  const pos = g.getAttribute("position");
  const col = new Float32Array(pos.count * 3);
  const base = new THREE.Color("#cbbb9c"), band = new THREE.Color("#22170f"), band2 = new THREE.Color("#4e3726"), tip = new THREE.Color("#e8dcc4");
  const c = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    const h = pos.getY(i);
    if (h < 0.22) c.copy(base).lerp(band2, h / 0.22 * 0.6);
    else if (h < 0.32) c.copy(band2).lerp(band, (h - 0.22) / 0.1);
    else if (h < 0.84) c.copy(band);
    else c.copy(band).lerp(tip, Math.min(1, (h - 0.84) / 0.08));
    col.set([c.r, c.g, c.b], i * 3);
  }
  g.setAttribute("color", new THREE.BufferAttribute(col, 3));
  return g;
}

// клубок слегка приплюснут и вытянут
export const BODY_R = new THREE.Vector3(0.094, 0.078, 0.086);

export function Hedgehog({ count }: { count: number }) {
  const group = useRef<THREE.Group>(null!);
  const phase = useRef(0);
  const { spines, spineMat, furMat, pawMat } = useMemo(() => {
    const geo = spineGeometry();
    const spineMat = patch(new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.38, metalness: 0, clearcoat: 0.35, clearcoatRoughness: 0.4, envMapIntensity: 1.0 }), { thermal: true });
    const furMat = patch(new THREE.MeshStandardMaterial({ color: "#2b211b", roughness: 1 }), { thermal: true });
    const pawMat = patch(new THREE.MeshStandardMaterial({ color: "#6e5646", roughness: 0.8 }), { thermal: true });
    const spines = new THREE.InstancedMesh(geo, spineMat, count);
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0);
    // «шов» клубка: там спрятаны мордочка и лапы (низ-перед), иглы сходятся к нему
    const seam = new THREE.Vector3(0.55, -0.83, 0.1).normalize();
    const golden = Math.PI * (3 - Math.sqrt(5));
    const c = new THREE.Color();
    let n = 0;
    for (let i = 0; i < count * 1.25 && n < count; i++) {
      const y = 1 - (i / (count * 1.25 - 1)) * 2; const r = Math.sqrt(Math.max(0, 1 - y * y)); const th = golden * i;
      const dir = new THREE.Vector3(Math.cos(th) * r, y, Math.sin(th) * r);
      // лёгкий шум положения, чтобы не было видно спирали Фибоначчи
      dir.x += (Math.random() - 0.5) * 0.03; dir.y += (Math.random() - 0.5) * 0.03; dir.z += (Math.random() - 0.5) * 0.03; dir.normalize();
      const ds = dir.dot(seam);
      if (ds > 0.86) continue; // узкая щель снизу, мордочки не видно
      const p = new THREE.Vector3(dir.x * BODY_R.x, dir.y * BODY_R.y, dir.z * BODY_R.z).multiplyScalar(0.93);
      const nrm = new THREE.Vector3(dir.x / BODY_R.x, dir.y / BODY_R.y, dir.z / BODY_R.z).normalize();
      // иглы торчат почти радиально, перекрещиваясь; у шва — ложатся к нему
      const tang = seam.clone().sub(nrm.clone().multiplyScalar(seam.dot(nrm))).normalize();
      const d = nrm.clone()
        .addScaledVector(tang, 0.25 + Math.max(0, ds) * 0.9)
        .add(new THREE.Vector3(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).multiplyScalar(0.55))
        .normalize();
      q.setFromUnitVectors(up, d);
      const len = (0.018 + Math.random() * 0.008) * (ds > 0.5 ? 0.75 : 1);
      const w = 0.00085 + Math.random() * 0.00035;
      s.set(w, len, w);
      m.compose(p, q, s);
      spines.setMatrixAt(n, m);
      // оттенок: от светлых «седых» до тёмных игл
      const t = Math.random();
      c.setRGB(1, 1, 1).multiplyScalar(t < 0.12 ? 1.18 : t > 0.85 ? 0.7 : 0.88 + Math.random() * 0.2);
      spines.setColorAt(n, c);
      n++;
    }
    spines.count = n;
    spines.castShadow = true; spines.receiveShadow = true;
    spines.instanceMatrix.needsUpdate = true;
    return { spines, spineMat, furMat, pawMat };
  }, [count]);

  useFrame(() => {
    // мягкое дыхание: частота из живых показателей (≈50 → ≤13 вдохов/мин), амплитуда тоже падает
    phase.current += S.dt * (S.vitals.breath / 60) * Math.PI * 2;
    const b = 0.5 - 0.5 * Math.cos(phase.current);
    const amp = 0.012 + 0.018 * (S.vitals.breath / 50);
    group.current.scale.set(1 + amp * b * 0.5, 1 + amp * b, 1 + amp * b * 0.7);
  });

  return (
    <group position={NEST} rotation={[0.05, -0.5, 0.12]}>
      <group ref={group}>
        <mesh material={furMat} scale={BODY_R} castShadow receiveShadow>
          <sphereGeometry args={[0.97, 48, 32]} />
        </mesh>
        <primitive object={spines} />
        {/* кончик носа и лапка чуть видны в щели клубка */}
        <mesh material={pawMat} position={[0.045, -0.07, 0.014]} rotation={[0.3, 0, -0.8]} scale={[0.012, 0.007, 0.01]}>
          <sphereGeometry args={[1, 16, 10]} />
        </mesh>
        <mesh position={[0.052, -0.066, -0.004]}>
          <sphereGeometry args={[0.0042, 14, 10]} />
          <meshStandardMaterial color="#0e0a09" roughness={0.2} />
        </mesh>
      </group>
    </group>
  );
}

/** Точки силуэта ежа «в полный рост» (для частиц снега): купол с иглами, острая мордочка, ушки, лапки */
export function hedgehogSilhouette(n: number, scale = 1.8) {
  const out = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    const r = Math.random();
    let x = 0, y = 0, z = 0;
    if (r < 0.74) {
      // купол спины; иглы — точки, вынесенные наружу и назад
      const u = Math.random() * Math.PI * 2, w = Math.acos(Math.random() * 0.98);
      const dx = Math.sin(w) * Math.cos(u), dz = Math.sin(w) * Math.sin(u), dy = Math.cos(w);
      const sp = 1 + Math.pow(Math.random(), 2.2) * 0.38;
      x = dx * 0.125 * sp - (sp - 1) * 0.05; y = dy * 0.075 * sp + 0.032; z = dz * 0.08 * sp;
    } else if (r < 0.86) {
      // мордочка: конус вперёд-вниз до носа
      const k = Math.pow(Math.random(), 0.8); const rr = (1 - k) * 0.032 * Math.sqrt(Math.random()); const a = Math.random() * 6.283;
      x = 0.105 + k * 0.08; y = 0.045 - k * 0.022 + Math.sin(a) * rr; z = Math.cos(a) * rr;
    } else if (r < 0.89) {
      // ушки
      const sgn = Math.random() < 0.5 ? 1 : -1;
      x = 0.1 + Math.random() * 0.01; y = 0.085 + Math.random() * 0.015; z = sgn * (0.025 + Math.random() * 0.008);
    } else if (r < 0.97) {
      const leg = Math.floor(Math.random() * 4); const lx = leg < 2 ? 0.07 : -0.065; const lz = leg % 2 ? 0.045 : -0.045;
      x = lx + (Math.random() - 0.5) * 0.018; y = Math.random() * 0.034; z = lz + (Math.random() - 0.5) * 0.016;
    } else {
      x = (Math.random() - 0.5) * 0.22; y = 0.03 + Math.random() * 0.01; z = (Math.random() - 0.5) * 0.12;
    }
    out.set([x * scale, y * scale, z * scale], i * 3);
  }
  return out;
}
