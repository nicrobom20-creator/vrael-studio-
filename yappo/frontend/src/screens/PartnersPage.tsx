import { FormEvent, useEffect, useMemo, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { ApiError } from "../api";
import "../partners.css";

type Offer = {
  bot_username: string;
  share: string;
  hold_days: number;
  min_payout: string;
  month_rub: string;
  year_rub: string;
  month_share: string;
  year_share: string;
  csrf?: string;
  smtp?: boolean;
};

type LinkRow = { id: number; code: string; title: string; url: string; clicks: number; signups: number; purchases: number; earned: string };
type Profile = {
  status: string;
  channel?: string;
  email?: string;
  phone?: string;
  email_verified?: boolean;
  phone_verified?: boolean;
  smtp?: boolean;
  audience?: number;
  frozen?: boolean;
  fraud_note?: string;
  payout_method?: string;
  payout_mask?: string;
  balances?: { available: string; held: string; paid: string; debt: string; next_hold_label: string };
  links?: LinkRow[];
  offer?: Offer;
};
type Dash = Profile & {
  funnel?: { clicks: number; signups: number; signup_rate: number; purchases: number; purchase_rate: number; click_to_purchase: number };
  earned_period?: string;
  earned_delta?: number | null;
  series?: { day: string; amount: string }[];
  period?: { start: string; end: string };
};
type Payout = { id: number; amount: string; method: string; mask: string; status: string; created_at: string; paid_at: string };
type Gate = "landing" | "login" | "register" | "forgot" | "dashboard" | "payouts" | "materials";

function cookie(name: string) {
  const match = document.cookie.match(new RegExp(`(?:^|; )${name}=([^;]*)`));
  return match ? decodeURIComponent(match[1]) : "";
}

async function partnerApi<T>(path: string, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers);
  if (init.body && !headers.has("Content-Type")) headers.set("Content-Type", "application/json");
  const csrf = cookie("yappo_partner_csrf") || cookie("yappo_form");
  if (csrf && init.method && init.method !== "GET") headers.set("x-csrf-token", csrf);
  const response = await fetch(path, { ...init, headers, credentials: "include" });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new ApiError(response.status, data.detail ?? data);
  return data as T;
}

function rub(value?: string | number) {
  const number = Number(value || 0);
  return `${new Intl.NumberFormat("ru-RU", { maximumFractionDigits: 2 }).format(number)} ₽`;
}

function pageOf(path: string): Gate {
  if (path.startsWith("/partners/payouts")) return "payouts";
  if (path.startsWith("/partners/materials")) return "materials";
  if (path.startsWith("/partners/dashboard") || path.startsWith("/partners/links")) return "dashboard";
  if (path.startsWith("/partners/login")) return "login";
  if (path.startsWith("/partners/register")) return "register";
  if (path.startsWith("/partners/forgot")) return "forgot";
  return "landing";
}

function passwordScore(password: string) {
  let score = 0;
  if (password.length >= 12) score += 1;
  if (password.length >= 16) score += 1;
  if (/[a-z]/.test(password) && /[A-Z]/.test(password)) score += 1;
  if (/\d/.test(password) || /[^A-Za-z0-9]/.test(password)) score += 1;
  return Math.min(4, score);
}

function luhnOk(value: string) {
  const digits = value.replace(/\D/g, "");
  if (digits.length < 16 || digits.length > 19) return false;
  let total = 0;
  let alt = false;
  for (let index = digits.length - 1; index >= 0; index -= 1) {
    let digit = Number(digits[index]);
    if (alt) {
      digit *= 2;
      if (digit > 9) digit -= 9;
    }
    total += digit;
    alt = !alt;
  }
  return total % 10 === 0;
}

function tonOk(value: string) {
  const text = value.trim();
  return /^(EQ|UQ|kQ|0Q)[A-Za-z0-9_-]{46}$/.test(text) || /^-?[0-9]:[0-9a-fA-F]{64}$/.test(text);
}

function needsVerify(profile: Profile | null) {
  if (!profile) return false;
  if (profile.email && !profile.email_verified && profile.smtp !== false) return true;
  if (profile.phone && !profile.phone_verified) return true;
  return false;
}

