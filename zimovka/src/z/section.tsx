"use client";
import { useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import { useGLTF } from "@react-three/drei";
import * as THREE from "three";
import { patch, U } from "./patch";
import { NEST } from "./rig";
import { S, seg, ease } from "./store";
import type { Tex } from "./textures";
import { SuslikBurrow } from "./sets";

const HALF_W = 0.9, FLOOR = -1.1, DEPTH = 1.7;

/** Почвенный разрез: снег (с настом) / лесная подстилка / гумус / минеральный горизонт */
function layeredMaterial(tex: Tex, hole: boolean) {
  const m = new THREE.MeshStandardMaterial({ color: "#ffffff", roughness: 0.95, normalMap: tex.soilN, normalScale: new THREE.Vector2(1.2, 1.2) });
  m.onBeforeCompile = (sh) => {
    sh.uniforms.tSnow = { value: tex.snow };
    sh.uniforms.tLit = { value: tex.litter };
    sh.uniforms.tSoil = { value: tex.soil };
    sh.fragmentShader = "uniform sampler2D tSnow; uniform sampler2D tLit; uniform sampler2D tSoil;\n" + sh.fragmentShader.replace(
      "#include <map_fragment>",
      `{
        vec3 wp = vCutW;
        vec2 uvA = (abs(vWN.z) > 0.5 ? wp.xy : (abs(vWN.x) > 0.5 ? wp.zy : wp.xz)) * 1.6;
        float n1 = zhash(floor(uvA * 30.0));
        float sl = -0.27 + 0.02 * sin(wp.x * 7.0 + wp.z * 7.0) + 0.012 * sin(wp.x * 19.0 + wp.z * 17.0);
        float ll = -0.36 + 0.014 * sin(wp.x * 13.0 + 1.7 + wp.z * 5.0) + 0.008 * sin(wp.x * 41.0);
        float hl = -0.62 + 0.03 * sin(wp.x * 5.0 + 0.4) + 0.015 * sin(wp.x * 17.0);
        vec3 cSnow = texture2D(tSnow, uvA * 0.9).rgb * vec3(0.93, 0.97, 1.04);
        // слоистость снега: тонкие полосы снегопадов
        cSnow *= 0.94 + 0.06 * sin(wp.y * 160.0 + sin(wp.x * 6.0) * 2.0);
        vec3 cLit = texture2D(tLit, uvA * 1.4).rgb * 0.8;
        vec3 cHum = texture2D(tSoil, uvA * 0.8).rgb * vec3(0.48, 0.42, 0.38);
        vec3 cMin = texture2D(tSoil, uvA * 0.6 + 0.37).rgb * vec3(1.05, 0.92, 0.74);
        float aS = smoothstep(sl - 0.006, sl + 0.006, wp.y);
        float aL = smoothstep(ll - 0.01, ll + 0.01, wp.y);
        float aH = smoothstep(hl - 0.05, hl + 0.05, wp.y + (n1 - 0.5) * 0.03);
        vec3 col = mix(cMin, cHum, aH);
        col = mix(col, cLit, aL);
        col = mix(col, cSnow, aS);
        // наст: голубоватая ледяная прослойка у основания снега
        col = mix(col, vec3(0.62, 0.72, 0.82), (1.0 - smoothstep(0.0, 0.008, abs(wp.y - (sl + 0.025)))) * 0.5 * aS);
        diffuseColor.rgb *= col;
      }`
    );
  };
  patch(m, { hole });
  m.customProgramCacheKey = () => "layers2" + hole;
  return m;
}

const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

/** Подземные корни: модель pine_roots (Poly Haven, CC0), повёрнута вертикально и «срезана» плоскостью разреза */
function UndergroundRoots() {
  const g = useGLTF(S.tier === "high" ? "/models/pine_roots.glb" : "/models/pine_roots_lo.glb", false, true) as unknown as { scene: THREE.Group };
  const items = useMemo(() => {
    const list: { p: [number, number, number]; r: [number, number, number]; s: number }[] = [
      { p: [0.08, -0.08, 0.01], r: [-1.3, 0.4, 0.15], s: 0.62 },
      { p: [-0.45, -0.22, 0.01], r: [-1.35, 2.6, 0.3], s: 0.55 },
      { p: [0.52, -0.26, 0.01], r: [-1.25, -0.7, -0.4], s: 0.52 },
      { p: [-0.1, -0.62, 0.0], r: [-1.5, 1.4, 0.2], s: 0.45 },
      { p: [0.35, -0.7, 0.0], r: [-1.45, -2.0, 0.1], s: 0.4 },
    ];
    return (S.tier === "high" ? list : list.slice(0, 3)).map((it) => {
      const c = g.scene.clone(true);
      c.traverse((o) => {
        const m = o as THREE.Mesh;
        if (m.isMesh) {
          const mat = (m.material as THREE.MeshStandardMaterial).clone();
          mat.color = new THREE.Color("#b8a596"); mat.metalness = 0; mat.metalnessMap = null; mat.envMapIntensity = 1.4; mat.side = THREE.FrontSide; mat.shadowSide = THREE.BackSide; mat.aoMap = null;
          patch(mat, { cut: true, cutBias: 0.045 }); // выступают из стенки на ~2 см, как срезанные
          m.material = mat; m.castShadow = true; m.receiveShadow = true;
        }
      });
      return { obj: c, ...it };
    });
  }, [g]);
  return (
    <group>
      {items.map((it, i) => <primitive key={i} object={it.obj} position={it.p} rotation={it.r} scale={it.s} />)}
    </group>
  );
}

/** Гнездо: плотная подушка из сухих листьев и травинок вокруг ежа */
function Nest({ leaves }: { leaves: number }) {
  const { leafMesh, grassMesh } = useMemo(() => {
    const leafShape = new THREE.Shape();
    leafShape.moveTo(0, -0.022); leafShape.bezierCurveTo(0.014, -0.012, 0.012, 0.012, 0, 0.026); leafShape.bezierCurveTo(-0.012, 0.012, -0.014, -0.012, 0, -0.022);
    const lg = new THREE.ShapeGeometry(leafShape, 5);
    // изгиб листа
    const lp = lg.getAttribute("position");
    for (let i = 0; i < lp.count; i++) { const x = lp.getX(i); lp.setZ(i, x * x * 18 + Math.abs(lp.getY(i)) * 0.15); }
    lg.computeVertexNormals();
    const lm = new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, roughness: 0.8, color: "#ffffff" });
    const leafMesh = new THREE.InstancedMesh(lg, lm, leaves);
    const gg = new THREE.PlaneGeometry(0.0022, 0.09, 1, 6); gg.translate(0, 0.045, 0);
    const gp = gg.getAttribute("position");
    for (let i = 0; i < gp.count; i++) { const y = gp.getY(i); gp.setZ(i, y * y * 4); }
    gg.computeVertexNormals();
    const gm = new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, roughness: 0.7, color: "#ffffff" });
    const nGrass = Math.round(leaves * 0.7);
    const grassMesh = new THREE.InstancedMesh(gg, gm, nGrass);
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), s = new THREE.Vector3();
    const pal = ["#5a3c22", "#7b5530", "#40291a", "#8e6a3e", "#6a5038", "#9a7a4e", "#3a2c20"].map((c) => new THREE.Color(c));
    const straw = ["#a89466", "#8b7a52", "#c2ad7c", "#6f6244"].map((c) => new THREE.Color(c));
    const place = (i: number, mesh: THREE.InstancedMesh, colr: THREE.Color[], sc: number) => {
      // распределение: чаша вокруг ежа (низ и бока) + заполнение полости
      const u = Math.random() * Math.PI * 2; const w = Math.acos(1 - Math.random() * 1.75);
      const dx = Math.sin(w) * Math.cos(u), dy = -Math.cos(w), dz = Math.sin(w) * Math.sin(u);
      const shell = 0.105 + Math.pow(Math.random(), 1.6) * 0.17;
      let px = NEST.x + dx * shell * 1.15, py = NEST.y + 0.01 + dy * shell * 0.8, pz = NEST.z + dz * shell;
      // не закрывать ежа: спереди листья только снизу (подстилка), по бокам и сверху — за ним
      if (dy > -0.55) pz = Math.min(pz, NEST.z - 0.02 - Math.random() * 0.05); else pz = Math.min(pz, 0.05);
      if (dy > -0.55 && Math.abs(dx) < 0.6 && dy > -0.2) { py += 0.0; pz -= 0.04; }
      e.set(Math.random() * 6.28, Math.random() * 6.28, Math.random() * 6.28); q.setFromEuler(e);
      const k = sc * (0.45 + Math.random() * 0.6); s.set(k, k, k);
      m.compose(new THREE.Vector3(px, py, pz), q, s); mesh.setMatrixAt(i, m);
      mesh.setColorAt(i, colr[Math.floor(Math.random() * colr.length)].clone().multiplyScalar(0.65 + Math.random() * 0.5));
    };
    for (let i = 0; i < leaves; i++) place(i, leafMesh, pal, 1);
    for (let i = 0; i < nGrass; i++) place(i, grassMesh, straw, 0.8);
    for (const mm of [leafMesh, grassMesh]) { mm.castShadow = true; mm.receiveShadow = true; mm.instanceMatrix.needsUpdate = true; }
    return { leafMesh, grassMesh };
  }, [leaves]);
  return (<><primitive object={leafMesh} /><primitive object={grassMesh} /></>);
}

