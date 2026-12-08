import type { Chapter, PathData, PathNode } from "../types";

export interface WorldStop {
  id: string;
  title: string;
  kind: PathNode["kind"];
  status: PathNode["status"];
  lessonNumber: number;
}

export interface WorldSection {
  id: string;
  index: number;
  title: string;
  cityKey: string;
  cityName: string;
  done: number;
  total: number;
  complete: boolean;
  unlocked: boolean;
  rewardTitle: string;
  rewardXp: number;
  doneStops: WorldStop[];
  current: WorldStop | null;
  locked: WorldStop[];
}

const EN_CITIES = ["london", "newyork", "sydney", "rome"];
const CITY_NAME: Record<string, string> = {
  london: "Лондон",
  newyork: "Нью-Йорк",
  sydney: "Сидней",
  rome: "Рим",
  paris: "Париж",
  madrid: "Мадрид",
  berlin: "Берлин",
  beijing: "Пекин",
  mexico: "Мехико",
  buenosaires: "Буэнос-Айрес",
  barcelona: "Барселона",
  montreal: "Монреаль",
  brussels: "Брюссель",
  nice: "Ницца",
  munich: "Мюнхен",
  vienna: "Вена",
  salzburg: "Зальцбург",
  shanghai: "Шанхай",
  chengdu: "Чэнду",
  hangzhou: "Ханчжоу",
  streets: "Живые ситуации",
};

const CITY_BY_CHAPTER: Record<string, string> = {
  "en-1": "london",
  "en-2": "newyork",
  "en-3": "sydney",
  "en-4": "rome",
  "es-1": "madrid",
  "es-2": "madrid",
  "es-3": "madrid",
  "es-4": "mexico",
  "es-5": "buenosaires",
  "es-6": "barcelona",
  "fr-1": "paris",
  "fr-2": "paris",
  "fr-3": "paris",
  "fr-4": "montreal",
  "fr-5": "brussels",
  "fr-6": "nice",
  "de-1": "berlin",
  "de-2": "berlin",
  "de-3": "berlin",
  "de-4": "munich",
  "de-5": "vienna",
  "de-6": "salzburg",
  "zh-1": "beijing",
  "zh-2": "beijing",
  "zh-3": "beijing",
  "zh-4": "shanghai",
  "zh-5": "chengdu",
  "zh-6": "hangzhou",
};

export function cityKeyFor(language: string, index: number, chapterId = ""): string {
  if (chapterId.endsWith("-life")) return "streets";
  if (CITY_BY_CHAPTER[chapterId]) return CITY_BY_CHAPTER[chapterId];
  if (language === "en") return EN_CITIES[Math.min(Math.max(index, 0), EN_CITIES.length - 1)];
  if (language === "fr") return "paris";
  if (language === "es") return "madrid";
  if (language === "de") return "berlin";
  if (language === "zh") return "beijing";
  return "london";
}

export function cityName(key: string): string {
  return CITY_NAME[key] || "Город";
}

export function lessonHref(stop: Pick<WorldStop, "id" | "kind">): string {
  return stop.kind === "story" ? `/story/${stop.id}` : `/trial/${stop.id}`;
}

export function daysWord(count: number): string {
  const mod10 = count % 10;
  const mod100 = count % 100;
  if (mod10 === 1 && mod100 !== 11) return "день";
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return "дня";
  return "дней";
}


const NEXT_DAY: Record<number, string> = {
  1: "один",
  2: "два",
  3: "три",
  4: "четыре",
  5: "пять",
  6: "шесть",
  7: "семь",
  8: "восемь",
  9: "девять",
  10: "десять",
};

/** Parrot line on the lesson-complete screen. */
export function completeBubble(streak: number): string {
  const next = Math.max(1, streak + 1);
  const label = NEXT_DAY[next] || String(next);
  if (streak <= 0) return `Продолжим завтра. Завтра — ${label}.`;
  if (streak === 1) return `Первый день! Завтра — ${label}.`;
  if (streak === 2) return `Второй день подряд! Завтра — ${label}.`;
  if (streak === 3) return `Три дня подряд! Завтра — ${label}.`;
  return `${streak} ${daysWord(streak)} подряд! Завтра — ${label}.`;
}

/** What the parrot says. Streak 3 uses the line from the approved screen. */
export function mascotBubble(streak: number, finished: number): string {
  if (finished <= 0) return "Первый урок. Я рядом.";
  if (streak === 3) return "Третий день подряд! Поехали?";
  if (streak === 2) return "Второй день подряд! Поехали?";
  if (streak > 3) return `${streak} ${daysWord(streak)} подряд! Поехали?`;
  if (streak <= 0) return "Давно не виделись. Продолжим?";
  return "Поехали?";
}

export function finishedCount(path: PathData | null): number {
  if (!path) return 0;
  return path.chapters.reduce(
    (sum, chapter) => sum + chapter.nodes.filter((node) => node.status === "done").length,
    0,
  );
}

function stopsOf(chapter: Chapter): WorldStop[] {
  return chapter.nodes.map((node, index) => ({
    id: node.id,
    title: node.title,
    kind: node.kind,
    status: node.status,
    lessonNumber: index + 1,
  }));
}

export function viewSection(chapter: Chapter, language: string, order: number): WorldSection {
  const stops = stopsOf(chapter);
  const key = chapter.city || cityKeyFor(language, order, chapter.id);
  return {
    id: chapter.id,
    index: chapter.index,
    title: chapter.title,
    cityKey: key,
    cityName: chapter.city_name || cityName(key),
    done: stops.filter((stop) => stop.status === "done").length,
    total: stops.length,
    complete: chapter.complete,
    unlocked: chapter.unlocked,
    rewardTitle: chapter.quest_title,
    rewardXp: chapter.reward_xp,
    doneStops: stops.filter((stop) => stop.status === "done"),
    current: stops.find((stop) => stop.status === "current") || null,
    locked: stops.filter((stop) => stop.status === "locked"),
  };
}

export function pickSectionId(chapters: Chapter[]): string {
  const open = chapters.find((chapter) => chapter.unlocked && !chapter.complete);
  return (open || chapters[chapters.length - 1] || chapters[0])?.id || "";
}
