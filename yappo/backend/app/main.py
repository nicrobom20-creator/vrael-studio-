"""FastAPI app: Mini App API, Telegram webhook, RollyPay webhook."""

import asyncio
import json
import logging
from contextlib import asynccontextmanager
from datetime import datetime, timezone
from pathlib import Path

from fastapi import Depends, FastAPI, File, Form, HTTPException, Request, Response, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, RedirectResponse
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.admin_service import (
    Access,
    add_admin,
    delete_user,
    grant_premium,
    list_admins,
    list_payments,
    list_subscriptions,
    remove_admin,
    resolve_admin,
    search_users,
    set_can_invite,
    stats as admin_stats,
    user_card,
)
from app.config import get_settings
from app import db as database
from app.db import get_session, init_db
from app.models import Payment, User
from app.payments import apply_payment_event
from app.practice import grade_placement, placement_questions
from app.security import (
    read_session,
    signature_is_fresh,
    sign_session,
    telegram_webhook_ok,
    telegram_webhook_token,
    verify_rollypay_signature,
    verify_telegram_init_data,
)
from app.wardrobe import buy_boost, buy_item, claim_set, equip_item, shop_payload, unequip_slot
from app.certificate import certificate_payload
from app.chest import chest_status, open_chest
from app.duels import create_duel, join_duel, questions as duel_questions, shadow_duel, submit_duel
from app.league import league_payload
from app.words import due_words, grade_word, save_word
from app.games import finish_dialogue, finish_memory, scene_script
from app.review_games import finish_round, leaderboard as review_leaderboard, list_games, start_round
from app.services import (
    ServiceError,
    complete_lesson,
    complete_story,
    demo_telegram_id,
    get_or_create_user,
    leaderboard,
    lesson_payload,
    link_account,
    login_account,
    path_payload,
    public_payload,
    quests_payload,
    referrals_payload,
    register_account,
    scenes_for,
    send_chat,
    serialize_user,
    voice_turn,
    start_checkout,
    sync_checkout,
    start_trial,
    story_payload,
    spend_hint,
    _apply_profile,
)
from app.speech import transcribe

logger = logging.getLogger("yappo")


class TelegramAuthIn(BaseModel):
    init_data: str


class DemoAuthIn(BaseModel):
    device_id: str
    start_param: str = ""


class ProfileIn(BaseModel):
    language: str | None = None
    mascot: str | None = None
    daily_goal: int | None = None
    reminder_time: str | None = None
    timezone: str | None = None
    english_level: str | None = None
    study_goal: str | None = None
    languages: list[str] | None = None
    placement_level: str | None = None
    level_override: str | None = None
    kids_mode: bool | None = None
    look_name: str | None = None
    look_tint: str | None = None
    age_band: str | None = None
    consent_terms: bool | None = None
    consent_voice: bool | None = None
    reminders: bool | None = None


class AccountIn(BaseModel):
    email: str
    password: str
    name: str = ""


class LoginIn(BaseModel):
    email: str
    password: str


class PlacementIn(BaseModel):
    answers: dict[str, str] = Field(default_factory=dict)


class ShopIn(BaseModel):
    item_id: str = ""


class SlotIn(BaseModel):
    slot: str = ""


class GameFinishIn(BaseModel):
    round_id: str
    answers: dict = Field(default_factory=dict)
    elapsed_ms: int = 0


class WordIn(BaseModel):
    front: str
    back: str


class WordGradeIn(BaseModel):
    ok: bool = True


class DuelAnswers(BaseModel):
    answers: dict[str, str] = Field(default_factory=dict)


class DuelJoin(BaseModel):
    code: str


class CompleteIn(BaseModel):
    mistakes: int = 0
    combo: int = 0


class LessonNextIn(BaseModel):
    lesson_id: str = ""
    topic: str = ""


class LessonAnswerIn(BaseModel):
    lesson_id: str = ""
    step_id: str
    result: float = 0
    ms: int = 0
    error_type: str = ""
    hinted: bool = False


class CertIssueIn(BaseModel):
    level: str
    name: str = ""


class HintIn(BaseModel):
    lesson_id: str
    step_index: int = 0
    stage: int = 1


class ChatIn(BaseModel):
    scene: str
    text: str = ""
    history: list[dict] = Field(default_factory=list)
    hint_only: bool = False


class CallIn(BaseModel):
    scene: str
    text: str = ""
    history: list[dict] = Field(default_factory=list)


class CheckoutIn(BaseModel):
    plan: str


class StarsIn(BaseModel):
    plan: str


class DailyIn(BaseModel):
    answers: dict[str, str] = Field(default_factory=dict)


class PremiumGrantIn(BaseModel):
    days: int


class AdminIn(BaseModel):
    telegram_id: int
    username: str = ""
    can_invite: bool = False


def _raise(error: ServiceError) -> None:
    raise HTTPException(status_code=error.status, detail=error.detail)


def current_user(
    request: Request,
    session: Session = Depends(get_session),
) -> User:
    header = request.headers.get("authorization", "")
    token = header[7:].strip() if header.lower().startswith("bearer ") else ""
    user_id = read_session(token, get_settings().app_secret)
    if user_id is None:
        raise HTTPException(status_code=401, detail="Нужно войти")
    user = session.get(User, user_id)
    if user is None:
        raise HTTPException(status_code=401, detail="Нужно войти")
    return user


def _token(user: User) -> str:
    return sign_session(user.id, get_settings().app_secret)


def _cookie_secure() -> bool:
    return get_settings().public_base_url.strip().lower().startswith("https://")


def _set_partner_cookies(response: Response, raw: str, csrf: str) -> None:
    secure = _cookie_secure()
    max_age = int(get_settings().partner_session_days or 14) * 86400
    response.set_cookie("yappo_partner", raw, httponly=True, secure=secure, samesite="lax", max_age=max_age, path="/")
    response.set_cookie("yappo_partner_csrf", csrf, httponly=False, secure=secure, samesite="lax", max_age=max_age, path="/")


def _check_form_csrf(request: Request) -> None:
    cookie = request.cookies.get("yappo_form", "")
    header = request.headers.get("x-csrf-token", "")
    if not cookie or not header or cookie != header:
        raise HTTPException(status_code=403, detail="Обновите страницу и попробуйте ещё раз")


def current_partner(request: Request, session: Session = Depends(get_session)):
    from app.models import Partner
    from app.partner_auth import partner_from_token, session_csrf

    raw = request.cookies.get("yappo_partner", "")
    partner = partner_from_token(session, raw)
    if partner is None:
        raise HTTPException(status_code=401, detail="Нужно войти")
    if request.method not in {"GET", "HEAD", "OPTIONS"}:
        csrf = request.cookies.get("yappo_partner_csrf", "")
        header = request.headers.get("x-csrf-token", "")
        expected = session_csrf(session, raw)
        if not csrf or not header or csrf != header or csrf != expected:
            raise HTTPException(status_code=403, detail="Сессия устарела. Обновите страницу")
    return partner


def staff_user(
    user: User = Depends(current_user),
    session: Session = Depends(get_session),
) -> Access:
    access = resolve_admin(session, user.telegram_id or 0)
    if access is None:
        raise HTTPException(status_code=403, detail="Нет доступа")
    return access


async def _configure_bot() -> None:
    """Menu button opens the Mini App. Webhook mode registers /webhooks/telegram."""
    settings = get_settings()
    if not settings.bot_token:
        return
    try:
        from app.bot import get_bot

        bot = get_bot()
        from app.bot import menu_button

        url = settings.webapp_url.strip().rstrip("/")
        button = menu_button(url)
        if button is not None:
            await bot.set_chat_menu_button(menu_button=button)
        from app.bot import PUBLIC_COMMANDS, bot_description, bot_short_description

        try:
            await bot.set_my_commands(PUBLIC_COMMANDS)
        except Exception:
            logger.exception("bot commands")
        try:
            wanted = bot_description()
            current = await bot.get_my_description()
            if (getattr(current, "description", None) or "") != wanted:
                await bot.set_my_description(description=wanted)
        except Exception:
            logger.exception("bot description")
        try:
            wanted_short = bot_short_description()
            current_short = await bot.get_my_short_description()
            if (getattr(current_short, "short_description", None) or "") != wanted_short:
                await bot.set_my_short_description(short_description=wanted_short)
        except Exception:
            logger.exception("bot short description")
        public = settings.public_base_url.strip().rstrip("/")
        if settings.bot_mode == "webhook" and public.startswith("https://"):
            token = telegram_webhook_token(settings.app_secret, "bot")
            if not token:
                logger.error("telegram webhook left unset: APP_SECRET is missing")
            else:
                await bot.set_webhook(f"{public}/webhooks/telegram", secret_token=token)
                logger.info("telegram webhook set")
    except Exception:
        logger.exception("bot setup")


