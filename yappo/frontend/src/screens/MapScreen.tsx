import { useCallback, useEffect, useMemo, useState } from "react";
import { Coffee, Fire, GameController, Globe, Lock, Moon, Play, SealCheck, Star, Sun } from "../components/icons";
import { useNavigate } from "react-router-dom";
import { api, haptic } from "../api";
import { prefersReducedMotion, takeUnlock } from "../lib/motion";
import { sfx, startAmbient } from "../lib/sound";
import { buildCities, cityOfChapter, finishedCount, lessonHref, mascotBubble, pickSectionId, viewSection, type WorldCity, type WorldStop } from "../lib/world";
import { GoalStrip } from "../components/Shell";
import { LondonMap, type MapStop } from "../components/LondonMap";
import { StreetScene } from "../components/StreetScene";
import { bannerUrl } from "../art/banners";
import { Parrot } from "../components/Parrot";
import { CITY_ART, cityClock, placesFor } from "../art/cities";
import { useApp } from "../state";
import type { Chapter, PathData, PathNode } from "../types";

export function MapScreen() {
  const { user, notify } = useApp();
  const navigate = useNavigate();
  const [path, setPath] = useState<PathData | null>(null);
  const [sectionId, setSectionId] = useState("");
  const [cityKey, setCityKey] = useState("");

  useEffect(() => {
    api<PathData>("/api/path").then((data) => {
      setPath(data);
      const first = pickSectionId(data.chapters);
      setSectionId((current) => current || first);
      const firstChapter = data.chapters.find((item) => item.id === first);
      if (firstChapter && user) setCityKey((current) => current || cityOfChapter(user.language, firstChapter).key);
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

  const cities = useMemo<WorldCity[]>(() => (path && user ? buildCities(user.language, path.chapters, user.premium) : []), [path, user]);
  const city = cities.find((item) => item.def.key === cityKey) || cities.find((item) => item.chapters.length > 0) || cities[0];
  const chapter: Chapter | undefined = city?.chapters.find((item) => item.id === sectionId) || city?.chapters[0];
  const section = useMemo(() => (chapter && user ? viewSection(chapter, user.language) : null), [chapter, user]);
  const art = city ? CITY_ART[city.def.key] : undefined;
  const mapMode = !!art && (city.state !== "open" || (!!chapter && placesFor(art, chapter.id, chapter.nodes.length).length > 0));
  const stops = useMemo<MapStop[]>(() => {
    if (!art || !city) return [];
    if (city.state === "soon") return [];
    const count = city.state === "locked" && !(chapter && chapter.nodes.length) ? 7 : chapter?.nodes.length || 0;
    const places = placesFor(art, chapter?.id || "", count);
    const locked = city.state === "locked";
    return places.flatMap((place, index) => {
      const real = chapter?.nodes[index];
      const node: PathNode = real
        ? { ...real, status: locked ? "locked" : real.status }
        : { id: `${place.id}-soon`, kind: "lesson", title: "Секретный урок", skill: "vocab", xp: 50, status: "locked" } as PathNode;
      return [{ place, node }];
    });
  }, [art, city, chapter]);
  const tz = city?.def.tz || "UTC";
  const [clock, setClock] = useState(() => cityClock(tz));
  const [scene, setScene] = useState<MapStop | null>(null);
  useEffect(() => {
    setClock(cityClock(tz));
    const timer = window.setInterval(() => setClock(cityClock(tz)), 30000);
    return () => window.clearInterval(timer);
  }, [tz]);
  useEffect(() => setScene(null), [city?.def.key, chapter?.id]);
  const pickCity = (next: WorldCity) => {
    haptic("light");
    setCityKey(next.def.key);
    const open = next.chapters.find((item) => item.unlocked && !item.complete) || next.chapters[0];
    setSectionId(open?.id || "");
  };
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
  const inCity = city?.chapters || [];
  const sectionSelect = section && inCity.length > 1 && (
    <label className="flat-select">
      <span>Раздел {section.index}</span>
      <select aria-label="Раздел" value={section.id} onChange={(event) => setSectionId(event.target.value)}>
        {inCity.map((item) => (
          <option key={item.id} value={item.id}>
            Раздел {item.index}{item.unlocked ? "" : " · закрыт"}
          </option>
        ))}
      </select>
    </label>
  );
  const cityStrip = cities.length > 1 && (
    <nav className="citystrip" aria-label="Города">
      {cities.map((item) => (
        <button
          key={item.def.key}
          type="button"
          className={`city-pill ${item.def.key === city?.def.key ? "is-active" : ""} ${item.state === "locked" ? "is-locked" : ""} ${item.state === "soon" ? "is-soon" : ""}`}
          aria-pressed={item.def.key === city?.def.key}
          onClick={() => pickCity(item)}
        >
          {item.state === "locked" && <Lock size={13} weight="fill" />}
          <span>{item.def.secret && item.state === "locked" ? "Секретный" : item.def.name}</span>
          {item.state === "soon" && <i>скоро</i>}
        </button>
      ))}
    </nav>
  );
  const cityState = city?.state || "open";
  const total = stops.length;

  if (mapMode && art && city) {
    const current = stops.find((stop) => stop.node.status === "current") || null;
    const stamps = stops.filter((stop) => stop.node.status === "done").length;
    const open = (stop: MapStop) => {
      if (stop.node.status === "locked") {
        haptic("error");
        notify(cityState === "locked" ? "Секретный город открывается с Premium." : section?.unlocked === false ? "Этот раздел ещё закрыт." : "Сначала предыдущий урок.");
        return;
      }
      haptic("light");
      setScene(stop);
    };
    return (
      <div className="lworld" onPointerDown={() => startAmbient()}>
        <LondonMap
          key={`${art.key}-${chapter?.id || ""}`}
          art={art}
          padTop={art.key === "london" ? 64 : 110}
          stops={stops}
          night={clock.night}
          bubble={bubble}
          onOpen={open}
          onFind={(msg) => {
            haptic("success");
            notify(msg);
          }}
        />
        {header}
        <div className="lworld-chips">
          <span className="flat-pill is-ink lworld-clock">
            {clock.night ? <Moon size={16} weight="fill" color="#FFC22E" /> : <Sun size={16} weight="fill" color="#FFC22E" />}
            <b>{city.def.name}</b>
            <span>{clock.label}</span>
          </span>
          {sectionSelect}
          {cityStrip}
        </div>
        {cityState !== "soon" && <div className="passport" aria-label={`Паспорт: ${stamps} из ${stops.length} штампов`}>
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
        </div>}
        {cityState === "locked" && <div className="lmap-dim" aria-hidden />}
        <section className={`lworld-card ${cityState !== "open" ? "is-gate" : ""}`} aria-live="polite">
          {cityState === "locked" ? (
            <>
              <div className="lworld-card-row">
                <span className="lworld-card-ic is-lock"><Lock size={24} weight="fill" /></span>
                <div className="min-w-0 flex-1">
                  <p className="flat-kicker">Секретный город</p>
                  <h2>{city.def.name} · только в Premium</h2>
                </div>
              </div>
              <p className="lworld-says">Свой район, свой герой ({art.voice.name}) и новые фразы. Откроется с Premium.</p>
              <button type="button" className="flat-btn w-full" onClick={() => navigate("/premium")}>
                <Star size={17} weight="fill" />
                Открыть с Premium
              </button>
            </>
          ) : cityState === "soon" ? (
            <div className="lworld-card-row">
              <span className="lworld-card-ic"><Globe size={24} weight="bold" /></span>
              <div className="flex-1">
                <p className="flat-kicker">Скоро</p>
                <h2>{city.def.name}: уроки уже в пути</h2>
              </div>
            </div>
          ) : current ? (
            <>
              <div className="lworld-card-row">
                <span className="lworld-card-ic"><Coffee size={24} weight="bold" /></span>
                <div className="min-w-0 flex-1">
                  <p className="flat-kicker">Урок {current.place.n} из {total} · {current.place.name.replace(/^Кафе · /, "")}</p>
                  <h2 className="truncate">{current.node.title}</h2>
                </div>
                <span className="lworld-xp">+{current.node.xp}<Star size={15} weight="fill" color="#D18E00" /></span>
              </div>
              <p className="lworld-says"><b>{art.voice.name}:</b> «{art.voice.es}»</p>
              <button type="button" className="flat-btn w-full" onClick={() => open(current)}>
                <Play size={17} weight="fill" />
                Начать урок
              </button>
            </>
          ) : (
            <div className="lworld-card-row">
              <span className="lworld-card-ic"><SealCheck size={24} weight="bold" /></span>
              <div className="flex-1">
                <p className="flat-kicker">{section?.complete ? "Глава пройдена" : "Глава закрыта"}</p>
                <h2>{section?.complete ? `Все ${total} штампов в паспорте` : section?.title}</h2>
              </div>
            </div>
          )}
        </section>
        {scene && (
          <StreetScene
            art={art}
            total={total}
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
        {cityStrip}
        {(!section || cityState !== "open") && city && (
          <article className="world-banner">
            <div className={`world-banner-art world-banner-${city.def.key}`} style={{ backgroundImage: bannerUrl(city.def.key), backgroundSize: "cover", backgroundPosition: "center" }} />
            <div className="world-banner-copy">
              <h1>{city.def.name}</h1>
              <p className="world-gate">
                {cityState === "locked" ? <><Lock size={15} weight="fill" /> Секретный город — только в Premium.</> : "Скоро: уроки этого города уже в пути."}
              </p>
              {cityState === "locked" && (
                <button type="button" className="flat-btn w-full" onClick={() => navigate("/premium")}>
                  <Star size={16} weight="fill" />
                  Открыть с Premium
                </button>
              )}
            </div>
          </article>
        )}
        {section && cityState === "open" && (
          <article className="world-banner">
            <div className={`world-banner-art world-banner-${section.cityKey}`} style={{ backgroundImage: bannerUrl(section.cityKey), backgroundSize: "cover", backgroundPosition: "center" }} />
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

        {section && cityState === "open" && (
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

