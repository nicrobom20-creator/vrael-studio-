"use client";
import { Suspense, useMemo, useRef, useState } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import { Environment } from "@react-three/drei";
import { EffectComposer, DepthOfField, GodRays, Vignette, Noise, ChromaticAberration, ToneMapping, N8AO, BrightnessContrast, HueSaturation } from "@react-three/postprocessing";
import { BlendFunction, ToneMappingMode, KernelSize, type DepthOfFieldEffect } from "postprocessing";
import * as THREE from "three";
import { Backdrop, SnowGround, Tracks, ShadowCatcher, Firs, Props, DenHint, Sun } from "./world";
import { Section } from "./section";
import { Hedgehog } from "./hedgehog";
import { FallingSnow, SnowMorph } from "./particles";
import { Flake } from "./flake";
import { useTex } from "./textures";
import { LayerLabels } from "./labels";
import { cameraAt, flakeAt, focusAt } from "./rig";
import { S, seg, vitalsAt, lerp, smooth } from "./store";
import { U } from "./patch";

/** Камера с инерцией + все покадровые величины сюжета */
function Director({ focus }: { focus: THREE.Vector3 }) {
  const camera = useThree((s) => s.camera) as THREE.PerspectiveCamera;
  const scene = useThree((s) => s.scene);
  const gl = useThree((s) => s.gl);
  const flake = useMemo(() => new THREE.Vector3(), []);
  const look = useMemo(() => new THREE.Vector3(), []);
  const fog = useMemo(() => new THREE.FogExp2("#c3ccd8", 0.03), []);
  useMemo(() => { scene.fog = fog; }, [scene, fog]);
  useFrame((_, delta) => {
    const dt = S.capture ? S.dt : Math.min(delta, 1 / 20);
    if (!S.capture) { S.dt = dt; S.t += dt; }
    // инерция: догон скролла (критически демпфированный), в reduced — без пролёта
    if (!S.capture && !S.reduced) S.p += (S.target - S.p) * (1 - Math.exp(-dt * 2.6));
    const p = S.p;
    const v = vitalsAt(p);
    S.vitals.temp = v.temp; S.vitals.pulse = v.pulse; S.vitals.breath = v.breath;
    // тепловизор: полоса проходит по ежу каждые ~3,2 с
    const th = smooth(seg(p, 0.6, 0.64)) * (1 - smooth(seg(p, 0.83, 0.87)));
    U.uThermal.value = th;
    U.uTemp01.value = (v.temp - 2) / 36;
    const cyc = (S.t % 3.2) / 3.2;
    U.uScan.value = lerp(-0.2, 0.32, Math.min(1, cyc * 1.3));
    U.uTime.value = S.t;
    flakeAt(p, S.t, flake);
    const pose = cameraAt(p, S.t, flake);
    camera.position.copy(pose.pos);
    look.copy(pose.look);
    camera.lookAt(look);
    // портрет (телефон): сохраняем горизонтальный угол кадра, как у широкоформатного плана
    let fov = pose.fov;
    if (camera.aspect < 1.2) {
      const h = 2 * Math.atan(Math.tan(THREE.MathUtils.degToRad(pose.fov) / 2) * 1.35);
      fov = Math.min(78, THREE.MathUtils.radToDeg(2 * Math.atan(Math.tan(h / 2) / camera.aspect)));
    }
    if (Math.abs(camera.fov - fov) > 0.01) { camera.fov = fov; camera.updateProjectionMatrix(); }
    focusAt(p, flake, focus);
    // под землёй туман теплее и плотнее, в общем плане — воздушная перспектива
    const under = smooth(seg(p, 0.52, 0.6)) * (1 - smooth(seg(p, 0.9, 0.95)));
    fog.density = lerp(lerp(0.016, 0.011, smooth(seg(p, 0.12, 0.2))), 0.035, under);
    fog.color.setRGB(lerp(0.55, 0.36, under), lerp(0.6, 0.35, under), lerp(0.68, 0.34, under));
    (window as unknown as { __info?: unknown }).__info = { calls: gl.info.render.calls, tris: gl.info.render.triangles, geos: gl.info.memory.geometries, tex: gl.info.memory.textures };
  }, -1);
  return null;
}

function Post({ hi, sun, focus }: { hi: boolean; sun: THREE.Mesh | null; focus: THREE.Vector3 }) {
  const sunReady = !!sun;
  const dof = useRef<DepthOfFieldEffect>(null);
  const camera = useThree((s) => s.camera);
  useFrame(() => {
    const e = dof.current; if (!e) return;
    const d = camera.position.distanceTo(focus);
    // глубина резкости как у объектива: макро — тонкая зона, общий план — широкая
    e.cocMaterial.worldFocusRange = Math.max(0.035, d * 0.55);
    e.bokehScale = d < 0.5 ? 3.2 : d < 2.5 ? 2.4 : 1.4;
  });
  if (!hi) {
    return (
      <EffectComposer multisampling={0}>
        <ToneMapping mode={ToneMappingMode.ACES_FILMIC} />
        <BrightnessContrast brightness={-0.03} contrast={0.14} />
        <Vignette offset={0.3} darkness={0.6} />
        <Noise opacity={0.035} premultiply blendFunction={BlendFunction.ADD} />
      </EffectComposer>
    );
  }
  return (
    <EffectComposer multisampling={4} autoClear={false}>
      <N8AO halfRes aoRadius={0.6} intensity={1.6} distanceFalloff={0.6} color="#1a1612" />
      {sunReady ? <GodRays sun={sun!} samples={48} density={0.94} decay={0.93} weight={0.32} exposure={0.28} clampMax={1} blur kernelSize={KernelSize.SMALL} /> : <></>}
      <DepthOfField ref={dof} target={focus} worldFocusRange={0.2} bokehScale={2.4} height={540} />
      <ChromaticAberration offset={new THREE.Vector2(0.00045, 0.0003)} radialModulation modulationOffset={0.35} />
      <ToneMapping mode={ToneMappingMode.ACES_FILMIC} />
      <BrightnessContrast brightness={-0.03} contrast={0.14} />
      <HueSaturation saturation={-0.06} />
      <Vignette offset={0.28} darkness={0.66} />
      <Noise opacity={0.04} premultiply blendFunction={BlendFunction.ADD} />
    </EffectComposer>
  );
}

function World({ hi }: { hi: boolean }) {
  const tex = useTex();
  const [sun, setSun] = useState<THREE.Mesh | null>(null);
  const focus = useMemo(() => new THREE.Vector3(), []);
  return (
    <>
      <Director focus={focus} />
      <Environment files="/tex/env_1k.hdr" environmentIntensity={0.85} />
      <Backdrop hi={hi} />
      <Sun shadowSize={hi ? 4096 : 1024} sunRef={setSun} />
      <SnowGround tex={tex} />
      <Tracks />
      <ShadowCatcher />
      <Firs big={hi ? 12 : 6} small={hi ? 5 : 3} />
      <Props />
      <DenHint tex={tex} />
      <Section tex={tex} leaves={hi ? 1600 : 700} />
      <LayerLabels />
      <Hedgehog count={hi ? 9000 : 4000} />
      <Flake />
      <SnowMorph count={hi ? 26000 : 9000} />
      <FallingSnow count={hi ? 7000 : 2500} />
      <Post hi={hi} sun={sun} focus={focus} />
    </>
  );
}

export default function Scene({ hi }: { hi: boolean }) {
  return (
    <Suspense fallback={null}>
      <World hi={hi} />
    </Suspense>
  );
}
