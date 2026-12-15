"use client";
import { useEffect, useRef, useState } from "react";
import { S, CHAPTERS, win } from "./store";
import { setAudio } from "./audio";

/** Слова с микроанимацией появления (stagger через --i) */
function W({ t, base = 0 }: { t: string; base?: number }) {
  return (
    <>
      {t.split(" ").map((w, i) => (
        <span key={i}><span className="w" style={{ ["--i" as string]: base + i }}>{w}</span>{" "}</span>
      ))}
    </>
  );
}

type Win = [number, number];
const CAPS: { id: string; w: Win }[] = [
  { id: "title", w: [-0.1, 0.085] },
  { id: "forest", w: [0.115, 0.24] },
  { id: "chain", w: [0.245, 0.3] },
  { id: "strat", w: [0.302, 0.352] },
  { id: "morph", w: [0.365, 0.49] },
  { id: "info", w: [0.535, 0.615] },
  { id: "vitals", w: [0.605, 0.835] },
  { id: "regulate", w: [0.845, 0.9] },
  { id: "teaser", w: [0.925, 1.2] },
];

export default function Overlay({ onJump }: { onJump: (i: number) => void }) {
  const root = useRef<HTMLDivElement>(null);
  const bar = useRef<HTMLDivElement>(null);
  const tempR = useRef<HTMLSpanElement>(null), pulseR = useRef<HTMLSpanElement>(null), breathR = useRef<HTMLSpanElement>(null);
  const ecg = useRef<HTMLCanvasElement>(null);
  const fade = useRef<HTMLDivElement>(null);
  const [sound, setSound] = useState(false);
  const [chapter, setChapter] = useState(0);
  const [credits, setCredits] = useState(false);

  useEffect(() => {
    let raf = 0; let lastCh = -1; let ecgX = 0; let beatPhase = 0;
    const els = new Map<string, HTMLElement>();
    root.current?.querySelectorAll<HTMLElement>("[data-cap]").forEach((e) => els.set(e.dataset.cap!, e));
    const ctx = ecg.current?.getContext("2d");
    const lastOp = new Map<string, number>(); let lastBar = "", lastT = -1, lastP = -1, lastB = -1, lastFade = -1;
    const loop = () => {
      const p = S.p;
      for (const c of CAPS) {
        const e = els.get(c.id); if (!e) continue;
        const a = win(p, c.w[0], c.w[1], 0.012);
        const on = a > 0.5;
        if (e.classList.contains("on") !== on) e.classList.toggle("on", on);
        const op = Math.round(Math.min(1, a * 1.6) * 100) / 100;
        if (lastOp.get(c.id) !== op) { lastOp.set(c.id, op); e.style.opacity = String(op); e.style.visibility = a < 0.01 ? "hidden" : "visible"; }
      }
      const bs = "scaleX(" + p.toFixed(4) + ")";
      if (bar.current && bs !== lastBar) { lastBar = bs; bar.current.style.transform = bs; }
      const v = S.vitals;
      const rt = Math.round(v.temp), rp = Math.round(v.pulse), rb = Math.round(v.breath);
      if (tempR.current && rt !== lastT) { lastT = rt; tempR.current.textContent = String(rt); }
      if (pulseR.current && rp !== lastP) { lastP = rp; pulseR.current.textContent = String(rp); }
      if (breathR.current && rb !== lastB) { lastB = rb; breathR.current.textContent = String(rb); }
      // кардиограмма тонкой линией: удары реже вместе с пульсом
      if (ctx && ecg.current && p > 0.6 && p < 0.84) { // кардиограмма рисуется только пока видна панель показателей
        const W2 = ecg.current.width, H = ecg.current.height;
        const step = 2;
        for (let k = 0; k < 2; k++) {
          beatPhase += (S.dt / 2) * (v.pulse / 60);
          const ph = beatPhase % 1;
          const y = H * 0.62 - (ph < 0.05 ? Math.sin((ph / 0.05) * Math.PI) * H * 0.48 : ph < 0.09 ? -Math.sin(((ph - 0.05) / 0.04) * Math.PI) * H * 0.14 : 0);
          ctx.clearRect(ecgX, 0, step + 8, H);
          ctx.fillStyle = "rgba(255,255,255,0.92)"; ctx.fillRect(ecgX, y, step, 1.4);
          ecgX = (ecgX + step) % W2;
        }
      }
      let ch = 0; CHAPTERS.forEach((c, i) => { if (p >= c.at - 0.04) ch = i; });
      if (ch !== lastCh) { lastCh = ch; setChapter(ch); }
      const fo = Math.round(Math.max(0, (p - 0.975) / 0.02) * 100) / 100;
      if (fade.current && fo !== lastFade) { lastFade = fo; fade.current.style.opacity = String(fo); }
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, []);

  const toggleSound = () => { const n = !sound; setSound(n); setAudio(n); };
  useEffect(() => {
    const k = (e: KeyboardEvent) => { if (e.key === "m" || e.key === "M" || e.key === "ь" || e.key === "Ь") toggleSound(); };
    window.addEventListener("keydown", k); return () => window.removeEventListener("keydown", k);
  });

  return (
    <div ref={root} className="overlay">
      <div className="progress" aria-hidden><div ref={bar} /></div>
      <header className="brand"><span className="kick">Зимовка животных</span></header>

      {/* Титул */}
      <section data-cap="title" className="cap cap-title" aria-live="polite">
        <p className="kick"><W t="БИОЛОГИЯ · 8 КЛАСС · 3D-ПРОЕКТ" /></p>
        <h1 className="display"><W t="ЗИМОВКА ЖИВОТНЫХ" base={3} /></h1>
        <p className="sub"><W t="Пять стратегий. Одна задача." base={6} /></p>
        <i className="rule" />
        <p className="hook"><W t="«Зима не убивает. Она проверяет.»" base={10} /></p>
        <p className="hint">Листайте вниз или нажмите ↓</p>
      </section>

      {/* Сцена 1 */}
      <section data-cap="forest" className="cap cap-lower">
        <p className="kick"><W t="Сцена 1 · Почему зима — испытание? · Мешихин Даниил" /></p>
        <h2 className="display"><W t="ЛЕС ЗИМОЙ" base={6} /></h2>
        <i className="rule" />
        <p className="sub"><W t="Холод. Короткий день. Мало еды." base={8} /></p>
      </section>

      <section data-cap="chain" className="cap cap-lower">
        <p className="kick"><W t="Сцена 1 · Мешихин Даниил" /></p>
        <ol className="chain">
          <li style={{ ["--i" as string]: 1 }}>ХОЛОД</li>
          <li className="arr" style={{ ["--i" as string]: 3 }}>→</li>
          <li style={{ ["--i" as string]: 5 }}>МЕНЬШЕ ДОСТУПНОЙ ПИЩИ</li>
          <li className="arr" style={{ ["--i" as string]: 7 }}>→</li>
          <li style={{ ["--i" as string]: 9 }}>ЭКОНОМИЯ ЭНЕРГИИ</li>
        </ol>
      </section>

      <section data-cap="strat" className="cap cap-side">
        <p className="kick">Пять стратегий</p>
        <ul className="strat">
          {[["01 · ГЛУБОКАЯ СПЯЧКА", "ёж, суслик"], ["02 · ЗИМНИЙ ПОКОЙ", "бурый медведь"], ["03 · ЗАПАСЫ", "белка"], ["04 · МИГРАЦИЯ", "перелётные птицы"], ["05 · АКТИВНОСТЬ", "волк, синица"]].map(([a, b], i) => (
            <li key={a} className={i === 0 ? "cur" : ""} style={{ ["--i" as string]: i * 2 + 1 }}><b>{a}</b><span>{b}</span></li>
          ))}
        </ul>
        <p className="foot">НЕ РЕЙТИНГ. РАЗНЫЕ РЕШЕНИЯ ОДНОЙ ЗАДАЧИ.</p>
      </section>

      {/* Сцена 2 */}
      <section data-cap="morph" className="cap cap-lower">
        <p className="kick"><W t="Сцена 2 · Глубокая спячка · Загаруля Константин" /></p>
        <h2 className="display"><W t="ГЛУБОКАЯ СПЯЧКА" base={6} /></h2>
        <i className="rule" />
        <p className="sub"><W t="Это не сон." base={8} /></p>
      </section>

      <section data-cap="info" className="cap cap-side">
        <p className="kick">Что меняется в организме</p>
        <ul className="rows">
          {["ТЕМПЕРАТУРА ТЕЛА ↓", "ОБМЕН ВЕЩЕСТВ ↓", "ПУЛЬС И ДЫХАНИЕ ↓", "РАСХОД ЗАПАСЁННОГО ЖИРА"].map((r, i) => (
            <li key={r} style={{ ["--i" as string]: i * 2 + 1 }}>{r}</li>
          ))}
        </ul>
      </section>

      <section data-cap="vitals" className="cap cap-vitals" aria-label="Показатели ежа">
        <div className="col" style={{ ["--i" as string]: 1 }}>
          <p className="kick">Температура тела</p>
          <p className="num"><em>≈</em><span ref={tempR}>35</span><small>°C</small></p>
          <p className="fine">АКТИВЕН: ≈ 33–37 °C · ГЛУБОКАЯ СПЯЧКА: ≈ +2…+5 °C</p>
          <p className="tiny">В отдельных наблюдениях. Зависит от условий и фазы спячки.</p>
        </div>
        <div className="col" style={{ ["--i" as string]: 3 }}>
          <p className="kick">Пульс</p>
          <p className="num"><em>≈</em><span ref={pulseR}>190</span><small>уд./мин</small></p>
          <canvas ref={ecg} width={260} height={26} className="ecg" aria-hidden />
          <p className="fine">≈ 190–280 → ≈ 14 уд./мин</p>
          <p className="tiny">Сердце замедляется, но не останавливается.</p>
        </div>
        <div className="col" style={{ ["--i" as string]: 5 }}>
          <p className="kick">Дыхание</p>
          <p className="num"><em>≈</em><span ref={breathR}>50</span><small>вдохов/мин</small></p>
          <p className="fine">≈ 50 → ≤ 13 вдохов/мин</p>
        </div>
        <div className="vsrc">
          <div className="legend" aria-hidden><span>холоднее</span><i /><span>теплее</span></div>
          <p className="tiny">Источник: Wildlife Online; BBC Autumnwatch</p>
        </div>
      </section>

      <section data-cap="regulate" className="cap cap-lower">
        <p className="kick"><W t="ОЦЕПЕНЕНИЕ ⇄ КОРОТКИЕ ПРОБУЖДЕНИЯ" /></p>
        <h2 className="display small"><W t="ОРГАНИЗМ НЕ ВЫКЛЮЧАЕТСЯ. ОН РЕГУЛИРУЕТСЯ." base={4} /></h2>
        <i className="rule" />
        <p className="sub"><W t="Арктический суслик: температура тела до −2,9 °C — и без замерзания" base={9} /></p>
      </section>

      <section data-cap="teaser" className="cap cap-lower">
        <p className="kick"><W t="Далее · Сцена 3 · Глебов Артём" /></p>
        <h2 className="display"><W t="БУРЫЙ МЕДВЕДЬ" base={5} /></h2>
        <i className="rule" />
        <p className="sub"><W t="Не глубокая спячка. Зимний покой." base={7} /></p>
      </section>

      <div ref={fade} className="fade" aria-hidden />

      <nav className="dots" aria-label="Главы">
        {CHAPTERS.map((c, i) => (
          <button key={c.id} className={i === chapter ? "cur" : ""} aria-current={i === chapter ? "step" : undefined} aria-label={c.label} title={c.label} onClick={() => onJump(i)}>
            <span />
          </button>
        ))}
      </nav>
      <div className="tools">
        <button className="btn" onClick={toggleSound} aria-pressed={sound} title="Звук (M)">{sound ? "Звук: вкл" : "Звук: выкл"}</button>
        <button className="btn ghost" onClick={() => setCredits(!credits)} aria-expanded={credits}>Источники</button>
      </div>
      {credits && (
        <aside className="credits label" role="dialog" aria-label="Источники">
          <p className="kick">Факты</p>
          <p className="tiny">Wildlife Online (European Hedgehog Hibernation); BBC Autumnwatch; Barnes, Science, 1989; Carey, Andrews &amp; Martin, Physiological Reviews, 2003.</p>
          <p className="kick">3D и текстуры (CC0, Poly Haven)</p>
          <p className="tiny">HDRI snowy_forest_path_01; текстуры snow_02, pine_bark, forest_leaves_02, excavated_soil_wall; модели fir_sapling, tree_stump_01, pine_roots, dead_tree_trunk. Ёж, снежинка, корни, гнездо, частицы — процедурные (код).</p>
          <button className="btn" onClick={() => setCredits(false)}>Закрыть</button>
        </aside>
      )}
    </div>
  );
}
