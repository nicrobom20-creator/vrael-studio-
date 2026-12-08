import { useEffect, useState, type ReactNode } from "react";
import { motion } from "framer-motion";
import { Sparkle, Star } from "../components/icons";
import { useNavigate, useSearchParams } from "react-router-dom";
import { api, followCheckout, readInitData, syncBilling } from "../api";
import { Companion } from "../components/Companion";
import { TopStats } from "../components/Shell";
import { Atmosphere, GoldButton } from "../components/World";
import { prefersReducedMotion } from "../lib/motion";
import { botLink, premiumStatusLine } from "../lib/premium";
import {
  CARD_SBP_HINT,
  createStarsInvoice,
  fetchStarsPrices,
  starsSavingPercent,
  type StarsPrices,
} from "../lib/stars";
import { useApp } from "../state";
import type { MascotId, User } from "../types";
import { ConsentLine } from "./LegalScreen";

type PayState = "idle" | "waiting" | "paid" | "failed";

const COPY: Record<Exclude<PayState, "idle">, string> = {
  waiting: "Ожидаем оплату",
  paid: "Оплачено",
  failed: "Не прошло",
};

const PARROT_LINE = "Сниму дневной лимит? Пойдём дальше по тропе.";

export function PremiumScreen() {
  const { config, user, notify, setUser } = useApp();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const paidFlag = params.get("paid");
  const [plan, setPlan] = useState<"month" | "year">("year");
  const [busy, setBusy] = useState(false);
  const [payState, setPayState] = useState<PayState>(paidFlag === "1" ? "waiting" : paidFlag === "0" ? "failed" : "idle");
  const [payNote, setPayNote] = useState("");
  const [starsNote, setStarsNote] = useState("");
  const [starsPrices, setStarsPrices] = useState<StarsPrices | null>(null);
  const [starsPricesState, setStarsPricesState] = useState<"loading" | "ready" | "error">("loading");
  const month = rub(config?.prices.month);
  const year = rub(config?.prices.year);
  const outside = (paidFlag === "1" || paidFlag === "0") && !readInitData();
  const saving = starsSavingPercent(starsPrices?.month, starsPrices?.year);
  const mascot = (user?.mascot || "parrot") as MascotId;
  const still = prefersReducedMotion();

  useEffect(() => {
    let stopped = false;
    fetchStarsPrices()
      .then((prices) => {
        if (stopped) return;
        setStarsPrices(prices);
        setStarsPricesState("ready");
      })
      .catch(() => {
        if (stopped) return;
        setStarsPrices(null);
        setStarsPricesState("error");
      });
    return () => {
      stopped = true;
    };
  }, []);

  useEffect(() => {
    if (outside || (paidFlag !== "1" && paidFlag !== "0")) return;
    let stopped = false;
    let timer = 0;
    let tries = 0;

    async function tick() {
      try {
        const result = await syncBilling();
        if (stopped) return;
        if (result.user) setUser(result.user);
        if (result.state === "paid") {
          setPayState("paid");
          setPayNote("Premium открыт.");
          return;
        }
        if (result.state === "failed") {
          setPayState("failed");
          setPayNote("Деньги не списались. Можно попробовать ещё раз.");
          return;
        }
        setPayState(paidFlag === "0" ? "failed" : "waiting");
        setPayNote(paidFlag === "0"
          ? "Если деньги всё же списались, мы проверим ещё раз в течение получаса."
          : "Банк ещё не подтвердил. Проверяем сами, страница обновится.");
      } catch {
        if (stopped) return;
        setPayNote("Не удалось спросить банк. Проверим ещё раз.");
      }
      tries += 1;
      if (!stopped && tries < 20) timer = window.setTimeout(tick, 3000);
    }

    void tick();
    return () => {
      stopped = true;
      window.clearTimeout(timer);
    };
  }, [paidFlag, outside, setUser]);

  if (outside) {
    const back = botLink(config?.bot_username);
    return (
      <Atmosphere language={user?.language || "world"} padNav={false}>
        <div className="min-h-dvh px-4 pb-8 pt-[max(18px,env(safe-area-inset-top))]">
          <div className="mt-10 flat-kicker">Yappo Premium</div>
          <h1 className="mt-3 max-w-sm font-display text-4xl font-extrabold leading-tight">
            {paidFlag === "1" ? "Оплата получена, вернитесь в бот" : "Вернитесь в бот"}
          </h1>
          <p className="mt-3 max-w-sm text-sm text-cream/75">
            {paidFlag === "1"
              ? "Доступ откроется в Telegram, на том аккаунте, с которого вы оплачивали."
              : "Если деньги всё же списались, откройте бота — мы проверим счёт там."}
          </p>
          <a className="flat-btn mt-6 h-12" href={back}>Вернуться в бот</a>
        </div>
      </Atmosphere>
    );
  }

  async function pay() {
    setBusy(true);
    try {
      const message = await followCheckout(plan, navigate);
      if (message) notify(message);
    } catch (reason) {
      notify(reason instanceof Error ? reason.message : "Платёж не создан");
    } finally {
      setBusy(false);
    }
  }

  async function pollPremium() {
    for (let attempt = 0; attempt < 6; attempt += 1) {
      await new Promise((resolve) => window.setTimeout(resolve, 2000));
      try {
        const me = await api<User>("/api/me");
        setUser(me);
        if (me.premium) return true;
      } catch {
        // keep polling
      }
    }
    return false;
  }

  async function payStars() {
    const openInvoice = window.Telegram?.WebApp?.openInvoice;
    if (!openInvoice) {
      notify("Оплата звёздами доступна в приложении Telegram.");
      return;
    }
    setBusy(true);
    setStarsNote("");
    try {
      const { invoice_link } = await createStarsInvoice(plan);
      openInvoice(invoice_link, (status) => {
        void (async () => {
          if (status === "cancelled" || status === "failed") {
            setStarsNote("");
            setBusy(false);
            return;
          }
          setStarsNote("Проверяем оплату…");
          try {
            const me = await api<User>("/api/me");
            setUser(me);
            if (!me.premium) await pollPremium();
          } catch {
            await pollPremium();
          }
          setStarsNote("");
          setBusy(false);
        })();
      });
    } catch (reason) {
      notify(reason instanceof Error ? reason.message : "Не удалось открыть счёт в Stars");
      setBusy(false);
    }
  }

  const checking = Boolean(starsNote);
  const yearMonths = starsPrices?.month && starsPrices?.year
    ? Math.round(starsPrices.year / starsPrices.month)
    : 0;

  return (
    <Atmosphere language={user?.language || "world"} padNav={false}>
      <div className="premium-screen">
        <TopStats
          title="Yappo Premium"
          subtitle={`${user?.city || "Путь"} · без лимита`}
          xp={user?.xp || 0}
          streak={user?.streak || 0}
          onBack={() => navigate(-1)}
        />
        <div className="premium-stage">
          {!still && (
            <div className="premium-sparkles" aria-hidden>
              <span style={{ left: "16%", top: "14%" }}><Sparkle size={18} weight="fill" /></span>
              <span style={{ left: "80%", top: "10%" }}><Star size={16} weight="fill" /></span>
              <span style={{ left: "72%", top: "34%" }}><Sparkle size={12} weight="fill" /></span>
            </div>
          )}
          <motion.div
            className="premium-parrot"
            initial={still ? false : { x: -160, y: 30 }}
            animate={{ x: 0, y: 0 }}
            transition={still ? { duration: 0 } : { type: "spring", stiffness: 70, damping: 14 }}
          >
            <Companion mascot={mascot} pose="celebrate" className="h-full w-full" />
          </motion.div>
          <p className="complete-bubble">{PARROT_LINE}</p>
          <div className="flat-card premium-card">
            {payState !== "idle" && (
              <div
                className={`mb-3 text-sm ${payState === "paid" ? "text-gold2" : payState === "failed" ? "text-coral-d" : "text-cream"}`}
                role="status"
              >
                <div className="font-display text-xl font-extrabold">{COPY[payState]}</div>
                {payNote && <p className="mt-1 text-cream/75">{payNote}</p>}
              </div>
            )}
            {starsNote && (
              <div className="mb-3 text-sm text-cream" role="status">
                {starsNote}
              </div>
            )}
            {user?.premium && (
              <div className="mb-3 text-sm text-gold2">
                {premiumStatusLine(user)}
              </div>
            )}
            <div className="pay-tiles">
              <Plan
                active={plan === "month"}
                title="Месяц"
                price={<StarsAmount state={starsPricesState} value={starsPrices?.month} />}
                note={"автопродление, отмена в любой момент"}
                sub="подписка · Stars"
                onClick={() => setPlan("month")}
              />
              <Plan
                active={plan === "year"}
                title="Год"
                price={<StarsAmount state={starsPricesState} value={starsPrices?.year} />}
                note={"разовая оплата, без автопродления"}
                sub={yearMonths > 0 ? `Как ${yearMonths} месяцев вместо 12` : undefined}
                badge={saving > 0 ? `Выгоднее на ${saving}%` : undefined}
                onClick={() => setPlan("year")}
              />
            </div>
            <ul className="premium-benefits">
              <li>Все испытания текущих глав, без счётчика на день.</li>
              <li>Живой разговор в кафе, аэропорту и на собеседовании.</li>
              <li>Спутник, серия и сюжет остаются с тобой.</li>
              <li>Наряды Premium в гардеробе: плащ, корона, фонарь.</li>
            </ul>
            <div className="mt-3">
              <GoldButton onClick={() => void payStars()} disabled={busy}>
                {checking ? "Проверяем оплату…" : <><Star size={18} weight="fill" /> Оплатить звёздами</>}
              </GoldButton>
            </div>
            <div className="mt-3 text-center">
              <button
                type="button"
                className="text-[13px] font-bold text-cream underline underline-offset-2"
                onClick={() => void pay()}
                disabled={busy}
              >
                Оплатить картой или СБП · {month} ₽
              </button>
              {year !== "—" && (
                <p className="mt-1 text-[11px] text-cream/75">{month} ₽/мес · {year} ₽/год</p>
              )}
              <p className="mt-2 text-[11px] leading-relaxed text-cream/75">{CARD_SBP_HINT}</p>
            </div>
            <ConsentLine />
            <p className="mt-2 text-center text-[11px] text-cream/80">
              <button type="button" className="underline" onClick={() => openBotCommand(config?.bot_username, "terms")}>Условия</button>
              {" · "}
              <button type="button" className="underline" onClick={() => openBotCommand(config?.bot_username, "paysupport")}>Поддержка оплаты</button>
            </p>
          </div>
        </div>
      </div>
    </Atmosphere>
  );
}

