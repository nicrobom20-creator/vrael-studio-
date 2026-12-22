"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { Canvas, advance } from "@react-three/fiber";
import { useProgress } from "@react-three/drei";
import * as THREE from "three";
import gsap from "gsap";
import Scene from "./Scene";
import Overlay from "./Overlay";
import { S } from "./store";
import { N_SLIDES } from "./slides";
import { next, prev, go, toggleNotes, setGoHook, nav, setCur, revealAll } from "./nav";

declare global {
  interface Window { __zim?: { render: (p: number, t: number, dt?: number) => void; ready: () => boolean; fps: () => number; frameMs: () => number } }
}

function Loader() {
  const { progress, active } = useProgress();
  const [gone, setGone] = useState(false);
  useEffect(() => { if (!active && progress >= 100) { const t = setTimeout(() => setGone(true), 900); return () => clearTimeout(t); } }, [active, progress]);
  if (gone) return null;
  return (
    <div className={"loader" + (!active && progress >= 100 ? " out" : "")} role="status" aria-live="polite">
      <p className="kick">Зимовка животных</p>
      <div className="lbar"><div style={{ transform: "scaleX(" + progress / 100 + ")" }} /></div>
      <p className="tiny">Загрузка леса · {Math.round(progress)}%</p>
      <a className="btn atlasLink" href="/atlas/">Открыть атлас без 3D →</a>
    </div>
  );
}