export function PartnersPage() {
  const location = useLocation();
  const navigate = useNavigate();
  const page = pageOf(location.pathname);
  const [offer, setOffer] = useState<Offer | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [dash, setDash] = useState<Dash | null>(null);
  const [payouts, setPayouts] = useState<Payout[]>([]);
  const [authed, setAuthed] = useState(false);
  const [ready, setReady] = useState(false);
  const [note, setNote] = useState("");
  const [channel, setChannel] = useState("");
  const [audience, setAudience] = useState("");
  const [title, setTitle] = useState("");
  const [method, setMethod] = useState<"rub" | "ton">("rub");
  const [requisites, setRequisites] = useState("");
  const [verifyLink, setVerifyLink] = useState("");

  useEffect(() => {
    partnerApi<Offer>("/api/partners/offer").then(setOffer).catch(() => undefined);
  }, []);

  useEffect(() => {
    partnerApi<Dash>("/api/partners/me")
      .then((data) => {
        setDash(data);
        setProfile(data);
        setAuthed(true);
      })
      .catch(() => setAuthed(false))
      .finally(() => setReady(true));
  }, [page]);

  useEffect(() => {
    if (!authed || (page !== "dashboard" && page !== "payouts" && page !== "materials")) return;
    partnerApi<Dash>("/api/partners/me").then((data) => {
      setDash(data);
      setProfile(data);
    }).catch((error: Error) => setNote(error.message));
    if (page === "payouts") {
      partnerApi<{ items: Payout[]; profile: Profile }>("/api/partners/payouts").then((data) => {
        setPayouts(data.items);
        setProfile(data.profile);
      }).catch(() => undefined);
    }
  }, [authed, page]);

  useEffect(() => {
    if (!authed || !needsVerify(profile)) return;
    const timer = window.setInterval(() => {
      partnerApi<Dash>("/api/partners/me").then((data) => {
        setProfile(data);
        setDash(data);
      }).catch(() => undefined);
    }, 4000);
    return () => window.clearInterval(timer);
  }, [authed, profile]);

  const cabinet = page === "dashboard" || page === "payouts" || page === "materials";

  async function leave() {
    try {
      await partnerApi("/api/partners/logout", { method: "POST" });
    } catch {
      /* cookie may already be gone */
    }
    setAuthed(false);
    setProfile(null);
    setDash(null);
    navigate("/partners");
  }

  return (
    <div className="partners">
      <header className="p-top">
        <a className="p-logo" href="/partners"><img src="/mascots/parrot-idle.webp" alt="" /> Yappo <span className="p-tag">ПАРТНЁРАМ</span></a>
        {page === "landing" || page === "login" || page === "register" || page === "forgot" ? (
          <>
            <nav className="p-nav">
              <a href="/partners#how">Как это работает</a>
              <a href="/partners#calc">Сколько можно заработать</a>
              <a href="/partners#faq">Вопросы</a>
            </nav>
            <a className="p-tg" href={authed ? "/partners/dashboard" : "/partners/login"}>{authed ? "Кабинет" : "Войти"}</a>
          </>
        ) : (
          <div className="p-who">
            <div>
              <b>{profile?.channel || "Партнёр"}</b>
              <div className="p-muted p-who-sub">{profile?.audience ? `${profile.audience.toLocaleString("ru-RU")} подписчиков` : ""}</div>
            </div>
            <button type="button" className="p-ghost" onClick={() => void leave()}>Выйти</button>
          </div>
        )}
      </header>
      {page === "landing" && <Landing offer={offer} authed={authed} onApply={() => navigate(authed ? "/partners/dashboard" : "/partners/register")} />}
      {(page === "login" || page === "register" || page === "forgot") && (
        <AuthPanel
          mode={page}
          offer={offer}
          note={note}
          onNote={setNote}
          onDone={(next) => {
            setAuthed(true);
            setVerifyLink(next.link || "");
            navigate("/partners/dashboard");
          }}
        />
      )}
      {cabinet && (
        <div className="p-layout">
          <aside className="p-side">
            <a className={page === "dashboard" && !location.pathname.startsWith("/partners/links") ? "on" : ""} href="/partners/dashboard">Обзор</a>
            <a className={location.pathname.startsWith("/partners/links") ? "on" : ""} href="/partners/links">Мои ссылки</a>
            <a className={page === "payouts" ? "on" : ""} href="/partners/payouts">Выплаты</a>
            <a className={page === "materials" ? "on" : ""} href="/partners/materials">Материалы для поста</a>
            <div className="p-card" style={{ marginTop: "auto", textAlign: "center" }}>
              <img src="/mascots/parrot-idle.webp" alt="" width={72} />
              <div>Нужны баннеры?</div>
              <div className="p-muted" style={{ fontSize: 12 }}>Готовые картинки и тексты для поста</div>
            </div>
          </aside>
          <main className="p-main">
            {note && <p className="p-muted">{note}</p>}
            {authed && profile?.email && !profile.email_verified && profile.smtp === false && (
              <p className="p-muted">Почта сейчас не отправляется. Заявку всё равно можно оставить — её одобрит владелец.</p>
            )}
            {ready && !authed && (
              <p>Войдите по почте или телефону. <a href="/partners/login">Открыть вход</a></p>
            )}
            {authed && needsVerify(profile) && (
              <VerifyBox
                profile={profile}
                link={verifyLink}
                onVerified={() => {
                  partnerApi<Dash>("/api/partners/me").then((data) => {
                    setProfile(data);
                    setDash(data);
                  }).catch((error: Error) => setNote(error.message));
                }}
                onLink={setVerifyLink}
                onNote={setNote}
              />
            )}
            {authed && !needsVerify(profile) && profile?.status !== "active" && page !== "materials" && page !== "payouts" && !location.pathname.startsWith("/partners/links") && (
              <ApplyForm
                status={profile?.status || ""}
                channel={channel}
                audience={audience}
                onChannel={setChannel}
                onAudience={setAudience}
                onSubmit={async () => {
                  const data = await partnerApi<Profile>("/api/partners/apply", {
                    method: "POST",
                    body: JSON.stringify({ channel, audience: Number(audience || 0) }),
                  });
                  setProfile(data);
                  setNote(data.status === "pending" ? "Заявку получили. Обычно отвечаем в течение суток." : "");
                }}
              />
            )}
            {authed && !needsVerify(profile) && profile?.status !== "active" && (page === "payouts" || location.pathname.startsWith("/partners/links")) && (
              <article className="p-card" style={{ maxWidth: 520 }}>
                <h2 className="h">{location.pathname.startsWith("/partners/links") ? "Мои ссылки" : "Выплаты"}</h2>
                <p className="p-muted">Этот раздел откроется после одобрения заявки. Пока кабинет на проверке.</p>
              </article>
            )}
            {authed && !needsVerify(profile) && profile?.status === "active" && page === "dashboard" && dash && (
              <Dashboard
                dash={dash}
                title={title}
                onTitle={setTitle}
                onCreate={async () => {
                  const data = await partnerApi<Profile>("/api/partners/links", { method: "POST", body: JSON.stringify({ title }) });
                  setProfile(data);
                  setDash({ ...dash, links: data.links });
                  setTitle("");
                }}
              />
            )}
            {authed && !needsVerify(profile) && profile?.status === "active" && page === "payouts" && (
              <Payouts
                profile={profile}
                items={payouts}
                method={method}
                requisites={requisites}
                onMethod={setMethod}
                onRequisites={setRequisites}
                onSave={async () => {
                  if (method === "ton" && !tonOk(requisites)) throw new Error("Проверьте адрес TON. Он выглядит как EQ… или UQ…");
                  if (method === "rub") {
                    const digits = requisites.replace(/\D/g, "");
                    const phone = digits.length === 10 || digits.length === 11;
                    if (!phone && !luhnOk(requisites)) throw new Error("Нужен номер карты или телефон для СБП");
                  }
                  const data = await partnerApi<Profile>("/api/partners/requisites", { method: "POST", body: JSON.stringify({ method, requisites }) });
                  setProfile(data);
                }}
                onAsk={async () => {
                  const data = await partnerApi<{ items: Payout[]; profile: Profile }>("/api/partners/payouts", { method: "POST", body: JSON.stringify({ amount: "" }) });
                  setPayouts(data.items);
                  setProfile(data.profile);
                  setNote("Заявку отправили. Обычно перевод занимает один-два рабочих дня.");
                }}
              />
            )}
            {page === "materials" && <Materials link={profile?.links?.[0]?.url || ""} pending={profile?.status !== "active"} />}
          </main>
          <nav className="p-bottom">
            <a className={page === "dashboard" && !location.pathname.startsWith("/partners/links") ? "on" : ""} href="/partners/dashboard">Обзор</a>
            <a className={location.pathname.startsWith("/partners/links") ? "on" : ""} href="/partners/links">Ссылки</a>
            <a className={page === "payouts" ? "on" : ""} href="/partners/payouts">Выплаты</a>
            <a className={page === "materials" ? "on" : ""} href="/partners/materials">Пост</a>
          </nav>
        </div>
      )}
    </div>
  );
}