_admin_poll: asyncio.Task | None = None
_partners_poll: asyncio.Task | None = None


async def _configure_admin_bot() -> None:
    """Private admin bot. Webhook when the public URL is https, otherwise polling."""
    global _admin_poll
    settings = get_settings()
    if not settings.admin_bot_token or __import__("os").environ.get("YAPPO_TESTING"):
        return
    try:
        from app.admin_bot import ADMIN_COMMANDS, get_admin_bot, get_admin_dispatcher

        bot = get_admin_bot()
        await bot.set_my_commands(ADMIN_COMMANDS)
        from app.admin_bot import menu_button

        button = menu_button()
        if button is not None:
            await bot.set_chat_menu_button(menu_button=button)
        public = settings.public_base_url.strip().rstrip("/")
        if settings.bot_mode == "webhook" and public.startswith("https://"):
            token = telegram_webhook_token(settings.app_secret, "admin")
            if not token:
                logger.error("admin webhook left unset: APP_SECRET is missing")
                return
            await bot.set_webhook(f"{public}/admin-bot/webhook", secret_token=token)
            logger.info("admin webhook set")
            return
        await bot.delete_webhook(drop_pending_updates=False)

        async def _poll() -> None:
            try:
                await get_admin_dispatcher().start_polling(bot, handle_signals=False)
            except Exception:
                logger.exception("admin polling")

        _admin_poll = asyncio.create_task(_poll())
    except Exception:
        logger.exception("admin bot setup")


async def _configure_partners_bot() -> None:
    """Partner bot. Webhook when WEBHOOK_BASE_URL/PUBLIC_BASE_URL is https, otherwise polling."""
    global _partners_poll
    settings = get_settings()
    if not settings.partners_bot_token or __import__("os").environ.get("YAPPO_TESTING"):
        return
    try:
        from app.partners_bot import PARTNER_COMMANDS, get_partners_bot, get_partners_dispatcher, menu_button, webhook_base

        bot = get_partners_bot()
        await bot.set_my_commands(PARTNER_COMMANDS)
        button = menu_button()
        if button is not None:
            await bot.set_chat_menu_button(menu_button=button)
        public = webhook_base()
        if settings.bot_mode == "webhook" and public.startswith("https://"):
            token = telegram_webhook_token(settings.app_secret, "partners")
            if not token:
                logger.error("partners webhook left unset: APP_SECRET is missing")
                return
            await bot.set_webhook(f"{public}/partners-bot/webhook", secret_token=token)
            logger.info("partners webhook set")
            return
        await bot.delete_webhook(drop_pending_updates=False)

        async def _poll() -> None:
            try:
                await get_partners_dispatcher().start_polling(bot, handle_signals=False)
            except Exception:
                logger.exception("partners polling")

        _partners_poll = asyncio.create_task(_poll())
    except Exception:
        logger.exception("partners bot setup")


async def _reminder_loop(stop: asyncio.Event) -> None:
    """Send due reminders. The loop starts immediately, so a cold start still catches today's note."""
    from app.bot import dispatch_reminders, get_bot

    settings = get_settings()
    while not stop.is_set():
        if database.SessionLocal is not None and settings.bot_token:
            session = database.SessionLocal()
            try:
                await dispatch_reminders(get_bot(), session)
                from app.bot import dispatch_care

                await dispatch_care(get_bot(), session)
            except Exception:
                logger.exception("reminder loop")
            finally:
                session.close()
        try:
            await asyncio.wait_for(stop.wait(), timeout=settings.reminder_poll_seconds)
        except asyncio.TimeoutError:
            continue


async def _payment_loop(stop: asyncio.Event) -> None:
    """Reconcile fresh pending payments. One uvicorn worker on Render, so this loop is the only one."""
    import os
    from datetime import datetime

    from app import db as database
    from app.payments import pending_to_reconcile, reconcile_payment

    logger.info("payment reconcile loop started pid=%s", os.getpid())
    while not stop.is_set():
        if database.SessionLocal is not None:
            session = database.SessionLocal()
            try:
                due = pending_to_reconcile(session, datetime.utcnow())
                logger.info("payment reconcile tick pending=%s", len(due))
                for payment in due:
                    try:
                        await reconcile_payment(session, payment, get_settings())
                    except Exception:
                        logger.exception("payment reconcile failed payment_id=%s", payment.payment_id)
                        session.rollback()
            finally:
                session.close()
        try:
            await asyncio.wait_for(stop.wait(), timeout=60)
            return
        except asyncio.TimeoutError:
            continue


async def _premium_reminder_loop(stop: asyncio.Event) -> None:
    """Hourly check for the 3, 2, 1 day notes and the expiry-day note."""
    from datetime import datetime

    from app import db as database
    from app.bot import send_premium_reminder
    from app.premium_reminders import claim_reminder, due_reminders, release_reminder

    logger.info("premium reminder loop started")
    while not stop.is_set():
        if database.SessionLocal is not None:
            session = database.SessionLocal()
            try:
                now = datetime.utcnow()
                planned = due_reminders(session, now)
                logger.info("premium reminder tick due=%s", len(planned))
                for user, kind, text in planned:
                    if not claim_reminder(session, user, kind):
                        continue
                    outcome = await send_premium_reminder(user, text)
                    if outcome in {"error", "skip"}:
                        release_reminder(session, user, kind)
                    logger.info("premium reminder user=%s kind=%s result=%s", user.id, kind, outcome)
            except Exception:
                logger.exception("premium reminder loop")
                session.rollback()
            finally:
                session.close()
        try:
            await asyncio.wait_for(stop.wait(), timeout=3600)
            return
        except asyncio.TimeoutError:
            continue


@asynccontextmanager
async def lifespan(app: FastAPI):
    init_db()
    stop = asyncio.Event()
    task = None
    settings = get_settings()
    testing = __import__("os").environ.get("YAPPO_TESTING")
    if settings.bot_token and not testing:
        task = asyncio.create_task(_reminder_loop(stop))
        asyncio.create_task(_configure_bot())
    if not testing:
        asyncio.create_task(_configure_admin_bot())
        asyncio.create_task(_configure_partners_bot())
        asyncio.create_task(_payment_loop(stop))
        asyncio.create_task(_premium_reminder_loop(stop))
    yield
    stop.set()
    if task:
        task.cancel()
    if _admin_poll:
        _admin_poll.cancel()
    if _partners_poll:
        _partners_poll.cancel()


def _allowed_origins(settings) -> list[str]:
    from urllib.parse import urlparse

    origins = [
        "https://web.telegram.org",
        "https://webk.telegram.org",
        "https://webz.telegram.org",
    ]
    parsed = urlparse((settings.webapp_url or "").strip())
    if parsed.scheme in {"http", "https"} and parsed.netloc:
        origin = f"{parsed.scheme}://{parsed.netloc}"
        if origin not in origins:
            origins.append(origin)
    return origins


