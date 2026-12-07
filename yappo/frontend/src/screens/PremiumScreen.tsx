import { useEffect, useState, type ReactNode } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { api, followCheckout, readInitData, syncBilling } from "../api";
import { Atmosphere, GoldButton } from "../components/World";
import { botLink, premiumStatusLine } from "../lib/premium";
import {
  CARD_SBP_HINT,
  createStarsInvoice,
  fetchStarsPrices,
  starsSavingPercent,
  type StarsPrices,
} from "../lib/stars";
import { useApp } from "../state";
import type { User } from "../types";
import { ConsentLine } from "./LegalScreen";
type PayState = "idle" | "waiting" | "paid" | "failed";

const COPY: Record<Exclude<PayState, "idle">, string> = {
  waiting: "Ожидаем оплату",
  paid: "Оплачено",
  failed: "Не прошло",
};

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
          <div className="mt-10 text-[11px] uppercase tracking-[0.2em] text-gold2">Yappo Premium</div>
          <h1 className="mt-3 max-w-sm font-display text-5xl leading-none">
            {paidFlag === "1" ? "Оплата получена, вернитесь в бот" : "Вернитесь в бот"}
          </h1>
          <p className="mt-3 max-w-sm text-sm text-cream/75">
            {paidFlag === "1"
              ? "Доступ откроется в Telegram, на том аккаунте, с которого вы оплачивали."
              : "Если деньги всё же списались, откройте бота — мы проверим счёт там."}
          </p>
          <a className="gold-btn mt-6 grid h-12 place-items-center" href={back}>Вернуться в бот</a>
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

  return (
    <Atmosphere language={user?.language || "world"} padNav={false}>
      <div className="min-h-dvh px-4 pb-8 pt-[max(18px,env(safe-area-inset-top))]">
        <button className="text-sm text-cream/75" onClick={() => navigate(-1)}>← назад</button>
        <div className="mt-6 text-[11px] uppercase tracking-[0.2em] text-gold2">Yappo Premium</div>
        <h1 className="max-w-sm font-display text-5xl leading-none">Без дневного лимита.</h1>
        <p className="mt-3 max-w-sm text-sm leading-relaxed text-cream/75">
          Сейчас {config?.limits.lessons ?? 3} испытания в день и {config?.limits.chat ?? 5} сообщений собеседнику. Premium снимает оба предела.
        </p>
        {payState !== "idle" && (
          <div
            className={`mt-4 glass p-3 text-sm ${payState === "paid" ? "text-gold2" : payState === "failed" ? "text-rose-200" : "text-cream"}`}
            role="status"
          >
            <div className="font-display text-2xl">{COPY[payState]}</div>
            {payNote && <p className="mt-1 text-cream/75">{payNote}</p>}
          </div>
        )}
        {starsNote && (
          <div className="mt-4 glass p-3 text-sm text-cream" role="status">
            {starsNote}
          </div>
        )}
        {user?.premium && (
          <div className="mt-4 glass p-3 text-sm text-gold2">
            {premiumStatusLine(user)}
          </div>
        )}
        <div className="mt-5 grid gap-3">
          <Plan
            active={plan === "month"}
            title="Месяц"
            price={<StarsAmount state={starsPricesState} value={starsPrices?.month} />}
            note="автопродление, отмена в любой момент"
            sub="Подписка Telegram Stars"
            onClick={() => setPlan("month")}
          />
          <Plan
            active={plan === "year"}
            title="Год"
            price={<StarsAmount state={starsPricesState} value={starsPrices?.year} />}
            note="разовая оплата, без автопродления"
            sub={starsPrices?.month && starsPrices?.year ? `Как ${Math.round(starsPrices.year / starsPrices.month)} месяцев вместо 12` : undefined}
            badge={saving > 0 ? `Выгоднее на ${saving}%` : undefined}
            onClick={() => setPlan("year")}
          />
        </div>
        <div className="glass mt-5 p-4">
          <ul className="space-y-2 text-sm text-cream">
            <li>Все испытания текущих глав, без счётчика на день.</li>
            <li>Живой разговор в кафе, аэропорту и на собеседовании.</li>
            <li>Спутник, серия и сюжет остаются с тобой.</li>
            <li>Наряды Premium в гардеробе: плащ, корона, фонарь.</li>
          </ul>
          <div className="mt-6">
            <GoldButton onClick={() => void payStars()} disabled={busy}>
              {checking ? "Проверяем оплату…" : "★  Оплатить звёздами"}
            </GoldButton>
          </div>
          <div className="mt-4 text-center">
            <button
              type="button"
              className="text-[13px] text-cream/85 underline underline-offset-2"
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
          <p className="mt-3 text-center text-[11px] text-cream/80">
            <button type="button" className="underline" onClick={() => openBotCommand(config?.bot_username, "terms")}>Условия</button>
            {" · "}
            <button type="button" className="underline" onClick={() => openBotCommand(config?.bot_username, "paysupport")}>Поддержка оплаты</button>
          </p>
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
      {value} <span className="text-[#f5c451]">★</span>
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
    <button onClick={onClick} className={`glass relative p-4 text-left ${active ? "border-gold" : "opacity-80"}`}>
      {badge && (
        <span className="absolute -top-2.5 right-3 rounded-full bg-gold px-2.5 py-0.5 text-[11px] font-extrabold text-ink">
          {badge}
        </span>
      )}
      <div className="flex items-center gap-3">
        <span
          className={`grid h-5 w-5 shrink-0 place-items-center rounded-full ${active ? "shadow-[inset_0_0_0_2px_#e7c98a]" : "shadow-[inset_0_0_0_2px_rgba(246,239,226,0.35)]"}`}
          aria-hidden
        >
          {active && <span className="h-2.5 w-2.5 rounded-full bg-gold" />}
        </span>
        <div className="min-w-0 flex-1 font-display text-3xl leading-none">{title}</div>
        <div className="font-display text-3xl leading-none text-gold2">{price}</div>
      </div>
      <div className="mt-1 pl-8 text-xs text-cream/65">{note}</div>
      {sub && <div className="mt-0.5 pl-8 text-xs font-semibold text-gold2">{sub}</div>}
    </button>
  );
}
