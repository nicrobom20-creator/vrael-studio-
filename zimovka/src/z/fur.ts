"use client";
import { useMemo } from "react";
import { useGLTF } from "@react-three/drei";
import * as THREE from "three";
import { S } from "./store";

/** Мех «оболочками» (shell fur): тело рисуется N раз, каждая оболочка чуть дальше по нормали;
 *  фрагменты вне ворсинок отбрасываются — получается мягкий объёмный мех без текстур. */
export function furMaterial(o: { len: number; density: number; comb: [number, number, number]; tip?: number; bright?: number }) {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.92, metalness: 0, envMapIntensity: 0.9 });
  const uni = { uFurLen: { value: o.len }, uDensity: { value: o.density }, uComb: { value: new THREE.Vector3(...o.comb) }, uTip: { value: o.tip ?? 1.1 }, uBright: { value: o.bright ?? 1 } };
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, uni);
    sh.vertexShader = "attribute float aShell;\nattribute float _furlen;\nuniform float uFurLen;\nuniform vec3 uComb;\nvarying vec3 vBase;\nvarying float vSh;\n" +
      sh.vertexShader.replace("#include <begin_vertex>", "#include <begin_vertex>\n vSh = aShell; vBase = position;\n float fl = uFurLen * _furlen;\n transformed += normalize(objectNormal) * (aShell * fl) + uComb * (aShell * aShell * fl);");
    sh.fragmentShader = "uniform float uDensity;\nuniform float uTip;\nuniform float uBright;\nvarying vec3 vBase;\nvarying float vSh;\nfloat fh(vec3 p){ return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453); }\n" +
      sh.fragmentShader
        .replace("void main() {", "void main() {\n float fv = 1.0;\n if (vSh > 0.0) { vec3 q = vBase * uDensity; vec3 c = floor(q); vec3 f = fract(q) - 0.5; float h = fh(c);\n  vec3 j = vec3(fh(c + 1.7), fh(c + 3.1), fh(c + 5.3)) - 0.5; float d = length(f - j * 0.4); float hh = 0.45 + 0.55 * h;\n  if (vSh > hh || d > 0.78 * (1.0 - vSh / hh)) discard; fv = 0.7 + 0.5 * fh(c + 9.1); }")
        .replace("#include <color_fragment>", "#include <color_fragment>\n diffuseColor.rgb *= mix(0.55, uTip, pow(vSh, 0.8)) * fv * uBright;");
  };
  m.customProgramCacheKey = () => "fur1";
  return m;
}

type Nodes = { scene: THREE.Group };
/** Животное из GLB (тело «fur» + глаза/нос/коготки «bare»), мех оболочками */
export function useAnimal(url: string, o: { len: number; density: number; comb?: [number, number, number]; shells?: [number, number]; tip?: number; bright?: number }) {
  const g = useGLTF(url, "/draco/", true) as unknown as Nodes;
  return useMemo(() => {
    const root = new THREE.Group();
    const hi = S.tier === "high";
    const n = (o.shells ?? [20, 8])[hi ? 0 : 1];
    g.scene.traverse((ob) => {
      const me = ob as THREE.Mesh;
      if (!me.isMesh) return;
      const geo = me.geometry as THREE.BufferGeometry;
      if (ob.name.startsWith("fur") || ob.name.startsWith("Fur")) {
        if (!geo.getAttribute("_furlen")) geo.setAttribute("_furlen", new THREE.BufferAttribute(new Float32Array(geo.getAttribute("position").count).fill(1), 1));
        const mat = furMaterial({ len: o.len, density: o.density, comb: o.comb ?? [0, -0.35, 0], tip: o.tip, bright: o.bright });
        const im = new THREE.InstancedMesh(geo, mat, n + 1);
        const sh = new Float32Array(n + 1);
        for (let i = 0; i <= n; i++) { sh[i] = i / n; im.setMatrixAt(i, new THREE.Matrix4()); }
        geo.setAttribute("aShell", new THREE.InstancedBufferAttribute(sh, 1));
        im.instanceMatrix.needsUpdate = true;
        im.receiveShadow = true; im.castShadow = false; im.frustumCulled = false;
        root.add(im);
        // тень отбрасывает только «кожа» без оболочек
        const base = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false }));
        base.castShadow = hi; base.receiveShadow = false;
        root.add(base);
      } else {
        const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.32, metalness: 0, envMapIntensity: 0.7 });
        const b = new THREE.Mesh(geo, mat); b.castShadow = false; b.receiveShadow = true;
        root.add(b);
      }
    });
    return root;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [g, url]);
}
