import { useState } from "react";
import { Link } from "react-router-dom";
import { openLegal } from "./LegalScreen";
import { Companion } from "../components/Companion";
import { MuteButton } from "../components/Shell";
import { Atmosphere } from "../components/World";
import { premiumStatusLine } from "../lib/premium";
import { StarsPayActions, StarsPlanTiles, useStarsCheckout, useStarsPrices } from "../components/StarsCheckout";
import type { StarsPlan } from "../lib/stars";
import { useApp } from "../state";
import type { MascotId } from "../types";

export function ProfileScreen() {
  const { user } = useApp();
  const [plan, setPlan] = useState<StarsPlan>("year");
  const { starsPrices, starsPricesState } = useStarsPrices();
  const { busy, starsNote, checking, pay, payStars } = useStarsCheckout(plan);
  if (!user) return null;
  const mascot = (user.mascot || "parrot") as MascotId;
  const ratio = user.level_goal ? Math.min(100, (user.level_xp / user.level_goal) * 100) : 0;
  return (
    <Atmosphere language={user.language}>
      <div className="px-4 pb-28 pt-[max(18px,env(safe-area-inset-top))]">
        <div className="glass flex items-center gap-3 p-4">
          <div className="h-24 w-24">
            <Companion mascot={mascot} pose="celebrate" outfit={user.outfit} pet={user.pet?.code} tint={user.look?.tint} />
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex items-center justify-between gap-2">
              <div className="font-display text-3xl leading-none">{user.name}</div>
              <MuteButton />
            </div>
            <div className="mt-1 text-sm text-gold2">{user.mascot_name} · {user.language_name}</div>
            {user.public_id && <div className="mt-1 text-[11px] text-cream/60">Аккаунт {user.public_id}</div>}
            {user.pet && <div className="mt-1 text-[11px] text-cream/70">Питомец: {user.pet.title}{user.look?.name ? ` · ${user.look.name}` : ""}</div>}
            <div className="mt-2 text-xs text-cream/70">Уровень {user.level}</div>
            <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-white/10">
              <div className="h-full bg-gradient-to-r from-[#f6e6bf] to-[#b8893e]" style={{ width: `${ratio}%` }} />
            </div>
            <div className="mt-1 text-[11px] text-cream/55">{user.level_xp} / {user.level_goal} XP</div>
          </div>
        </div>
        {user.premium ? (
          <div className="mt-3 glass border border-[#e7c98a] p-4">
            <div className="font-display text-3xl leading-tight text-gold2">
              {premiumStatusLine(user)}
            </div>
            <p className="mt-2 text-sm text-cream/75">Уроки, подсказки и звонки без дневного потолка.</p>
            <Link to="/premium" className="mt-3 inline-block text-sm text-gold2 underline">Продлить</Link>
          </div>
        ) : (
          <div className="mt-3 glass border border-[#e7c98a] p-4">
            <div className="font-display text-3xl leading-tight">Купить Premium</div>
            <ul className="mt-3 space-y-1 text-sm text-cream/80">
              <li>Уроки и разговоры без дневного лимита</li>
              <li>10 подсказок в день и 15 минут звонка</li>
              <li>Плащ, корона и фонарь в гардеробе</li>
            </ul>
            {starsNote && (
              <div className="mt-3 text-sm text-cream" role="status">
                {starsNote}
              </div>
            )}
            <div className="mt-5">
              <StarsPlanTiles plan={plan} onPlan={setPlan} starsPrices={starsPrices} starsPricesState={starsPricesState} />
            </div>
            <StarsPayActions
              busy={busy}
              checking={checking}
              onStars={() => void payStars()}
              onCard={() => void pay()}
            />
          </div>
        )}
        <div className="mt-3 grid grid-cols-2 gap-2">
          <Link className="gold-btn grid h-11 place-items-center text-sm" to="/shop">Гардероб</Link>
          <Link className="choice-btn grid place-items-center text-sm" to="/creator">Образ</Link>
          <Link className="choice-btn grid place-items-center py-3 text-sm" to="/words">Мои слова</Link>
          <Link className="choice-btn grid place-items-center py-3 text-sm" to="/league">Лига</Link>
          <Link className="choice-btn grid place-items-center py-3 text-sm" to="/duel">Дуэль</Link>
          <Link className="choice-btn grid place-items-center py-3 text-sm" to="/chest">Сундук</Link>
          <Link className="choice-btn col-span-2 grid place-items-center py-3 text-sm" to="/certificate">Грамота</Link>
        </div>
        <div className="mt-3 grid grid-cols-3 gap-2 text-center">
          <Stat label="Серия" value={`🔥 ${user.streak}`} />
          <Stat label="Опыт" value={`${user.xp}`} />
          <Stat label="Минуты" value={`${user.usage.studied_minutes}`} />
        </div>
        <div className="mt-3 grid grid-cols-2 gap-2">
          <Link className="glass p-3" to="/friends">Друзья и ссылка</Link>
          <Link className="glass p-3" to="/board">Рейтинг</Link>
          <Link className="glass p-3" to="/settings">Напоминания</Link>
          <Link className="glass p-3" to="/quests">Квесты дня</Link>
        </div>
        {user.access && (
          <Link className="gold-btn mt-4 grid h-11 place-items-center text-sm" to="/admin">Админ-панель</Link>
        )}
        <div className="mt-4 flex flex-wrap gap-x-4 gap-y-1 text-xs text-cream/60">
          <button type="button" className="underline" onClick={() => openLegal("/pricing")}>Тарифы</button>
          <button type="button" className="underline" onClick={() => openLegal("/privacy")}>Политика</button>
          <button type="button" className="underline" onClick={() => openLegal("/terms")}>Соглашение</button>
          <button type="button" className="underline" onClick={() => openLegal("/support")}>Поддержка</button>
        </div>
        <h2 className="mt-6 font-display text-3xl">Знаки пути</h2>
        <div className="mt-3 grid grid-cols-2 gap-2 pb-4">
          {user.achievements.map((item) => (
            <article key={item.code} className={`glass p-3 ${item.unlocked ? "" : "opacity-45"}`}>
              <div className="text-gold2">{item.unlocked ? "✦" : "·"}</div>
              <div className="mt-1 font-medium">{item.title}</div>
              <div className="text-xs text-cream/65">{item.text}</div>
            </article>
          ))}
        </div>
      </div>
    </Atmosphere>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="glass py-3">
      <div className="font-sans text-2xl font-semibold text-gold2">{value}</div>
      <div className="text-[11px] uppercase tracking-[0.14em] text-cream/55">{label}</div>
    </div>
  );
}
