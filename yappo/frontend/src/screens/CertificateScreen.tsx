import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { api } from "../api";
import { useApp } from "../state";

interface Paper {
  eligible: boolean;
  full: boolean;
  name: string;
  public_id: string;
  language: string;
  title: string;
  date: string;
}

export function CertificateScreen() {
  const { notify } = useApp();
  const navigate = useNavigate();
  const [paper, setPaper] = useState<Paper | null>(null);

  useEffect(() => {
    api<Paper>("/api/certificate").then(setPaper).catch((error: Error) => notify(error.message));
  }, [notify]);

  return (
    <div className="cert-screen">
      <header className="screen-top">
        <button type="button" onClick={() => navigate("/profile")} aria-label="Назад">←</button>
        <h1 className="screen-title">Грамота</h1>
      </header>
      {paper && !paper.eligible && (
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
          <p>Она откроется, когда закроешь первую главу. Яппо сохранит её здесь — с твоим именем и городом.</p>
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
    </div>
  );
}