function Landing({ offer, authed, onApply }: { offer: Offer | null; authed: boolean; onApply: () => void }) {
  const [subs, setSubs] = useState(40000);
  const [rate, setRate] = useState(3);
  const [mix, setMix] = useState<"month" | "mix" | "year">("mix");
  const calc = useMemo(() => {
    const clicks = Math.round(subs * (rate / 100));
    const students = Math.round(clicks * 0.7);
    const purchases = Math.round(students * 0.06);
    const month = Number(offer?.month_share || 89.55);
    const year = Number(offer?.year_share || 899.55);
    const per = mix === "month" ? month : mix === "year" ? year : month * 0.7 + year * 0.3;
    return { clicks, students, purchases, per, income: purchases * per };
  }, [subs, rate, mix, offer]);
  return (
    <div className="p-wrap">
      <section className="p-hero">
        <div>
          <div className="p-kicker">ПАРТНЁРСКАЯ ПРОГРАММА YAPPO</div>
          <h1>Зарабатывайте <span>50% с каждой оплаты</span></h1>
          <p className="p-lead">Рекомендуйте Yappo — приложение в Telegram, где попугай Яппо учит английскому через живые диалоги. 50% с каждой оплаты, пожизненно: и с первой покупки, и со всех продлений. В кабинете видна статистика, ссылок можно сделать несколько, выплаты приходят 2 раза в месяц на карту, СБП или USDT от {rub(offer?.min_payout || 1000)}. Для постов есть готовые материалы.</p>
          <div style={{ display: "flex", gap: 12, marginTop: 22, flexWrap: "wrap" }}>
            <button type="button" className="p-tg" onClick={onApply}>{authed ? "Открыть кабинет" : "Стать партнёром"}</button>
            <a className="p-ghost" href="#calc">Посчитать доход</a>
          </div>
          <p className="p-muted">Регистрация по почте или телефону и паролю. Заявка рассматривается в течение суток.</p>
          <div className="p-stats">
            <div><b className="h">50%</b><div className="p-muted">с каждой оплаты, пожизненно</div></div>
            <div><b className="h">кабинет</b><div className="p-muted">статистика и несколько ссылок</div></div>
            <div><b className="h">от {rub(offer?.min_payout || 1000)}</b><div className="p-muted">карта, СБП или USDT</div></div>
            <div><b className="h">2 раза</b><div className="p-muted">в месяц выплаты</div></div>
          </div>
        </div>
        <div className="p-art">
          <img src="/mascots/parrot-point.webp" alt="" />
          <div className="p-card p-float" style={{ left: 0, top: 10 }}>
            <div className="p-muted">ВАША ССЫЛКА</div>
            <div className="p-link">t.me/{offer?.bot_username || "YappoLang_Bot"}?start=p_…</div>
          </div>
          <div className="p-card p-float" style={{ right: 0, top: 180 }}>
            <div className="p-muted">ГОД PREMIUM · {rub(offer?.year_rub || 1999)}</div>
            <div className="h p-green">+ {rub(offer?.year_share || "899.55")}</div>
            <div className="p-muted">вам 50% после комиссии</div>
          </div>
        </div>
      </section>
      <section id="how" style={{ marginTop: 48 }}>
        <h2 className="h" style={{ textAlign: "center" }}>Как это работает</h2>
        <div className="p-grid3">
          <article className="p-card"><b>1. Получите ссылки</b><p className="p-muted">Зарегистрируйтесь и оставьте заявку. После одобрения в кабинете появятся ссылки вида t.me/{offer?.bot_username || "YappoLang_Bot"}?start=p_… — для поста, закрепа, сторис. Ссылок можно сделать несколько.</p></article>
          <article className="p-card"><b>2. Расскажите о Yappo</b><p className="p-muted">Кто перешёл по ссылке и впервые открыл Yappo, закрепляется за вами навсегда. В личном кабинете видно переходы, регистрации и покупки. Готовые тексты для поста лежат в разделе материалов.</p></article>
          <article className="p-card"><b>3. Получайте 50%</b><p className="p-muted">С каждой оплаты и со всех продлений начисляется 50% чистой выручки. Через {offer?.hold_days || 14} дней сумма доступна к выводу. Выплаты 2 раза в месяц на карту, СБП или USDT от {rub(offer?.min_payout || 1000)}.</p></article>
        </div>
      </section>
      <section id="calc" className="p-card p-calc">
        <div>
          <h2 className="h">Сколько можно заработать</h2>
          <p className="p-muted">Примерный расчёт. Реальный доход зависит от аудитории и отклика.</p>
          <label>Подписчиков в канале <b style={{ float: "right" }}>{subs.toLocaleString("ru-RU")}</b></label>
          <input className="p-slider" type="range" min={1000} max={200000} step={1000} value={subs} onChange={(event) => setSubs(Number(event.target.value))} />
          <label>Доля подписчиков, которая перейдёт <b style={{ float: "right" }}>{rate}%</b></label>
          <input className="p-slider" type="range" min={1} max={15} value={rate} onChange={(event) => setRate(Number(event.target.value))} />
          <div className="p-seg" style={{ marginTop: 16 }}>
            <button type="button" className={mix === "month" ? "on" : ""} onClick={() => setMix("month")}>Месяц · {rub(offer?.month_rub || 199)}</button>
            <button type="button" className={mix === "mix" ? "on" : ""} onClick={() => setMix("mix")}>Вперемешку</button>
            <button type="button" className={mix === "year" ? "on" : ""} onClick={() => setMix("year")}>Год · {rub(offer?.year_rub || 1999)}</button>
          </div>
          <div className="p-stats">
            <div><div className="p-muted">Переходов</div><b>{calc.clicks.toLocaleString("ru-RU")}</b></div>
            <div><div className="p-muted">Новых учеников</div><b>≈ {calc.students.toLocaleString("ru-RU")}</b></div>
            <div><div className="p-muted">Покупок</div><b>≈ {calc.purchases}</b></div>
            <div><div className="p-muted">Средний чек партнёру</div><b>≈ {rub(calc.per)}</b></div>
          </div>
        </div>
        <div className="p-income">
          <div className="p-kicker">ВАШ ДОХОД С РАЗМЕЩЕНИЯ</div>
          <div className="h" style={{ fontSize: 42 }}>≈ {rub(calc.income)}</div>
          <p className="p-muted">Месяц Premium ≈ {rub(offer?.month_share)} за покупку</p>
          <p className="p-muted">Год Premium ≈ {rub(offer?.year_share)} за покупку</p>
          <p className="p-green">Продления тоже 50%, всё время</p>
          <button type="button" className="p-gold" onClick={onApply}>Стать партнёром</button>
        </div>
      </section>
      <section id="faq" style={{ marginTop: 36 }}>
        <h2 className="h" style={{ textAlign: "center" }}>Частые вопросы</h2>
        <div className="p-faq" style={{ marginTop: 16 }}>
          <article className="p-card"><b>Что такое «чистая выручка»?</b><p className="p-muted">Сумма покупки за вычетом комиссии платёжной системы: RollyPay для карты и СБП или Telegram для оплаты звёздами.</p></article>
          <article className="p-card"><b>Почему вывод через {offer?.hold_days || 14} дней?</b><p className="p-muted">Это срок, за который может прийти возврат. Если покупателю вернули деньги, начисление по этой покупке отменяется.</p></article>
          <article className="p-card"><b>Можно несколько ссылок?</b><p className="p-muted">Да: отдельная ссылка на каждый пост или канал, чтобы в кабинете видеть, что сработало лучше.</p></article>
          <article className="p-card"><b>Как войти в кабинет?</b><p className="p-muted">Почта или телефон и пароль. При регистрации на почту приходит код, а для телефона бот просит отправить контакт. СМС нет. Если письмо не ушло, заявку всё равно смотрит владелец.</p></article>
        </div>
      </section>
      <footer className="p-muted" style={{ marginTop: 28, display: "flex", justifyContent: "space-between", gap: 12, flexWrap: "wrap" }}>
        <span>© 2026 Yappo · @{offer?.bot_username || "YappoLang_Bot"}</span>
        <span>Поддержка @vraelstudio</span>
      </footer>
    </div>
  );
}

