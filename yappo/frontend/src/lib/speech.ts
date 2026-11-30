import { showNotice } from "../api";
import { sfx } from "./sound";

const PUNCT = /[^\p{L}\p{N}\s]/gu;

export function normalizePhrase(value: string): string {
  return (value || "").toLowerCase().replace(PUNCT, " ").replace(/\s+/g, " ").trim();
}

export function phraseHit(heard: string, target: string): boolean {
  const a = normalizePhrase(heard);
  const b = normalizePhrase(target);
  if (!a || !b) return false;
  const compact = (s: string) => s.replace(/\s/g, "");
  if (a.includes(b) || b.includes(a) || compact(a).includes(compact(b))) return true;
  const heardTokens = new Set(a.split(" ").filter(Boolean));
  const need = b.split(" ").filter(Boolean);
  if (!need.length) return false;
  const hits = need.filter((token) => heardTokens.has(token)).length;
  return hits / need.length >= 0.6;
}

const VOICE_LANG: Record<string, string> = {
  en: "en-US",
  fr: "fr-FR",
  es: "es-ES",
  de: "de-DE",
  zh: "zh-CN",
  ru: "ru-RU",
};

function languageTag(lang: string): string {
  const raw = (lang || "en").trim().toLowerCase().replace("_", "-");
  const prefix = raw.split("-")[0] === "cmn" ? "zh" : raw.split("-")[0];
  return VOICE_LANG[prefix] || raw;
}

function speechUrl(text: string, lang: string, attempt = 0): string {
  const base = (import.meta.env.VITE_API_URL || "").replace(/\/$/, "");
  const query = new URLSearchParams({ text, lang: languageTag(lang) });
  if (attempt) query.set("try", String(attempt));
  return `${base}/api/tts?${query.toString()}`;
}

let player: HTMLAudioElement | null = null;
let primed = false;

function sharedPlayer(): HTMLAudioElement {
  if (!player) {
    player = new Audio();
    player.setAttribute("playsinline", "true");
    player.preload = "auto";
  }
  return player;
}

/** iOS Telegram only allows audio after a tap. Reuse one element after that tap. */
export function primeLessonAudio() {
  if (primed) return;
  primed = true;
  const audio = sharedPlayer();
  const silent = "data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YQAAAAA=";
  const previous = audio.src;
  audio.src = silent;
  void audio.play().then(() => {
    audio.pause();
    if (previous) audio.src = previous;
  }).catch(() => undefined);
}

if (typeof window !== "undefined") {
  window.addEventListener("pointerdown", () => primeLessonAudio(), { capture: true });
}

export function stopSpeech() {
  if (player) {
    player.pause();
    player.currentTime = 0;
  }
  window.speechSynthesis?.cancel();
}

export function preloadSpeech(text: string, lang: string) {
  const clean = (text || "").trim();
  if (!clean) return;
  const ahead = new Audio();
  ahead.preload = "auto";
  ahead.src = speechUrl(clean, lang);
}

function voiceFor(lang: string): SpeechSynthesisVoice | null {
  const voices = window.speechSynthesis?.getVoices?.() || [];
  const wanted = languageTag(lang).toLowerCase();
  const prefix = wanted.slice(0, 2);
  const same = voices.filter((voice) => voice.lang.toLowerCase().replace("_", "-").startsWith(prefix));
  if (!same.length) return null;
  return same.find((voice) => voice.lang.toLowerCase().replace("_", "-") === wanted) || same[0];
}

function speakDevice(text: string, lang: string, rate: number): Promise<void> {
  return new Promise((resolve) => {
    if (!("speechSynthesis" in window) || !text) {
      resolve();
      return;
    }
    let settled = false;
    const finish = () => {
      if (settled) return;
      settled = true;
      resolve();
    };
    const speak = () => {
      const voice = voiceFor(lang);
      if (!voice) {
        finish();
        return;
      }
      const utterance = new SpeechSynthesisUtterance(text);
      utterance.lang = voice.lang;
      utterance.voice = voice;
      utterance.rate = rate;
      utterance.onend = finish;
      utterance.onerror = finish;
      window.speechSynthesis.cancel();
      window.speechSynthesis.speak(utterance);
      window.setTimeout(finish, Math.min(12000, 900 + text.length * 90));
    };
    if (window.speechSynthesis.getVoices().length) {
      speak();
      return;
    }
    const ready = () => {
      window.speechSynthesis.removeEventListener("voiceschanged", ready);
      speak();
    };
    window.speechSynthesis.addEventListener("voiceschanged", ready);
    window.speechSynthesis.getVoices();
    window.setTimeout(speak, 400);
  });
}

