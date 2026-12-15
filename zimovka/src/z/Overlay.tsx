"use client";
import { useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { S } from "./store";
import { SLIDES, PARTS, N_SLIDES } from "./slides";
import { nav, subscribe, snap, next, prev, go, reveal, toggleNotes } from "./nav";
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
const I = (i: number) => ({ ["--i" as string]: i });
function Rows({ items }: { items: string[] }) {
  return <ul className="rows">{items.map((r, i) => <li key={r} style={I(i * 2 + 1)}>{r}</li>)}</ul>;
}
function Chain({ items }: { items: string[] }) {
  return (
    <ol className="chain">
      {items.flatMap((x, i) => (i ? [<li key={"a" + i} className="arr" style={I(i * 2)}>·</li>, <li key={x} style={I(i * 2 + 1)}>{x}</li>] : [<li key={x} style={I(1)}>{x}</li>]))}
    </ol>
  );
}

/** Схема: температура тела суслика зимой — оцепенение с периодическими пробуждениями (без точных чисел) */
function SuslikGraph() {
  const pts: string[] = []; const W2 = 320, H = 110;
  for (let x = 0; x <= W2; x += 2) {
    const k = x / W2; let y: number;
    const dive = Math.min(1, k / 0.12), rise = Math.max(0, (k - 0.9) / 0.1);
    y = 12 + (H - 26) * dive * (1 - rise);
    for (const s of [0.24, 0.38, 0.52, 0.66, 0.79]) { const d = Math.abs(k - s); if (d < 0.018) y = Math.min(y, 12 + (H - 26) * (d / 0.018)); }
    pts.push(x + "," + y.toFixed(1));
  }
  return (
    <svg className="graph" viewBox={"0 0 " + W2 + " " + (H + 18)} aria-label="Схема температуры тела суслика зимой">
      <line x1="0" y1="12" x2={W2} y2="12" className="gl" />
      <line x1="0" y1={H - 14} x2={W2} y2={H - 14} className="gl" />
      <polyline points={pts.join(" ")} className="gp" />
      <text x="2" y="9" className="gt">обычная температура</text>
      <text x="2" y={H - 2} className="gt">почти как в норе</text>
      <text x={W2 - 2} y={H + 14} className="gt" textAnchor="end">осень → зима → весна</text>
    </svg>
  );
}

function Question({ i }: { i: number }) {
  useSyncExternalStore(subscribe, snap, snap);
  const s = SLIDES[i]; const open = nav.rev.has(i);
  if (!s.question) return null;
  const last = i === N_SLIDES - 1;
  return (
    <div className="qwrap">
      <p className="kick"><W t={last ? "ФИНАЛЬНЫЙ ВОПРОС КЛАССУ" : "ВОПРОС КЛАССУ"} /></p>
      <h2 className="q"><W t={s.question.q} base={3} /></h2>
      <i className="rule" />
      {open ? (
        <p className={"ans" + (last ? " fin" : "")}>{s.question.a}{last && <span className="team">Мешихин Даниил · Загаруля Константин · Глебов Артём · Артамонов Арсений · Бубнов Матвей</span>}</p>
      ) : (
        <button className="btn reveal" onClick={() => reveal(i)}>{last ? "Завершить" : "Показать ответ"} <span aria-hidden>→</span></button>
      )}
    </div>
  );
}

function Cap({ id, cls, children }: { id: string; cls: string; children: ReactNode }) {
  const i = SLIDES.findIndex((s) => s.id === id);
  return <section data-s={i} className={"cap " + cls}>{children}</section>;
}

export default function Overlay() {
  useSyncExternalStore(subscribe, snap, snap);
  const root = useRef<HTMLDivElement>(null);
  const bar = useRef<HTMLDivElement>(null);
  const cut = useRef<HTMLDivElement>(null);
  const tempR = useRef<HTMLSpanElement>(null), pulseR = useRef<HTMLSpanElement>(null), breathR = useRef<HTMLSpanElement>(null);
  const ecg = useRef<HTMLCanvasElement>(null);
  const [sound, setSound] = useState(false);
  const [credits, setCredits] = useState(false);
  const [part, setPart] = useState(0);

  useEffect(() => {
    let raf = 0; let ecgX = 0; let beatPhase = 0; let lastPart = -1;
    const els: HTMLElement[] = [];
    root.current?.querySelectorAll<HTMLElement>("[data-s]").forEach((e) => els.push(e));
    const ctx = ecg.current?.getContext("2d");
    const lastOp = new Map<HTMLElement, number>(); let lastBar = "", lastT = -1, lastP = -1, lastB = -1, lastCut = -1;
    const vi = SLIDES.findIndex((s) => s.id === "vitals");
    const loop = () => {
      const g = S.g;
      for (const e of els) {
        const i = Number(e.dataset.s);
        const d = Math.abs(g - i);
        const a = Math.max(0, Math.min(1, (0.42 - d) / 0.17)) * (1 - S.fade);
        const on = a > 0.5;
        if (e.classList.contains("on") !== on) e.classList.toggle("on", on);
        const op = Math.round(a * 100) / 100;
        if (lastOp.get(e) !== op) { lastOp.set(e, op); e.style.opacity = String(op); e.style.visibility = a < 0.01 ? "hidden" : "visible"; e.style.pointerEvents = a > 0.5 ? "auto" : "none"; }
      }
      const bs = "scaleX(" + (g / (N_SLIDES - 1)).toFixed(4) + ")";
      if (bar.current && bs !== lastBar) { lastBar = bs; bar.current.style.transform = bs; }
      const c = Math.round(S.fade * 100) / 100;
      if (cut.current && c !== lastCut) { lastCut = c; cut.current.style.opacity = String(c); }
      const pi = SLIDES[Math.max(0, Math.min(N_SLIDES - 1, Math.round(g)))].part;
      if (pi !== lastPart) { lastPart = pi; setPart(pi); }
      const v = S.vitals;
      const rt = Math.round(v.temp), rp = Math.round(v.pulse), rb = Math.round(v.breath);
      if (tempR.current && rt !== lastT) { lastT = rt; tempR.current.textContent = String(rt); }
      if (pulseR.current && rp !== lastP) { lastP = rp; pulseR.current.textContent = String(rp); }
      if (breathR.current && rb !== lastB) { lastB = rb; breathR.current.textContent = String(rb); }
      if (ctx && ecg.current && Math.abs(g - vi) < 0.5) {
        const W2 = ecg.current.width, H = ecg.current.height; const step = 2;
        for (let k = 0; k < 2; k++) {
          beatPhase += (S.dt / 2) * (v.pulse / 60);
          const ph = beatPhase % 1;
          const y = H * 0.62 - (ph < 0.05 ? Math.sin((ph / 0.05) * Math.PI) * H * 0.48 : ph < 0.09 ? -Math.sin(((ph - 0.05) / 0.04) * Math.PI) * H * 0.14 : 0);
          ctx.clearRect(ecgX, 0, step + 8, H);
          ctx.fillStyle = "rgba(255,255,255,0.92)"; ctx.fillRect(ecgX, y, step, 1.4);
          ecgX = (ecgX + step) % W2;
        }
      }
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

  const P = PARTS[part];
  const cur = SLIDES[nav.cur];
  const nextS = SLIDES[nav.cur + 1];
  return (
    <div ref={root} className="overlay">
      <div className="progress" aria-hidden><div ref={bar} /></div>
      <div ref={cut} className="cutfade" aria-hidden />
      <header className="who" key={part}>
        <span className="kick">Часть {P.n} из 6</span>
        <b>{P.who}</b>
        <span className="role">{P.role}</span>
      </header>

      <Cap id="title" cls="cap-title">
        <p className="kick"><W t="БИОЛОГИЯ · 8 КЛАСС · КОМАНДНЫЙ ПРОЕКТ" /></p>
        <h1 className="display"><W t="ЗИМОВКА ЖИВОТНЫХ" base={5} /></h1>
        <p className="sub"><W t="Пять стратегий выживания в холодный сезон" base={7} /></p>
        <i className="rule" />
        <p className="team-line">Мешихин Даниил · Загаруля Константин · Глебов Артём · Артамонов Арсений · Бубнов Матвей</p>
        <p className="hint">→ или пробел — дальше · N — заметки</p>
      </Cap>

      <Cap id="problem" cls="cap-lower">
        <p className="kick"><W t="Почему зима — испытание" /></p>
        <h2 className="display"><W t="ЗИМА" base={3} /></h2>
        <i className="rule" />
        <Chain items={["ХОЛОД", "СНЕГ", "МАЛО ЕДЫ"]} />
      </Cap>

      <Cap id="strategies" cls="cap-side">
        <p className="kick">Пять стратегий</p>
        <ul className="strat">
          {[["01 · ГЛУБОКАЯ СПЯЧКА", "ёж, суслик"], ["02 · ЗИМНИЙ ПОКОЙ", "медведь"], ["03 · ЗАПАСЫ", "белка"], ["04 · МИГРАЦИЯ", "перелётные птицы"], ["05 · АКТИВНАЯ ЗИМОВКА", "лиса, заяц, синица"]].map(([a, b], i) => (
            <li key={a} style={I(i * 2 + 1)}><b>{a}</b><span>{b}</span></li>
          ))}
        </ul>
        <p className="foot">НЕ РЕЙТИНГ — РАЗНЫЕ РЕШЕНИЯ</p>
      </Cap>

      <Cap id="q1" cls="cap-q"><Question i={3} /></Cap>

      <Cap id="deep" cls="cap-lower">
        <p className="kick"><W t="Ёж · некоторые суслики" /></p>
        <h2 className="display"><W t="ГЛУБОКАЯ СПЯЧКА" base={4} /></h2>
        <i className="rule" />
        <p className="sub"><W t="Это не обычный сон" base={6} /></p>
      </Cap>

      <Cap id="body" cls="cap-side">
        <p className="kick">Что меняется в организме</p>
        <Rows items={["ОБМЕН ВЕЩЕСТВ ↓", "ТЕМПЕРАТУРА ТЕЛА ↓", "ДЫХАНИЕ РЕЖЕ", "СЕРДЦЕ МЕДЛЕННЕЕ"]} />
        <p className="foot">ЭНЕРГИИ НУЖНО ГОРАЗДО МЕНЬШЕ</p>
      </Cap>

      <Cap id="vitals" cls="cap-vitals">
        <div className="col" style={I(1)}>
          <p className="kick">Температура тела</p>
          <p className="num"><em>≈</em><span ref={tempR}>35</span><small>°C</small></p>
          <p className="fine">АКТИВЕН ≈ 35 °C → В СПЯЧКЕ ПОЧТИ КАК В ГНЕЗДЕ</p>
          <p className="tiny">Обычно ≈ 7–10 °C, иногда — лишь несколько градусов выше нуля. Зависит от условий.</p>
        </div>
        <div className="col" style={I(3)}>
          <p className="kick">Пульс</p>
          <p className="num"><em>≈</em><span ref={pulseR}>190</span><small>уд./мин</small></p>
          <canvas ref={ecg} width={260} height={26} className="ecg" aria-hidden />
          <p className="fine">190–280 → В СРЕДНЕМ ≈ 14</p>
          <p className="tiny">Сердце бьётся редко, но не останавливается.</p>
        </div>
        <div className="col" style={I(5)}>
          <p className="kick">Дыхание</p>
          <p className="num"><em>≈</em><span ref={breathR}>50</span><small>вдохов/мин</small></p>
          <p className="fine">≈ 50 → 13 И МЕНЬШЕ, С ПАУЗАМИ</p>
        </div>
        <div className="vsrc">
          <div className="legend" aria-hidden><span>холоднее</span><i /><span>теплее</span></div>
          <p className="tiny">Ёж обыкновенный. Источники: Wildlife Online «European Hedgehog Hibernation»; British Hedgehog Preservation Society</p>
        </div>
      </Cap>

      <Cap id="regulate" cls="cap-lower">
        <p className="kick"><W t="Сердце не останавливается" /></p>
        <h2 className="display small"><W t="НЕ ОДИН ДЛИННЫЙ СОН" base={3} /></h2>
        <i className="rule" />
        <p className="sub"><W t="Периодические пробуждения — и снова спячка" base={7} /></p>
      </Cap>

      <Cap id="suslik" cls="cap-side">
        <p className="kick">Суслик · зимовочная камера в норе</p>
        <h2 className="display small"><W t="СУСЛИК" /></h2>
        <SuslikGraph />
        <p className="foot">ОЦЕПЕНЕНИЕ ⇄ КОРОТКИЕ ПРОБУЖДЕНИЯ</p>
        <p className="tiny">Схема. Поведение зависит от вида: не все суслики зимуют одинаково.</p>
      </Cap>

      <Cap id="q2" cls="cap-q"><Question i={9} /></Cap>

      <Cap id="bear" cls="cap-lower">
        <p className="kick"><W t="Бурый медведь" /></p>
        <h2 className="display"><W t="ЗИМНИЙ ПОКОЙ" base={2} /></h2>
        <i className="rule" />
        <p className="sub"><W t="Не такая спячка, как у ежа" base={4} /></p>
      </Cap>

      <Cap id="den" cls="cap-side">
        <p className="kick">Берлога в разрезе</p>
        <Rows items={["ТЕМПЕРАТУРА ↓ НЕМНОГО", "МОЖЕТ ПРОСНУТЬСЯ", "ЖИР — ЗАПАС ЭНЕРГИИ", "МЕДВЕЖАТА — В БЕРЛОГЕ"]} />
        <p className="tiny">Температура тела бурого медведя в берлоге остаётся выше 30 °C (Evans et al., 2016).</p>
      </Cap>

      <Cap id="compare" cls="cap-cmp">
        <p className="kick">Чем отличается</p>
        <div className="cmp">
          {[{ n: "ЁЖ", s: "глубокая спячка", a: 35, b: 7, t: ["≈ 35 °C → почти как в гнезде", "Пробуждение — часы разогрева"] }, { n: "МЕДВЕДЬ", s: "зимний покой", a: 37, b: 31, t: ["≈ 37 °C → выше 30 °C", "Реагирует сравнительно быстро"] }].map((c, k) => (
            <div key={c.n} className="cc" style={I(k * 3 + 1)}>
              <h3>{c.n}<span>{c.s}</span></h3>
              <div className="therm" aria-hidden><i style={{ ["--from" as string]: (c.a - 0) / 40, ["--to" as string]: (c.b - 0) / 40 }} /></div>
              <ul>{c.t.map((x) => <li key={x}>{x}</li>)}</ul>
            </div>
          ))}
        </div>
        <p className="tiny">Ёж — Wildlife Online; медведь — Evans et al., 2016 (бурые медведи, Швеция).</p>
      </Cap>

      <Cap id="q3" cls="cap-q"><Question i={13} /></Cap>

      <Cap id="stores" cls="cap-lower">
        <p className="kick"><W t="Белка" /></p>
        <h2 className="display"><W t="ЗАПАСЫ" base={1} /></h2>
        <i className="rule" />
        <p className="sub"><W t="Прячет орехи и семена — зимой находит" base={3} /></p>
      </Cap>

      <Cap id="sprout" cls="cap-lower">
        <p className="kick"><W t="Весной" /></p>
        <h2 className="display small"><W t="НАХОДИТСЯ НЕ ВСЁ" base={1} /></h2>
        <i className="rule" />
        <p className="sub"><W t="Часть семян прорастает — новые растения" base={4} /></p>
      </Cap>

      <Cap id="migration" cls="cap-side cap-left">
        <p className="kick">Сезонное перемещение</p>
        <h2 className="display small"><W t="МИГРАЦИЯ" /></h2>
        <Rows items={["ГЛАВНОЕ — КОРМ, НЕ ТОЛЬКО МОРОЗ", "УЛЕТАЮТ НЕ ВСЕ"]} />
        <p className="foot">ПЕРЕЛЁТНЫЕ · КОЧУЮЩИЕ · ОСЕДЛЫЕ</p>
        <p className="tiny">Пути белого аиста — схема.</p>
      </Cap>

      <Cap id="q4" cls="cap-q"><Question i={17} /></Cap>

      <Cap id="active" cls="cap-lower">
        <p className="kick"><W t="Лиса · заяц-беляк · синица" /></p>
        <h2 className="display small"><W t="АКТИВНАЯ ЗИМОВКА" base={4} /></h2>
        <i className="rule" />
        <Chain items={["МЕХ И ПЕРЬЯ", "ЖИР", "УКРЫТИЯ", "ПОВЕДЕНИЕ"]} />
      </Cap>

      <Cap id="groups" cls="cap-top">
        <p className="kick"><W t="Сравнение" /></p>
        <h2 className="display small"><W t="ПЯТЬ СТРАТЕГИЙ" base={1} /></h2>
      </Cap>

      <Cap id="nobest" cls="cap-top">
        <p className="kick"><W t="Вывод" /></p>
        <h2 className="display small"><W t="ЛУЧШЕЙ СТРАТЕГИИ НЕТ" base={1} /></h2>
        <p className="sub"><W t="Каждая подходит своим видам и условиям" base={4} /></p>
      </Cap>

      <Cap id="outro" cls="cap-lower">
        <p className="kick"><W t="Заключение" /></p>
        <h2 className="display small"><W t="ЗИМОВКА — НЕ ПРОСТО СОН" base={1} /></h2>
        <i className="rule" />
        <Chain items={["ЭКОНОМИЯ ЭНЕРГИИ", "ЖИР И ЗАПАСЫ", "ПЕРЕМЕЩЕНИЕ", "АКТИВНАЯ ЖИЗНЬ"]} />
      </Cap>

      <Cap id="q5" cls="cap-q"><Question i={22} /></Cap>

      {nav.notes && (
        <aside className="notes" aria-label="Заметки докладчика">
          <p className="kick">Заметки · слайд {nav.cur + 1} из {N_SLIDES} · {PARTS[cur.part].who}</p>
          <p className="nt">{cur.notes}</p>
          {nextS && <p className="tiny">Дальше: {nextS.label}{nextS.part !== cur.part ? " · говорит " + PARTS[nextS.part].who : ""}</p>}
          <p className="tiny">→ / пробел / PageDown — дальше (на вопросе сначала ответ) · ← / PageUp — назад · N — скрыть</p>
        </aside>
      )}

      <nav className="navbar" aria-label="Слайды">
        <button className="btn ghost" onClick={prev} aria-label="Назад">←</button>
        <span className="count">{String(nav.cur + 1).padStart(2, "0")} / {N_SLIDES}</span>
        <button className="btn ghost" onClick={next} aria-label="Дальше">→</button>
      </nav>
      <div className="tools">
        <button className="btn" onClick={toggleNotes} aria-pressed={nav.notes} title="Заметки докладчика (N)">Заметки</button>
        <button className="btn" onClick={toggleSound} aria-pressed={sound} title="Звук (M)">{sound ? "Звук: вкл" : "Звук: выкл"}</button>
        <button className="btn ghost" onClick={() => setCredits(!credits)} aria-expanded={credits}>Источники</button>
      </div>
      {credits && (
        <aside className="credits label" role="dialog" aria-label="Источники">
          <p className="kick">Факты</p>
          <p className="tiny">Ёж: Wildlife Online «European Hedgehog Hibernation»; British Hedgehog Preservation Society. Медведь: Evans A. L. et al. «Drivers of hibernation in the brown bear», Frontiers in Zoology, 2016. Суслики: Barnes B. M., Science, 1989; Carey, Andrews &amp; Martin, Physiological Reviews, 2003.</p>
          <p className="kick">3D и текстуры</p>
          <p className="tiny">Poly Haven (CC0): HDRI snowy_forest_path_01; текстуры snow_02, pine_bark, forest_leaves_02, excavated_soil_wall; модели fir_sapling, tree_stump_01, pine_roots, dead_tree_trunk, rock_moss_set_02. Ёж, суслик, медведь, медвежата, лиса, заяц, белка, синица, берлога — собственные модели (Blender/код). Аист — модель из примеров three.js (ro.me). Глобус — снимки NASA (через примеры three.js).</p>
          <button className="btn" onClick={() => setCredits(false)}>Закрыть</button>
        </aside>
      )}
    </div>
  );
}