function AuthPanel({ mode, offer, note, onNote, onDone }: {
  mode: "login" | "register" | "forgot";
  offer: Offer | null;
  note: string;
  onNote: (value: string) => void;
  onDone: (result: { link?: string }) => void;
}) {
  const [channel, setChannel] = useState("email");
  const [login, setLogin] = useState("");
  const [password, setPassword] = useState("");
  const [audience, setAudience] = useState("");
  const [title, setTitle] = useState("");
  const [code, setCode] = useState("");
  const [resetSent, setResetSent] = useState(false);
  const [phoneLink, setPhoneLink] = useState("");
  const score = passwordScore(password);
  const labels = ["Слабый", "Так себе", "Нормальный", "Хороший", "Надёжный"];

  async function submit(event: FormEvent) {
    event.preventDefault();
    onNote("");
    try {
      if (mode === "login") {
        await partnerApi("/api/partners/login", { method: "POST", body: JSON.stringify({ login, password }) });
        onDone({});
        return;
      }
      if (mode === "register") {
        const body = channel === "email"
          ? { channel: title, audience: Number(audience || 0), email: login, password }
          : { channel: title, audience: Number(audience || 0), phone: login, password };
        const data = await partnerApi<{ link?: string; hint?: string }>("/api/partners/register", { method: "POST", body: JSON.stringify(body) });
        if (data.hint) onNote(data.hint);
        onDone({ link: data.link });
        return;
      }
      if (!resetSent) {
        const data = await partnerApi<{ need: string; link?: string }>("/api/partners/password/forgot", { method: "POST", body: JSON.stringify({ login }) });
        setResetSent(true);
        setPhoneLink(data.link || "");
        onNote(data.need === "phone" ? "Откройте бота и отправьте номер. Код придёт в Telegram." : "Если кабинет есть, код уже ушёл на почту.");
        return;
      }
      await partnerApi("/api/partners/password/reset", { method: "POST", body: JSON.stringify({ login, code, password }) });
      onNote("Пароль обновлён. Теперь можно войти.");
    } catch (error) {
      onNote(error instanceof Error ? error.message : "Не получилось");
    }
  }

  return (
    <div className="p-wrap">
      <form className="p-card p-auth" onSubmit={(event) => void submit(event)}>
        <h1 className="h">{mode === "login" ? "Вход в кабинет" : mode === "register" ? "Стать партнёром" : "Новый пароль"}</h1>
        <p className="p-muted">
          {mode === "register"
            ? "Почта или телефон и пароль от 12 символов. Telegram для входа не нужен."
            : "Войдите по почте или номеру телефона."}
        </p>
        {mode === "register" && (
          <>
            <div className="p-seg">
              <button type="button" className={channel === "email" ? "on" : ""} onClick={() => setChannel("email")}>Почта</button>
              <button type="button" className={channel === "phone" ? "on" : ""} onClick={() => setChannel("phone")}>Телефон</button>
            </div>
            <input className="p-field" placeholder="Название канала" value={title} onChange={(event) => setTitle(event.target.value)} />
            <input className="p-field" placeholder="Подписчиков, примерно" value={audience} onChange={(event) => setAudience(event.target.value)} />
          </>
        )}
        <input className="p-field" placeholder={mode === "register" && channel === "phone" ? "Телефон" : "Почта или телефон"} value={login} onChange={(event) => setLogin(event.target.value)} autoComplete="username" />
        {(mode !== "forgot" || resetSent) && (
          <input className="p-field" type="password" placeholder={mode === "forgot" ? "Новый пароль" : "Пароль"} value={password} onChange={(event) => setPassword(event.target.value)} autoComplete={mode === "login" ? "current-password" : "new-password"} />
        )}
        {(mode === "register" || (mode === "forgot" && resetSent)) && (
          <div className="p-meter" aria-hidden="true">
            {[0, 1, 2, 3].map((index) => <span key={index} className={score > index ? `on s${score}` : ""} />)}
            <em>{password ? labels[score] : "Пароль от 12 символов"}</em>
          </div>
        )}
        {mode === "forgot" && resetSent && (
          <input className="p-field" placeholder="Код из письма или Telegram" value={code} onChange={(event) => setCode(event.target.value)} />
        )}
        {phoneLink && <p><a className="p-tg" href={phoneLink}>Открыть бота и отправить номер</a></p>}
        {note && <p className="p-muted">{note}</p>}
        <button className="p-btn green" type="submit">{mode === "login" ? "Войти" : mode === "register" ? "Создать кабинет" : resetSent ? "Сохранить пароль" : "Прислать код"}</button>
        <p className="p-muted">
          {mode === "login" && <><a href="/partners/forgot">Забыли пароль?</a> · <a href="/partners/register">Регистрация</a></>}
          {mode === "register" && (
            <>
              Уже есть кабинет? <a href="/partners/login">Войти</a>
              {offer?.smtp === false && <><br />Письма сейчас могут не уйти — заявку всё равно рассмотрит владелец.</>}
            </>
          )}
          {mode === "forgot" && <a href="/partners/login">Вернуться ко входу</a>}
        </p>
      </form>
    </div>
  );
}

