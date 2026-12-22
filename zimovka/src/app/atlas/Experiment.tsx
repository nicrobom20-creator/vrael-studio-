"use client";
import { useState } from "react";

export default function Experiment({ en }: { en: boolean }) {
  const [choice, setChoice] = useState<number>();
  const answers = en ? [
    "That is the mean minimum in the soil at burrow depth.",
    "That is the lowest individual reading reported in the study.",
    "Correct. The mean of the abdominal minima was 4.1 °C higher than the corresponding soil value.",
  ] : [
    "Это средний минимум в почве на глубине норы.",
    "Это крайнее значение температуры тела в исследовании.",
    "Верно. Средний минимум в брюшной полости был на 4,1 °C выше, чем в почве на глубине норы.",
  ];
  return <section className="experiment">
    <h3>{en ? "Read the data" : "Разбор данных"}</h3>
    <p>{en ? "Which value is the mean February minimum in the abdomen?" : "Какое значение показывает средний февральский минимум в брюшной полости?"}</p>
    <div role="group" aria-label={en ? "Temperature" : "Температура"}>
      {[-6, -2.9, -1.9].map((n, i) => <button key={n} aria-pressed={i === choice} onClick={() => setChoice(i)}>
        {n.toLocaleString(en ? "en" : "ru").replace("-", "−")} °C
      </button>)}
    </div>
    <p aria-live="polite">{choice !== undefined && answers[choice]}</p>
  </section>;
}
