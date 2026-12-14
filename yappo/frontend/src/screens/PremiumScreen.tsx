import { useEffect, useState } from "react";
import { motion } from "framer-motion";
import { Sparkle, Star } from "../components/icons";
import { useNavigate, useSearchParams } from "react-router-dom";
import { readInitData, syncBilling } from "../api";
import { Companion } from "../components/Companion";
import { TopStats } from "../components/Shell";
import { Atmosphere } from "../components/World";
import { prefersReducedMotion } from "../lib/motion";
import { botLink, premiumStatusLine } from "../lib/premium";
import {
  StarsPayActions,
  StarsPlanTiles,
  useStarsCheckout,
  useStarsPrices,
} from "../components/StarsCheckout";
import type { StarsPlan } from "../lib/stars";
import { useApp } from "../state";
import type { MascotId } from "../types";

type PayState = "idle" | "waiting" | "paid" | "failed";

const COPY: Record<Exclude<PayState, "idle">, string> = {
  waiting: "Ожидаем оплату",
  paid: "Оплачено",
  failed: "Не прошло",
};

const PARROT_LINE = "Сниму дневной лимит? Пойдём дальше по тропе.";

export function PremiumScreen() {
  const { config, user, setUser } = useApp();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const paidFlag = params.get("paid");
  const [plan, setPlan] = useState<StarsPlan>("year");
  const [payState, setPayState] = useState<PayState>(paidFlag === "1" ? "waiting" : paidFlag === "0" ? "failed" : "idle");
  const [payNote, setPayNote] = useState("");
  const { starsPrices, starsPricesState } = useStarsPrices();
  const { busy, starsNote, checking, pay, payStars } = useStarsCheckout(plan);
  const outside = (paidFlag === "1" || paidFlag === "0") && !readInitData();
  const mascot = (user?.mascot || "parrot") as MascotId;
  const still = prefersReducedMotion();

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
            <StarsPlanTiles plan={plan} onPlan={setPlan} starsPrices={starsPrices} starsPricesState={starsPricesState} />
            <ul className="premium-benefits">
              <li>Все испытания текущих глав, без счётчика на день.</li>
              <li>Живой разговор в кафе, аэропорту и на собеседовании.</li>
              <li>Спутник, серия и сюжет остаются с тобой.</li>
              <li>Наряды Premium в гардеробе: плащ, корона, фонарь.</li>
            </ul>
            <StarsPayActions
              busy={busy}
              checking={checking}
              onStars={() => void payStars()}
              onCard={() => void pay()}
            />
          </div>
        </div>
      </div>
    </Atmosphere>
  );
}