function VerifyBox({ profile, link, onVerified, onLink, onNote }: {
  profile: Profile | null;
  link: string;
  onVerified: () => void;
  onLink: (value: string) => void;
  onNote: (value: string) => void;
}) {
  const [code, setCode] = useState("");
  const email = Boolean(profile?.email && !profile.email_verified);
  return (
    <form className="p-card" style={{ maxWidth: 520 }} onSubmit={(event) => {
      event.preventDefault();
      if (!email) return;
      partnerApi("/api/partners/verify-email", { method: "POST", body: JSON.stringify({ code }) })
        .then(onVerified)
        .catch((error: Error) => onNote(error.message));
    }}>
      <h2 className="h">Подтвердите контакт</h2>
      {email ? (
        <>
          <p className="p-muted">Мы отправили 6 цифр на {profile?.email}. Код действует 15 минут.</p>
          <input className="p-field" placeholder="Код из письма" value={code} onChange={(event) => setCode(event.target.value)} />
          <button className="p-btn green" style={{ marginTop: 12 }} type="submit">Подтвердить почту</button>
        </>
      ) : (
        <p className="p-muted">Откройте бота и отправьте номер, который указали при регистрации. СМС нет.</p>
      )}
      <button type="button" className="p-ghost" style={{ marginTop: 8 }} onClick={() => {
        partnerApi<{ link?: string }>("/api/partners/resend", { method: "POST" })
          .then((data) => {
            if (data.link) onLink(data.link);
            onNote(email ? "Новый код отправили, если почта настроена." : "Ссылка обновлена.");
          })
          .catch((error: Error) => onNote(error.message));
      }}>Прислать ещё раз</button>
      {link && <p style={{ marginTop: 12 }}><a className="p-tg" href={link}>Открыть бота и отправить номер</a></p>}
    </form>
  );
}

