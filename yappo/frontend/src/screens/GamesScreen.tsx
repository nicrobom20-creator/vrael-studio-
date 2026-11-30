import { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { api, haptic } from "../api";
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

export function GamesScreen() {
  const navigate = useNavigate();
  const { setUser, notify } = useApp();
  const wide = typeof window !== "undefined" && window.matchMedia("(min-width: 700px)").matches;
  const [memory, setMemory] = useState<MemoryPayload | null>(null);
  const [cards, setCards] = useState<Card[]>([]);
  const [open, setOpen] = useState<number[]>([]);
  const [done, setDone] = useState<number[]>([]);
  const [moves, setMoves] = useState(0);
  const [seconds, setSeconds] = useState(0);
  const [lock, setLock] = useState(false);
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
    const next = [...open, index];
    setOpen(next);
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
      setOpen([]);
      setLock(false);
    }, 650);
  }

  const title = useMemo(() => (combo > 1 ? `Серия ${combo}` : "Найди пару"), [combo]);

  return (
    <div className="min-h-dvh bg-ink px-4 pb-28 pt-[max(16px,env(safe-area-inset-top))]">
      <button type="button" className="text-sm text-cream/70" onClick={() => navigate("/")}>← карта</button>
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
            <button key={card.key} type="button" className="mem-card" onClick={() => flip(index)}>
              <span className={`mem-inner ${up ? "is-up" : ""}`}>
                <span className="mem-face mem-front">?</span>
                <span className="mem-face mem-back">{card.text}</span>
              </span>
            </button>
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
