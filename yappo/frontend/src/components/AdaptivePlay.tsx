import { useEffect, useMemo, useRef, useState } from "react";
import { haptic } from "../api";
import { phraseHit, speakAloud, startCapture, stopSpeech } from "../lib/speech";
import type { Step } from "../types";

export function ListenDeck({
  step,
  hideRu,
  onPlay,
}: {
  step: Step;
  hideRu: boolean;
  onPlay: () => void;
}) {
  return (
    <div>
      <div className="adapt-kicker">ПОЙМАЙ НА СЛУХ · НАЙДИ ОШИБКУ</div>
      <div className="font-display text-xl leading-tight">{step.prompt || "Послушай и найди ошибку"}</div>
      <div className="listen-bar">
        <button type="button" className="listen-play" onClick={onPlay} aria-label="Слушать">▶</button>
        <div className="listen-wave" aria-hidden>
          {Array.from({ length: 18 }, (_, index) => (
            <i key={index} style={{ height: `${10 + ((index * 7) % 18)}px` }} />
          ))}
        </div>
        <span>слушать</span>
      </div>
      {hideRu && <p className="adapt-note">На B1 субтитров нет — только на слух.</p>}
      <p className="fine" style={{ marginTop: 8 }}>{step.sub && step.sub !== step.translation ? step.sub : "Выбери, что услышал."}</p>
    </div>
  );
}

export function FixStep({
  step,
  pickedWord,
  picked,
  checked,
  onWord,
  onPick,
}: {
  step: Step;
  pickedWord: string;
  picked: number | null;
  checked: boolean;
  onWord: (word: string) => void;
  onPick: (index: number) => void;
}) {
  const tokens = step.tokens || (step.sentence || "").split(/\s+/);
  return (
    <div>
      <div className="adapt-kicker">НАЙДИ ОШИБКУ</div>
      <div className="font-display text-xl leading-tight">{step.prompt || "Найди ошибку"}</div>
      <div className="fix-sentence">
        {tokens.map((token, index) => (
          <button
            key={`${token}-${index}`}
            type="button"
            className={`fix-word ${pickedWord === token ? "is-on" : ""} ${checked && token === step.wrong_word ? "is-bad" : ""}`}
            onClick={() => onWord(token)}
          >
            {token}
          </button>
        ))}
      </div>
      <p className="fine">Выбери правильную форму.</p>
      <div className="fix-grid">
        {(step.options || []).map((option, index) => (
          <button
            key={option}
            type="button"
            disabled={checked}
            onClick={() => onPick(index)}
            className={`choice-btn px-3 py-3 ${picked === index ? "choice-on" : ""} ${checked && index === step.answer ? "choice-good" : ""}`}
          >
            {option}
          </button>
        ))}
      </div>
    </div>
  );
}

export function ClozeStep({
  step,
  picked,
  checked,
  onPick,
}: {
  step: Step;
  picked: number | null;
  checked: boolean;
  onPick: (index: number) => void;
}) {
  return (
    <div>
      <div className="adapt-kicker">КОНТЕКСТ</div>
      <div className="chat-bubble">{step.story || step.gap || step.prompt}</div>
      <p className="fine" style={{ marginTop: 10 }}>{step.sub || "Вставь пропущенное слово"}</p>
      <div className="mt-3 grid gap-2">
        {(step.options || []).map((option, index) => (
          <button
            key={option}
            type="button"
            disabled={checked}
            onClick={() => onPick(index)}
            className={`choice-btn px-3 py-3 text-left ${picked === index ? "choice-on" : ""} ${checked && index === step.answer ? "choice-good" : ""}`}
          >
            {option}
          </button>
        ))}
      </div>
    </div>
  );
}