def create_app() -> FastAPI:
    settings = get_settings()
    app = FastAPI(
        title="Yappo",
        lifespan=lifespan,
        docs_url="/docs" if settings.expose_docs else None,
        redoc_url=None,
        openapi_url="/openapi.json" if settings.expose_docs else None,
    )
    app.add_middleware(
        CORSMiddleware,
        allow_origins=_allowed_origins(settings),
        allow_methods=["*"],
        allow_headers=["*"],
    )

    @app.get("/health")
    def health():
        return {"ok": True, "service": "yappo"}

    @app.get("/api/tts")
    async def tts_audio(request: Request, text: str = "", lang: str = "en"):
        from app import ratelimit
        from app.tts import audio_ready, ensure_audio

        ip = ratelimit.client_ip(request)
        user_id = ratelimit.session_user_id(request)
        if not ratelimit.limiter.allow(f"tts:{ip}", ratelimit.TTS_PER_MINUTE, 60):
            raise ratelimit.too_many(ratelimit.TOO_MANY_TTS)
        if user_id is not None and not ratelimit.limiter.allow(f"tts-user:{user_id}", ratelimit.TTS_PER_MINUTE, 60):
            raise ratelimit.too_many(ratelimit.TOO_MANY_TTS)
        clean = " ".join((text or "").split())
        if not clean:
            raise HTTPException(status_code=400, detail="Пустая фраза")
        if not audio_ready(clean, lang):
            if not ratelimit.limiter.allow(f"tts-new:{ip}", ratelimit.TTS_NEW_PER_MINUTE, 60):
                raise ratelimit.too_many(ratelimit.TOO_MANY_TTS)
            if user_id is not None and not ratelimit.limiter.allow(
                f"tts-new-user:{user_id}", ratelimit.TTS_NEW_PER_MINUTE, 60
            ):
                raise ratelimit.too_many(ratelimit.TOO_MANY_TTS)
        try:
            path = await ensure_audio(clean, lang)
        except Exception as error:
            logger.info("tts unavailable: %s", error)
            raise HTTPException(status_code=503, detail="Озвучка недоступна") from error
        return FileResponse(
            path,
            media_type="audio/mpeg",
            headers={"Cache-Control": "public, max-age=31536000, immutable"},
        )

    @app.api_route("/support", methods=["GET", "HEAD"], include_in_schema=False)
    def support_redirect():
        return RedirectResponse("https://t.me/vraelstudio", status_code=307)

    @app.get("/api/public")
    def public():
        return public_payload()

    @app.post("/api/auth/telegram")
    def auth_telegram(body: TelegramAuthIn, session: Session = Depends(get_session)):
        parsed = verify_telegram_init_data(body.init_data, settings.bot_token)
        if not parsed or not parsed["user"].get("id"):
            raise HTTPException(status_code=401, detail="Не удалось проверить Telegram")
        tg = parsed["user"]
        try:
            user, joined = get_or_create_user(
                session,
                int(tg["id"]),
                tg.get("username") or "",
                tg.get("first_name") or "",
                parsed.get("start_param") or "",
            )
            session.commit()
        except ServiceError as error:
            _raise(error)
        return {"token": _token(user), "referral_joined": joined, "user": serialize_user(session, user)}

    @app.post("/api/auth/admin")
    def auth_admin(body: TelegramAuthIn, session: Session = Depends(get_session)):
        """Mini App opened from the admin bot. initData may be signed by either bot."""
        from app.admin_service import resolve_admin

        live = get_settings()
        parsed = None
        for token in ((live.admin_bot_token or "").strip(), (live.bot_token or "").strip()):
            if not token:
                continue
            candidate = verify_telegram_init_data(body.init_data, token)
            if candidate and (candidate.get("user") or {}).get("id"):
                parsed = candidate
                break
        if parsed is None:
            raise HTTPException(status_code=401, detail="Не удалось проверить Telegram")
        tg = parsed["user"]
        if resolve_admin(session, int(tg["id"])) is None:
            raise HTTPException(status_code=403, detail="Нет доступа")
        try:
            user, joined = get_or_create_user(
                session,
                int(tg["id"]),
                tg.get("username") or "",
                tg.get("first_name") or "",
                "",
            )
            session.commit()
        except ServiceError as error:
            _raise(error)
        return {"token": _token(user), "referral_joined": joined, "user": serialize_user(session, user)}

    @app.post("/api/auth/demo")
    def auth_demo(body: DemoAuthIn, request: Request, session: Session = Depends(get_session)):
        from app import ratelimit

        if not ratelimit.limiter.allow(f"demo:{ratelimit.client_ip(request)}", ratelimit.DEMO_PER_MINUTE, 60):
            raise ratelimit.too_many(ratelimit.TOO_MANY_DEMO)
        if not settings.demo_mode and not settings.public_demo:
            raise HTTPException(status_code=404, detail="Демо-вход выключен")
        try:
            telegram_id = demo_telegram_id(body.device_id)
            user, joined = get_or_create_user(session, telegram_id, "", "Ученик", body.start_param)
            session.commit()
        except ServiceError as error:
            _raise(error)
        return {"token": _token(user), "referral_joined": joined, "user": serialize_user(session, user)}

    @app.post("/api/auth/register")
    def auth_register(body: AccountIn, request: Request, session: Session = Depends(get_session)):
        from app import ratelimit

        if not ratelimit.limiter.allow(f"register:{ratelimit.client_ip(request)}", ratelimit.REGISTER_PER_HOUR, 3600):
            raise ratelimit.too_many(ratelimit.TOO_MANY_REGISTER)
        try:
            user = register_account(session, body.email, body.password, body.name)
            session.commit()
        except ServiceError as error:
            _raise(error)
        return {"token": _token(user), "user": serialize_user(session, user)}

    @app.post("/api/auth/login")
    def auth_login(body: LoginIn, request: Request, session: Session = Depends(get_session)):
        from app import ratelimit

        email = (body.email or "").strip().lower()
        ip = ratelimit.client_ip(request)
        if ratelimit.limiter.login_blocked(email) or not ratelimit.limiter.allow(
            f"login:{ip}", ratelimit.LOGIN_PER_MINUTE, 60
        ):
            raise ratelimit.too_many(ratelimit.TOO_MANY_LOGIN)
        try:
            user = login_account(session, body.email, body.password)
            session.commit()
        except ServiceError as error:
            if error.status == 401:
                ratelimit.limiter.login_fail(email)
                if ratelimit.limiter.login_blocked(email):
                    raise ratelimit.too_many(ratelimit.TOO_MANY_LOGIN) from None
            _raise(error)
        ratelimit.limiter.login_ok(email)
        return {"token": _token(user), "user": serialize_user(session, user)}

    @app.post("/api/auth/link")
    def auth_link(body: AccountIn, user: User = Depends(current_user), session: Session = Depends(get_session)):
        try:
            link_account(session, user, body.email, body.password)
            session.commit()
        except ServiceError as error:
            _raise(error)
        return serialize_user(session, user)

    @app.get("/api/placement")
    def placement_get():
        return {"questions": placement_questions()}

    @app.post("/api/placement")
    def placement_post(body: PlacementIn, user: User = Depends(current_user), session: Session = Depends(get_session)):
        result = grade_placement(body.answers)
        user.placement_level = result["level"]
        from app.adaptive import ensure_ratings

        ensure_ratings(session, user)
        session.commit()
        return result

    @app.post("/api/trial")
    def trial(user: User = Depends(current_user), session: Session = Depends(get_session)):
        try:
            start_trial(session, user)
            session.commit()
        except ServiceError as error:
            _raise(error)
        return serialize_user(session, user)

    @app.get("/api/certificate")
    def certificate(user: User = Depends(current_user), session: Session = Depends(get_session)):
        payload = certificate_payload(session, user)
        from app.cefr_certs import list_certificates

        payload["cefr"] = list_certificates(session, user)
        session.commit()
        return payload

    @app.get("/api/level")
    def level_get(user: User = Depends(current_user), session: Session = Depends(get_session)):
        from app.adaptive import next_lesson_meta, rating_payload

        payload = rating_payload(session, user)
        payload["next"] = next_lesson_meta(session, user)
        session.commit()
        return payload

    @app.post("/api/lesson/next")
    def lesson_next(body: LessonNextIn, user: User = Depends(current_user), session: Session = Depends(get_session)):
        from app.adaptive import assemble_lesson, rating_payload
        from app.practice import shuffle_steps

        key = (body.lesson_id or "adaptive-next").strip()[:64] or "adaptive-next"
        assembled = assemble_lesson(session, user, key, topic=body.topic or None)
        session.commit()
        return {
            "id": key,
            "title": "Адаптивный урок",
            "skill": "adaptive",
            "xp": 12,
            "tts": "en-US",
            "language": user.language or "en",
            "band": assembled["cefr"],
            "cefr": assembled["cefr"],
            "badge": assembled["badge"],
            "hide_ru": assembled["hide_ru"],
            "adaptive": True,
            "steps": shuffle_steps(assembled["steps"]),
            "rating": rating_payload(session, user),
        }

    @app.post("/api/lesson/answer")
    def lesson_answer(body: LessonAnswerIn, user: User = Depends(current_user), session: Session = Depends(get_session)):
        from app.adaptive import record_answer

        result = record_answer(
            session,
            user,
            lesson_key=(body.lesson_id or "adaptive-next")[:64],
            step_id=body.step_id,
            result=body.result,
            ms=body.ms,
            error_type=body.error_type,
            hinted=body.hinted,
        )
        session.commit()
        return result

    @app.get("/api/certificates")
    def certificates_list(user: User = Depends(current_user), session: Session = Depends(get_session)):
        from app.cefr_certs import list_certificates

        payload = list_certificates(session, user)
        session.commit()
        return payload

    @app.post("/api/certificates/issue")
    def certificates_issue(body: CertIssueIn, user: User = Depends(current_user), session: Session = Depends(get_session)):
        from app.cefr_certs import issue_certificate

        try:
            payload = issue_certificate(session, user, body.level, body.name)
            session.commit()
        except ServiceError as error:
            _raise(error)
        return payload

    @app.get("/api/certificates/{code_or_id}")
    def certificates_verify(code_or_id: str, session: Session = Depends(get_session)):
        from app.cefr_certs import verify_certificate

        try:
            return verify_certificate(session, code_or_id)
        except ServiceError as error:
            _raise(error)

    @app.get("/api/chest")
    def chest_get(user: User = Depends(current_user)):
        return chest_status(user)

    @app.post("/api/chest")
    def chest_open(user: User = Depends(current_user), session: Session = Depends(get_session)):
        try:
            result = open_chest(session, user)
            session.commit()
        except ServiceError as error:
            _raise(error)
        result["user"] = serialize_user(session, user)
        return result

    @app.get("/api/duels/questions")
    def duel_rounds(user: User = Depends(current_user)):
        return {"questions": duel_questions()}

    @app.post("/api/duels")
    def duel_open(user: User = Depends(current_user), session: Session = Depends(get_session)):
        row = create_duel(session, user)
        session.commit()
        return {"code": row.code, "questions": duel_questions()}

    @app.post("/api/duels/join")
    def duel_join(body: DuelJoin, user: User = Depends(current_user), session: Session = Depends(get_session)):
        try:
            row = join_duel(session, user, body.code)
            session.commit()
        except ServiceError as error:
            _raise(error)
        return {"code": row.code, "questions": duel_questions()}

    @app.post("/api/duels/{code}/answers")
    def duel_answers(code: str, body: DuelAnswers, user: User = Depends(current_user), session: Session = Depends(get_session)):
        try:
            result = submit_duel(session, user, code, body.answers)
            session.commit()
        except ServiceError as error:
            _raise(error)
        result["user"] = serialize_user(session, user)
        return result

    @app.post("/api/duels/shadow")
    def duel_shadow(body: DuelAnswers, user: User = Depends(current_user), session: Session = Depends(get_session)):
        result = shadow_duel(session, user, body.answers)
        session.commit()
        result["user"] = serialize_user(session, user)
        return result

    @app.get("/api/league")
    def league(user: User = Depends(current_user), session: Session = Depends(get_session)):
        return league_payload(session, user)

    @app.get("/api/words")
    def words(user: User = Depends(current_user), session: Session = Depends(get_session)):
        return {"words": due_words(session, user)}

    @app.post("/api/words")
    def words_save(body: WordIn, user: User = Depends(current_user), session: Session = Depends(get_session)):
        try:
            card = save_word(session, user, body.front, body.back)
            session.commit()
        except ServiceError as error:
            _raise(error)
        return card

    @app.post("/api/words/{card_id}/grade")
    def words_grade(
        card_id: int,
        body: WordGradeIn,
        user: User = Depends(current_user),
        session: Session = Depends(get_session),
    ):
        try:
            card = grade_word(session, user, card_id, body.ok)
            session.commit()
        except ServiceError as error:
            _raise(error)
        return card

    @app.get("/api/shop")
    def shop(user: User = Depends(current_user), session: Session = Depends(get_session)):
        return shop_payload(session, user)

    @app.post("/api/shop/buy")
    def shop_buy(body: ShopIn, user: User = Depends(current_user), session: Session = Depends(get_session)):
        try:
            payload = buy_item(session, user, body.item_id)
            session.commit()
        except ServiceError as error:
            _raise(error)
        payload["user"] = serialize_user(session, user)
        return payload

    @app.post("/api/shop/boost")
    def shop_boost(body: ShopIn, user: User = Depends(current_user), session: Session = Depends(get_session)):
        try:
            payload = buy_boost(session, user, body.item_id)
            session.commit()
        except ServiceError as error:
            _raise(error)
        payload["user"] = serialize_user(session, user)
        return payload

    @app.post("/api/shop/equip")
    def shop_equip(body: ShopIn, user: User = Depends(current_user), session: Session = Depends(get_session)):
        try:
            payload = equip_item(session, user, body.item_id)
            session.commit()
        except ServiceError as error:
            _raise(error)
        payload["user"] = serialize_user(session, user)
        return payload

    @app.post("/api/shop/unequip")
    def shop_unequip(body: SlotIn, user: User = Depends(current_user), session: Session = Depends(get_session)):
        try:
            payload = unequip_slot(session, user, body.slot)
            session.commit()
        except ServiceError as error:
            _raise(error)
        payload["user"] = serialize_user(session, user)
        return payload

    @app.post("/api/shop/sets/{set_id}/claim")
    def shop_claim_set(set_id: str, user: User = Depends(current_user), session: Session = Depends(get_session)):
        try:
            payload = claim_set(session, user, set_id)
            session.commit()
        except ServiceError as error:
            _raise(error)
        payload["user"] = serialize_user(session, user)
        return payload

    @app.get("/api/me")
    def me(user: User = Depends(current_user), session: Session = Depends(get_session)):
        from app.services import grant_weekly_freeze

        if grant_weekly_freeze(user):
            session.commit()
        payload = serialize_user(session, user)
        session.commit()
        return payload

    @app.post("/api/onboarding")
    def onboarding(body: ProfileIn, user: User = Depends(current_user), session: Session = Depends(get_session)):
        try:
            _apply_profile(user, body.model_dump(), require=True, session=session)
            session.commit()
        except ServiceError as error:
            _raise(error)
        return serialize_user(session, user)

    @app.patch("/api/settings")
    def settings_patch(body: ProfileIn, user: User = Depends(current_user), session: Session = Depends(get_session)):
        try:
            _apply_profile(user, body.model_dump(exclude_unset=True), require=False, session=session)
            session.commit()
        except ServiceError as error:
            _raise(error)
        return serialize_user(session, user)

    @app.get("/api/path")
    def path(user: User = Depends(current_user), session: Session = Depends(get_session)):
        try:
            return path_payload(session, user)
        except ServiceError as error:
            _raise(error)

    @app.post("/api/hints")
    def hints(body: HintIn, user: User = Depends(current_user), session: Session = Depends(get_session)):
        try:
            return spend_hint(session, user, body.lesson_id, body.step_index, body.stage)
        except ServiceError as error:
            _raise(error)

    @app.post("/api/speech")
    async def speech(
        audio: UploadFile = File(...),
        lang: str = Form(""),
        user: User = Depends(current_user),
    ):
        raw = await audio.read()
        if len(raw) < 200 or len(raw) > 4_000_000:
            raise HTTPException(status_code=400, detail="Запись слишком короткая или длинная")
        try:
            text = await transcribe(raw, audio.filename or "phrase.webm", audio.content_type or "", lang)
        except ServiceError as error:
            _raise(error)
        return {"text": text}

    @app.get("/api/lessons/{lesson_id}")
    def lesson(lesson_id: str, user: User = Depends(current_user), session: Session = Depends(get_session)):
        try:
            return lesson_payload(session, user, lesson_id)
        except ServiceError as error:
            _raise(error)

    @app.post("/api/lessons/{lesson_id}/complete")
    def lesson_complete(
        lesson_id: str,
        body: CompleteIn,
        user: User = Depends(current_user),
        session: Session = Depends(get_session),
    ):
        try:
            return complete_lesson(session, user, lesson_id, body.mistakes, body.combo)
        except ServiceError as error:
            _raise(error)

    @app.get("/api/stories/{story_id}")
    def story(story_id: str, user: User = Depends(current_user), session: Session = Depends(get_session)):
        try:
            return story_payload(session, user, story_id)
        except ServiceError as error:
            _raise(error)

    @app.post("/api/stories/{story_id}/complete")
    def story_complete(story_id: str, user: User = Depends(current_user), session: Session = Depends(get_session)):
        try:
            return complete_story(session, user, story_id)
        except ServiceError as error:
            _raise(error)

    @app.get("/api/quests")
    def quests(user: User = Depends(current_user), session: Session = Depends(get_session)):
        try:
            return quests_payload(session, user)
        except ServiceError as error:
            _raise(error)

    @app.get("/api/scenes")
    def scenes(user: User = Depends(current_user)):
        if not user.language:
            raise HTTPException(status_code=400, detail="Сначала выбери язык")
        return {"scenes": scenes_for(user.language)}

    @app.post("/api/call")
    async def call(body: CallIn, user: User = Depends(current_user), session: Session = Depends(get_session)):
        try:
            return await voice_turn(session, user, scene=body.scene, text=body.text, history=body.history)
        except ServiceError as error:
            _raise(error)

    @app.post("/api/chat")
    async def chat(body: ChatIn, user: User = Depends(current_user), session: Session = Depends(get_session)):
        try:
            return await send_chat(
                session,
                user,
                scene=body.scene,
                text=body.text,
                history=body.history,
                hint_only=body.hint_only,
            )
        except ServiceError as error:
            _raise(error)

    @app.get("/api/leaderboard")
    def board(scope: str = "friends", user: User = Depends(current_user), session: Session = Depends(get_session)):
        return leaderboard(session, user, scope)

    @app.get("/api/referrals")
    def referrals(user: User = Depends(current_user), session: Session = Depends(get_session)):
        return referrals_payload(session, user)

    class MemoryIn(BaseModel):
        moves: int
        seconds: int
        pairs: int = 6

    class DialogueIn(BaseModel):
        scene_id: str
        picks: list[str] = Field(default_factory=list)

    @app.get("/api/games")
    def games(user: User = Depends(current_user), session: Session = Depends(get_session)):
        return list_games(session, user)

    @app.get("/api/games/leaderboard")
    def games_leaderboard(user: User = Depends(current_user), session: Session = Depends(get_session)):
        return review_leaderboard(session, user)

    @app.post("/api/games/{game_id}/start")
    def games_start(game_id: str, user: User = Depends(current_user), session: Session = Depends(get_session)):
        try:
            return start_round(session, user, game_id)
        except ServiceError as error:
            _raise(error)

    @app.post("/api/games/{game_id}/finish")
    def games_finish(game_id: str, body: GameFinishIn, user: User = Depends(current_user), session: Session = Depends(get_session)):
        try:
            return finish_round(session, user, game_id, body.round_id, body.answers, body.elapsed_ms)
        except ServiceError as error:
            _raise(error)

    @app.post("/api/games/memory")
    def games_memory(body: MemoryIn, user: User = Depends(current_user), session: Session = Depends(get_session)):
        try:
            return finish_memory(session, user, body.moves, body.seconds, body.pairs)
        except ServiceError as error:
            _raise(error)

    @app.get("/api/games/dialogue/{scene_id}")
    def games_dialogue_get(scene_id: str, user: User = Depends(current_user)):
        try:
            return scene_script(user, scene_id)
        except ServiceError as error:
            _raise(error)

    @app.post("/api/games/dialogue")
    def games_dialogue_post(body: DialogueIn, user: User = Depends(current_user), session: Session = Depends(get_session)):
        try:
            return finish_dialogue(session, user, body.scene_id, body.picks)
        except ServiceError as error:
            _raise(error)

    class SyncIn(BaseModel):
        order_id: str = ""

    @app.post("/api/billing/sync")
    async def billing_sync(body: SyncIn, user: User = Depends(current_user), session: Session = Depends(get_session)):
        return await sync_checkout(session, user, body.order_id)

    class MistakeIn(BaseModel):
        phrase: str = ""
        translation: str = ""
        ok: bool = True

    class GiftIn(BaseModel):
        code: str = ""

    @app.get("/api/pet")
    def pet_get(user: User = Depends(current_user), session: Session = Depends(get_session)):
        from app.engagement import pet_view
        from app.reminders import local_today

        pet = pet_view(user, local_today(user.timezone, datetime.now(timezone.utc)))
        session.commit()
        return {"pet": pet, "user": serialize_user(session, user)}

    @app.post("/api/pet/feed")
    def pet_feed(user: User = Depends(current_user), session: Session = Depends(get_session)):
        from app.engagement import feed_pet
        from app.reminders import local_today

        try:
            pet = feed_pet(user, local_today(user.timezone, datetime.now(timezone.utc)))
            session.commit()
        except ServiceError as error:
            _raise(error)
        return {"pet": pet, "user": serialize_user(session, user)}

    @app.get("/api/shield")
    def shield_get(user: User = Depends(current_user), session: Session = Depends(get_session)):
        from app.engagement import rescue_steps, shield_snapshot

        return {
            "shield": shield_snapshot(session, user, datetime.now(timezone.utc)),
            "lesson": rescue_steps(),
        }

    @app.post("/api/shield")
    def shield_buy(user: User = Depends(current_user), session: Session = Depends(get_session)):
        from app.engagement import buy_shield

        try:
            result = buy_shield(session, user)
        except ServiceError as error:
            _raise(error)
        result["user"] = serialize_user(session, user)
        return result

    @app.post("/api/rescue/complete")
    def rescue_complete(user: User = Depends(current_user), session: Session = Depends(get_session)):
        from app.clock import naive_utc
        from app.engagement import grant_cracker, in_rescue_window
        from app.reminders import local_today
        from app.services import _add_xp, _mark_studied

        now = datetime.now(timezone.utc)
        today = local_today(user.timezone, now)
        if user.last_study_date == today:
            return {"user": serialize_user(session, user), "saved": True}
        if not in_rescue_window(user, now):
            _raise(ServiceError(400, "Быстрый урок открыт в последние часы дня, когда серия вот-вот погаснет."))
        _mark_studied(user, naive_utc(now), today)
        _add_xp(session, user, 8, "rescue", naive_utc(now))
        grant_cracker(user, today)
        session.commit()
        return {"user": serialize_user(session, user), "saved": True, "xp": 8}

    @app.get("/api/mistakes")
    def mistakes_get(user: User = Depends(current_user), session: Session = Depends(get_session)):
        from app.engagement import mistake_tray

        return {"items": mistake_tray(session, user, 8)}

    @app.post("/api/mistakes")
    def mistakes_post(body: MistakeIn, user: User = Depends(current_user), session: Session = Depends(get_session)):
        from app.engagement import grade_mistake, note_mistake

        if body.phrase and body.ok is False:
            note_mistake(session, user, body.phrase, body.translation)
        elif body.phrase:
            grade_mistake(session, user, body.phrase, True)
        return {"ok": True}

    @app.post("/api/mistakes/grade")
    def mistakes_grade(body: MistakeIn, user: User = Depends(current_user), session: Session = Depends(get_session)):
        from app.engagement import grade_mistake

        grade_mistake(session, user, body.phrase, body.ok)
        return {"ok": True}

    @app.get("/api/subscription")
    def subscription_get(user: User = Depends(current_user), session: Session = Depends(get_session)):
        from app.engagement import subscription_view

        return subscription_view(session, user)

    @app.post("/api/subscription/cancel")
    async def subscription_cancel(user: User = Depends(current_user), session: Session = Depends(get_session)):
        from app.engagement import cancel_autorenew

        try:
            return await cancel_autorenew(session, user)
        except ServiceError as error:
            _raise(error)

    @app.get("/api/gifts")
    def gifts_mine(user: User = Depends(current_user), session: Session = Depends(get_session)):
        row = session.scalar(
            select(Payment)
            .where(Payment.user_id == user.id, Payment.plan == "gift")
            .order_by(Payment.id.desc())
        )
        settings = get_settings()
        username = (settings.bot_username or "YappoLang_Bot").lstrip("@")
        code = row.gift_code if row and row.status == "paid" else ""
        return {
            "status": row.status if row else "",
            "code": code,
            "claimed": bool(row and row.gift_claimed_by),
            "link": f"https://t.me/{username}?startapp=gift_{code}" if code else "",
        }

    @app.post("/api/gifts/claim")
    def gifts_claim(body: GiftIn, user: User = Depends(current_user), session: Session = Depends(get_session)):
        from app.engagement import claim_gift

        try:
            return claim_gift(session, user, body.code)
        except ServiceError as error:
            _raise(error)

    @app.post("/api/billing/checkout")
    async def checkout(body: CheckoutIn, user: User = Depends(current_user), session: Session = Depends(get_session)):
        try:
            return await start_checkout(session, user, body.plan)
        except ServiceError as error:
            _raise(error)

    @app.get("/api/payments/stars/prices")
    def stars_price_list():
        from app.stars import stars_prices

        return stars_prices()

    @app.post("/api/payments/stars/invoice")
    async def stars_invoice(body: StarsIn, user: User = Depends(current_user), session: Session = Depends(get_session)):
        from app.stars import create_stars_invoice

        try:
            link = await create_stars_invoice(session, user, body.plan)
        except ServiceError as error:
            _raise(error)
        return {"invoice_link": link}

    @app.get("/api/daily")
    def daily_get(user: User = Depends(current_user)):
        from app.daily import daily_payload

        try:
            return daily_payload(user)
        except ServiceError as error:
            _raise(error)

    @app.post("/api/daily/complete")
    def daily_complete(body: DailyIn, user: User = Depends(current_user), session: Session = Depends(get_session)):
        from app.daily import finish_daily

        try:
            return finish_daily(session, user, body.answers)
        except ServiceError as error:
            _raise(error)

    @app.post("/webhooks/rollypay")
    async def rollypay_webhook(request: Request, session: Session = Depends(get_session)):
        raw = await request.body()
        timestamp = request.headers.get("x-timestamp", "")
        signature = request.headers.get("x-signature", "")
        secret = settings.rollypay_signing_secret
        if not secret or not verify_rollypay_signature(raw, timestamp, signature, secret):
            raise HTTPException(status_code=403, detail="Invalid signature")
        if not signature_is_fresh(timestamp, max_age=settings.webhook_max_age_seconds):
            raise HTTPException(status_code=403, detail="Stale timestamp")
        try:
            event = json.loads(raw)
        except json.JSONDecodeError as exc:
            raise HTTPException(status_code=400, detail="Bad JSON") from exc
        if not isinstance(event, dict):
            raise HTTPException(status_code=400, detail="Bad JSON")
        order_id = str(event.get("order_id") or "")
        existing = session.scalar(select(Payment).where(Payment.order_id == order_id)) if order_id else None
        was_applied = bool(existing and existing.premium_applied)
        status = apply_payment_event(session, event)
        if status in {"ok", "duplicate", "ignored"}:
            session.commit()
            if status == "ok" and str(event.get("event_type") or "") == "payment.paid" and not was_applied and existing is not None:
                owner = session.get(User, existing.user_id)
                if owner is not None:
                    from app.bot import notify_premium_activated

                    await notify_premium_activated(owner)
            return {"ok": True, "status": status}
        session.rollback()
        if status == "unknown_order":
            raise HTTPException(status_code=404, detail=status)
        raise HTTPException(status_code=400, detail=status)

    @app.post("/webhooks/telegram")
    async def telegram_webhook(request: Request):
        if not settings.bot_token:
            raise HTTPException(status_code=503, detail="BOT_TOKEN не задан")
        if not telegram_webhook_ok(
            request.headers.get("x-telegram-bot-api-secret-token"),
            telegram_webhook_token(settings.app_secret, "bot"),
        ):
            raise HTTPException(status_code=403, detail="Invalid webhook")
        from aiogram.types import Update

        from app.bot import get_bot, get_dispatcher

        data = await request.json()
        refunded = ((data.get("message") or {}).get("refunded_payment")) or None
        if isinstance(refunded, dict) and refunded.get("telegram_payment_charge_id"):
            payer = ((data.get("message") or {}).get("from") or {}).get("id")
            if payer and database.SessionLocal is not None:
                refund_session = database.SessionLocal()
                try:
                    from app.stars import apply_stars_refund

                    apply_stars_refund(
                        refund_session,
                        charge_id=str(refunded["telegram_payment_charge_id"]),
                        telegram_id=int(payer),
                    )
                except Exception:
                    logger.exception("stars refund")
                finally:
                    refund_session.close()
        bot = get_bot()
        update = Update.model_validate(data, context={"bot": bot})
        from app.stars import bind_raw_update

        with bind_raw_update(data):
            await get_dispatcher().feed_update(bot, update)
        return {"ok": True}

    @app.get("/api/admin/stats")
    def admin_stats_route(access: Access = Depends(staff_user), session: Session = Depends(get_session)):
        return admin_stats(session)

    @app.get("/api/admin/stats/days")
    def admin_stats_days(access: Access = Depends(staff_user), session: Session = Depends(get_session)):
        from app.admin_service import signups_by_day

        return {"days": signups_by_day(session), "channel": get_settings().yappo_channel or "@yappolang"}

    @app.post("/api/admin/channel/preview")
    async def admin_channel_preview(
        text: str = Form(""),
        photo: UploadFile | None = File(None),
        access: Access = Depends(staff_user),
        session: Session = Depends(get_session),
    ):
        from app.admin_channel import deliver_post

        raw = await photo.read() if photo is not None else None
        try:
            return await deliver_post(
                session,
                telegram_id=access.telegram_id,
                text=text,
                photo=raw,
                filename=photo.filename if photo else "",
                preview=True,
            )
        except ServiceError as error:
            _raise(error)

    @app.post("/api/admin/channel/publish")
    async def admin_channel_publish(
        text: str = Form(""),
        photo: UploadFile | None = File(None),
        access: Access = Depends(staff_user),
        session: Session = Depends(get_session),
    ):
        from app.admin_channel import deliver_post

        raw = await photo.read() if photo is not None else None
        try:
            return await deliver_post(
                session,
                telegram_id=access.telegram_id,
                text=text,
                photo=raw,
                filename=photo.filename if photo else "",
                preview=False,
            )
        except ServiceError as error:
            _raise(error)

    @app.get("/api/admin/users")
    def admin_users(q: str = "", access: Access = Depends(staff_user), session: Session = Depends(get_session)):
        return {"users": [user_card(session, user) for user in search_users(session, q)]}

    @app.get("/api/admin/users/{user_id}")
    def admin_user(user_id: int, access: Access = Depends(staff_user), session: Session = Depends(get_session)):
        user = session.get(User, user_id)
        if user is None:
            raise HTTPException(status_code=404, detail="Пользователь не найден")
        return user_card(session, user)

    @app.post("/api/admin/users/{user_id}/premium")
    def admin_premium(
        user_id: int,
        body: PremiumGrantIn,
        access: Access = Depends(staff_user),
        session: Session = Depends(get_session),
    ):
        user = session.get(User, user_id)
        if user is None:
            raise HTTPException(status_code=404, detail="Пользователь не найден")
        try:
            grant_premium(session, user, body.days)
            session.commit()
        except ServiceError as error:
            _raise(error)
        return user_card(session, user)

    @app.delete("/api/admin/users/{user_id}")
    def admin_delete_user(user_id: int, access: Access = Depends(staff_user), session: Session = Depends(get_session)):
        try:
            delete_user(session, access, user_id)
            session.commit()
        except ServiceError as error:
            _raise(error)
        return {"ok": True}

    @app.get("/api/admin/subscriptions")
    def admin_subs(access: Access = Depends(staff_user), session: Session = Depends(get_session)):
        return {"subscriptions": list_subscriptions(session)}

    @app.get("/api/admin/payments")
    def admin_payments(access: Access = Depends(staff_user), session: Session = Depends(get_session)):
        return {"payments": list_payments(session)}

    @app.get("/api/admin/admins")
    def admin_list(access: Access = Depends(staff_user), session: Session = Depends(get_session)):
        return {"admins": list_admins(session)}

    @app.post("/api/admin/admins")
    def admin_add(body: AdminIn, access: Access = Depends(staff_user), session: Session = Depends(get_session)):
        try:
            row = add_admin(session, access, body.telegram_id, body.username, body.can_invite)
            session.commit()
        except ServiceError as error:
            _raise(error)
        return {"telegram_id": row.telegram_id, "can_invite": bool(row.can_invite)}

    @app.delete("/api/admin/admins/{telegram_id}")
    def admin_remove(telegram_id: int, access: Access = Depends(staff_user), session: Session = Depends(get_session)):
        try:
            remove_admin(session, access, telegram_id)
            session.commit()
        except ServiceError as error:
            _raise(error)
        return {"ok": True}

    @app.post("/api/admin/admins/{telegram_id}/invite")
    def admin_invite(telegram_id: int, access: Access = Depends(staff_user), session: Session = Depends(get_session)):
        try:
            row = set_can_invite(session, access, telegram_id, True)
            session.commit()
        except ServiceError as error:
            _raise(error)
        return {"telegram_id": row.telegram_id, "can_invite": bool(row.can_invite)}

    @app.post("/admin-bot/webhook")
    async def admin_webhook(request: Request):
        live = get_settings()
        if not live.admin_bot_token:
            raise HTTPException(status_code=503, detail="ADMIN_BOT_TOKEN не задан")
        if not telegram_webhook_ok(
            request.headers.get("x-telegram-bot-api-secret-token"),
            telegram_webhook_token(live.app_secret, "admin"),
        ):
            raise HTTPException(status_code=403, detail="Invalid webhook")
        try:
            payload = await request.json()
        except json.JSONDecodeError as exc:
            raise HTTPException(status_code=400, detail="Bad JSON") from exc
        from aiogram.types import Update

        from app.admin_bot import get_admin_bot, get_admin_dispatcher

        bot = get_admin_bot()
        update = Update.model_validate(payload, context={"bot": bot})
        await get_admin_dispatcher().feed_update(bot, update)
        return {"ok": True}

    @app.post("/partners-bot/webhook")
    async def partners_webhook(request: Request):
        live = get_settings()
        if not live.partners_bot_token:
            raise HTTPException(status_code=503, detail="PARTNERS_BOT_TOKEN не задан")
        if not telegram_webhook_ok(
            request.headers.get("x-telegram-bot-api-secret-token"),
            telegram_webhook_token(live.app_secret, "partners"),
        ):
            raise HTTPException(status_code=403, detail="Invalid webhook")
        try:
            payload = await request.json()
        except json.JSONDecodeError as exc:
            raise HTTPException(status_code=400, detail="Bad JSON") from exc
        from aiogram.types import Update

        from app.partners_bot import get_partners_bot, get_partners_dispatcher

        bot = get_partners_bot()
        update = Update.model_validate(payload, context={"bot": bot})
        await get_partners_dispatcher().feed_update(bot, update)
        return {"ok": True}

    class PartnerApplyIn(BaseModel):
        channel: str
        audience: int = 0

    class PartnerLinkIn(BaseModel):
        title: str = ""

    class PartnerPayIn(BaseModel):
        method: str
        requisites: str

    class PartnerPayoutIn(BaseModel):
        amount: str = ""

    class PartnerTokenIn(BaseModel):
        token: str

    @app.get("/api/partners/offer")
    def partners_offer(response: Response):
        import secrets

        from app.partners import public_offer

        token = secrets.token_urlsafe(24)
        response.set_cookie(
            "yappo_form",
            token,
            httponly=False,
            secure=_cookie_secure(),
            samesite="lax",
            max_age=3600,
            path="/",
        )
        payload = public_offer()
        payload["csrf"] = token
        payload["smtp"] = bool((get_settings().smtp_host or "").strip())
        return payload

    class PartnerRegisterIn(BaseModel):
        channel: str
        password: str
        email: str = ""
        phone: str = ""
        audience: int = 0

    class PartnerLoginIn(BaseModel):
        login: str
        password: str

    class PartnerCodeIn(BaseModel):
        code: str = ""
        login: str = ""
        password: str = ""

    @app.post("/api/partners/register")
    def partners_register(body: PartnerRegisterIn, request: Request, response: Response, session: Session = Depends(get_session)):
        from app.models import Partner
        from app.partner_auth import open_session, register_partner
        from app.ratelimit import client_ip, limiter

        _check_form_csrf(request)
        if not limiter.allow(f"partner-reg:{client_ip(request)}", 8, 3600):
            raise HTTPException(status_code=429, detail="Слишком много регистраций. Попробуйте позже")
        try:
            result = register_partner(
                session,
                channel=body.channel,
                password=body.password,
                email=body.email,
                phone=body.phone,
                audience=body.audience,
            )
            partner = session.get(Partner, result["partner_id"])
            raw, csrf = open_session(session, partner)
        except ServiceError as error:
            _raise(error)
        _set_partner_cookies(response, raw, csrf)
        result["csrf"] = csrf
        return result

    @app.post("/api/partners/login")
    def partners_login(body: PartnerLoginIn, request: Request, response: Response, session: Session = Depends(get_session)):
        from app.partner_auth import login_partner, open_session
        from app.ratelimit import client_ip, limiter

        _check_form_csrf(request)
        if not limiter.allow(f"partner-login:{client_ip(request)}", 10, 60):
            raise HTTPException(status_code=429, detail="Слишком много попыток входа. Подождите минуту")
        try:
            partner = login_partner(session, body.login, body.password)
            raw, csrf = open_session(session, partner)
        except ServiceError as error:
            _raise(error)
        _set_partner_cookies(response, raw, csrf)
        return {"ok": True, "csrf": csrf, "status": partner.status}

    @app.post("/api/partners/logout")
    def partners_logout(request: Request, response: Response, session: Session = Depends(get_session)):
        from app.partner_auth import drop_session, session_csrf

        raw = request.cookies.get("yappo_partner", "")
        if raw:
            csrf = request.cookies.get("yappo_partner_csrf", "")
            header = request.headers.get("x-csrf-token", "")
            expected = session_csrf(session, raw)
            if not csrf or not header or csrf != header or csrf != expected:
                raise HTTPException(status_code=403, detail="Сессия устарела. Обновите страницу")
        drop_session(session, raw)
        response.delete_cookie("yappo_partner", path="/")
        response.delete_cookie("yappo_partner_csrf", path="/")
        return {"ok": True}

    @app.post("/api/partners/verify-email")
    def partners_verify_email(body: PartnerCodeIn, partner=Depends(current_partner), session: Session = Depends(get_session)):
        from app.partner_auth import confirm_email

        try:
            confirm_email(session, partner, body.code)
        except ServiceError as error:
            _raise(error)
        return {"ok": True}

    @app.post("/api/partners/resend")
    def partners_resend(partner=Depends(current_partner), session: Session = Depends(get_session)):
        from app.partner_auth import phone_link, request_email_code

        if partner.email and not partner.email_verified:
            request_email_code(session, partner.email, "verify")
            return {"ok": True, "need": "email"}
        if partner.phone and not partner.phone_verified:
            return {"ok": True, "need": "phone", "link": phone_link(session, partner, "verify")}
        return {"ok": True}

    @app.post("/api/partners/password/forgot")
    def partners_forgot(body: PartnerCodeIn, request: Request, session: Session = Depends(get_session)):
        from app.models import Partner
        from app.partner_auth import normalize_phone, phone_link, request_email_code
        from app.ratelimit import client_ip, limiter

        _check_form_csrf(request)
        if not limiter.allow(f"partner-reset:{client_ip(request)}", 5, 3600):
            raise HTTPException(status_code=429, detail="Слишком много запросов. Попробуйте позже")
        login = (body.login or "").strip()
        if "@" in login:
            try:
                request_email_code(session, login, "reset")
            except ServiceError:
                return {"need": "email"}
            return {"need": "email"}
        try:
            phone = normalize_phone(login)
        except ServiceError:
            return {"need": "phone"}
        found = session.scalar(select(Partner).where(Partner.phone == phone))
        if found is None:
            return {"need": "phone"}
        return {"need": "phone", "link": phone_link(session, found, "reset")}

    @app.post("/api/partners/password/reset")
    def partners_reset(body: PartnerCodeIn, request: Request, session: Session = Depends(get_session)):
        from app.partner_auth import reset_with_code

        _check_form_csrf(request)
        try:
            reset_with_code(session, body.login, body.code, body.password)
        except ServiceError as error:
            _raise(error)
        return {"ok": True}

    @app.get("/api/partners/me")
    def partners_me(
        period: str = "half",
        partner=Depends(current_partner),
        session: Session = Depends(get_session),
    ):
        from app.partners import dashboard, partner_view

        user = session.get(User, partner.user_id)

        now = datetime.utcnow()
        if period == "month":
            start = now.replace(day=1, hour=0, minute=0, second=0, microsecond=0)
        elif now.day <= 15:
            start = now.replace(day=1, hour=0, minute=0, second=0, microsecond=0)
        else:
            start = now.replace(day=16, hour=0, minute=0, second=0, microsecond=0)
        if period == "month" or now.day > 15:
            month = start.month + 1
            year = start.year + (1 if month == 13 else 0)
            month = 1 if month == 13 else month
            end = start.replace(year=year, month=month, day=1)
        else:
            end = start.replace(day=16)
        try:
            if period == "card":
                return partner_view(session, user)
            return dashboard(session, user, start, end)
        except ServiceError as error:
            if error.status == 403:
                return partner_view(session, user)
            _raise(error)

    @app.post("/api/partners/apply")
    def partners_apply(body: PartnerApplyIn, partner=Depends(current_partner), session: Session = Depends(get_session)):
        from app.partners import apply_for_program, partner_view

        user = session.get(User, partner.user_id)

        try:
            apply_for_program(session, user, body.channel, body.audience)
        except ServiceError as error:
            _raise(error)
        return partner_view(session, user)

    @app.post("/api/partners/links")
    def partners_add_link(body: PartnerLinkIn, partner=Depends(current_partner), session: Session = Depends(get_session)):
        from app.partners import add_link, partner_view

        user = session.get(User, partner.user_id)

        try:
            add_link(session, user, body.title)
        except ServiceError as error:
            _raise(error)
        return partner_view(session, user)

    @app.post("/api/partners/requisites")
    def partners_requisites(body: PartnerPayIn, partner=Depends(current_partner), session: Session = Depends(get_session)):
        from app.partners import partner_view, save_requisites

        user = session.get(User, partner.user_id)

        try:
            save_requisites(session, user, body.method, body.requisites)
        except ServiceError as error:
            _raise(error)
        return partner_view(session, user)

    @app.get("/api/partners/payouts")
    def partners_payouts(partner=Depends(current_partner), session: Session = Depends(get_session)):
        from app.partners import partner_view, payout_history

        user = session.get(User, partner.user_id)

        return {"items": payout_history(session, user), "profile": partner_view(session, user)}

    @app.post("/api/partners/payouts")
    def partners_payout_request(body: PartnerPayoutIn, partner=Depends(current_partner), session: Session = Depends(get_session)):
        from app.partners import partner_view, payout_history, request_payout

        user = session.get(User, partner.user_id)

        try:
            request_payout(session, user, body.amount)
        except ServiceError as error:
            _raise(error)
        return {"items": payout_history(session, user), "profile": partner_view(session, user)}

    @app.get("/api/admin/partners")
    def admin_partners(_staff: Access = Depends(staff_user), session: Session = Depends(get_session)):
        from app.partners import admin_snapshot

        return admin_snapshot(session)

    @app.post("/api/admin/partners/{partner_id}/approve")
    def admin_partner_approve(partner_id: int, _staff: Access = Depends(staff_user), session: Session = Depends(get_session)):
        from app.partners import admin_snapshot, approve_partner

        try:
            approve_partner(session, partner_id)
        except ServiceError as error:
            _raise(error)
        return admin_snapshot(session)

    @app.post("/api/admin/partners/{partner_id}/reject")
    def admin_partner_reject(partner_id: int, _staff: Access = Depends(staff_user), session: Session = Depends(get_session)):
        from app.partners import admin_snapshot, reject_partner

        try:
            reject_partner(session, partner_id)
        except ServiceError as error:
            _raise(error)
        return admin_snapshot(session)

    @app.post("/api/admin/partner-payouts/{payout_id}/{action}")
    def admin_payout_action(
        payout_id: int,
        action: str,
        _staff: Access = Depends(staff_user),
        session: Session = Depends(get_session),
    ):
        from app.partners import admin_snapshot, set_payout_status

        status = {"approve": "approved", "reject": "rejected", "paid": "paid"}.get(action)
        if status is None:
            raise HTTPException(status_code=404, detail="Нет такого действия")
        try:
            set_payout_status(session, payout_id, status)
        except ServiceError as error:
            _raise(error)
        return admin_snapshot(session)

    class PromoCreateIn(BaseModel):
        code: str = ""

    class PromoActiveIn(BaseModel):
        active: bool = True

    class PromoRedeemIn(BaseModel):
        code: str = ""

    class PartnerNotifyIn(BaseModel):
        notify_sales: bool = True

    class AdminPromoIn(BaseModel):
        coins: int | None = None
        wardrobe_item_id: str | None = None
        wardrobe: list[str] | None = None
        secret_character_id: str | None = None
        mascot: str | None = None
        premium_days: int | None = None
        max_uses: int | None = None
        expires_at: str | None = None
        active: bool | None = None
        tier: str | None = None
        reward: dict | None = None

    class AdminTierIn(BaseModel):
        tier: str = ""
        audience_tier: str = ""

    @app.get("/api/partners/promo-codes")
    def partners_promo_list(partner=Depends(current_partner), session: Session = Depends(get_session)):
        from app.promo import list_partner_codes

        user = session.get(User, partner.user_id)
        try:
            return list_partner_codes(session, user)
        except ServiceError as error:
            _raise(error)

    @app.post("/api/partners/promo-codes")
    def partners_promo_create(body: PromoCreateIn, partner=Depends(current_partner), session: Session = Depends(get_session)):
        from app.promo import create_partner_code, list_partner_codes

        user = session.get(User, partner.user_id)
        try:
            create_partner_code(session, user, body.code)
            return list_partner_codes(session, user)
        except ServiceError as error:
            _raise(error)

    @app.patch("/api/partners/promo-codes/{code_id}")
    def partners_promo_patch(
        code_id: int,
        body: PromoActiveIn,
        partner=Depends(current_partner),
        session: Session = Depends(get_session),
    ):
        from app.promo import list_partner_codes, set_partner_code_active

        user = session.get(User, partner.user_id)
        try:
            set_partner_code_active(session, user, code_id, body.active)
            return list_partner_codes(session, user)
        except ServiceError as error:
            _raise(error)

    @app.get("/api/partners/analytics")
    def partners_analytics(days: int = 30, partner=Depends(current_partner), session: Session = Depends(get_session)):
        from app.partners import analytics

        user = session.get(User, partner.user_id)
        try:
            return analytics(session, user, days)
        except ServiceError as error:
            _raise(error)

    @app.post("/api/partners/notify-link")
    def partners_notify_link(partner=Depends(current_partner), session: Session = Depends(get_session)):
        from app.partners import issue_notify_link

        user = session.get(User, partner.user_id)
        try:
            return issue_notify_link(session, user)
        except ServiceError as error:
            _raise(error)

    @app.patch("/api/partners/notify")
    def partners_notify_toggle(body: PartnerNotifyIn, partner=Depends(current_partner), session: Session = Depends(get_session)):
        from app.partners import set_notify_sales

        user = session.get(User, partner.user_id)
        try:
            return set_notify_sales(session, user, body.notify_sales)
        except ServiceError as error:
            _raise(error)

    @app.post("/api/promo/redeem")
    def promo_redeem(body: PromoRedeemIn, request: Request, user: User = Depends(current_user), session: Session = Depends(get_session)):
        from app.promo import redeem_promo
        from app.ratelimit import limiter
        from app.services import serialize_user

        if not limiter.allow(f"promo:{user.id}", 5, 3600):
            raise HTTPException(status_code=429, detail="Слишком много попыток. Подождите час и попробуйте снова")
        try:
            result = redeem_promo(session, user, body.code)
        except ServiceError as error:
            _raise(error)
        result["user"] = serialize_user(session, user)
        return result

    @app.get("/api/admin/promo-codes")
    def admin_promo_codes(_staff: Access = Depends(staff_user), session: Session = Depends(get_session)):
        from app.promo import admin_list_codes

        return {"items": admin_list_codes(session)}

    @app.patch("/api/admin/promo-codes/{code_id}")
    def admin_promo_patch(
        code_id: int,
        body: AdminPromoIn,
        _staff: Access = Depends(staff_user),
        session: Session = Depends(get_session),
    ):
        from app.promo import admin_list_codes, admin_patch_code

        try:
            admin_patch_code(session, code_id, body.model_dump(exclude_unset=True))
        except ServiceError as error:
            _raise(error)
        return {"items": admin_list_codes(session)}

    @app.patch("/api/admin/partners/{partner_id}/tier")
    def admin_partner_tier(
        partner_id: int,
        body: AdminTierIn,
        _staff: Access = Depends(staff_user),
        session: Session = Depends(get_session),
    ):
        from app.partners import admin_snapshot
        from app.promo import admin_set_tier

        try:
            admin_set_tier(session, partner_id, body.tier or body.audience_tier)
        except ServiceError as error:
            _raise(error)
        return admin_snapshot(session)

    static_dir = settings.static_dir
    if static_dir and Path(static_dir).is_dir():
        root = Path(static_dir).resolve()

        asset_suffixes = {".riv", ".webp", ".png", ".jpg", ".jpeg", ".js", ".css", ".svg", ".map", ".json", ".woff", ".woff2"}

        @app.api_route("/{full_path:path}", methods=["GET", "HEAD"])
        def spa(full_path: str):
            candidate = (root / full_path).resolve()
            if candidate.is_file() and (candidate == root or root in candidate.parents):
                return FileResponse(candidate)
            if full_path.startswith("api/") or full_path.startswith("webhooks/") or full_path.startswith("admin-bot/") or full_path.startswith("partners-bot/"):
                raise HTTPException(status_code=404, detail="Not found")
            if Path(full_path).suffix.lower() in asset_suffixes:
                raise HTTPException(status_code=404, detail="Not found")
            index = root / "index.html"
            if index.is_file():
                return FileResponse(index)
            raise HTTPException(status_code=404, detail="Not found")

    return app


def configure_logging() -> None:
    """Uvicorn does not show INFO from app loggers unless they have their own handler."""
    for name, level in (("yappo", logging.INFO), ("aiogram", logging.WARNING)):
        log = logging.getLogger(name)
        log.setLevel(level)
        if not any(getattr(handler, "_yappo", False) for handler in log.handlers):
            handler = logging.StreamHandler()
            handler.setLevel(level)
            handler.setFormatter(logging.Formatter("%(levelname)s %(name)s %(message)s"))
            handler._yappo = True  # type: ignore[attr-defined]
            log.addHandler(handler)


configure_logging()
app = create_app()
