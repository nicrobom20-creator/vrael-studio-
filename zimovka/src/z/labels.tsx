"use client";
import { useRef, useState } from "react";
import { useFrame } from "@react-three/fiber";
import { Html } from "@react-three/drei";
import { S, win } from "./store";

const L: { t: string; p: [number, number, number]; side: "l" | "r" }[] = [
  { t: "Снег", p: [-0.62, -0.13, 0.01], side: "l" },
  { t: "Лесная подстилка", p: [-0.62, -0.32, 0.01], side: "l" },
  { t: "Почва", p: [-0.62, -0.75, 0.01], side: "l" },
  { t: "Корни", p: [0.42, -0.2, 0.03], side: "r" },
  { t: "Гнездо из листьев", p: [0.2, -0.48, 0.03], side: "r" },
];

/** Подписи слоёв разреза: появляются со сдвигом, как этикетки на диораме */
export function LayerLabels() {
  const wrap = useRef<HTMLDivElement[]>([]);
  // подписи (drei <Html>) пересчитывают проекцию каждый кадр — монтируем только пока они могут быть видны
  const [mounted, setMounted] = useState(false);
  useFrame(() => {
    const near = S.p > 0.55 && S.p < 0.93;
    if (near !== mounted) { setMounted(near); return; }
    const a = Math.max(win(S.p, 0.6, 0.665, 0.012), win(S.p, 0.86, 0.905, 0.012));
    wrap.current.forEach((el, i) => {
      if (!el) return;
      const on = a > 0.5;
      if (el.classList.contains("on") !== on) el.classList.toggle("on", on);
      el.style.transitionDelay = (on ? i * 120 : 0) + "ms";
    });
  });
  if (!mounted) return null;
  return (
    <>
      {L.map((l, i) => (
        <Html key={l.t} position={l.p} zIndexRange={[4, 0]} style={{ pointerEvents: "none" }}>
          <div ref={(el) => { if (el) wrap.current[i] = el; }} className={"lbl lbl-" + l.side}>
            <i /><span>{l.t}</span>
          </div>
        </Html>
      ))}
    </>
  );
}