export function Section({ tex, leaves }: { tex: Tex; leaves: number }) {
  const side = useRef<THREE.Group>(null!);
  const root = useRef<THREE.Group>(null!);
  const lamp = useRef<THREE.SpotLight>(null!);
  const { back, sideM, floorM, hollowM } = useMemo(() => {
    const back = layeredMaterial(tex, true);
    const sideM = layeredMaterial(tex, false);
    const floorM = layeredMaterial(tex, false);
    const soil = tex.soil.clone(); soil.repeat.set(3, 3); soil.needsUpdate = true;
    const hollowM = new THREE.MeshStandardMaterial({ map: soil, normalMap: tex.soilN, roughness: 1, side: THREE.BackSide, color: "#806a58" });
    return { back, sideM, floorM, hollowM };
  }, [tex]);

  useFrame(() => {
    const k = S.g > 10.6 ? 0 : ease(seg(S.p, 0.505, 0.57)); // после части про ежа и суслика траншея закрывается
    U.uCut.value.w = k * DEPTH;
    side.current.visible = k > 0.001;
    side.current.scale.z = Math.max(0.001, k);
    lamp.current.target.position.copy(NEST); lamp.current.target.updateMatrixWorld();
    lamp.current.intensity = 7.0 * seg(S.p, 0.53, 0.6) * (1 - seg(S.p, 0.95, 1));
    root.current.visible = S.g < 10.6;
  });

  const H = -FLOOR;
  return (
    <group ref={root}>
      <mesh material={back} position={[0, FLOOR / 2, 0]} receiveShadow>
        <planeGeometry args={[HALF_W * 2, H, 1, 1]} />
      </mesh>
      {/* полость норы за срезом: тёмная земля, края неровные */}
      <mesh material={hollowM} position={[NEST.x, NEST.y, 0]} scale={[0.25, 0.17, 0.24]} receiveShadow>
        <sphereGeometry args={[1, 40, 24, Math.PI, Math.PI]} />
      </mesh>
      <Nest leaves={leaves} />
      <UndergroundRoots />
      <SuslikBurrow tex={tex} />
      <group ref={side}>
        <mesh material={sideM} position={[-HALF_W, FLOOR / 2, DEPTH / 2]} rotation={[0, Math.PI / 2, 0]} receiveShadow>
          <planeGeometry args={[DEPTH, H]} />
        </mesh>
        <mesh material={sideM} position={[HALF_W, FLOOR / 2, DEPTH / 2]} rotation={[0, -Math.PI / 2, 0]} receiveShadow>
          <planeGeometry args={[DEPTH, H]} />
        </mesh>
        <mesh material={floorM} position={[0, FLOOR, DEPTH / 2]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
          <planeGeometry args={[HALF_W * 2, DEPTH]} />
        </mesh>
      </group>
      <spotLight ref={lamp} position={[1.0, 0.45, 1.5]} angle={0.42} penumbra={1} decay={1.2} distance={6} color="#ffdcb8" intensity={0} castShadow={false} />
    </group>
  );
}
