"use client";
import { Suspense, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import { Environment } from "@react-three/drei";
import { EffectComposer, DepthOfField, GodRays, Vignette, Noise, ChromaticAberration, ToneMapping, N8AO, BrightnessContrast, HueSaturation } from "@react-three/postprocessing";
import { BlendFunction, ToneMappingMode, KernelSize, type DepthOfFieldEffect } from "postprocessing";
import * as THREE from "three";
import { Backdrop, SnowGround, Tracks, ShadowCatcher, Firs, Props, Sun } from "./world";
import { GateG, DenSet, SquirrelSet, ActiveSet, MuseumVoid, GlobeSet, GroupsSet } from "./sets";
import { oldP } from "./slides";
import { Section } from "./section";
import { Hedgehog } from "./hedgehog";
import { FallingSnow, SnowMorph } from "./particles";
import { Flake } from "./flake";
import { useTex } from "./textures";
import { LayerLabels } from "./labels";
import { cameraG, flakeAt, focusAt } from "./rig";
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
  const camOut = useMemo(() => ({ fade: 0, custom: false }), []);
  useMemo(() => { scene.fog = fog; gl.info.autoReset = false; }, [scene, fog, gl]);
  useMemo(() => { if (typeof location !== "undefined" && location.search.includes("dbg=1")) (window as unknown as { __dbg?: unknown }).__dbg = { scene, gl }; }, [scene, gl]);
  useFrame((_, delta) => {
    const dt = S.capture ? S.dt : Math.min(delta, 1 / 20);
    if (!S.capture) { S.dt = dt; S.t += dt; }
    // инерция: догон скролла (критически демпфированный), в reduced — без пролёта
    if (!S.capture) S.g = S.reduced ? S.target : S.g + (S.target - S.g) * (1 - Math.exp(-dt * 2.2));
    S.p = oldP(S.g);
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
    const pose = cameraG(S.g, S.t, flake, camOut);
    S.fade = camOut.fade;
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
    if (camOut.custom) { focus.copy(pose.look); S.focus[0] = pose.look.x; S.focus[1] = pose.look.y; S.focus[2] = pose.look.z; } else focusAt(p, flake, focus);
    // под землёй туман теплее и плотнее, в общем плане — воздушная перспектива
    const under = smooth(seg(p, 0.52, 0.6)) * (1 - smooth(seg(p, 0.9, 0.95)));
    fog.density = pose.pos.y > 100 ? 0 : lerp(lerp(0.016, 0.011, smooth(seg(p, 0.12, 0.2))), 0.035, under);
    fog.color.setRGB(lerp(0.55, 0.36, under), lerp(0.6, 0.35, under), lerp(0.68, 0.34, under));
    // автосброс выключен: за кадр копятся все проходы (тени + сцена + постобработка), читаем итог прошлого кадра и обнуляем
    (window as unknown as { __info?: unknown }).__info = { calls: gl.info.render.calls, tris: gl.info.render.triangles, geos: gl.info.memory.geometries, tex: gl.info.memory.textures };
    gl.info.reset();
  }, -1);
  return null;
}

/** Видимость по прогрессу: то, что в данном кадре не видно (лес при взгляде на разрез), не рисуем и не отправляем в теневой проход */
function Gate({ hide, children }: { hide: [number, number]; children: ReactNode }) {
  const g = useRef<THREE.Group>(null!);
  useFrame(() => { if (g.current) g.current.visible = !(S.p > hide[0] && S.p < hide[1]); });
  return <group ref={g}>{children}</group>;
}

/** Тени: на слабых устройствах и при просадке fps карта теней пересчитывается не каждый кадр (солнце неподвижно) */
function ShadowPacer() {
  const gl = useThree((s) => s.gl);
  const n = useRef(0);
  useEffect(() => { gl.shadowMap.needsUpdate = true; }, [gl]);
  useFrame(() => {
    if (S.capture) return;
    const every = S.tier === "high" && !S.mobile ? [1, 3, 10][S.lvl] : [2, 4, 12][S.lvl];
    if (every === 1) { gl.shadowMap.autoUpdate = true; return; }
    gl.shadowMap.autoUpdate = false;
    if (n.current++ % every === 0) gl.shadowMap.needsUpdate = true;
  }, -2);
  return null;
}

function Post({ hi, lvl, sun, focus }: { hi: boolean; lvl: number; sun: THREE.Mesh | null; focus: THREE.Vector3 }) {
  const sunReady = !!sun;
  const gl = useThree((s) => s.gl);
  // аварийный уровень: без постобработки — тон-маппинг делает сам рендерер
  useEffect(() => {
    if (lvl < 2) return;
    gl.toneMapping = THREE.ACESFilmicToneMapping; gl.toneMappingExposure = 0.95;
    return () => { gl.toneMapping = THREE.NoToneMapping; };
  }, [lvl, gl]);
  const dof = useRef<DepthOfFieldEffect>(null);
  const camera = useThree((s) => s.camera);
  useFrame(() => {
    const e = dof.current; if (!e) return;
    const d = camera.position.distanceTo(focus);
    // глубина резкости как у объектива: макро — тонкая зона, общий план — широкая
    e.cocMaterial.worldFocusRange = Math.max(0.035, d * 0.55);
    e.bokehScale = d < 0.5 ? 3.2 : d < 2.5 ? 2.4 : 1.4;
  });
  if (lvl >= 2) return null;
  if (!hi || lvl >= 1) {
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

function World({ hi, lvl }: { hi: boolean; lvl: number }) {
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
      <ShadowPacer />
      <Gate hide={[0.6, 0.88]}>
        <Firs big={hi ? 8 : 3} small={hi ? 5 : 2} />
        <Props />
      </Gate>
      <GateG on={[[0, 4.6], [7.5, 14.6], [20.5, 23]]}><DenSet tex={tex} /></GateG>
      <GateG on={[[13.4, 16.5], [20.5, 23]]}><SquirrelSet tex={tex} /></GateG>
      <GateG on={[[17.4, 18.6], [20.5, 23]]}><ActiveSet tex={tex} /></GateG>
      <GateG on={[[15.4, 21.5]]}><MuseumVoid /></GateG>
      <GateG on={[[15.4, 18.5]]}><GlobeSet /></GateG>
      <GateG on={[[18.4, 21.5]]}><GroupsSet /></GateG>
      <Section tex={tex} leaves={hi ? 1600 : 450} />
      <LayerLabels />
      <GateG on={[[3.5, 10.6]]}><Hedgehog count={hi ? 7000 : 4000} /></GateG>
      <Flake />
      <SnowMorph count={hi ? 18000 : 5000} />
      <FallingSnow count={hi ? 5000 : 1500} />
      <Post hi={hi} lvl={lvl} sun={sun} focus={focus} />
    </>
  );
}

export default function Scene({ hi, lvl }: { hi: boolean; lvl: number }) {
  return (
    <Suspense fallback={null}>
      <World hi={hi} lvl={lvl} />
    </Suspense>
  );
}