export function DialogueStep({
  step,
  lang,
  checked,
  onPick,
  onTyped,
}: {
  step: Step;
  lang: string;
  checked: boolean;
  onPick: (index: number) => void;
  onTyped: (ok: boolean, text: string) => void;
}) {
  const [typed, setTyped] = useState("");
  const [heard, setHeard] = useState("");
  async function listen() {
    haptic("medium");
    try {
      const capture = startCapture(lang);
      const text = await capture.result;
      setHeard(text);
      const ok = (step.accept || [step.phrase || ""]).some((line) => phraseHit(text, line));
      onTyped(ok, text);
    } catch {
      setHeard("Микрофон сейчас недоступен — можно выбрать или напечатать.");
    } finally {
      stopSpeech();
    }
  }
  return (
    <div>
      <div className="adapt-kicker">ЖИВОЙ ОТВЕТ ЯППО</div>
      <div className="font-display text-xl leading-tight">{step.situation || step.prompt}</div>
      {!step.hide_ru && step.translation && <p className="fine">{step.translation}</p>}
      <div className="mt-3 grid gap-2">
        {(step.beats || []).map((beat, index) => (
          <button
            key={beat.text}
            type="button"
            disabled={checked}
            onClick={() => onPick(index)}
            className={`choice-btn px-3 py-3 text-left ${checked && beat.best ? "choice-good" : ""}`}
          >
            {beat.text}
          </button>
        ))}
      </div>
      <input
        className="field mt-3"
        value={typed}
        onChange={(event) => setTyped(event.target.value)}
        placeholder="Или напиши свой ответ"
        disabled={checked}
      />
      <div className="row-2" style={{ marginTop: 8 }}>
        <button type="button" className="nw-ghost" disabled={checked || !typed.trim()} onClick={() => {
          const ok = (step.accept || [step.phrase || ""]).some((line) => phraseHit(typed, line));
          onTyped(ok, typed);
        }}>Ответить текстом</button>
        <button type="button" className="nw-ghost" disabled={checked} onClick={() => void listen()}>Сказать в микрофон</button>
      </div>
      {heard && <p className="fine" style={{ marginTop: 8 }}>Слышу: {heard}</p>}
      <button type="button" className="fine" style={{ marginTop: 8 }} onClick={() => void speakAloud(step.phrase || "", lang)}>Послушать образец</button>
    </div>
  );
}

export function BlitzStep({
  step,
  onDone,
}: {
  step: Step;
  onDone: (ok: boolean, combo: number) => void;
}) {
  const pairs = step.pairs || [];
  const rightOrder = useMemo(() => {
    const order = pairs.map((_, index) => index);
    for (let i = order.length - 1; i > 0; i -= 1) {
      const j = Math.floor(Math.random() * (i + 1));
      [order[i], order[j]] = [order[j], order[i]];
    }
    return order;
  }, [step.id, pairs.length]);
  const [left, setLeft] = useState<number | null>(null);
  const [matched, setMatched] = useState<number[]>([]);
  const [combo, setCombo] = useState(0);
  const [clock, setClock] = useState(step.seconds || 20);
  const finished = useRef(false);

  useEffect(() => {
    const timer = window.setInterval(() => {
      setClock((value) => (value <= 1 ? 0 : value - 1));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [step.id]);

  useEffect(() => {
    if (clock !== 0 || finished.current) return;
    finished.current = true;
    onDone(matched.length >= pairs.length, combo);
  }, [clock]);

  function pickRight(index: number) {
    if (left == null) return;
    if (left === index) {
      const next = [...matched, left];
      const nextCombo = combo + 1;
      setMatched(next);
      setCombo(nextCombo);
      haptic("success");
      if (next.length >= pairs.length && !finished.current) {
        finished.current = true;
        onDone(true, nextCombo);
      }
    } else {
      setCombo(0);
      haptic("error");
    }
    setLeft(null);
  }

  const multiplier = combo >= 4 ? 3 : combo >= 2 ? 2 : 1;
  return (
    <div>
      <div className="adapt-kicker">БЛИЦ-ПАРЫ</div>
      <div className="font-display text-xl">{step.prompt || "Блиц-пары"}</div>
      <p className="fine">{clock} с · комбо ×{multiplier}</p>
      <div className="mt-3 grid grid-cols-2 gap-2">
        <div className="grid gap-2">
          {pairs.map((pair, index) => (
            <button
              key={pair.left}
              type="button"
              disabled={matched.includes(index)}
              onClick={() => setLeft(index)}
              className={`choice-btn match-btn ${matched.includes(index) ? "is-matched" : left === index ? "choice-on" : ""}`}
            >
              {pair.left}
            </button>
          ))}
        </div>
        <div className="grid gap-2">
          {rightOrder.map((index) => (
            <button
              key={pairs[index]?.right}
              type="button"
              disabled={matched.includes(index)}
              onClick={() => pickRight(index)}
              className={`choice-btn match-btn ${matched.includes(index) ? "is-matched" : ""}`}
            >
              {pairs[index]?.right}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
