"use client";
import { useMemo } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import * as THREE from "three";
import { hedgehogSilhouette } from "./hedgehog";
import { S, seg, smooth } from "./store";

const FALL_V = /* glsl */ `
uniform float uT; uniform vec3 uCam; uniform float uPR; uniform float uBox; uniform float uSize;
attribute vec4 aSeed;
varying float vA;
void main(){
  vec3 p = aSeed.xyz * uBox;
  p.y -= uT * (0.45 + aSeed.w * 0.5);
  p.x += sin(uT * 0.6 + aSeed.w * 30.0) * 0.25 + uT * 0.12;
  p.z += cos(uT * 0.5 + aSeed.w * 17.0) * 0.18;
  vec3 rel = mod(p - uCam + uBox * 0.5, uBox) - uBox * 0.5;
  vec3 wp = uCam + rel;
  vec4 mv = viewMatrix * vec4(wp, 1.0);
  gl_Position = projectionMatrix * mv;
  float sz = uSize * (0.5 + aSeed.w);
  gl_PointSize = clamp(sz * uPR * 260.0 / -mv.z, 0.0, 28.0 * uPR);
  vA = smoothstep(0.05, 0.4, -mv.z) * (1.0 - smoothstep(uBox * 0.35, uBox * 0.5, length(rel)));
}`;
const FALL_F = /* glsl */ `
varying float vA;
void main(){ vec2 c = gl_PointCoord - 0.5; float d = length(c); float a = smoothstep(0.5, 0.15, d) * vA; if (a < 0.01) discard; gl_FragColor = vec4(vec3(0.93, 0.95, 0.98), a * 0.85); }
`;

/** Падающий снег вокруг камеры (бесконечный объём) */
export function FallingSnow({ count }: { count: number }) {
  const camera = useThree((s) => s.camera);
  const gl = useThree((s) => s.gl);
  const { geo, mat } = useMemo(() => {
    const geo = new THREE.BufferGeometry();
    const seed = new Float32Array(count * 4);
    for (let i = 0; i < count * 4; i++) seed[i] = Math.random();
    geo.setAttribute("aSeed", new THREE.BufferAttribute(seed, 4));
    geo.setAttribute("position", new THREE.BufferAttribute(new Float32Array(count * 3), 3));
    geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e6);
    const mat = new THREE.ShaderMaterial({
      vertexShader: FALL_V, fragmentShader: FALL_F, transparent: true, depthWrite: false,
      uniforms: { uT: { value: 0 }, uCam: { value: new THREE.Vector3() }, uPR: { value: 1 }, uBox: { value: 14 }, uSize: { value: 0.012 } },
    });
    return { geo, mat };
  }, [count]);
  useFrame(() => {
    geo.setDrawRange(0, S.lvl >= 1 ? Math.floor(count * 0.5) : count);
    mat.uniforms.uT.value = S.t * (S.reduced ? 0.3 : 1);
    mat.uniforms.uCam.value.copy(camera.position);
    mat.uniforms.uPR.value = gl.getPixelRatio();
    // в макро-плане снежинки ближе и мельче, в общем плане — крупнее объём
    const wide = camera.position.y > 3 ? 1 : 0;
    mat.uniforms.uBox.value = 10 + wide * 8;
  });
  return <points geometry={geo} material={mat} frustumCulled={false} renderOrder={5} />;
}

