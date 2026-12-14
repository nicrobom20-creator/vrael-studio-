"use client";
import { useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { flakeAt } from "./rig";
import { S, seg } from "./store";

/** Герой: снежинка-дендрит (шестилучевой ледяной кристалл), ~2 см. Процедурная геометрия. */
function dendrite() {
  const parts: THREE.BufferGeometry[] = [];
  const prism = (len: number, w: number) => {
    const g = new THREE.CylinderGeometry(w, w, len, 6, 1);
    g.rotateZ(Math.PI / 2); g.scale(1, 1, 0.28); g.translate(len / 2, 0, 0);
    return g;
  };
  const core = new THREE.CylinderGeometry(0.0022, 0.0022, 0.0009, 6); core.rotateX(Math.PI / 2); parts.push(core);
  for (let a = 0; a < 6; a++) {
    const rot = new THREE.Matrix4().makeRotationZ((a * Math.PI) / 3);
    const arm = prism(0.0105, 0.00052); arm.applyMatrix4(rot); parts.push(arm);
    for (let b = 1; b <= 4; b++) {
      const at = 0.0018 + b * 0.0019; const len = 0.0042 * (1 - b * 0.17);
      for (const sgn of [1, -1]) {
        const br = prism(len, 0.00034);
        br.applyMatrix4(new THREE.Matrix4().makeRotationZ((sgn * Math.PI) / 3));
        br.translate(at, 0, 0); br.applyMatrix4(rot); parts.push(br);
      }
    }
    const plate = new THREE.CylinderGeometry(0.0012, 0.0012, 0.0005, 6); plate.rotateX(Math.PI / 2); plate.translate(0.0108, 0, 0); plate.applyMatrix4(rot); parts.push(plate);
  }
  const g = mergeGeometries(parts.map((p) => p.toNonIndexed()));
  g.computeVertexNormals();
  return g;
}

export function Flake() {
  const ref = useRef<THREE.Mesh>(null!);
  const pos = useMemo(() => new THREE.Vector3(), []);
  const geo = useMemo(dendrite, []);
  const mat = useMemo(() => new THREE.MeshPhysicalMaterial({ color: "#eef4fb", roughness: 0.06, metalness: 0, clearcoat: 1, clearcoatRoughness: 0.05, ior: 1.31, envMapIntensity: 2.2, sheen: 0.4, sheenColor: new THREE.Color("#cfe0f0"), transparent: true, opacity: 0.94 }), []);
  useFrame(() => {
    flakeAt(S.p, S.t, pos);
    ref.current.position.copy(pos);
    const t = S.t;
    ref.current.rotation.set(0.5 + Math.sin(t * 0.6) * 0.5, t * 0.35, Math.sin(t * 0.4) * 0.3);
    // в гнезде: ложится на иглы и «засыпает»; к тизеру снова вращается
    const rest = seg(S.p, 0.56, 0.6) * (1 - seg(S.p, 0.9, 0.92));
    if (rest > 0) { ref.current.rotation.x = THREE.MathUtils.lerp(ref.current.rotation.x, 1.35, rest); ref.current.rotation.z *= 1 - rest; }
    ref.current.visible = !(S.p > 0.985);
  });
  return <mesh ref={ref} geometry={geo} material={mat} castShadow />;
}
