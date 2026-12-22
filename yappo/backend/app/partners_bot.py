"""Partner Telegram bot: cabinet link, notify bind, sale notes."""

import logging

from aiogram import Bot, Dispatcher, F, Router
from aiogram.filters import Command, CommandObject, CommandStart
from aiogram.types import BotCommand, CallbackQuery, InlineKeyboardButton, InlineKeyboardMarkup, Message, WebAppInfo

from app.config import get_settings
from app import db as database

logger = logging.getLogger("yappo.partners_bot")
router = Router()
_bot: Bot | None = None
_dp: Dispatcher | None = None

PARTNER_COMMANDS = [
    BotCommand(command="start", description="Кабинет партнёра"),
    BotCommand(command="help", description="Как пользоваться"),
]

GREETING = (
    "Добро пожаловать в Yappo Partners!\n\n"
    "• 50% со всех оплат и продлений навсегда\n"
    "• свой именной промокод с подарками для подписчиков\n"
    "• выплаты от 1 000 ₽ на карту, СБП или USDT TON + уведомления о каждой покупке прямо сюда"
)
HELP = (
    "Как начать\n\n"
    "1. Регистрация за 1 минуту — откройте кабинет, укажите почту или телефон и пароль.\n"
    "2. Придумайте свой промокод и возьмите готовую ссылку, посты и баннеры в «Промо-материалах».\n"
    "3. Поделитесь с аудиторией — человек закрепляется за вами навсегда.\n"
    "4. 50% со всех оплат и продлений. Удержание 14 дней, вывод от 1 000 ₽ на карту, СБП или USDT TON."
)
PROMO_PRIZES = (
    "Промокоды и призы\n\n"
    "Код вы придумываете сами: 4–16 символов, латиница, цифры, _ или -. "
    "Подписчик вводит его в приложении или командой /promo КОД у учебного бота.\n\n"
    "Подарок зависит от охвата канала:\n"
    "• до 10k — +100 монет\n"
    "• 10k–50k — +200 монет и эксклюзивная вещь\n"
    "• 50k–200k — +350 монет, редкий сет и 3 дня Premium\n"
    "• 200k+ — +500 монет и секретный персонаж"
)
GUIDE_CB = "partners:guide"
PROMO_CB = "partners:promo"


def app_base() -> str:
    settings = get_settings()
    return (settings.app_base_url or settings.public_base_url or settings.webapp_url or "").strip().rstrip("/")


def webhook_base() -> str:
    settings = get_settings()
    return (settings.webhook_base_url or settings.public_base_url or "").strip().rstrip("/")


def cabinet_url() -> str:
    base = app_base()
    if base.startswith("http"):
        return f"{base}/partners"
    return "https://yappo-8jvt.onrender.com/partners"


def _cabinet_button() -> InlineKeyboardButton:
    url = cabinet_url()
    if url.startswith("https://"):
        return InlineKeyboardButton(text="🚀 Открыть кабинет 50%", web_app=WebAppInfo(url=url))
    href = url if url.startswith("http") else "https://yappo-8jvt.onrender.com/partners"
    return InlineKeyboardButton(text="🚀 Открыть кабинет 50%", url=href)


def cabinet_keyboard() -> InlineKeyboardMarkup:
    return InlineKeyboardMarkup(inline_keyboard=[
        [_cabinet_button()],
        [InlineKeyboardButton(text="📖 Инструкция: как начать", callback_data=GUIDE_CB)],
        [InlineKeyboardButton(text="🎁 Промокоды и призы", callback_data=PROMO_CB)],
    ])


def menu_button():
    from aiogram.types import MenuButtonWebApp

    url = cabinet_url()
    if not url.startswith("https://"):
        return None
    return MenuButtonWebApp(text="Кабинет", web_app=WebAppInfo(url=url))


def get_partners_bot() -> Bot:
    global _bot
    if _bot is None:
        token = get_settings().partners_bot_token
        if not token:
            raise RuntimeError("PARTNERS_BOT_TOKEN не задан")
        _bot = Bot(token=token)
    return _bot


def get_partners_dispatcher() -> Dispatcher:
    global _dp
    if _dp is None:
        dispatcher = Dispatcher()
        dispatcher.include_router(router)
        _dp = dispatcher
    return _dp


def reset_partners_bot() -> None:
    global _bot, _dp
    _bot = None
    _dp = None


def start_text(payload: str, chat_id: int) -> str:
    clean = (payload or "").strip()
    if not clean.startswith("pn_"):
        return GREETING
    if database.SessionLocal is None:
        return "Кабинет сейчас недоступен. Попробуйте позже."
    from app.partners import bind_notify_chat

    session = database.SessionLocal()
    try:
        return bind_notify_chat(session, clean[3:], chat_id)
    finally:
        session.close()


def callback_text(data: str) -> str:
    if data == GUIDE_CB:
        return HELP
    if data == PROMO_CB:
        return PROMO_PRIZES
    return ""


@router.message(CommandStart())
async def cmd_start(message: Message, command: CommandObject) -> None:
    text = start_text(command.args or "", message.chat.id)
    await message.answer(text, reply_markup=cabinet_keyboard())


@router.message(Command("help"))
async def cmd_help(message: Message) -> None:
    await message.answer(HELP, reply_markup=cabinet_keyboard())


@router.callback_query(F.data.in_({GUIDE_CB, PROMO_CB}))
async def partner_info_click(query: CallbackQuery) -> None:
    text = callback_text(query.data or "")
    await query.answer()
    if query.message is not None and text:
        await query.message.answer(text, reply_markup=cabinet_keyboard())
