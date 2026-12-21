import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { api, haptic } from "../api";
import { useApp } from "../state";
import type { User } from "../types";

export function ChestScreen() {
  const { setUser, notify } = useApp();
  const navigate = useNavigate();
  const [opened, setOpened] = useState(false);
  const [prize, setPrize] = useState<number | null>(null);
  const [burst, setBurst] = useState(false);

  useEffect(() => {
    api<{ opened: boolean }>("/api/chest").then((data) => setOpened(data.opened)).catch((error: Error) => notify(error.message));
  }, [notify]);

  async function open() {
    haptic("medium");
    const data = await api<{ coins: number; user: User }>("/api/chest", { method: "POST" });
    setUser(data.user);
    setPrize(data.coins);
    setOpened(true);
    setBurst(true);
    haptic("success");
  }

  return (
    <div className="chest-screen">
      <header className="screen-top">
        <button type="button" onClick={() => navigate("/profile")} aria-label="Назад">←</button>
        <h1 className="screen-title">Сундук</h1>
      </header>
      <p className="fine" style={{ marginTop: 10 }}>Один раз в день. Внутри монеты для гардероба.</p>
      <div className={`chest-stage ${burst || opened ? "is-open" : ""}`} aria-hidden>
        <svg className="chest-svg" viewBox="0 0 200 170" role="img" aria-label="Сундук">
          <ellipse cx="100" cy="154" rx="62" ry="10" fill="rgba(0,0,0,.35)" />
          <g className="chest-lid">
            <path d="M38 78c0-28 28-50 62-50s62 22 62 50v10H38V78z" fill="#c9842a" />
            <path d="M46 78c0-22 24-40 54-40s54 18 54 40" fill="none" stroke="#f0c36a" strokeWidth="6" />
            <rect x="38" y="78" width="124" height="14" rx="4" fill="#8a4e16" />
            <rect x="90" y="70" width="20" height="22" rx="4" fill="#ffd76a" />
          </g>
          <g className="chest-body">
            <rect x="34" y="88" width="132" height="58" rx="10" fill="#a8651d" />
            <rect x="34" y="88" width="132" height="16" fill="#8a4e16" />
            <rect x="92" y="104" width="16" height="22" rx="3" fill="#ffd76a" />
            <circle cx="100" cy="115" r="3.5" fill="#6a3b10" />
            <path d="M42 96h116" stroke="#f0c36a" strokeWidth="3" opacity=".7" />
          </g>
          <g className="chest-glow">
            <circle cx="100" cy="92" r="18" fill="#ffe08a" opacity=".85" />
            <circle cx="78" cy="84" r="5" fill="#fff6c8" />
            <circle cx="122" cy="80" r="4" fill="#fff6c8" />
            <circle cx="108" cy="70" r="3" fill="#fff" />
          </g>
        </svg>
      </div>
      {prize != null && <p className="chest-prize">+{prize} монет</p>}
      <button
        type="button"
        className="nw-go"
        disabled={opened}
        onClick={() => void open().catch((error: Error) => notify(error.message))}
      >
        {opened ? "Уже открыт сегодня" : "Открыть"}
      </button>
    </div>
  );
}
