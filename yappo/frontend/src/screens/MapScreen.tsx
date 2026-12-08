import { useCallback, useEffect, useMemo, useState } from "react";
import { Coffee, Fire, GameController, Globe, Lock, Moon, Play, SealCheck, Star, Sun } from "../components/icons";
import { useNavigate } from "react-router-dom";
import { api, haptic } from "../api";
import { prefersReducedMotion, takeUnlock } from "../lib/motion";
import { sfx, startAmbient } from "../lib/sound";
import { finishedCount, lessonHref, mascotBubble, pickSectionId, viewSection, type WorldStop } from "../lib/world";
import { GoalStrip } from "../components/Shell";
import { LondonMap, type MapStop } from "../components/LondonMap";
import { StreetScene } from "../components/StreetScene";
import { Parrot } from "../components/Parrot";
import { LONDON_CHAPTER, PLACES, londonClock } from "../art/london";
import { useApp } from "../state";
import type { Chapter, PathData } from "../types";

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

  const chapter: Chapter | undefined = path?.chapters.find((item) => item.id === section?.id);
  const stops = useMemo<MapStop[]>(() => {
    if (!chapter || chapter.id !== LONDON_CHAPTER || user?.language !== "en") return [];
    const byId = new Map(chapter.nodes.map((node) => [node.id, node]));
    return PLACES.flatMap((place) => {
      const node = byId.get(place.id);
      return node ? [{ place, node }] : [];
    });
  }, [chapter, user?.language]);
  const [clock, setClock] = useState(() => londonClock());
  const [scene, setScene] = useState<MapStop | null>(null);
  useEffect(() => {
    const timer = window.setInterval(() => setClock(londonClock()), 30000);
    return () => window.clearInterval(timer);
  }, []);
  const closeScene = useCallback(() => setScene(null), []);

  if (!user) {
    return <div className="grid min-h-dvh place-items-center text-cream/70">Собираем мир…</div>;
  }

  const bubble = mascotBubble(user.streak, finishedCount(path));
  const ratio = section && section.total > 0 ? Math.min(1, section.done / section.total) : 0;
  const still = prefersReducedMotion();
  const header = (
    <header className="flat-head">
      <div className="flat-head-row">
        <span className="flat-brand">
          <Parrot pose="idle" className="flat-brand-logo" still />
          <span>Yappo</span>
        </span>
        <button type="button" className="flat-pill is-icon" onClick={() => navigate("/games")} aria-label="Игры">
          <GameController size={22} weight="bold" />
        </button>
        <span className="flat-pill is-sun" aria-label={`Опыт ${user.xp}`}><Star size={16} weight="fill" />{user.xp}</span>
        <span className="flat-pill is-coral" aria-label={`Серия ${user.streak}`}><Fire size={16} weight="fill" />{user.streak}</span>
      </div>
      <GoalStrip minutes={user.usage?.studied_minutes || 0} goal={user.daily_goal || 0} />
    </header>
  );
  const sectionSelect = section && (path?.chapters.length || 0) > 1 && (
    <label className="flat-select">
      <span>Раздел {section.index}</span>
      <select aria-label="Раздел" value={section.id} onChange={(event) => setSectionId(event.target.value)}>
        {(path?.chapters || []).map((item) => (
          <option key={item.id} value={item.id}>
            Раздел {item.index}{item.unlocked ? "" : " · закрыт"}
          </option>
        ))}
      </select>
    </label>
  );

  if (stops.length >= 5 && section) {
    const current = stops.find((stop) => stop.node.status === "current") || null;
    const stamps = stops.filter((stop) => stop.node.status === "done").length;
    const open = (stop: MapStop) => {
      if (stop.node.status === "locked") {
        haptic("error");
        notify(section.unlocked ? "Сначала предыдущий урок." : "Этот раздел ещё закрыт.");
        return;
      }
      haptic("light");
      setScene(stop);
    };
    return (
      <div className="lworld" onPointerDown={() => startAmbient()}>
        <LondonMap
          stops={stops}
          night={clock.night}
          bubble={bubble}
          onOpen={open}
          onFind={(what) => {
            haptic("success");
            notify(what === "cat" ? "Нашёл кота с Мэрилебона! Он греется у трубы." : "Нашёл марку! Положим её в паспорт.");
          }}
        />
        {header}
        <div className="lworld-chips">
          <span className="flat-pill is-ink lworld-clock">
            {clock.night ? <Moon size={16} weight="fill" color="#FFC22E" /> : <Sun size={16} weight="fill" color="#FFC22E" />}
            <b>Лондон</b>
            <span>{clock.label}</span>
          </span>
          {sectionSelect}
        </div>
        <div className="passport" aria-label={`Паспорт: ${stamps} из ${stops.length} штампов`}>
          <span className="passport-seal"><Globe size={17} weight="bold" /></span>
          <span className="passport-word">PASSPORT</span>
          <span className="passport-stamps">
            {[0, 1, 2].map((index) => (
              <i key={index} className={index < Math.min(3, stamps) ? "on" : ""} style={{ transform: `rotate(${index * 14 - 12}deg)` }}>
                <SealCheck size={11} weight="fill" />
              </i>
            ))}
          </span>
          <span className="passport-count">{stamps} / {stops.length}</span>
        </div>
        <section className="lworld-card" aria-live="polite">
          {current ? (
            <>
              <div className="lworld-card-row">
                <span className="lworld-card-ic"><Coffee size={24} weight="bold" /></span>
                <div className="min-w-0 flex-1">
                  <p className="flat-kicker">Урок {current.place.n} из {stops.length} · {current.place.name.replace(/^Кафе · /, "")}</p>
                  <h2 className="truncate">{current.node.title}</h2>
                </div>
                <span className="lworld-xp">+{current.node.xp}<Star size={15} weight="fill" color="#D18E00" /></span>
              </div>
              <button type="button" className="flat-btn w-full" onClick={() => open(current)}>
                <Play size={17} weight="fill" />
                Начать урок
              </button>
            </>
          ) : (
            <div className="lworld-card-row">
              <span className="lworld-card-ic"><SealCheck size={24} weight="bold" /></span>
              <div className="flex-1">
                <p className="flat-kicker">{section.complete ? "Глава пройдена" : "Глава закрыта"}</p>
                <h2>{section.complete ? "Все 9 штампов в паспорте" : section.title}</h2>
              </div>
            </div>
          )}
        </section>
        {scene && (
          <StreetScene
            place={scene.place}
            node={scene.node}
            xp={user.xp}
            night={clock.night}
            onBack={closeScene}
            onStart={() => onStartLesson({ id: scene.node.id, kind: scene.node.kind, status: scene.node.status }, navigate)}
          />
        )}
      </div>
    );
  }

  return (
    <div className={`world-screen ${still ? "world-still" : ""}`} data-world="2d" onPointerDown={() => startAmbient()}>
      {header}

      <main className="world-main">
        {section && (
          <article className="world-banner">
            <div className={`world-banner-art world-banner-${section.cityKey}`} />
            <div className="world-banner-copy">
              <h1>{section.cityName}</h1>
              <div className="world-banner-row">
                {sectionSelect || <span className="flat-select"><span>Раздел {section.index}</span></span>}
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
                      <span className="world-tick" aria-hidden><SealCheck size={16} weight="fill" /></span>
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
                  <button type="button" className="flat-btn w-full" onClick={() => onStartLesson(section.current as WorldStop, navigate)}>
                    <Play size={16} weight="fill" />
                    Начать урок
                  </button>
                </article>
              )}
              {section.complete && !section.current && (
                <p className="world-clear">Раздел пройден.</p>
              )}
              <div className="world-buddy">
                <p className="world-bubble">{bubble}</p>
                <Parrot pose="point" className="world-parrot" still={still} />
              </div>
            </div>

            <div className="world-boss">
              <Star size={18} weight="fill" color="#D18E00" />
              <span>Босс: {section.rewardTitle} · +{section.rewardXp}</span>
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
                <Lock size={16} weight="bold" />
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

