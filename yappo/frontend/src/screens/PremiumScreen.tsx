import { useEffect, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { followCheckout, readInitData, syncBilling } from "../api";
import { botLink, premiumStatusLine } from "../lib/premium";
import { ConsentLine, openLegal } from "./LegalScreen";
import { Atmosphere, GoldButton } from "../components/World";
import { useApp } from "../state";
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
  const month = rub(config?.prices.month);
  const year = rub(config?.prices.year);
  const outside = (paidFlag === "1" || paidFlag === "0") && !readInitData();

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

  return (
    <Atmosphere language={user?.language || "world"} padNav={false}>
      <div className="min-h-dvh px-4 pb-8 pt-[max(18px,env(safe-area-inset-top))]">
        <button className="text-sm text-cream/75" onClick={() => navigate(-1)}>← назад</button>
        <div className="mt-6 text-[11px] uppercase tracking-[0.2em] text-gold2">Yappo Premium</div>
        <h1 className="max-w-sm font-display text-5xl leading-none">Путь без дневных врат.</h1>
        <p className="mt-3 max-w-sm text-sm leading-relaxed text-cream/75">
          Свободный путь — {config?.limits.lessons ?? 3} испытания в день и {config?.limits.chat ?? 5} сообщений собеседнику. Premium снимает оба предела и открывает плащ, корону и фонарь в гардеробе. Это разовая оплата периода, без автопродления. Карта или СБП через RollyPay. Доступ открывается сразу после подтверждённого платежа.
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
        {user?.premium && (
          <div className="mt-4 glass p-3 text-sm text-gold2">
            {premiumStatusLine(user)}
          </div>
        )}
        <div className="mt-5 grid gap-3">
          <Plan
            active={plan === "month"}
            title="Месяц"
            price={`${month} ₽`}
            note="30 дней"
            onClick={() => setPlan("month")}
          />
          <Plan
            active={plan === "year"}
            title="Год"
            price={`${year} ₽`}
            note="365 дней · спокойнее, чем двенадцать месяцев"
            onClick={() => setPlan("year")}
          />
        </div>
        <ul className="mt-5 space-y-2 text-sm text-cream/80">
          <li>Все испытания текущих глав, без счётчика на день.</li>
          <li>Живой разговор в кафе, аэропорту и на собеседовании.</li>
          <li>Спутник, серия и сюжет остаются с тобой.</li>
          <li>Наряды Premium в гардеробе: плащ, корона, фонарь.</li>
          <li>Карту обрабатывает RollyPay. Yappo её не хранит.</li>
        </ul>
        <div className="mt-6">
          <GoldButton onClick={pay} disabled={busy}>{busy ? "Создаём счёт…" : "Оплатить"}</GoldButton>
        </div>
        <ConsentLine />
        <p className="mt-3 text-center text-[11px] text-cream/55">
          <button type="button" className="underline" onClick={() => openLegal("/pricing")}>Тарифы</button>
          {" · "}
          <button type="button" className="underline" onClick={() => openLegal("/support")}>Поддержка</button>
        </p>
      </div>
    </Atmosphere>
  );
}

function rub(value?: string) {
  if (!value) return "—";
  const number = Number(value);
  return Number.isFinite(number) ? String(Math.round(number)) : value;
}

function Plan({
  active,
  title,
  price,
  note,
  onClick,
}: {
  active: boolean;
  title: string;
  price: string;
  note: string;
  onClick: () => void;
}) {
  return (
    <button onClick={onClick} className={`glass p-4 text-left ${active ? "border-gold" : "opacity-80"}`}>
      <div className="flex items-end justify-between">
        <div className="font-display text-3xl">{title}</div>
        <div className="font-display text-3xl text-gold2">{price}</div>
      </div>
      <div className="mt-1 text-xs text-cream/65">{note}</div>
    </button>
  );
}
