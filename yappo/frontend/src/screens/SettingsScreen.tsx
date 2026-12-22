import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { api, haptic } from "../api";
import { Companion } from "../components/Companion";
import { useApp } from "../state";
import type { MascotId, User } from "../types";

const ZONES: { id: string; label: string }[] = [
  { id: "UTC", label: "Всемирное время" },
  { id: "Europe/Kaliningrad", label: "Калининград" },
  { id: "Europe/Moscow", label: "Москва" },
  { id: "Europe/Samara", label: "Самара" },
  { id: "Asia/Yekaterinburg", label: "Екатеринбург" },
  { id: "Asia/Omsk", label: "Омск" },
  { id: "Asia/Novosibirsk", label: "Новосибирск" },
  { id: "Asia/Irkutsk", label: "Иркутск" },
  { id: "Asia/Yakutsk", label: "Якутск" },
  { id: "Asia/Vladivostok", label: "Владивосток" },
  { id: "Asia/Kamchatka", label: "Камчатка" },
];

function splitTime(value: string) {
  const [hour = "19", minute = "30"] = (value || "19:30").split(":");
  return { hour: hour.padStart(2, "0"), minute: minute.padStart(2, "0") };
}

export function SettingsScreen() {
  const { user, config, setUser, notify } = useApp();
  const navigate = useNavigate();
  const initial = splitTime(user?.reminder_time || "19:30");
  const [goal, setGoal] = useState(Math.max(5, Math.min(45, user?.daily_goal || 15)));
  const [hour, setHour] = useState(initial.hour);
  const [minute, setMinute] = useState(initial.minute);
  const [zone, setZone] = useState(user?.timezone || "Europe/Moscow");
  const [language, setLanguage] = useState(user?.language || "fr");
  const [mascot, setMascot] = useState<MascotId>((user?.mascot || "parrot") as MascotId);
  const [busy, setBusy] = useState(false);
  const [kids, setKids] = useState(Boolean(user?.kids_mode));
  const [lock, setLock] = useState(user?.level_override || "");
  const time = `${hour}:${minute}`;
  const zoneKnown = ZONES.some((item) => item.id === zone);
  const minutes = ["00", "05", "10", "15", "20", "25", "30", "35", "40", "45", "50", "55"];
  if (!minutes.includes(minute)) minutes.push(minute);
  minutes.sort();

  async function save() {
    setBusy(true);
    haptic("light");
    try {
      const next = await api<User>("/api/settings", {
        method: "PATCH",
        body: JSON.stringify({
          daily_goal: goal,
          reminder_time: time,
          timezone: zone,
          kids_mode: kids,
          language,
          mascot,
          level_override: lock,
        }),
      });
      setUser(next);
      notify("Сохранено");
      navigate("/profile");
    } catch (reason) {
      notify(reason instanceof Error ? reason.message : "Не сохранилось");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="settings-screen">
      <header className="screen-top">
        <button type="button" onClick={() => navigate(-1)} aria-label="Назад">←</button>
        <h1 className="screen-title">Ритм и спутник</h1>
      </header>
      <p className="fine" style={{ marginTop: 10 }}>Напоминание придёт в голосе спутника, если в этот день ещё не было испытания. Часовой пояс по умолчанию — Москва.</p>
      <div className="settings-goals">
        {[5, 10, 15, 20, 30, 45].map((m) => (
          <button key={m} type="button" onClick={() => setGoal(m)} className={`age-choice ${goal === m ? "is-on" : ""}`}>
            {m === 60 ? "1 ч" : `${m} мин`}
          </button>
        ))}
      </div>
      <div className="settings-custom-goal">
        <span>Своё время (5–45 мин)</span>
        <div className="onb-stepper">
          <button type="button" aria-label="Уменьшить на 5 минут" onClick={() => setGoal((v) => Math.max(5, v - 5))}>−</button>
          <input
            type="number"
            inputMode="numeric"
            min={5}
            max={45}
            aria-label="Цель дня в минутах"
            value={goal}
            onChange={(event) => {
              const n = parseInt(event.target.value, 10);
              if (!Number.isNaN(n)) setGoal(Math.max(5, Math.min(45, n)));
            }}
          />
          <span className="onb-stepper-unit">мин</span>
          <button type="button" aria-label="Увеличить на 5 минут" onClick={() => setGoal((v) => Math.min(45, v + 5))}>+</button>
        </div>
      </div>
      <label className="settings-label">
        Время
        <div className="settings-time">
          <select value={hour} onChange={(event) => setHour(event.target.value)} aria-label="Часы">
            {Array.from({ length: 24 }, (_, index) => String(index).padStart(2, "0")).map((item) => (
              <option key={item} value={item}>{item}</option>
            ))}
          </select>
          <span>:</span>
          <select value={minute} onChange={(event) => setMinute(event.target.value)} aria-label="Минуты">
            {minutes.map((item) => (
              <option key={item} value={item}>{item}</option>
            ))}
          </select>
          <b>{time}</b>
        </div>
      </label>
      <label className="settings-label">
        Часовой пояс
        <select value={zone} onChange={(event) => setZone(event.target.value)}>
          {!zoneKnown && <option value={zone}>{zone}</option>}
          {ZONES.map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}
        </select>
      </label>
      <label className="settings-kids">
        <input type="checkbox" checked={kids} onChange={(event) => setKids(event.target.checked)} />
        Детский режим: крупнее кнопки и спокойнее текст
      </label>
      <h2>Уровень английского</h2>
      <p className="fine">Яппо сам поднимает уровень. Можно зафиксировать его, если хочешь остаться на текущей ступени.</p>
      <div className="settings-list">
        {["", "A1", "A2", "B1", "B2", "C1"].map((item) => (
          <button key={item || "auto"} type="button" onClick={() => setLock(item)} className={`choice-btn px-3 py-3 text-left ${lock === item ? "choice-on" : ""}`}>
            {item ? `Зафиксировать ${item}` : "Автоматически"}
          </button>
        ))}
      </div>
      <h2>Язык</h2>
      <div className="settings-list">
        {config?.languages.map((item) => (
          <button key={item.code} type="button" onClick={() => setLanguage(item.code)} className={`choice-btn px-3 py-3 text-left ${language === item.code ? "choice-on" : ""}`}>
            {item.name} · {item.city}
          </button>
        ))}
      </div>
      <h2>Спутник</h2>
      <div className="settings-mascots">
        {config?.mascots.filter((item) => !item.secret || user?.mascots_unlocked?.includes(item.id) || user?.mascot === item.id).map((item) => (
          <button key={item.id} type="button" onClick={() => setMascot(item.id)} className={mascot === item.id ? "is-on" : ""}>
            <Companion mascot={item.id} pose={mascot === item.id ? "wave" : "idle"} className="h-16 w-full" />
            <div>{item.name}</div>
          </button>
        ))}
      </div>
      <button type="button" className="nw-go" onClick={() => void save()} disabled={busy}>{busy ? "Сохраняем…" : "Сохранить"}</button>
    </div>
  );
}
