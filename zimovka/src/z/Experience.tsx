"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Canvas, advance } from "@react-three/fiber";
import { useProgress } from "@react-three/drei";
import * as THREE from "three";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import Scene from "./Scene";
import Overlay from "./Overlay";
import { S, CHAPTERS } from "./store";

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
    </div>
  );
}

export default function Experience() {
  const scroller = useRef<HTMLDivElement>(null);
  const [cfg] = useState(() => {
    const q = typeof window !== "undefined" ? new URLSearchParams(location.search) : new URLSearchParams();
    const w = typeof window !== "undefined";
    const coarse = w && (matchMedia("(pointer: coarse)").matches || innerWidth < 820);
    // телефон/планшет: iOS и Android по UA, iPadOS «под Mac» по касаниям
    const mobile = w && (coarse || /iPhone|iPad|iPod|Android|Mobile/i.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1));
    const tier = q.get("tier") === "low" ? "low" : q.get("tier") === "high" ? "high" : mobile ? "low" : "high";
    const reduced = q.get("reduced") === "1" || (w && matchMedia("(prefers-reduced-motion: reduce)").matches);
    const capture = q.get("capture") === "1";
    const p0 = q.get("p");
    const auto = q.get("auto") !== "0" && !capture;
    // тир нужен уже при первом рендере сцены (текстуры/модели выбираются по нему)
    S.tier = tier as "high" | "low"; S.mobile = mobile; S.lvl = 0;
    return { tier, mobile, reduced, capture, auto, p0: p0 ? parseFloat(p0) : null };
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
    if (cfg.p0 !== null) { S.p = S.target = cfg.p0; }
    if (cfg.capture) {
      document.body.classList.add("capture");
      window.__zim = {
        render: (p, t, dt = 1 / 30) => { S.p = S.target = p; S.t = t; S.dt = dt; advance(t * 1000); },
        ready: () => !useProgress.getState().active && useProgress.getState().progress >= 100,
        fps: () => 0, frameMs: () => 0,
      };
      return;
    }
    gsap.registerPlugin(ScrollTrigger);
    let quant = -1;
    const st = ScrollTrigger.create({
      trigger: scroller.current!, start: "top top", end: "bottom bottom",
      onUpdate: (s) => {
        S.target = s.progress;
        if (S.reduced) {
          // без пролётов: ближайшая глава, смена через мягкий кроссфейд
          let best = 0; CHAPTERS.forEach((c, i) => { if (Math.abs(c.at - s.progress) < Math.abs(CHAPTERS[best].at - s.progress)) best = i; });
          if (best !== quant) {
            quant = best;
            const f = fadeRef.current!;
            gsap.to(f, { opacity: 1, duration: 0.35, onComplete: () => { S.p = CHAPTERS[best].at; gsap.to(f, { opacity: 0, duration: 0.5 }); } });
          }
        }
      },
    });
    if (cfg.p0 !== null) window.scrollTo(0, cfg.p0 * (document.documentElement.scrollHeight - innerHeight));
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
    return () => { st.kill(); cancelAnimationFrame(raf); };
  }, [cfg]);

  const jump = useCallback((i: number) => {
    const i2 = Math.max(0, Math.min(CHAPTERS.length - 1, i));
    const y = CHAPTERS[i2].at * (document.documentElement.scrollHeight - innerHeight);
    window.scrollTo({ top: y, behavior: S.reduced ? "auto" : "smooth" });
  }, []);

  useEffect(() => {
    const cur = () => { let ch = 0; CHAPTERS.forEach((c, i) => { if (S.target >= c.at - 0.02) ch = i; }); return ch; };
    const onKey = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement)?.tagName === "BUTTON" && (e.key === " " || e.key === "Enter")) return;
      if (["ArrowDown", "PageDown", " ", "ArrowRight"].includes(e.key)) { e.preventDefault(); jump(cur() + 1); }
      else if (["ArrowUp", "PageUp", "ArrowLeft"].includes(e.key)) { e.preventDefault(); jump(cur() - 1); }
      else if (e.key === "Home") { e.preventDefault(); jump(0); }
      else if (e.key === "End") { e.preventDefault(); jump(CHAPTERS.length - 1); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [jump]);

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
      <Overlay onJump={jump} />
      <div ref={fadeRef} className="xfade" aria-hidden />
      <Loader />
      <div ref={scroller} className="scroller" style={{ height: cfg.capture ? "100vh" : "1100vh" }} />
      <p className="sr-only">Прототип 3D-презентации: снежинка падает в зимний лес и ныряет под корни к спящему ежу. Температура тела ежа снижается примерно с 35 до 5 °C, пульс примерно со 190 до 14 ударов в минуту, дыхание примерно с 50 до 13 вдохов в минуту. Управление: стрелки вниз и вверх, Home, End, M — звук.</p>
    </>
  );
}
