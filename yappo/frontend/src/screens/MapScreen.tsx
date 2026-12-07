import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { api, haptic } from "../api";
import { prefersReducedMotion, takeUnlock } from "../lib/motion";
import { sfx, startAmbient } from "../lib/sound";
import { finishedCount, lessonHref, mascotBubble, pickSectionId, viewSection, type WorldStop } from "../lib/world";
import { DailyGoalChip } from "../components/Shell";
import { useApp } from "../state";
import type { PathData } from "../types";

export function MapScreen() {
  const { user, notify } = useApp();
  const navigate = useNavigate();
  const [path, setPath] = useState<PathData | null>(null);
  const [sectionId, setSectionId] = useState("");

  useEffect(() => {
    api<PathData>("/api/path").then((data) => {
      setPath(data);
      setSectionId((current) => current || pickSectionId(data.chapters));
      if (sessionStorage.getItem("yappo_first_lesson") === "1") {
        sessionStorage.removeItem("yappo_first_lesson");
        const chapter = data.chapters.find((item) => item.unlocked) || data.chapters[0];
        const node = chapter?.nodes.find((item) => item.status === "current") || chapter?.nodes.find((item) => item.status !== "locked");
        if (node) onStartLesson({ id: node.id, kind: node.kind, status: node.status }, navigate);
      }
      if (takeUnlock()) {
        haptic("success");
        sfx("win");
      }
    }).catch((error: Error) => notify(error.message));
  }, [user?.language]);

  const section = useMemo(() => {
    if (!path || !user) return null;
    const index = Math.max(0, path.chapters.findIndex((chapter) => chapter.id === sectionId));
    const chapter = path.chapters[index] || path.chapters[0];
    if (!chapter) return null;
    return viewSection(chapter, user.language, index);
  }, [path, sectionId, user]);

  if (!user) {
    return <div className="grid min-h-dvh place-items-center text-cream/70">Собираем мир…</div>;
  }

  const bubble = mascotBubble(user.streak, finishedCount(path));
  const ratio = section && section.total > 0 ? Math.min(1, section.done / section.total) : 0;
  const still = prefersReducedMotion();

  return (
    <div className={`world-screen ${still ? "world-still" : ""}`} data-world="2d" onPointerDown={() => startAmbient()}>
      <header className="world-top">
        <span className="world-brand">
          <img src="/mascots/parrot-idle.webp" alt="" className="world-logo" />
          <span>Yappo</span>
        </span>
        <button type="button" className="world-pill" onClick={() => navigate("/games")}>
          <GameIcon />
          Игры
        </button>
        <span className="world-pill world-star">★ {user.xp}</span>
        <span className="world-pill">🔥 {user.streak}</span>
      </header>

      <main className="world-main">
        {section && (
          <article className="world-banner">
            {section.cityKey === "london" ? (
              <img
                src="/world/london-720.webp"
                srcSet="/world/london-480.webp 480w, /world/london-720.webp 720w"
                sizes="(max-width: 480px) 92vw, 440px"
                alt=""
                width={720}
                height={406}
                className="world-banner-art"
              />
            ) : (
              <div className={`world-banner-art world-banner-${section.cityKey}`} />
            )}
            <DailyGoalChip minutes={user.usage?.studied_minutes || 0} goal={user.daily_goal || 0} />
            <div className="world-banner-copy">
              <h1>{section.cityName}</h1>
              <div className="world-banner-row">
                <label className="world-select">
                  <span>Раздел {section.index}</span>
                  <select
                    aria-label="Раздел"
                    value={section.id}
                    onChange={(event) => setSectionId(event.target.value)}
                  >
                    {(path?.chapters || []).map((chapter) => (
                      <option key={chapter.id} value={chapter.id}>
                        Раздел {chapter.index}{chapter.unlocked ? "" : " · закрыт"}
                      </option>
                    ))}
                  </select>
                </label>
                <span className="world-meter" aria-hidden>
                  <span style={{ width: `${ratio * 100}%` }} />
                </span>
                <span className="world-count">{section.done}/{section.total}</span>
              </div>
            </div>
          </article>
        )}

        {section && (
          <div className="world-path">
            {section.doneStops.length > 0 && (
              <ol className="world-done">
                {section.doneStops.map((stop) => (
                  <li key={stop.id}>
                    <button type="button" className="world-check" onClick={() => onStartLesson(stop, navigate)}>
                      <span className="world-tick" aria-hidden>✓</span>
                      <span>{stop.title}</span>
                    </button>
                  </li>
                ))}
              </ol>
            )}

            <div className={`world-now ${section.doneStops.length ? "has-done" : ""}`}>
              {section.current && (
                <article className="world-lesson">
                  <p>Урок {section.current.lessonNumber} · {section.current.title}</p>
                  <button type="button" className="world-cta" onClick={() => onStartLesson(section.current as WorldStop, navigate)}>
                    Начать урок
                  </button>
                </article>
              )}
              {section.complete && !section.current && (
                <p className="world-clear">Раздел пройден.</p>
              )}
              <div className="world-buddy">
                <p className="world-bubble">{bubble}</p>
                <img src="/mascots/parrot-point.webp" alt="" className="world-parrot" />
              </div>
            </div>

            <div className="world-boss">
              <span className="world-boss-face" aria-hidden>😟</span>
              <span>Босс: {section.rewardTitle} · +{section.rewardXp} ★</span>
            </div>

            {section.locked.map((stop) => (
              <button
                key={stop.id}
                type="button"
                className="world-locked"
                onClick={() => {
                  haptic("error");
                  notify(section.unlocked ? "Сначала предыдущий урок." : "Этот раздел ещё закрыт.");
                }}
              >
                <LockIcon />
                <span>{stop.title}</span>
              </button>
            ))}
          </div>
        )}
      </main>
    </div>
  );
}

function onStartLesson(stop: Pick<WorldStop, "id" | "kind" | "status">, navigate: (path: string) => void) {
  if (stop.status === "locked") return;
  haptic("light");
  navigate(lessonHref(stop));
}

function GameIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden>
      <rect x="3" y="8" width="18" height="10" rx="5" stroke="currentColor" strokeWidth="1.7" />
      <path d="M8 13h3M9.5 11.5v3M16 12.5h.01M18 14.5h.01" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
    </svg>
  );
}

function LockIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden>
      <rect x="6" y="11" width="12" height="9" rx="2" stroke="currentColor" strokeWidth="1.7" />
      <path d="M8.5 11V8.5a3.5 3.5 0 0 1 7 0V11" stroke="currentColor" strokeWidth="1.7" />
    </svg>
  );
}