const MORPH_V = /* glsl */ `
uniform float uT; uniform float uMorph; uniform float uScatter; uniform vec3 uCenter; uniform float uPR; uniform float uBreath;
attribute vec3 aTarget; attribute vec4 aSeed;
varying float vA; varying float vGlint;
void main(){
  // 1) свободный снег в объёме вокруг пня
  vec3 drift = uCenter + (aSeed.xyz - 0.5) * vec3(3.2, 2.4, 3.2);
  drift.y = uCenter.y - 0.3 + mod(aSeed.y * 2.4 - uT * (0.25 + aSeed.w * 0.25), 2.4);
  drift.x += sin(uT * 0.7 + aSeed.w * 40.0) * 0.12;
  // 2) точка силуэта ежа (с лёгким «дыханием»)
  vec3 tgt = uCenter + aTarget * (1.0 + uBreath * 0.02) + vec3(sin(uT*2.0+aSeed.w*50.0), cos(uT*1.7+aSeed.x*40.0), sin(uT*1.3+aSeed.z*30.0)) * 0.0025;
  float delay = aSeed.w * 0.45;
  float m = clamp((uMorph * 1.45 - delay), 0.0, 1.0);
  m = m * m * (3.0 - 2.0 * m);
  vec3 p = mix(drift, tgt, m);
  // 3) рассыпание: порыв ветра уносит снег
  float s = clamp(uScatter * 1.5 - aSeed.x * 0.5, 0.0, 1.0);
  vec3 out1 = tgt + normalize(aTarget + vec3(0.0, 0.05, 0.0) + (aSeed.xyz - 0.5) * 0.6) * s * 1.4 + vec3(1.6, 0.35, -0.4) * s * s;
  out1.y -= s * s * 0.3;
  p = mix(p, out1, s);
  vec4 mv = viewMatrix * vec4(p, 1.0);
  gl_Position = projectionMatrix * mv;
  float sz = mix(0.0055, 0.0026, m) * (0.6 + aSeed.x * 0.8);
  gl_PointSize = clamp(sz * uPR * 900.0 / -mv.z, 0.0, 24.0 * uPR);
  vA = smoothstep(0.03, 0.15, -mv.z);
  vGlint = step(0.985, fract(aSeed.z * 91.7 + uT * 0.35 * (0.5 + aSeed.w)));
}`;
const MORPH_F = /* glsl */ `
uniform float uAlpha;
varying float vA; varying float vGlint;
void main(){ vec2 c = gl_PointCoord - 0.5; float d = length(c); float a = smoothstep(0.5, 0.1, d) * vA * uAlpha; if (a < 0.01) discard;
  vec3 col = mix(vec3(0.90, 0.93, 0.97), vec3(1.0, 0.97, 0.9) * 1.6, vGlint * 0.6);
  gl_FragColor = vec4(col, a * 0.92); }
`;

/** Тысячи снежинок собираются в силуэт ежа и рассыпаются обратно (GPU-морфинг по точкам формы) */
export function SnowMorph({ count }: { count: number }) {
  const gl = useThree((s) => s.gl);
  const { geo, mat } = useMemo(() => {
    const geo = new THREE.BufferGeometry();
    const seed = new Float32Array(count * 4);
    for (let i = 0; i < count * 4; i++) seed[i] = Math.random();
    geo.setAttribute("aSeed", new THREE.BufferAttribute(seed, 4));
    geo.setAttribute("aTarget", new THREE.BufferAttribute(hedgehogSilhouette(count, 1.8), 3));
    geo.setAttribute("position", new THREE.BufferAttribute(new Float32Array(count * 3), 3));
    geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e6);
    const mat = new THREE.ShaderMaterial({
      vertexShader: MORPH_V, fragmentShader: MORPH_F, transparent: true, depthWrite: false,
      uniforms: { uT: { value: 0 }, uMorph: { value: 0 }, uScatter: { value: 0 }, uCenter: { value: new THREE.Vector3(0.02, 0.02, 0.05) }, uPR: { value: 1 }, uAlpha: { value: 0 }, uBreath: { value: 0 } },
    });
    return { geo, mat };
  }, [count]);
  useFrame(() => {
    geo.setDrawRange(0, S.lvl >= 1 ? Math.floor(count * 0.5) : count);
    const p = S.p;
    const u = mat.uniforms;
    u.uT.value = S.t;
    u.uPR.value = gl.getPixelRatio();
    u.uMorph.value = smooth(seg(p, 0.355, 0.43));
    u.uScatter.value = smooth(seg(p, 0.465, 0.53));
    u.uAlpha.value = smooth(seg(p, 0.32, 0.36)) * (1 - smooth(seg(p, 0.52, 0.56)));
    u.uBreath.value = Math.sin(S.t * 2.0);
  });
  return <points geometry={geo} material={mat} frustumCulled={false} renderOrder={6} />;
}
