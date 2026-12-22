import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { api, haptic } from "../api";
import { useApp } from "../state";

interface Card {
  id: number;
  front: string;
  back: string;
  box: number;
}

export function WordsScreen() {
  const { notify } = useApp();
  const navigate = useNavigate();
  const [cards, setCards] = useState<Card[] | null>(null);
  const [open, setOpen] = useState(false);

  function load() {
    api<{ words: Card[] }>("/api/words").then((data) => {
      setCards(data.words);
      setOpen(false);
    }).catch((error: Error) => notify(error.message));
  }

  useEffect(() => {
    load();
  }, []);

  const card = cards?.[0];

  async function grade(ok: boolean) {
    if (!card) return;
    haptic(ok ? "success" : "light");
    await api(`/api/words/${card.id}/grade`, { method: "POST", body: JSON.stringify({ ok }) });
    setCards((items) => (items ? items.slice(1) : items));
    setOpen(false);
  }

  return (
    <div className="words-screen">
      <header className="screen-top">
        <button type="button" onClick={() => navigate("/profile")} aria-label="Назад">←</button>
        <h1 className="screen-title">Мои слова</h1>
      </header>
      <p className="fine" style={{ marginTop: 10 }}>Сюда падают промахи. Верный ответ отодвигает слово дальше.</p>
      {!card && cards && (
        <div className="empty-night">
          <svg viewBox="0 0 160 120" aria-hidden>
            <rect x="28" y="28" width="78" height="58" rx="12" fill="#2a3478" />
            <rect x="48" y="40" width="78" height="58" rx="12" fill="#3b4799" />
            <rect x="58" y="54" width="46" height="6" rx="3" fill="#6bf5a0" />
            <rect x="58" y="68" width="34" height="6" rx="3" fill="#9aa3d6" />
            <circle cx="118" cy="86" r="16" fill="#ffd76a" />
            <path d="M112 86h12M118 80v12" stroke="#3a2400" strokeWidth="3" strokeLinecap="round" />
          </svg>
          <h2>Пока тихо</h2>
          <p>Слова появятся сами, когда фраза не совпадёт. Потом повторим их вместе — без спешки.</p>
        </div>
      )}
      {card && (
        <div className="glass-card" style={{ marginTop: 16 }}>
          <div className="kicker">коробочка {card.box}</div>
          <h2 style={{ marginTop: 8 }}>{card.front}</h2>
          {open && <p style={{ color: "#6bf5a0", fontSize: 18 }}>{card.back}</p>}
          {!open ? (
            <button type="button" className="nw-go" onClick={() => { haptic("light"); setOpen(true); }}>Показать</button>
          ) : (
            <div className="row-2">
              <button type="button" className="nw-ghost" onClick={() => void grade(false).catch((error: Error) => notify(error.message))}>Ещё раз</button>
              <button type="button" className="nw-go" onClick={() => void grade(true).catch((error: Error) => notify(error.message))}>Знаю</button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
