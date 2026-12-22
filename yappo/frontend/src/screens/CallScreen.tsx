import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { ApiError, api, haptic } from "../api";
import { CallFace } from "../components/CallFace";
import { GoldButton, MicButton } from "../components/World";
import { clock, speakAloud, startCapture, stopSpeech, type Capture } from "../lib/speech";
import { useApp } from "../state";
import type { MascotId, Scene, User } from "../types";

const VOICE: Record<string, string> = {
  en: "en-GB",
  fr: "fr-FR",
  es: "es-ES",
  de: "de-DE",
  zh: "zh-CN",
};

const OPENING: Record<string, string> = {
  en: "Hello! What can I get you?",
  fr: "Bonjour ! Qu'est-ce que je vous sers ?",
  es: "¡Hola! ¿Qué te pongo?",
  de: "Hallo! Was darf's sein?",
  zh: "你好！想喝点什么？",
};

interface Line {
  role: "user" | "assistant";
  text: string;
}

interface CallResult {
  reply: string;
  hint_ru?: string;
  call_seconds: number;
  call_limit: number | null;
  user?: User;
}

export function CallScreen() {
  const { user, notify, setUser } = useApp();
  const navigate = useNavigate();
  const [scenes, setScenes] = useState<Scene[]>([]);
  const [sceneId, setSceneId] = useState("cafe");
  const [lines, setLines] = useState<Line[]>([]);
  const [draft, setDraft] = useState("");
  const [listening, setListening] = useState(false);
  const [micNote, setMicNote] = useState("");
  const liveCapture = useRef<Capture | null>(null);
  const [busy, setBusy] = useState(false);
  const [left, setLeft] = useState<number | null>(null);
  const [hint, setHint] = useState("");
  const history = useRef<Line[]>([]);
  const mascot = (user?.mascot || "parrot") as MascotId;
  const voice = VOICE[user?.language || "en"] || "en-GB";
  const language = user?.language || "en";

  useEffect(() => {
    const local = OPENING[language] || OPENING.en;
    const first: Line = { role: "assistant", text: local };
    history.current = [first];
    setLines([first]);
    void speakAloud(local, voice);
    let live = true;
    api<{ scenes: Scene[] }>("/api/scenes").then((data) => {
      if (!live) return;
      setScenes(data.scenes);
      const opening = data.scenes[0];
      if (opening) setSceneId(opening.id);
    }).catch(() => {});
    api<CallResult>("/api/call", {
      method: "POST",
      body: JSON.stringify({ scene: "cafe", text: "", history: [] }),
    }).then((result) => {
      if (!live) return;
      setLeft(result.call_limit == null ? null : Math.max(0, result.call_limit - result.call_seconds));
      if (result.user) setUser(result.user);
    }).catch(() => {});
    return () => {
      live = false;
      liveCapture.current?.stop();
      liveCapture.current = null;
      stopSpeech();
    };
  }, [language, voice, setUser]);

  if (!user) return null;

  function remember(line: Line) {
    history.current = [...history.current, line].slice(-8);
    setLines(history.current);
  }

  async function replyTo(text: string) {
    const heard = text.trim();
    if (!heard || busy) return;
    remember({ role: "user", text: heard });
    setDraft("");
    setBusy(true);
    setHint("");
    try {
      const result = await api<CallResult>("/api/call", {
        method: "POST",
        body: JSON.stringify({ scene: sceneId, text: heard, history: history.current.slice(0, -1) }),
      });
      setLeft(result.call_limit == null ? null : Math.max(0, result.call_limit - result.call_seconds));
      if (result.user) setUser(result.user);
      if (result.hint_ru) setHint(result.hint_ru);
      const said = result.reply || "Sorry, once more?";
      remember({ role: "assistant", text: said });
      void speakAloud(said, voice);
    } catch (error) {
      if (error instanceof ApiError && error.status === 429) setLeft(0);
      const message = error instanceof ApiError || error instanceof Error ? error.message : "Звонок оборвался";
      notify(message);
    } finally {
      setBusy(false);
    }
  }

  async function talk() {
    if (busy) return;
    if (listening && liveCapture.current) {
      liveCapture.current.stop();
      return;
    }
    haptic("medium");
    setListening(true);
    setMicNote("Включаю микрофон…");
    const capture = startCapture(voice, (ms) => {
      setMicNote(`Говори. Запись ${clock(ms)}. Остановится сама, когда замолчишь.`);
    });
    liveCapture.current = capture;
    try {
      const text = await capture.result;
      liveCapture.current = null;
      setListening(false);
      setMicNote("");
      if (!text.trim()) {
        notify("Не разобрал. Скажи ещё раз.");
        return;
      }
      await replyTo(text);
    } catch (error) {
      liveCapture.current = null;
      setListening(false);
      setMicNote("");
      if (error instanceof Error && error.message === "abort") return;
      notify(error instanceof Error ? error.message : "Микрофон не ответил. Попробуй ещё раз.");
    }
  }

  const minutes = left == null ? null : Math.ceil(left / 60);
  const last = lines[lines.length - 1];

  return (
    <div className="call-screen">
      <header className="screen-top">
        <button type="button" onClick={() => navigate("/chat")} aria-label="Назад">←</button>
        <h1 className="screen-title">Позвонить</h1>
        <div className="call-limit">
          {minutes == null ? (
            user.premium ? "Premium · без лимита" : "3 минуты в день"
          ) : minutes > 0 ? (
            `ещё ${minutes} мин`
          ) : (
            <button type="button" onClick={() => navigate("/premium")}>
              Минуты кончились
            </button>
          )}
        </div>
      </header>
      {scenes.length > 0 && (
        <div className="call-scenes">
          {scenes.map((item) => (
            <button
              key={item.id}
              type="button"
              className={sceneId === item.id ? "is-on" : ""}
              onClick={() => {
                haptic("select");
                setSceneId(item.id);
                const line = { role: "assistant" as const, text: item.opening };
                history.current = [line];
                setLines([line]);
                void speakAloud(item.opening, voice);
              }}
            >
              {item.title}
            </button>
          ))}
        </div>
      )}
      <div className="call-face-wrap">
        <CallFace mascot={mascot} talking={listening || busy} happy={!busy && last?.role === "assistant"} />
      </div>
      {last && (
        <div className="glass-card call-line">
          <button type="button" onClick={() => void speakAloud(last.text, voice)}>
            <div className="kicker">{last.role === "assistant" ? "▶ спутник" : "ты"}</div>
            <div className="call-said">{last.text}</div>
          </button>
          <button type="button" className="call-slow" onClick={() => void speakAloud(last.text, voice, 0.75)}>медленно</button>
          {hint && last.role === "assistant" && <p className="fine">{hint}</p>}
        </div>
      )}
      <div className="call-mic">
        <MicButton live={listening} onClick={() => void talk()} />
        <p className="fine">
          {listening ? micNote : busy ? "Отвечает…" : "Скажи фразу на языке урока"}
        </p>
      </div>
      <form className="call-form" onSubmit={(event) => { event.preventDefault(); void replyTo(draft); }}>
        <label htmlFor="call-line">Или напиши</label>
        <input
          id="call-line"
          name="reply"
          className="call-input"
          value={draft}
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          enterKeyHint="send"
          placeholder="Напиши ответ"
          onChange={(event) => setDraft(event.target.value)}
        />
        <GoldButton type="submit" disabled={!draft.trim() || busy}>Ответить</GoldButton>
      </form>
    </div>
  );
}
