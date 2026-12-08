import { useEffect, useRef, useState } from "react";
import { clock, phraseHit, speakAloud, startCapture, stopSpeech, type Capture } from "../lib/speech";
import { MicButton } from "./World";

export function SpeakGate({
  phrase,
  lang,
  onPass,
  onDefer,
}: {
  phrase: string;
  lang: string;
  onPass: (heard: string) => void;
  onDefer: () => void;
}) {
  const [phase, setPhase] = useState<"hear" | "ready" | "listen" | "miss">("hear");
  const [heard, setHeard] = useState("");
  const [tries, setTries] = useState(0);
  const [note, setNote] = useState("Слушай фразу до конца");
  const liveCapture = useRef<Capture | null>(null);

  useEffect(() => {
    let live = true;
    setPhase("hear");
    setHeard("");
    setTries(0);
    setNote("Слушай фразу до конца");
    void speakAloud(phrase, lang).then(() => {
      if (!live) return;
      setPhase("ready");
      setNote("Теперь скажи её вслух");
    });
    return () => {
      live = false;
      liveCapture.current?.stop();
      liveCapture.current = null;
      stopSpeech();
    };
  }, [phrase, lang]);

  async function go() {
    if (phase === "hear") return;
    if (phase === "listen" && liveCapture.current) {
      liveCapture.current.stop();
      return;
    }
    setPhase("listen");
    setNote("Запись 0:00. Нажми ещё раз, чтобы остановить.");
    const capture = startCapture(lang, (ms) => {
      setNote(`Запись ${clock(ms)}. Нажми ещё раз, чтобы остановить.`);
    });
    liveCapture.current = capture;
    try {
      const text = await capture.result;
      liveCapture.current = null;
      setHeard(text);
      if (text && phraseHit(text, phrase)) {
        setNote("Есть. Идём дальше.");
        onPass(text);
        return;
      }
      const next = tries + 1;
      setTries(next);
      setPhase("miss");
      setNote(text ? `Слышу: «${text}». Ещё раз.` : "Не разобрал. Ещё раз.");
    } catch (error) {
      liveCapture.current = null;
      if (error instanceof Error && error.message === "abort") return;
      setTries((value) => value + 1);
      setPhase("miss");
      setNote(error instanceof Error ? error.message : "Микрофон не ответил. Попробуй ещё раз.");
    }
  }

  return (
    <div className="mb-2 flex flex-col items-center">
      <div className="mb-2 flex gap-3">
        <button type="button" className="text-xs text-gold2" onClick={() => void speakAloud(phrase, lang)}>▶ ещё раз</button>
        <button type="button" className="text-xs text-gold2" onClick={() => void speakAloud(phrase, lang, 0.75)}>медленно</button>
      </div>
      <MicButton live={phase === "listen"} onClick={() => void go()} />
      <div className="mt-2 max-w-xs text-center text-xs text-cream/80">{note}</div>
      {heard && phase === "miss" && <div className="mt-1 max-w-xs text-center text-xs text-gold2">{heard}</div>}
      {tries >= 3 && (
        <button type="button" className="mt-3 text-xs text-gold2 underline" onClick={onDefer}>
          Повторить позже
        </button>
      )}
    </div>
  );
}