export default function Experience() {
  const [cfg] = useState(() => {
    const q = typeof window !== "undefined" ? new URLSearchParams(location.search) : new URLSearchParams();
    const w = typeof window !== "undefined";
    const coarse = w && (matchMedia("(pointer: coarse)").matches || innerWidth < 820);
    // телефон/планшет: iOS и Android по UA, iPadOS «под Mac» по касаниям
    const mobile = w && (coarse || /iPhone|iPad|iPod|Android|Mobile/i.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1));
    const tier = q.get("tier") === "low" ? "low" : q.get("tier") === "high" ? "high" : mobile ? "low" : "high";
    const reduced = q.get("reduced") === "1" || (w && matchMedia("(prefers-reduced-motion: reduce)").matches);
    const capture = q.get("capture") === "1";
    const p0 = q.get("g") ?? (typeof location !== "undefined" && /^#\d+$/.test(location.hash) ? String(parseInt(location.hash.slice(1)) - 1) : null);
    const auto = q.get("auto") !== "0" && !capture;
    // тир нужен уже при первом рендере сцены (текстуры/модели выбираются по нему)
    S.tier = tier as "high" | "low"; S.mobile = mobile; S.lvl = 0;
    return { tier, mobile, reduced, capture, auto, p0: p0 && Number.isFinite(Number(p0)) ? Number(p0) : null };
  });
  // потолок DPR: телефон ≤ 1.25 (штатно) → 1.0 → 0.85; десктоп high 1.75 → 1.1 → 0.9
  const [lvl, setLvl] = useState(0);
  const dprMax = (cfg.tier === "high" && !cfg.mobile ? [1.75, 1.1, 0.9] : [cfg.mobile ? 1.25 : 1.25, 1.0, 0.85])[lvl];
  const dprRange = useMemo<[number, number]>(() => [Math.min(1, dprMax), dprMax], [dprMax]);
  const glProps = useMemo(() => ({ antialias: false, powerPreference: "high-performance" as const, toneMapping: THREE.NoToneMapping, preserveDrawingBuffer: cfg.capture, stencil: false }), [cfg.capture]);
  const shadowProps = useMemo(() => ({ type: THREE.PCFShadowMap }), []);
  const camProps = useMemo(() => ({ fov: 38, near: 0.008, far: 400, position: [0, 22, 1] as [number, number, number] }), []);
  const fadeRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    S.tier = cfg.tier as "high" | "low"; S.reduced = cfg.reduced; S.capture = cfg.capture; S.mobile = cfg.mobile;
    if (cfg.p0 !== null) { const g0 = Math.max(0, Math.min(N_SLIDES - 1, cfg.p0)); S.g = S.target = g0; setCur(Math.round(g0)); }
    if (new URLSearchParams(location.search).get("reveal") === "1") revealAll();
    if (cfg.capture) {
      document.body.classList.add("capture");
      window.__zim = {
        render: (g, t, dt = 1 / 30) => { S.g = S.target = g; if (Math.round(g) !== nav.cur) setCur(Math.round(g)); S.t = t; S.dt = dt; advance(t * 1000); },
        ready: () => !useProgress.getState().active && useProgress.getState().progress >= 100,
        fps: () => 0, frameMs: () => 0,
      };
      return;
    }
    // reduced-motion: без пролётов — смена слайда через мягкий кроссфейд
    setGoHook((i) => {
      if (!S.reduced) { S.target = i; return; }
      const f = fadeRef.current!;
      gsap.killTweensOf(f);
      gsap.to(f, { opacity: 1, duration: 0.3, onComplete: () => { S.target = S.g = i; gsap.to(f, { opacity: 0, duration: 0.45 }); } });
    });
    // fps + авто-понижение качества: окна по 2 с; две подряд просадки (<42 fps на телефоне, <32 на десктопе) → уровень +1 (макс. 2).
    // Вверх не поднимаем (иначе дёргание ресайзами). Выкл: ?auto=0
    let frames = 0, last = performance.now(), fps = 0, worst = 0, prev = performance.now(), raf = 0;
    let strikes = 0, lvlNow = 0, lastStep = performance.now() + 3500;
    const limit = cfg.mobile ? 42 : 32;
    const loop = () => {
      const now = performance.now(); worst = Math.max(worst, now - prev); prev = now; frames++;
      if (now - last > 2000 || (now - last > 1000 && !cfg.auto)) {
        fps = (frames * 1000) / (now - last); S.fps = fps; frames = 0; last = now;
        const ready = !useProgress.getState().active && useProgress.getState().progress >= 100;
        if (cfg.auto && ready && !document.hidden && lvlNow < 2 && now - lastStep > 3500) {
          if (fps < limit) strikes++; else strikes = 0;
          if (strikes >= 2) { strikes = 0; lvlNow++; lastStep = now; S.lvl = lvlNow; setLvl(lvlNow); }
        } else if (document.hidden) strikes = 0;
      }
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    window.__zim = { render: () => {}, ready: () => true, fps: () => fps, frameMs: () => { const w = worst; worst = 0; return w; } };
    return () => { cancelAnimationFrame(raf); };
  }, [cfg]);

  useEffect(() => {
    if (cfg.capture) return;
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if ((tag === "BUTTON" || tag === "A") && (e.key === " " || e.key === "Enter")) return;
      if (["ArrowDown", "PageDown", " ", "ArrowRight", "Enter"].includes(e.key)) { e.preventDefault(); next(); }
      else if (["ArrowUp", "PageUp", "ArrowLeft", "Backspace"].includes(e.key)) { e.preventDefault(); prev(); }
      else if (e.key === "Home") { e.preventDefault(); go(0); }
      else if (e.key === "End") { e.preventDefault(); go(N_SLIDES - 1); }
      else if (e.key === "n" || e.key === "N" || e.key === "т" || e.key === "Т") { e.preventDefault(); toggleNotes(); }
      else if (/^[1-6]$/.test(e.key)) { const starts = [0, 4, 10, 14, 18, 21]; go(starts[Number(e.key) - 1]); }
    };
    // колесо мыши / тачпад: один «щелчок» — один слайд
    let lastWheel = 0, acc = 0;
    const onWheel = (e: WheelEvent) => {
      if ((e.target as HTMLElement)?.closest?.("aside")) return;
      e.preventDefault(); acc += e.deltaY;
      const now = performance.now();
      if (now - lastWheel < 650) return;
      if (Math.abs(acc) > 40) { lastWheel = now; (acc > 0 ? next : prev)(); acc = 0; }
    };
    // касания: свайп — следующий/предыдущий; короткий тап по правой части экрана — дальше
    let sx = 0, sy = 0, st = 0;
    const onDown = (e: PointerEvent) => { sx = e.clientX; sy = e.clientY; st = performance.now(); };
    const onUp = (e: PointerEvent) => {
      if ((e.target as HTMLElement)?.closest?.("button, aside, a")) return;
      const dx = e.clientX - sx, dy = e.clientY - sy, dt = performance.now() - st;
      if (Math.max(Math.abs(dx), Math.abs(dy)) > 50) { const d = Math.abs(dx) > Math.abs(dy) ? -dx : -dy; (d > 0 ? next : prev)(); }
      else if (dt < 400 && e.pointerType !== "mouse") { if (e.clientX > innerWidth * 0.35) next(); else prev(); }
    };
    window.addEventListener("keydown", onKey);
    window.addEventListener("wheel", onWheel, { passive: false });
    window.addEventListener("pointerdown", onDown);
    window.addEventListener("pointerup", onUp);
    return () => { window.removeEventListener("keydown", onKey); window.removeEventListener("wheel", onWheel); window.removeEventListener("pointerdown", onDown); window.removeEventListener("pointerup", onUp); };
  }, [cfg]);
  void nav;

  const hi = cfg.tier === "high";
  return (
    <>
      <div className="stage" aria-hidden>
        <Canvas
          frameloop={cfg.capture ? "never" : "always"}
          dpr={cfg.capture ? 1 : dprRange}
          shadows={shadowProps}
          camera={camProps}
          gl={glProps}
        >
          <Scene hi={hi} lvl={lvl} />
        </Canvas>
      </div>
      <Overlay />
      <div ref={fadeRef} className="xfade" aria-hidden />
      <Loader />
      <p className="sr-only">3D-презентация «Зимовка животных»: шесть частей по сценарию — вступление, глубокая спячка ежа и суслика, зимний покой медведя, запасы белки и миграция птиц, активная зимовка лисы, зайца и синицы, заключение. Управление: стрелки, пробел, PageUp и PageDown (кликер), N — заметки докладчика, M — звук, цифры 1–6 — части.</p>
    </>
  );
}
