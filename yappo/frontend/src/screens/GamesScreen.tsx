import { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { api, haptic } from "../api";
import { preloadSpeech, speakAloud } from "../lib/speech";
import { useApp } from "../state";
import type { User } from "../types";

interface Pair {
  front: string;
  back: string;
}

interface Card {
  key: string;
  text: string;
  pair: number;
}

interface MemoryPayload {
  pairs: Pair[];
  best_score: number;
  best_moves: number;
}

function MemoryGame({ onBack }: { onBack: () => void }) {
  const { setUser, notify } = useApp();
  const wide = typeof window !== "undefined" && window.matchMedia("(min-width: 700px)").matches;
  const [memory, setMemory] = useState<MemoryPayload | null>(null);
  const [cards, setCards] = useState<Card[]>([]);
  const [open, setOpen] = useState<number[]>([]);
  const [done, setDone] = useState<number[]>([]);
  const [moves, setMoves] = useState(0);
  const [seconds, setSeconds] = useState(0);
  const [lock, setLock] = useState(false);
  const [edge, setEdge] = useState<number[]>([]);
  const [combo, setCombo] = useState(0);
  const [note, setNote] = useState("");
  const started = useRef(false);
  const [live, setLive] = useState(false);
  const pairs = memory?.pairs.length || 0;

  useEffect(() => {
    api<{ memory: MemoryPayload }>(`/api/games?wide=${wide ? 1 : 0}`)
      .then((data) => {
        setMemory(data.memory);
        setCards(shuffle(deal(data.memory.pairs)));
      })
      .catch((error: Error) => notify(error.message));
  }, [notify, wide]);

  useEffect(() => {
    if (!live) return;
    const timer = window.setInterval(() => setSeconds((value) => value + 1), 1000);
    return () => window.clearInterval(timer);
  }, [live]);

  const finished = pairs > 0 && done.length === pairs;

  async function finish(nextMoves: number, nextSeconds: number) {
    if (!memory) return;
    try {
      const result = await api<{ xp: number; score: number; best_moves: number; user?: User }>(
        "/api/games/memory",
        {
          method: "POST",
          body: JSON.stringify({ moves: nextMoves, seconds: nextSeconds, pairs: memory.pairs.length }),
        },
      );
      if (result.user) setUser(result.user);
      setNote(result.xp ? `+${result.xp} XP · счёт ${result.score}` : `Счёт ${result.score}. Лучший ход уже сохранён.`);
      haptic("success");
    } catch (error) {
      notify(error instanceof Error ? error.message : "Не сохранилось");
    }
  }

  function flip(index: number) {
    if (!memory || lock || finished) return;
    const card = cards[index];
    if (!card || done.includes(card.pair) || open.includes(index)) return;
    if (!started.current) {
      started.current = true;
      setLive(true);
    }
    setEdge([index]);
    window.setTimeout(() => {
      const next = [...open, index];
      setOpen(next);
      setEdge([]);
      if (next.length < 2) return;
      const [a, b] = next;
      const first = cards[a];
      const second = cards[b];
      const nextMoves = moves + 1;
      setMoves(nextMoves);
      setLock(true);
      if (first.pair === second.pair) {
        const nextDone = [...done, first.pair];
        setDone(nextDone);
        setCombo((value) => value + 1);
        setOpen([]);
        setLock(false);
        haptic("success");
        if (nextDone.length === pairs) void finish(nextMoves, seconds);
        return;
      }
      setCombo(0);
      haptic("error");
      window.setTimeout(() => {
        setEdge(next);
        window.setTimeout(() => {
          setOpen([]);
          setEdge([]);
          setLock(false);
        }, 150);
      }, 500);
    }, 150);
  }

  const title = useMemo(() => (combo > 1 ? `Серия ${combo}` : "Найди пару"), [combo]);

  return (
    <div className="min-h-dvh bg-ink px-4 pb-28 pt-[max(16px,env(safe-area-inset-top))]">
      <button type="button" className="text-sm text-cream/70" onClick={onBack}>← игры</button>
      <div className="mt-2 flex items-end justify-between gap-3">
        <h1 className="font-display text-4xl">{title}</h1>
        <div className="text-right text-xs text-cream/70">
          <div>{moves} ходов</div>
          <div>{seconds} с</div>
        </div>
      </div>
      {memory && memory.best_moves > 0 && (
        <p className="mt-1 text-xs text-gold2">Лучшее: {memory.best_moves} ходов</p>
      )}
      <div className={`mem-grid mt-4 ${wide ? "wide" : ""}`}>
        {cards.map((card, index) => {
          const up = open.includes(index) || done.includes(card.pair);
          return (
            <div
              key={card.key}
              role="button"
              tabIndex={0}
              className={`mem-card ${edge.includes(index) ? "is-edge" : ""}`}
              onClick={() => flip(index)}
              onKeyDown={(event) => {
                if (event.key === "Enter" || event.key === " ") flip(index);
              }}
            >
              <span className={`mem-face ${up ? "mem-back" : "mem-front"}`}>{up ? card.text : "?"}</span>
            </div>
          );
        })}
      </div>
      {note && <p className="mt-4 text-center text-sm text-gold2">{note}</p>}
    </div>
  );
}

function deal(pairs: Pair[]): Card[] {
  return pairs.flatMap((pair, index) => [
    { key: `${index}-a`, text: pair.front, pair: index },
    { key: `${index}-b`, text: pair.back, pair: index },
  ]);
}

function shuffle(cards: Card[]) {
  const copy = [...cards];
  for (let index = copy.length - 1; index > 0; index -= 1) {
    const swap = Math.floor(Math.random() * (index + 1));
    [copy[index], copy[swap]] = [copy[swap], copy[index]];
  }
  return copy;
}

interface SceneCard {
  id: string;
  title: string;
  blurb: string;
  free: boolean;
  locked: boolean;
  best_score: number;
}

interface Beat {
  npc: string;
  choices: string[];
  ok: string;
  nudge: string;
}

const VOICE: Record<string, string> = {
  en: "en-GB",
  fr: "fr-FR",
  es: "es-ES",
  de: "de-DE",
  zh: "zh-CN",
};

export function GamesScreen() {
  const navigate = useNavigate();
  const { notify } = useApp();
  const [mode, setMode] = useState<"hub" | "memory" | "quest">("hub");
  const [scenes, setScenes] = useState<SceneCard[]>([]);

  useEffect(() => {
    api<{ scenes?: SceneCard[] }>("/api/games")
      .then((data) => setScenes(data.scenes || []))
      .catch((error: Error) => notify(error.message));
  }, [notify]);

  if (mode === "memory") return <MemoryGame onBack={() => setMode("hub")} />;
  if (mode === "quest") return <QuestGame scenes={scenes} onBack={() => setMode("hub")} />;

  return (
    <div className="min-h-dvh bg-ink px-4 pb-28 pt-[max(16px,env(safe-area-inset-top))]">
      <button type="button" className="text-sm text-cream/70" onClick={() => navigate("/")}>← карта</button>
      <h1 className="mt-2 font-display text-5xl">Игры</h1>
      <p className="mt-2 text-sm text-cream/70">Коротко, на словах сегодняшнего урока.</p>
      <button type="button" className="glass mt-5 w-full p-4 text-left" onClick={() => setMode("memory")}>
        <div className="font-display text-3xl">Найди пару</div>
        <p className="mt-1 text-sm text-cream/75">Слово и перевод. Чем меньше ходов, тем лучше.</p>
      </button>
      <button type="button" className="glass mt-3 w-full p-4 text-left" onClick={() => setMode("quest")}>
        <div className="font-display text-3xl">Диалог-квест</div>
        <p className="mt-1 text-sm text-cream/75">Кафе, аэропорт, отель. Ответ меняет, чем всё кончится.</p>
      </button>
    </div>
  );
}

function QuestGame({ scenes, onBack }: { scenes: SceneCard[]; onBack: () => void }) {
  const navigate = useNavigate();
  const { user, setUser, notify } = useApp();
  const [sceneId, setSceneId] = useState("");
  const [beats, setBeats] = useState<Beat[]>([]);
  const [step, setStep] = useState(0);
  const [picks, setPicks] = useState<string[]>([]);
  const [shuffled, setShuffled] = useState<string[]>([]);
  const [reply, setReply] = useState("");
  const [ending, setEnding] = useState("");
  const [locked, setLocked] = useState<SceneCard | null>(null);
  const voice = VOICE[user?.language || "en"] || "en-GB";
  const beat = beats[step];

  useEffect(() => {
    if (!beat) return;
    const copy = [...beat.choices];
    for (let index = copy.length - 1; index > 0; index -= 1) {
      const swap = Math.floor(Math.random() * (index + 1));
      [copy[index], copy[swap]] = [copy[swap], copy[index]];
    }
    setShuffled(copy);
    setReply("");
    void speakAloud(beat.npc, voice);
    const upcoming = beats[step + 1];
    if (upcoming) preloadSpeech(upcoming.npc, voice);
  }, [beat, voice, beats, step]);

  async function openScene(scene: SceneCard) {
    if (scene.locked) {
      setLocked(scene);
      setSceneId("");
      return;
    }
    setLocked(null);
    try {
      const data = await api<{ beats: Beat[] }>(`/api/games/dialogue/${scene.id}`);
      setSceneId(scene.id);
      setBeats(data.beats);
      setStep(0);
      setPicks([]);
      setEnding("");
    } catch (error) {
      notify(error instanceof Error ? error.message : "Сцена не открылась");
    }
  }

  async function choose(text: string) {
    if (!beat || reply) return;
    const good = text === beat.choices[0];
    setReply(good ? beat.ok : beat.nudge);
    haptic(good ? "success" : "error");
    const nextPicks = [...picks, text];
    setPicks(nextPicks);
    if (step + 1 < beats.length) {
      window.setTimeout(() => setStep((value) => value + 1), 700);
      return;
    }
    try {
      const result = await api<{ score: number; out_of: number; ending: string; xp: number; user?: User }>(
        "/api/games/dialogue",
        { method: "POST", body: JSON.stringify({ scene_id: sceneId, picks: nextPicks }) },
      );
      if (result.user) setUser(result.user);
      setEnding(`${result.ending} ${result.score} из ${result.out_of}.${result.xp ? ` +${result.xp} XP` : ""}`);
    } catch (error) {
      notify(error instanceof Error ? error.message : "Не сохранилось");
    }
  }

  return (
    <div className="min-h-dvh bg-ink px-4 pb-28 pt-[max(16px,env(safe-area-inset-top))]">
      <button type="button" className="text-sm text-cream/70" onClick={onBack}>← игры</button>
      <h1 className="mt-2 font-display text-4xl">Диалог-квест</h1>
      {!sceneId && (
        <div className="mt-4 grid gap-3">
          {locked && (
            <div className="glass border border-[#e7c98a] p-4">
              <div className="font-display text-3xl">Купить Premium</div>
              <p className="mt-2 text-sm text-cream/75">«{locked.title}» и ещё две сцены — без дневного лимита, 199 ₽/мес или 1999 ₽/год.</p>
              <button type="button" className="gold-btn mt-3 h-11 px-4" onClick={() => navigate("/premium")}>Открыть Premium</button>
            </div>
          )}
          {scenes.map((scene) => (
            <button key={scene.id} type="button" className="glass p-4 text-left" onClick={() => void openScene(scene)}>
              <div className="flex items-center justify-between gap-2">
                <div className="font-display text-2xl">{scene.title}</div>
                <span className="text-xs text-gold2">{scene.locked ? "Premium" : scene.best_score ? `${scene.best_score}` : "свободно"}</span>
              </div>
              <p className="mt-1 text-sm text-cream/70">{scene.blurb}</p>
            </button>
          ))}
        </div>
      )}
      {sceneId && beat && !ending && (
        <div className="mt-4 grid gap-3">
          <div className="glass p-4 text-left">
            <button type="button" className="text-left" onClick={() => void speakAloud(beat.npc, voice)}>
              <div className="text-[11px] text-gold2">▶ {step + 1} / {beats.length}</div>
              <div className="mt-1 font-display text-2xl leading-tight">{beat.npc}</div>
            </button>
            <button type="button" className="mt-2 text-xs text-gold2" onClick={() => void speakAloud(beat.npc, voice, 0.75)}>медленно</button>
          </div>
          {shuffled.map((choice) => (
            <button key={choice} type="button" className="choice-btn px-3 py-3 text-left text-sm" disabled={Boolean(reply)} onClick={() => void choose(choice)}>
              {choice}
            </button>
          ))}
          {reply && <p className="text-center text-sm text-gold2">{reply}</p>}
        </div>
      )}
      {ending && (
        <div className="glass mt-4 p-4 text-center">
          <p className="font-display text-3xl leading-tight">{ending}</p>
          <button type="button" className="gold-btn mt-4 h-11 px-4" onClick={() => { setSceneId(""); setEnding(""); }}>К сценам</button>
        </div>
      )}
    </div>
  );
}
