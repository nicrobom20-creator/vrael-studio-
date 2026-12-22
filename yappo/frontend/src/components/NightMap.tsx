import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { haptic } from "../api";
import type { WorldCity, WorldSection, WorldStop } from "../lib/world";
import type { User } from "../types";

const LAND: Record<string, string> = {
  en: "АНГЛИЯ",
  fr: "ФРАНЦИЯ",
  es: "ИСПАНИЯ",
  de: "ГЕРМАНИЯ",
  zh: "КИТАЙ",
};

function pluralDays(n: number): string {
  const mod10 = n % 10;
  const mod100 = n % 100;
  if (mod10 === 1 && mod100 !== 11) return "день";
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return "дня";
  return "дней";
}

export function NightMap({
  user,
  cities,
  city,
  section,
  bubble,
  onCity,
  onSection,
  onStart,
  onAmbient,
}: {
  user: User;
  cities: WorldCity[];
  city?: WorldCity;
  section: WorldSection | null;
  bubble: string;
  onCity: (city: WorldCity) => void;
  onSection: (id: string) => void;
  onStart: (stop: WorldStop) => void;
  onAmbient: () => void;
}) {
  const navigate = useNavigate();
  const [shieldOpen, setShieldOpen] = useState(Boolean(user.home?.shield?.open));
  const [mapOpen, setMapOpen] = useState(false);
  const artKey = city?.def.key || "london";
  const [broken, setBroken] = useState("");
  const art = broken === artKey ? "/art/london-720.webp" : `/art/${artKey}-720.webp`;
  const limit = user.usage?.lessons_limit;
  const used = user.usage?.lessons || 0;
  const left = limit == null ? null : Math.max(0, limit - used);
  const studied = user.usage?.studied_minutes || 0;
  const dailyGoal = Math.max(1, user.daily_goal || 10);
  const goalPct = Math.min(100, Math.round((studied / dailyGoal) * 100));
  const wordsCount = user.home?.words || 0;
  const done = section?.doneStops.slice(-3) || [];
  const current = section?.current || null;
  const locked = section?.locked[0];
  const ratio = section && section.total > 0 ? Math.round((section.done / section.total) * 100) : 0;
  const land = LAND[user.language] || (user.language_name || "МИР").toUpperCase();

  return (
    <div className="nw nw-home" onPointerDown={onAmbient}>
      <img
        className="nw-bg"
        src={art}
        alt=""
        onError={() => setBroken(artKey)}
      />
      <div className="nw-shade" />

      <header className="nw-home-top">
        <span className="nw-home-pill" aria-label={`Серия ${user.streak} ${pluralDays(user.streak)}`}>
          🔥 {user.streak} {pluralDays(user.streak)}
        </span>
        <span className="nw-home-pill" aria-label={`Монеты: ${user.coins || 0}`}>
          🪙 {user.coins || 0}
        </span>
        <button
          type="button"
          className="nw-home-pill nw-home-icon"
          onClick={() => { haptic("light"); navigate("/games"); }}
          aria-label="Игры"
        >
          🎮
        </button>
      </header>

      <section className="nw-home-card" aria-label="Цель дня">
        <div className="nw-goal-head">
          <span>Цель дня</span>
          <span>{studied} из {dailyGoal} мин</span>
        </div>
        <div className="nw-goal-bar" aria-hidden>
          <i style={{ width: `${studied > 0 ? Math.max(goalPct, 6) : 0}%` }} />
        </div>
      </section>

      {city?.state === "locked" ? (
        <article className="nw-home-card nw-hero-card">
          <div className="nw-hero-kicker">СЕКРЕТНЫЙ ГОРОД</div>
          <h2>{city.def.name}</h2>
          <p className="nw-hero-sub">Откройте доступ ко всем городам</p>
          <button type="button" className="nw-go" onClick={() => navigate("/premium")}>
            Открыть с Premium
          </button>
        </article>
      ) : current ? (
        <article className="nw-home-card nw-hero-card">
          <div className="nw-hero-kicker">СЛЕДУЮЩИЙ УРОК · РАЗДЕЛ {section?.index || 1}</div>
          <h2>{current.title}</h2>
          <p className="nw-hero-sub">
            ≈ 5 минут · {left == null ? "Premium без лимита" : `осталось ${left} из ${limit} сегодня`}
          </p>
          <button
            type="button"
            className="nw-go"
            onClick={() => {
              haptic("light");
              onStart(current);
            }}
          >
            Продолжить
          </button>
        </article>
      ) : section?.complete ? (
        <article className="nw-home-card nw-hero-card">
          <div className="nw-hero-kicker">ГОРОД ПРОЙДЕН</div>
          <h2>{section.cityName}</h2>
          <p className="nw-hero-sub">Все темы раздела завершены</p>
          <button type="button" className="nw-go" onClick={() => navigate(`/postcard/${section.cityKey}`)}>
            Открыть открытку
          </button>
        </article>
      ) : null}

      <div className="nw-home-grid">
        <button
          type="button"
          className="nw-home-card nw-tile"
          onClick={() => { haptic("light"); navigate("/words"); }}
        >
          <span className="nw-tile-title">📚 Слова</span>
          <small>{wordsCount > 0 ? `Повторить ${wordsCount}` : "Твой словарь"}</small>
        </button>
        <button
          type="button"
          className="nw-home-card nw-tile"
          onClick={() => { haptic("light"); navigate("/chest"); }}
        >
          <span className="nw-tile-title">🎁 Сундук</span>
          <small>Открыть награду</small>
        </button>
      </div>

      <button
        type="button"
        className="nw-home-card nw-tile nw-map-toggle"
        aria-expanded={mapOpen}
        onClick={() => {
          haptic("light");
          setMapOpen((open) => !open);
        }}
      >
        <span>
          <span className="nw-tile-title">🗺️ Карта мира</span>
          <small>
            {city?.def.name || section?.cityName || "Весь путь обучения"}
            {section ? ` · ${section.done}/${section.total} тем` : " · Весь путь обучения"}
          </small>
        </span>
        <span className="nw-map-chevron" aria-hidden>{mapOpen ? "▴" : "▾"}</span>
      </button>

      {mapOpen && (
        <div className="nw-map-drawer">
          <div className="nw-city" style={{ marginTop: 6 }}>
            <p>{land} · РАЗДЕЛ {section?.index || 1}</p>
            <h1 style={{ fontSize: 28 }}>{city?.def.name || section?.cityName || "Город"}</h1>
            <div className="nw-meter">
              <i style={{ width: `${ratio}%` }} />
              <span>{section ? `${section.done} / ${section.total} тем` : ""}</span>
            </div>
          </div>

          {cities.length > 1 && (
            <div className="nw-cities">
              {cities.map((item) => (
                <button
                  key={item.def.key}
                  type="button"
                  className={item.def.key === city?.def.key ? "is-on" : ""}
                  onClick={() => onCity(item)}
                >
                  {item.state === "locked" ? "Секрет" : item.def.name}
                </button>
              ))}
            </div>
          )}

          {section && city && city.chapters.length > 1 && (
            <label className="nw-sections">
              Раздел
              <select aria-label="Раздел" value={section.id} onChange={(event) => onSection(event.target.value)}>
                {city.chapters.map((item) => (
                  <option key={item.id} value={item.id}>Раздел {item.index}</option>
                ))}
              </select>
            </label>
          )}

          {done.length > 0 && (
            <ol className="nw-path">
              {done.map((stop, index) => (
                <li key={stop.id} className={index % 2 ? "is-right" : ""}>
                  <button type="button" onClick={() => onStart(stop)}>✓ {stop.title}</button>
                </li>
              ))}
            </ol>
          )}

          {bubble && <p className="nw-home-bubble">{bubble}</p>}

          {section && (
            <button type="button" className="nw-boss" onClick={() => current && onStart(current)}>
              <span>
                <b>Босс: {section.rewardTitle}</b>
                <small>{section.title}</small>
              </span>
              <em>+{section.rewardXp} ★</em>
            </button>
          )}

          {locked && (
            <button
              type="button"
              className="nw-lock"
              onClick={() => { haptic("error"); }}
            >
              {locked.title}
            </button>
          )}

          <div className="nw-links">
            <button type="button" onClick={() => navigate("/pet")}>Дом Яппо</button>
            <button type="button" onClick={() => navigate("/mistakes")}>Мои ошибки</button>
            <button type="button" onClick={() => navigate("/gift")}>Подарок</button>
          </div>
        </div>
      )}

      {shieldOpen && user.home?.shield?.open && (
        <div className="nw-sheet" role="dialog" aria-label="Серия скоро погаснет">
          <p className="nw-sheet-fire">🔥</p>
          <h2>Серия в {user.streak} {pluralDays(user.streak)} скоро погаснет</h2>
          <p>Яппо ждёт. Один короткий урок — и огонь горит дальше.</p>
          <button type="button" className="nw-go" onClick={() => navigate("/rescue")}>
            Быстрый урок <small>2 минуты · бесплатно</small>
          </button>
          <button type="button" className="nw-gold" onClick={() => navigate("/rescue")}>
            Щит серии <small>{user.home.shield.free_left ? "в Premium" : `${user.home.shield.cost} ★`}</small>
          </button>
          <button type="button" className="nw-later" onClick={() => setShieldOpen(false)}>Не сейчас</button>
        </div>
      )}
    </div>
  );
}