class SpeechError extends Error {
  status: number;

  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

async function playOnce(text: string, lang: string, rate: number, attempt: number): Promise<void> {
  const response = await fetch(speechUrl(text, lang, attempt));
  if (!response.ok) {
    let message = "Озвучка недоступна";
    if (response.status === 429) {
      const data = await response.json().catch(() => ({}));
      message = typeof data.detail === "string" ? data.detail : "Озвучку сейчас просят слишком часто. Подожди минуту.";
      showNotice(message);
    }
    throw new SpeechError(response.status, message);
  }
  const blob = await response.blob();
  const audio = sharedPlayer();
  audio.pause();
  const objectUrl = URL.createObjectURL(blob);
  audio.src = objectUrl;
  audio.playbackRate = rate;
  return new Promise((resolve, reject) => {
    const finish = (error?: Error) => {
      URL.revokeObjectURL(objectUrl);
      if (error) reject(error);
      else resolve();
    };
    audio.onended = () => finish();
    audio.onerror = () => finish(new Error("audio"));
    void audio.play().catch((error: Error) => finish(error));
  });
}

async function playNeural(text: string, lang: string, rate: number): Promise<void> {
  try {
    await playOnce(text, lang, rate, 0);
  } catch (error) {
    if (error instanceof SpeechError && error.status === 429) throw error;
    await playOnce(text, lang, rate, 1);
  }
}

export function speakAloud(text: string, lang: string, rate = 1): Promise<void> {
  const clean = (text || "").trim();
  if (!clean) return Promise.resolve();
  const playback = rate > 0 && rate < 1 ? rate : 1;
  return playNeural(clean, lang, playback).catch(() => speakDevice(clean, lang, playback === 1 ? 0.9 : playback));
}

function pickMime(): string {
  const types = ["audio/mp4", "audio/webm;codecs=opus", "audio/webm", "audio/aac"];
  return types.find((type) => window.MediaRecorder?.isTypeSupported?.(type)) || "";
}

export function recordPhrase(ms = 3200): Promise<Blob> {
  return new Promise((resolve, reject) => {
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") {
      reject(new Error("В этом окне Telegram нет записи с микрофона."));
      return;
    }
    navigator.mediaDevices.getUserMedia({ audio: true }).then((stream) => {
      const mime = pickMime();
      const rec = new MediaRecorder(stream, mime ? { mimeType: mime } : undefined);
      const chunks: Blob[] = [];
      rec.ondataavailable = (event) => {
        if (event.data.size) chunks.push(event.data);
      };
      rec.onerror = () => {
        stream.getTracks().forEach((track) => track.stop());
        reject(new Error("Запись оборвалась. Попробуй ещё раз."));
      };
      rec.onstop = () => {
        stream.getTracks().forEach((track) => track.stop());
        resolve(new Blob(chunks, { type: rec.mimeType || mime || "audio/webm" }));
      };
      rec.start();
      window.setTimeout(() => {
        if (rec.state !== "inactive") rec.stop();
      }, ms);
    }).catch(() => reject(new Error("Нет доступа к микрофону. Разреши его в Telegram.")));
  });
}

async function recognizeOnce(lang: string): Promise<string> {
  const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!Recognition) return "";
  return new Promise((resolve, reject) => {
    const rec = new Recognition();
    rec.lang = lang || "en-GB";
    rec.interimResults = false;
    rec.continuous = false;
    let text = "";
    const timer = window.setTimeout(() => {
      try { rec.stop(); } catch { /* already stopped */ }
      resolve(text);
    }, 4000);
    rec.onresult = (event) => {
      text = event.results?.[0]?.[0]?.transcript || "";
    };
    rec.onerror = () => {
      window.clearTimeout(timer);
      reject(new Error("listen"));
    };
    rec.onend = () => {
      window.clearTimeout(timer);
      resolve(text);
    };
    try {
      rec.start();
    } catch {
      window.clearTimeout(timer);
      reject(new Error("listen"));
    }
  });
}

