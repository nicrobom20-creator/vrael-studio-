import * as THREE from "three";

/** Общие юниформы шейдерных патчей */
export const U = {
  // разрез земли: x-центр, полуширина, z плоскости разреза, глубина траншеи (анимируется)
  uCut: { value: new THREE.Vector4(0, 0.9, 0, 0) },
  // отверстие гнезда в задней стенке: cx, cy, rx, ry
  uHole: { value: new THREE.Vector4(0, -0.37, 0.23, 0.155) },
  // камера суслика: cx, cy, rx, ry; лаз — отрезок a→b (xy) и радиус
  uHole2: { value: new THREE.Vector4(0.56, -0.8, 0.165, 0.105) },
  uTun: { value: new THREE.Vector4(0.66, -0.77, 0.9, -0.33) },
  // тепловизор
  uScan: { value: -10 },
  uThermal: { value: 0 },
  uTemp01: { value: 1 },
  uTime: { value: 0 },
};

type PatchOpts = { cutBias?: number; cut?: boolean; snowCap?: number; thermal?: boolean; glints?: boolean; hole?: boolean };

const VERT_DECL = "varying vec3 vCutW;\nvarying vec3 vWN;\n";
const VERT_MAIN = "\n{ vec4 cw = vec4(transformed, 1.0);\n#ifdef USE_INSTANCING\n cw = instanceMatrix * cw;\n#endif\n cw = modelMatrix * cw; vCutW = cw.xyz; vWN = normalize(mat3(modelMatrix) * normal); }\n";

const FRAG_DECL = "varying vec3 vCutW;\nvarying vec3 vWN;\nuniform vec4 uCut;\nuniform vec4 uHole;\nuniform vec4 uHole2;\nuniform vec4 uTun;\nuniform float uScan;\nuniform float uThermal;\nuniform float uTemp01;\nuniform float uTime;\nfloat zhash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }\n" +
  // природная палитра тепловизора: сланец → серо-голубой → охра → ржавчина → солома (без неона)
  "vec3 thermalPal(float h){ h = clamp(h,0.0,1.0);\n vec3 c0=vec3(0.035,0.055,0.085), c1=vec3(0.11,0.16,0.21), c2=vec3(0.36,0.26,0.13), c3=vec3(0.48,0.15,0.06), c4=vec3(0.72,0.55,0.30);\n if(h<0.3) return mix(c0,c1,h/0.3); if(h<0.6) return mix(c1,c2,(h-0.3)/0.3); if(h<0.85) return mix(c2,c3,(h-0.6)/0.25); return mix(c3,c4,(h-0.85)/0.15); }\n";

const CUT_DISCARD = "\n if (uCut.w > 0.001 && abs(vCutW.x - uCut.x) < uCut.y && vCutW.z > uCut.z + 0.001 && vCutW.z < uCut.z + uCut.w && vCutW.y > -1.12) discard;\n";
const HOLE_DISCARD = "\n if (vWN.z > 0.5) { vec2 hq = (vCutW.xy - uHole.xy) / uHole.zw; float an = atan(hq.y, hq.x); float edge = 1.0 + 0.09 * sin(an * 5.0 + 1.3) + 0.05 * sin(an * 11.0) + 0.03 * sin(an * 23.0 + 2.0); if (length(hq) < edge) discard;\n vec2 h2 = (vCutW.xy - uHole2.xy) / uHole2.zw; float a2 = atan(h2.y, h2.x); if (length(h2) < 1.0 + 0.07 * sin(a2 * 6.0 + 0.5) + 0.04 * sin(a2 * 13.0)) discard;\n vec2 ta = vCutW.xy - uTun.xy, tb = uTun.zw - uTun.xy; float th = clamp(dot(ta, tb) / dot(tb, tb), 0.0, 1.0); if (length(ta - tb * th) < 0.043 + 0.004 * sin(th * 40.0)) discard; }\n";

export function patch(m: THREE.Material, o: PatchOpts) {
  const mm = m as THREE.MeshStandardMaterial;
  const prev = mm.onBeforeCompile;
  mm.onBeforeCompile = (sh, r) => {
    prev?.call(mm, sh, r);
    Object.assign(sh.uniforms, U);
    sh.uniforms.uSnowCap = { value: o.snowCap ?? 2 };
    sh.vertexShader = VERT_DECL + sh.vertexShader.replace("#include <project_vertex>", "#include <project_vertex>" + VERT_MAIN);
    let f = FRAG_DECL + "uniform float uSnowCap;\n" + sh.fragmentShader;
    let pre = "";
    if (o.cut) pre += CUT_DISCARD.replace("uCut.z + 0.001", "uCut.z + " + (o.cutBias ?? 0.001).toFixed(4));
    if (o.hole) pre += HOLE_DISCARD;
    f = f.replace("void main() {", "void main() {" + pre);
    if (o.snowCap !== undefined && f.includes("#include <normal_fragment_maps>")) {
      f = f.replace("#include <normal_fragment_maps>", "#include <normal_fragment_maps>\n { vec3 wn = inverseTransformDirection(normal, viewMatrix); float n1 = zhash(floor(vCutW.xz*40.0)); float sm = smoothstep(uSnowCap, uSnowCap + 0.22, wn.y + (n1-0.5)*0.18); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.80,0.84,0.90), sm); }");
    }
    if (o.thermal) {
      f = f.replace("#include <opaque_fragment>", "#include <opaque_fragment>\n if (uThermal > 0.001) { vec3 V = normalize(vViewPosition); float facing = abs(dot(normalize(normal), V));\n float heat = uTemp01 * (0.62 + 0.38 * facing) + (zhash(floor(vCutW.xy*300.0)) - 0.5) * 0.03;\n float behind = smoothstep(uScan + 0.004, uScan - 0.05, vCutW.x) * uThermal;\n float band = (1.0 - smoothstep(0.0, 0.006, abs(vCutW.x - uScan))) * uThermal;\n float lum = dot(gl_FragColor.rgb, vec3(0.299, 0.587, 0.114));\n gl_FragColor.rgb = mix(gl_FragColor.rgb, thermalPal(heat) * (0.45 + 2.2 * lum), behind * 0.7);\n gl_FragColor.rgb += vec3(0.55,0.52,0.46) * band * 0.35; }");
    }
    if (o.glints) {
      f = f.replace("#include <opaque_fragment>", "#include <opaque_fragment>\n { vec2 gc = floor(vCutW.xz * 260.0); float h = zhash(gc); float tw = zhash(gc + floor(cameraPosition.xz * 6.0 + cameraPosition.y * 4.0)); gl_FragColor.rgb += vec3(1.0,0.97,0.92) * step(0.9975, h) * step(0.6, tw) * 0.9; }");
    }
    sh.fragmentShader = f;
  };
  mm.customProgramCacheKey = () => JSON.stringify(o) + (mm.type);
  mm.needsUpdate = true;
  return m;
}