function ApplyForm(props: { status: string; channel: string; audience: string; onChannel: (v: string) => void; onAudience: (v: string) => void; onSubmit: () => Promise<void> }) {
  return (
    <form className="p-card" style={{ maxWidth: 520 }} onSubmit={(event) => { event.preventDefault(); void props.onSubmit(); }}>
      <h2 className="h">{props.status === "pending" ? "Заявка на проверке" : "Заявка партнёра"}</h2>
      <p className="p-muted">{props.status === "pending" ? "Мы смотрим канал и откроем кабинет, когда всё сойдётся." : "Напишите канал, откуда пойдут ученики."}</p>
      {props.status !== "pending" && (
        <>
          <input className="p-field" placeholder="Название канала" value={props.channel} onChange={(event) => props.onChannel(event.target.value)} />
          <input className="p-field" style={{ marginTop: 8 }} placeholder="Подписчиков, примерно" value={props.audience} onChange={(event) => props.onAudience(event.target.value)} />
          <button className="p-btn green" style={{ marginTop: 12 }} type="submit">Отправить заявку</button>
        </>
      )}
    </form>
  );
}

function Dashboard({ dash, title, onTitle, onCreate }: { dash: Dash; title: string; onTitle: (v: string) => void; onCreate: () => Promise<void> }) {
  const series = dash.series || [];
  const max = Math.max(1, ...series.map((item) => Number(item.amount)));
  const points = series.map((item, index) => {
    const x = series.length <= 1 ? 0 : (index / (series.length - 1)) * 100;
    const y = 100 - (Number(item.amount) / max) * 80;
    return `${x},${y}`;
  }).join(" ");
  const funnel = dash.funnel;
  return (
    <div>
      <div style={{ display: "flex", justifyContent: "space-between", gap: 12, flexWrap: "wrap" }}>
        <div>
          <h2 className="h">Обзор</h2>
          <p className="p-muted">Ваша доля — 50% чистой выручки с покупок по вашим ссылкам</p>
        </div>
        <form onSubmit={(event) => { event.preventDefault(); void onCreate(); }} style={{ display: "flex", gap: 8 }}>
          <input className="p-field" placeholder="Название ссылки" value={title} onChange={(event) => onTitle(event.target.value)} />
          <button className="p-btn green" type="submit">Создать ссылку</button>
        </form>
      </div>
      {dash.frozen && <p className="p-chip r">Выплаты на паузе: {dash.fraud_note || "проверяем переходы"}</p>}
      <div className="p-kpis" style={{ marginTop: 16 }}>
        <article className="p-card"><div className="p-muted">Доступно к выводу</div><b className="p-green">{rub(dash.balances?.available)}</b><a className="p-btn green" href="/partners/payouts">Вывести</a></article>
        <article className="p-card"><div className="p-muted">На удержании · 14 дней</div><b className="p-goldc">{rub(dash.balances?.held)}</b><div className="p-muted">{dash.balances?.next_hold_label ? `Ближайшее начисление ${dash.balances.next_hold_label}` : "Пока пусто"}</div></article>
        <article className="p-card"><div className="p-muted">Заработано за период</div><b>{rub(dash.earned_period)}</b>{dash.earned_delta != null && <div className="p-green">{dash.earned_delta > 0 ? "↑" : "↓"} {dash.earned_delta}% к прошлому периоду</div>}</article>
        <article className="p-card"><div className="p-muted">Выплачено</div><b>{rub(dash.balances?.paid)}</b><div className="p-muted">{Number(dash.balances?.debt) > 0 ? `Удержано за возвраты ${rub(dash.balances?.debt)}` : "Долгов нет"}</div></article>
      </div>
      <div className="p-split">
        <article className="p-card">
          <b>Воронка</b>
          <p>Переходы по ссылкам <b style={{ float: "right" }}>{funnel?.clicks || 0}</b></p>
          <p>Регистрации <b style={{ float: "right" }}>{funnel?.signups || 0} · {funnel?.signup_rate || 0}%</b></p>
          <p>Покупки <b style={{ float: "right" }}>{funnel?.purchases || 0} · {funnel?.purchase_rate || 0}%</b></p>
          <p className="p-muted">Из перехода в покупку {funnel?.click_to_purchase || 0}%</p>
        </article>
        <article className="p-card">
          <b>Доход по дням</b>
          <svg className="p-chart" viewBox="0 0 100 100" preserveAspectRatio="none">
            <polyline fill="none" stroke="#6bf5a0" strokeWidth="2" points={points || "0,100 100,100"} />
          </svg>
        </article>
      </div>
      <article className="p-card" id="links" style={{ marginTop: 12, overflowX: "auto" }}>
        <b>Мои ссылки · {dash.links?.length || 0}</b>
        <table className="p-table">
          <thead><tr><th>Название</th><th>Ссылка</th><th>Переходы</th><th>Регистрации</th><th>Покупки</th><th>Заработано</th></tr></thead>
          <tbody>
            {(dash.links || []).map((link) => (
              <tr key={link.id}>
                <td>{link.title}</td>
                <td><button type="button" className="p-link" onClick={() => void navigator.clipboard.writeText(link.url)}>{link.url.replace("https://", "")}</button></td>
                <td>{link.clicks}</td>
                <td>{link.signups}</td>
                <td>{link.purchases}</td>
                <td className="p-green">{rub(link.earned)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </article>
    </div>
  );
}

function Payouts(props: {
  profile: Profile;
  items: Payout[];
  method: "rub" | "ton";
  requisites: string;
  onMethod: (v: "rub" | "ton") => void;
  onRequisites: (v: string) => void;
  onSave: () => Promise<void>;
  onAsk: () => Promise<void>;
}) {
  const box = props.profile.balances;
  const [error, setError] = useState("");
  return (
    <div>
      <h2 className="h">Выплаты</h2>
      <p className="p-muted">Выплаты 1-го и 15-го числа. Начисление становится доступным через 14 дней после покупки. Минимум — 1 000 ₽, на карту, СБП или USDT в сети TON.</p>
      <div className="p-split">
        <article className="p-card">
          <div className="p-muted">Доступно к выводу</div>
          <b className="h p-green" style={{ fontSize: 32 }}>{rub(box?.available)}</b>
          <p className="p-muted">Минимальная сумма вывода — 1 000 ₽</p>
          <p>На удержании <b className="p-goldc">{rub(box?.held)}</b></p>
          <p>Выплачено всего <b>{rub(box?.paid)}</b></p>
          <button type="button" className="p-btn green" onClick={() => void props.onAsk()}>Запросить выплату</button>
          <p className="p-muted">Заявка уходит владельцу Yappo. Обычно выплата приходит в течение 1–2 рабочих дней.</p>
        </article>
        <article className="p-card">
          <b>Способ выплаты</b>
          <p className="p-muted">Можно изменить до запроса выплаты. Сейчас: {props.profile.payout_mask || "не указан"}</p>
          <div className="p-seg">
            <button type="button" className={props.method === "rub" ? "on" : ""} onClick={() => props.onMethod("rub")}>Карта или СБП</button>
            <button type="button" className={props.method === "ton" ? "on" : ""} onClick={() => props.onMethod("ton")}>USDT в сети TON</button>
          </div>
          <input className="p-field" style={{ marginTop: 10 }} placeholder={props.method === "ton" ? "Адрес кошелька" : "Карта или телефон СБП"} value={props.requisites} onChange={(event) => props.onRequisites(event.target.value)} />
          {error && <p className="p-muted">{error}</p>}
          <button type="button" className="p-ghost" style={{ marginTop: 8 }} onClick={() => {
            setError("");
            void props.onSave().catch((reason: Error) => setError(reason.message));
          }}>Сохранить реквизиты</button>
        </article>
      </div>
      <article className="p-card" style={{ marginTop: 12, overflowX: "auto" }}>
        <b>История выплат</b>
        <table className="p-table">
          <thead><tr><th>Запрошена</th><th>Сумма</th><th>Способ</th><th>Статус</th><th>Выплачена</th></tr></thead>
          <tbody>
            {props.items.map((item) => (
              <tr key={item.id}>
                <td>{item.created_at}</td>
                <td>{rub(item.amount)}</td>
                <td>{item.mask}</td>
                <td><span className={`p-chip ${item.status === "paid" ? "g" : item.status === "rejected" ? "r" : "y"}`}>{labelStatus(item.status)}</span></td>
                <td>{item.paid_at || "—"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </article>
    </div>
  );
}

function labelStatus(status: string) {
  if (status === "paid") return "Выплачено";
  if (status === "approved") return "Одобрено";
  if (status === "rejected") return "Отклонено";
  return "На проверке";
}

function Materials({ link, pending }: { link: string; pending?: boolean }) {
  const ready = Boolean(link);
  const text = `Яппо — английский в Telegram, с попугаем, который отвечает вслух.\nМесяц Premium 199 ₽, год 1 999 ₽.\n${ready ? link : "Ссылка появится в кабинете после одобрения заявки."}`;
  return (
    <article className="p-card">
      <h2 className="h">Материалы для поста</h2>
      <p className="p-muted">{pending || !ready ? "Текст можно скопировать уже сейчас. Партнёрская ссылка появится после одобрения заявки." : "Готовый текст и картинка попугая. Скопируйте и поставьте свою ссылку."}</p>
      <img src="/mascots/parrot-point.webp" alt="" width={160} />
      <pre style={{ whiteSpace: "pre-wrap" }}>{text}</pre>
      <button type="button" className="p-btn green" onClick={() => void navigator.clipboard.writeText(text)}>Скопировать текст</button>
    </article>
  );
}
