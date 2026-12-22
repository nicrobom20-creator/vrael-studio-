import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { api } from "../api";
import { useApp } from "../state";
import type { CefrCertificate } from "../types";

interface Paper {
  eligible: boolean;
  full: boolean;
  name: string;
  public_id: string;
  language: string;
  title: string;
  date: string;
  cefr?: {
    items: CefrCertificate[];
    eligible: string[];
    name: string;
    cefr: string;
  };
}

const SKILL_RU: Record<string, string> = {
  vocab: "Слова",
  grammar: "Грамматика",
  listening: "На слух",
  speaking: "Разговор",
};

export function CertificateScreen() {
  const { notify } = useApp();
  const navigate = useNavigate();
  const [paper, setPaper] = useState<Paper | null>(null);
  const [name, setName] = useState("");
  const [busy, setBusy] = useState("");

  function load() {
    api<Paper>("/api/certificate").then((data) => {
      setPaper(data);
      setName((current) => current || data.cefr?.items?.[0]?.name || data.cefr?.name || data.name);
    }).catch((error: Error) => notify(error.message));
  }

  useEffect(() => {
    load();
  }, [notify]);

  async function issue(level: string) {
    setBusy(level);
    try {
      await api("/api/certificates/issue", { method: "POST", body: JSON.stringify({ level, name }) });
      load();
    } catch (error) {
      notify(error instanceof Error ? error.message : "Грамота не выдалась");
    } finally {
      setBusy("");
    }
  }

  async function savePng(item: CefrCertificate) {
    const canvas = document.createElement("canvas");
    canvas.width = 900;
    canvas.height = 1200;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.fillStyle = "#070a1c";
    ctx.fillRect(0, 0, 900, 1200);
    ctx.strokeStyle = "#d4b46a";
    ctx.lineWidth = 10;
    ctx.strokeRect(36, 36, 828, 1128);
    ctx.fillStyle = "#f3e6c0";
    ctx.font = "700 28px Onest, sans-serif";
    ctx.fillText("YAPPO  ·  ENGLISH LEVEL", 80, 140);
    ctx.font = "800 64px Unbounded, sans-serif";
    ctx.fillText(item.level, 80, 240);
    ctx.font = "700 40px Unbounded, sans-serif";
    ctx.fillText(item.name, 80, 320);
    ctx.font = "600 26px Onest, sans-serif";
    let y = 400;
    for (const [skill, score] of Object.entries(item.scores || {})) {
      ctx.fillText(`${SKILL_RU[skill] || skill}: ${score}`, 80, y);
      y += 48;
    }
    ctx.fillText(`Код ${item.code}`, 80, 980);
    ctx.fillText(item.issued_at, 80, 1030);
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/png"));
    if (!blob) return;
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = `yappo-${item.code}.png`;
    anchor.click();
    URL.revokeObjectURL(url);
  }

  function share(item: CefrCertificate) {
    const url = `${window.location.origin}/cert/${item.code}`;
    const text = `Моя грамота Yappo: английский ${item.level}. Проверка: ${item.code}`;
    const webApp = window.Telegram?.WebApp;
    const shareUrl = `https://t.me/share/url?url=${encodeURIComponent(url)}&text=${encodeURIComponent(text)}`;
    if (webApp?.shareToStory && window.location.protocol === "https:") {
      webApp.shareToStory(url, { text });
      return;
    }
    if (webApp?.openTelegramLink) webApp.openTelegramLink(shareUrl);
    else window.open(shareUrl, "_blank", "noopener");
  }

  const items = paper?.cefr?.items || [];
  const eligible = paper?.cefr?.eligible || [];

  return (
    <div className="cert-screen">
      <header className="screen-top">
        <button type="button" onClick={() => navigate("/profile")} aria-label="Назад">←</button>
        <h1 className="screen-title">Грамота</h1>
      </header>
      {paper && !paper.eligible && items.length === 0 && eligible.length === 0 && (
        <div className="empty-night">
          <svg viewBox="0 0 160 120" aria-hidden>
            <rect x="38" y="18" width="84" height="88" rx="8" fill="#f4efe0" />
            <rect x="50" y="34" width="60" height="6" rx="3" fill="#c9b48a" />
            <rect x="50" y="48" width="48" height="6" rx="3" fill="#d8c7a4" />
            <rect x="50" y="62" width="54" height="6" rx="3" fill="#d8c7a4" />
            <circle cx="80" cy="86" r="12" fill="#6bf5a0" />
            <path d="M74 86l4 4 8-9" fill="none" stroke="#04230f" strokeWidth="3" strokeLinecap="round" />
          </svg>
          <h2>Грамота ещё спит</h2>
          <p>Она откроется, когда закроешь первую главу или подтвердишь уровень английского. Яппо сохранит её здесь — с твоим именем.</p>
        </div>
      )}
      {paper?.eligible && (
        <article className="glass-card" style={{ marginTop: 16, textAlign: "center" }}>
          <div className="kicker">YAPPO</div>
          <div className="screen-title" style={{ fontSize: 28, marginTop: 10 }}>{paper.title}</div>
          <p style={{ marginTop: 12, fontSize: 18 }}>{paper.name}</p>
          <p className="fine">{paper.language}</p>
          <p className="fine">{paper.public_id} · {paper.date}</p>
          {paper.full && <p style={{ marginTop: 10, color: "#6bf5a0" }}>Лондон, Нью-Йорк и Сидней пройдены.</p>}
        </article>
      )}
      <h2 className="screen-title" style={{ marginTop: 22, fontSize: 20 }}>Уровень английского</h2>
      <label className="settings-label">
        Имя на грамоте
        <input className="field" value={name} onChange={(event) => setName(event.target.value)} />
      </label>
      {eligible.map((level) => (
        <button key={level} type="button" className="nw-go" style={{ marginTop: 10 }} disabled={busy === level} onClick={() => void issue(level)}>
          Получить грамоту {level}
        </button>
      ))}
      {items.map((item) => (
        <article key={item.code} className="cert-gold" style={{ marginTop: 16 }}>
          <div className="cert-kicker">YAPPO · ENGLISH LEVEL</div>
          <h2>{item.level}</h2>
          <p className="cert-name">{item.name}</p>
          <ul>
            {Object.entries(item.scores || {}).map(([skill, score]) => (
              <li key={skill}>{SKILL_RU[skill] || skill}: {score}</li>
            ))}
          </ul>
          <p>Код {item.code}</p>
          <p className="fine">{item.issued_at}</p>
          <div className="row-2" style={{ marginTop: 12 }}>
            <button type="button" className="nw-ghost" onClick={() => void savePng(item)}>Скачать PNG</button>
            <button type="button" className="nw-ghost" onClick={() => share(item)}>Поделиться</button>
          </div>
          <button type="button" className="fine" style={{ marginTop: 8 }} onClick={() => navigate(`/cert/${item.code}`)}>Открыть проверку</button>
        </article>
      ))}
    </div>
  );
}