export async function capturePhrase(lang: string): Promise<string> {
  if (window.SpeechRecognition || window.webkitSpeechRecognition) {
    try {
      const text = await recognizeOnce(lang);
      if (text.trim()) return text.trim();
    } catch {
      /* iOS Telegram has no SpeechRecognition. Record and send the audio. */
    }
  }
  const blob = await recordPhrase();
  const type = blob.type || "audio/webm";
  const ext = type.includes("mp4") || type.includes("m4a") ? "m4a" : type.includes("aac") ? "aac" : "webm";
  const body = new FormData();
  body.append("audio", blob, `phrase.${ext}`);
  const token = localStorage.getItem("yappo_token");
  const headers = new Headers();
  if (token) headers.set("Authorization", `Bearer ${token}`);
  const base = (import.meta.env.VITE_API_URL || "").replace(/\/$/, "");
  const response = await fetch(`${base}/api/speech`, { method: "POST", headers, body });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const detail = data?.detail;
    throw new Error(typeof detail === "string" ? detail : "Не получилось распознать фразу.");
  }
  return String(data.text || "").trim();
}

type Rec = {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  start: () => void;
  stop: () => void;
  onresult: ((event: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
};

export function canListen(): boolean {
  return Boolean(window.SpeechRecognition || window.webkitSpeechRecognition);
}

declare global {
  interface Window {
    SpeechRecognition?: new () => Rec;
    webkitSpeechRecognition?: new () => Rec;
  }
}

export type MicProblem = "denied" | "unsupported" | "error";

export function openInBrowser() {
  const url = window.location.href;
  const opener = window.Telegram?.WebApp?.openLink;
  if (opener) opener(url);
  else window.open(url, "_blank", "noopener");
}

export async function beginSpeech(
  lang: string,
  onText: (text: string) => void,
  onProblem: (problem: MicProblem) => void,
): Promise<{ stop: () => void }> {
  if (!navigator.mediaDevices?.getUserMedia) {
    onProblem("unsupported");
    return { stop() {} };
  }
  let stream: MediaStream;
  try {
    stream = await navigator.mediaDevices.getUserMedia({ audio: true });
  } catch {
    onProblem("denied");
    return { stop() {} };
  }
  const Ctor = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!Ctor) {
    let recorder: MediaRecorder | null = null;
    try {
      recorder = new MediaRecorder(stream);
      recorder.start();
    } catch {
      stream.getTracks().forEach((track) => track.stop());
      onProblem("unsupported");
      return { stop() {} };
    }
    const stopTracks = () => {
      try {
        if (recorder && recorder.state !== "inactive") recorder.stop();
      } catch {
        /* already stopped */
      }
      stream.getTracks().forEach((track) => track.stop());
    };
    const timer = window.setTimeout(() => {
      stopTracks();
      onProblem("unsupported");
    }, 1400);
    return {
      stop() {
        window.clearTimeout(timer);
        stopTracks();
      },
    };
  }
  const rec = new Ctor();
  rec.lang = lang || "en-GB";
  rec.interimResults = false;
  rec.continuous = false;
  let heard = false;
  let closed = false;
  const finish = () => {
    if (closed) return;
    closed = true;
    stream.getTracks().forEach((track) => track.stop());
  };
  rec.onresult = (event) => {
    const text = event.results?.[0]?.[0]?.transcript || "";
    if (text) {
      heard = true;
      onText(text);
    }
  };
  const report = (problem: MicProblem) => {
    if (heard || closed) return;
    finish();
    onProblem(problem);
  };
  rec.onerror = () => report("error");
  rec.onend = () => {
    if (!heard) report("error");
    else finish();
  };
  try {
    rec.start();
  } catch {
    finish();
    onProblem("error");
    return { stop() {} };
  }
  return {
    stop() {
      try { rec.stop(); } catch { /* already stopped */ }
      finish();
    },
  };
}

export function listenOnce(lang: string, onText: (text: string) => void, onEnd: () => void) {
  const Ctor = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!Ctor) {
    onEnd();
    return { stop() {} };
  }
  const rec = new Ctor();
  rec.lang = lang || "en-GB";
  rec.interimResults = false;
  rec.continuous = false;
  rec.onresult = (event) => {
    const text = event.results?.[0]?.[0]?.transcript || "";
    if (text) onText(text);
  };
  rec.onerror = () => onEnd();
  rec.onend = () => onEnd();
  rec.start();
  return { stop: () => rec.stop() };
}

export function chime(kind: "ok" | "bad" | "win" | "level") {
  sfx(kind);
}

declare global {
  interface Window {
    webkitAudioContext?: typeof AudioContext;
  }
}