function openBotCommand(username: string | undefined, command: string) {
  const url = `${botLink(username)}?start=${command}`;
  const webApp = window.Telegram?.WebApp;
  if (webApp?.openTelegramLink) {
    webApp.openTelegramLink(url);
    return;
  }
  if (webApp?.openLink) {
    webApp.openLink(url);
    return;
  }
  window.open(url, "_blank", "noopener");
}

function rub(value?: string) {
  if (!value) return "—";
  const number = Number(value);
  return Number.isFinite(number) ? String(Math.round(number)) : value;
}

function StarsAmount({ state, value }: { state: "loading" | "ready" | "error"; value?: number }) {
  if (state === "loading") return <span className="stars-skeleton" aria-hidden />;
  if (state !== "ready" || value == null || !Number.isFinite(value)) return null;
  return (
    <span className="whitespace-nowrap">
      {value} <Star size="0.8em" weight="fill" className="inline align-[-0.05em] text-sun-d" aria-label="звёзд" />
    </span>
  );
}

function Plan({
  active,
  title,
  price,
  note,
  sub,
  badge,
  onClick,
}: {
  active: boolean;
  title: string;
  price: ReactNode;
  note: string;
  sub?: string;
  badge?: string;
  onClick: () => void;
}) {
  return (
    <button type="button" onClick={onClick} aria-pressed={active} className={`pay-tile ${active ? "pay-tile-on" : ""}`}>
      {badge && <span className="pay-tile-badge">{badge}</span>}
      <div className="pay-tile-name">{title}</div>
      <div className="pay-tile-price">{price}</div>
      <div className="pay-tile-note">{note}</div>
      {sub && <div className="pay-tile-sub">{sub}</div>}
    </button>
  );
}
