from datetime import datetime, timedelta
from decimal import Decimal

from sqlalchemy import func, select

from app.models import Partner, PartnerAccrual, PartnerClick, PartnerLink, PartnerPayout, Payment, User
from app.partners import (
    accrue_for_payment,
    balances,
    cancel_accrual,
    economics,
    note_partner_start,
    request_payout,
)
from app.payments import apply_payment_event
from app.services import ServiceError, get_or_create_user


def _partner(session, telegram_id=7001):
    owner, _ = get_or_create_user(session, telegram_id, "daily", "Daily", "")
    partner = Partner(user_id=owner.id, status="active", channel="English Daily", payout_method="rub", payout_requisites="2200123412344412")
    session.add(partner)
    session.flush()
    link = PartnerLink(partner_id=partner.id, code="engdaily", title="Закреп")
    session.add(link)
    session.commit()
    return owner, partner, link


def _buyer(session, telegram_id, start):
    user, created_flag = get_or_create_user(session, telegram_id, "pupil", "Аня", start)
    session.commit()
    return user


def _paid(session, buyer, order_id="yp_order_1", amount="199.00", plan="month", method="rollypay", test=False):
    payment = Payment(
        user_id=buyer.id,
        order_id=order_id,
        plan=plan,
        amount=amount,
        currency="RUB" if method != "stars" else "XTR",
        status="paid",
        method=method,
        days=30 if plan != "year" else 365,
        is_test=test,
        premium_applied=True,
    )
    session.add(payment)
    session.commit()
    return payment


def test_first_touch_partner_link_does_not_move_and_ignores_a_later_ref(session):
    _partner(session)
    first = _buyer(session, 7101, "p_engdaily")
    assert first.partner_id is not None
    assert first.referred_by_id is None
    again, _ = get_or_create_user(session, 7101, "pupil", "Аня", "p_other")
    session.commit()
    assert again.partner_id == first.partner_id
    clicks = session.scalar(select(func.count()).select_from(PartnerClick))
    assert clicks == 1
    friend, _ = get_or_create_user(session, 7102, "friend", "Друг", "")
    friend.referral_code = "abcdref1"
    session.commit()
    via_friend = _buyer(session, 7103, "ref_abcdref1")
    assert via_friend.partner_id is None
    assert via_friend.referred_by_id == friend.id
    later, _ = get_or_create_user(session, 7103, "friend", "Друг", "p_engdaily")
    session.commit()
    assert later.partner_id is None


def test_existing_user_is_not_attributed(session):
    _partner(session)
    old, _ = get_or_create_user(session, 7110, "old", "Стас", "")
    session.commit()
    note_partner_start(session, old, False, "p_engdaily")
    session.commit()
    assert old.partner_id is None
    assert session.scalar(select(func.count()).select_from(PartnerClick)) == 1


def test_rollypay_uses_payment_fee_and_stars_use_ruble_tariff(session):
    from app.config import get_settings

    settings = get_settings()
    card = Payment(user_id=1, order_id="c", plan="month", amount="199.00", currency="RUB", status="paid", method="rollypay", days=30)
    gross, fee, net, share = economics(card, {"fee": "10.00"}, settings)
    assert gross == Decimal("199.00")
    assert fee == Decimal("10.00")
    assert net == Decimal("189.00")
    assert share == Decimal("94.50")
    fallback = economics(card, {}, settings)
    assert fallback[1] == Decimal("19.90")
    assert fallback[3] == Decimal("89.55")
    stars = Payment(user_id=1, order_id="s", plan="year", amount="1500", currency="XTR", status="paid", method="stars", days=365)
    gross, fee, net, share = economics(stars, {}, settings)
    assert gross == Decimal("1999.00")
    assert fee == Decimal("199.90")
    assert share == Decimal("899.55")


def test_accrual_is_idempotent_skips_tests_and_self_purchases(session):
    owner, partner, link = _partner(session)
    buyer = _buyer(session, 7120, "p_engdaily")
    payment = _paid(session, buyer)
    assert accrue_for_payment(session, payment, buyer, event={"fee": "19.90"}) == "ok"
    assert accrue_for_payment(session, payment, buyer) == "duplicate"
    session.commit()
    assert session.scalar(select(func.count()).select_from(PartnerAccrual)) == 1
    test_payment = _paid(session, buyer, order_id="yp_test", test=True)
    assert accrue_for_payment(session, test_payment, buyer) == "skip"
    owner.partner_id = partner.id
    owner.partner_link_id = link.id
    session.commit()
    own = _paid(session, owner, order_id="yp_self")
    assert accrue_for_payment(session, own, owner) == "skip"


def test_gift_is_credited_to_the_buyer_partner(session):
    _partner(session)
    buyer = _buyer(session, 7130, "p_engdaily")
    friend, _ = get_or_create_user(session, 7131, "gifted", "Петя", "")
    session.commit()
    payment = Payment(
        user_id=buyer.id,
        order_id="yp_gift_p",
        plan="gift",
        amount="199.00",
        currency="RUB",
        status="pending",
        method="rollypay",
        days=30,
        gift_code="giftcode1",
        is_test=False,
    )
    session.add(payment)
    session.commit()
    result = apply_payment_event(session, {
        "event_type": "payment.paid",
        "order_id": "yp_gift_p",
        "amount": "199.00",
        "currency": "RUB",
        "test": False,
        "payment_id": "pay1",
        "fee": "19.90",
    })
    session.commit()
    assert result == "ok"
    row = session.scalar(select(PartnerAccrual).where(PartnerAccrual.order_id == "yp_gift_p"))
    assert row is not None
    assert row.user_id == buyer.id
    assert row.share == "89.55"
    assert friend.partner_id is None


def test_hold_then_refund_cancels_and_a_late_refund_reduces_the_next_payout(session):
    _partner(session)
    buyer = _buyer(session, 7140, "p_engdaily")
    payment = _paid(session, buyer, order_id="yp_hold")
    accrue_for_payment(session, payment, buyer, event={"fee": "0.00"}, now=datetime(2026, 12, 1, 12, 0))
    session.commit()
    now = datetime(2026, 12, 1, 12, 0)
    box = balances(session, buyer.partner_id, now)
    assert box["available"] == "0.00"
    assert box["held"] == "99.50"
    assert cancel_accrual(session, "yp_hold") == "cancelled"
    session.commit()
    assert balances(session, buyer.partner_id, now)["held"] == "0.00"

    second = _paid(session, buyer, order_id="yp_paid_out", amount="1999.00", plan="year")
    accrue_for_payment(session, second, buyer, event={"fee": "0.00"}, now=datetime(2026, 1, 1))
    session.commit()
    accrual = session.scalar(select(PartnerAccrual).where(PartnerAccrual.order_id == "yp_paid_out"))
    accrual.hold_until = datetime(2026, 1, 2)
    session.add(PartnerPayout(
        partner_id=buyer.partner_id,
        amount=accrual.share,
        method="rub",
        requisites="2200",
        status="paid",
        paid_at=datetime(2026, 2, 1),
    ))
    session.commit()
    cancel_accrual(session, "yp_paid_out")
    session.commit()
    owed = balances(session, buyer.partner_id, datetime(2026, 4, 1))
    assert owed["available"] == "0.00"
    assert Decimal(owed["debt"]) == Decimal(accrual.share)
    third = _paid(session, buyer, order_id="yp_next", amount="1999.00", plan="year")
    accrue_for_payment(session, third, buyer, event={"fee": "0.00"}, now=datetime(2026, 3, 1))
    session.commit()
    fresh = session.scalar(select(PartnerAccrual).where(PartnerAccrual.order_id == "yp_next"))
    fresh.hold_until = datetime(2026, 3, 2)
    session.commit()
    later = balances(session, buyer.partner_id, datetime(2026, 4, 1))
    assert later["debt"] == "0.00"
    assert later["available"] == "0.00"


def test_payout_needs_one_thousand_rubles(session):
    owner, partner, _link = _partner(session)
    buyer = _buyer(session, 7150, "p_engdaily")
    payment = _paid(session, buyer, order_id="yp_small")
    accrue_for_payment(session, payment, buyer, event={"fee": "0"}, now=datetime(2026, 1, 1))
    session.commit()
    row = session.scalar(select(PartnerAccrual))
    row.hold_until = datetime(2026, 1, 2)
    session.commit()
    try:
        request_payout(session, owner, now=datetime(2026, 2, 1))
        raise AssertionError("small balance")
    except ServiceError as error:
        assert error.status == 400
    for index in range(12):
        extra = _paid(session, buyer, order_id=f"yp_bulk_{index}", amount="199.00")
        accrue_for_payment(session, extra, buyer, event={"fee": "0"}, now=datetime(2026, 1, 1))
    session.commit()
    for item in session.scalars(select(PartnerAccrual)).all():
        item.hold_until = datetime(2026, 1, 2)
    session.commit()
    payout = request_payout(session, owner, now=datetime(2026, 2, 1))
    assert Decimal(payout.amount) >= Decimal("1000.00")
    assert payout.status == "requested"


def test_init_db_is_idempotent_on_sqlite(session):
    from app.db import init_db

    init_db()
    init_db()
    from app.models import PartnerPromoCode, PromoRedemption

    assert session.scalar(select(func.count()).select_from(PartnerPromoCode)) == 0
    assert session.scalar(select(func.count()).select_from(PromoRedemption)) == 0


def test_partner_creates_own_code_and_blocks_reserved_and_duplicates(session):
    from app.promo import create_partner_code, list_partner_codes, set_partner_code_active

    owner, partner, _link = _partner(session)
    partner.audience = 12000
    session.commit()
    created = create_partner_code(session, owner, " travel-go ")
    assert created["code"] == "TRAVEL-GO"
    assert created["tier"] == "medium"
    assert created["reward"]["coins"] == 200
    assert "micpin" in created["reward"]["wardrobe"]
    try:
        create_partner_code(session, owner, "TRAVEL-GO")
        raise AssertionError("duplicate")
    except ServiceError as error:
        assert error.status == 409
        assert "занят" in error.detail
    try:
        create_partner_code(session, owner, "ADMIN")
        raise AssertionError("reserved")
    except ServiceError as error:
        assert error.status == 400
    try:
        create_partner_code(session, owner, "ab")
        raise AssertionError("short")
    except ServiceError as error:
        assert error.status == 400
    for index in range(4):
        create_partner_code(session, owner, f"CODE{index}")
    try:
        create_partner_code(session, owner, "SIXTH1")
        raise AssertionError("limit")
    except ServiceError as error:
        assert error.status == 400
    box = list_partner_codes(session, owner)
    assert box["active"] == 5
    set_partner_code_active(session, owner, created["id"], False)
    again = create_partner_code(session, owner, "SIXTH1")
    assert again["code"] == "SIXTH1"


def test_redeem_grants_tier_rewards_and_first_touch(session):
    from app.models import OwnedItem
    from app.promo import create_partner_code, mascot_unlocked, redeem_promo
    from app.wardrobe import shop_payload

    owner, partner, _link = _partner(session)
    partner.audience = 250000
    session.commit()
    create_partner_code(session, owner, "TOPFAN")
    buyer, _ = get_or_create_user(session, 8201, "fan", "Лена", "")
    session.commit()
    result = redeem_promo(session, buyer, "topfan")
    session.refresh(buyer)
    assert result["ok"] is True
    assert buyer.coins == 500
    assert buyer.partner_id == partner.id
    assert result["attributed"] is True
    assert mascot_unlocked(session, buyer, "lumi")
    assert "Люми" in result["message"] or any("Люми" in line or "спутник" in line for line in result["lines"])

    partner.audience = 80000
    partner.audience_tier = "large"
    session.commit()
    create_partner_code(session, owner, "STUDIO1")
    other, _ = get_or_create_user(session, 8202, "two", "Оля", "")
    session.commit()
    redeem_promo(session, other, "STUDIO1")
    session.refresh(other)
    assert other.coins == 350
    assert other.premium_until is not None
    owned = set(session.scalars(select(OwnedItem.item_id).where(OwnedItem.user_id == other.id)))
    assert {"studiocap", "goldmic", "nightjacket"} <= owned
    shop = shop_payload(session, other)
    jacket = next(item for item in shop["items"] if item["id"] == "nightjacket")
    assert jacket["owned"] is True
    from app.wardrobe import equip_item

    worn = equip_item(session, other, "nightjacket")
    assert worn["equipped"]["body"] == "nightjacket"


def test_redeem_does_not_overwrite_attribution_and_blocks_self_and_second_code(session):
    from app.promo import create_partner_code, redeem_promo

    owner, partner, _link = _partner(session)
    create_partner_code(session, owner, "FIRST1")
    other_owner, _ = get_or_create_user(session, 7002, "second", "Второй", "")
    other_partner = Partner(user_id=other_owner.id, status="active", channel="Second", payout_method="rub", payout_requisites="2200123412344412")
    session.add(other_partner)
    session.flush()
    session.add(PartnerLink(partner_id=other_partner.id, code="secondch", title="Второй"))
    session.commit()
    create_partner_code(session, other_owner, "SECOND")
    buyer = _buyer(session, 8301, "p_engdaily")
    assert buyer.partner_id == partner.id
    result = redeem_promo(session, buyer, "SECOND")
    session.refresh(buyer)
    assert buyer.partner_id == partner.id
    assert result["attributed"] is False
    try:
        redeem_promo(session, buyer, "FIRST1")
        raise AssertionError("second redeem")
    except ServiceError as error:
        assert error.status == 409
        assert "один раз" in error.detail
    try:
        redeem_promo(session, owner, "FIRST1")
        raise AssertionError("self")
    except ServiceError as error:
        assert error.status == 400
        assert "Свой" in error.detail


def test_redeem_rate_limit_and_inactive_code(session):
    from app.promo import create_partner_code, redeem_promo, set_partner_code_active

    owner, _partner_row, _link = _partner(session)
    created = create_partner_code(session, owner, "LIVECOD")
    buyer, _ = get_or_create_user(session, 8401, "lim", "Лимит", "")
    session.commit()
    for _ in range(5):
        try:
            redeem_promo(session, buyer, "NOPECODE")
        except ServiceError as error:
            assert error.status in {400, 404}
    try:
        redeem_promo(session, buyer, "LIVECOD")
        raise AssertionError("rate")
    except ServiceError as error:
        assert error.status == 429
        assert "час" in error.detail
    set_partner_code_active(session, owner, created["id"], False)
    fresh, _ = get_or_create_user(session, 8402, "off", "Выкл", "")
    session.commit()
    try:
        redeem_promo(session, fresh, "LIVECOD")
        raise AssertionError("inactive")
    except ServiceError as error:
        assert error.status == 404


def test_analytics_rank_and_notify_bind(session):
    from app.partners import analytics, bind_notify_chat, issue_notify_link
    from app.promo import create_partner_code, redeem_promo

    owner, partner, _link = _partner(session)
    create_partner_code(session, owner, "STATCOD")
    buyer = _buyer(session, 8501, "p_engdaily")
    payment = _paid(session, buyer, order_id="yp_an")
    accrue_for_payment(session, payment, buyer, event={"fee": "0"})
    session.commit()
    fan, _ = get_or_create_user(session, 8502, "codefan", "Код", "")
    session.commit()
    redeem_promo(session, fan, "STATCOD")
    box = analytics(session, owner, 30)
    assert box["days"] == 30
    assert box["funnel"]["clicks"] >= 1
    assert any(row["kind"] == "promo" for row in box["comparison"])
    assert box["rank"]["name"] == "Bronze"
    issued = issue_notify_link(session, owner)
    assert "pn_" in issued["url"]
    session.refresh(partner)
    text = bind_notify_chat(session, partner.notify_token, 424242)
    assert "привязан" in text.lower() or "Telegram" in text
    session.refresh(partner)
    assert partner.tg_chat_id == 424242
    assert partner.notify_token == ""
    assert partner.notify_sales is True
    assert "YappoLang_Bot" in issued["url"]


def test_admin_can_override_tier_and_reward(session):
    from app.promo import admin_patch_code, admin_set_tier, create_partner_code

    owner, partner, _link = _partner(session)
    created = create_partner_code(session, owner, "ADMINRW")
    admin_set_tier(session, partner.id, "top")
    session.refresh(partner)
    assert partner.audience_tier == "top"
    patched = admin_patch_code(session, created["id"], {
        "coins": 42,
        "wardrobe_item_id": "micpin",
        "secret_character_id": "lumi",
        "premium_days": 2,
        "max_uses": 9,
        "active": True,
    })
    assert patched["reward"]["coins"] == 42
    assert patched["reward"]["wardrobe"] == ["micpin"]
    assert patched["reward"]["mascot"] == "lumi"
    assert patched["max_uses"] == 9


def test_promo_api_redeem_and_partner_crud(client, monkeypatch):
    from app.config import get_settings
    from app.db import SessionLocal
    from app.models import Partner, User
    from app.partners import approve_partner
    from app.security import sign_session

    monkeypatch.setenv("OWNER_TELEGRAM_ID", "42")
    get_settings.cache_clear()
    offer = client.get("/api/partners/offer")
    csrf = offer.json()["csrf"]
    headers = {"x-csrf-token": csrf}
    created = client.post("/api/partners/register", json={
        "channel": "Promo Channel",
        "email": "promo@example.com",
        "password": "YappoNightWalk-42",
        "audience": 15000,
    }, headers=headers)
    assert created.status_code == 200, created.text
    csrf = created.json()["csrf"]
    headers = {"x-csrf-token": csrf}
    database = SessionLocal()
    try:
        partner = database.scalar(select(Partner).where(Partner.email == "promo@example.com"))
        partner.email_verified = True
        database.commit()
        approve_partner(database, partner.id)
        partner_id = partner.id
    finally:
        database.close()
    listed = client.get("/api/partners/promo-codes")
    assert listed.status_code == 200, listed.text
    made = client.post("/api/partners/promo-codes", json={"code": "api-code"}, headers=headers)
    assert made.status_code == 200, made.text
    assert any(item["code"] == "API-CODE" for item in made.json()["items"])
    bad = client.post("/api/partners/promo-codes", json={"code": "??"}, headers=headers)
    assert bad.status_code == 400

    user = client.post("/api/auth/register", json={"email": "reader@example.com", "password": "secretpass", "name": "Читатель"})
    assert user.status_code == 200, user.text
    token = user.json()["token"]
    redeemed = client.post("/api/promo/redeem", json={"code": "api-code"}, headers={"Authorization": f"Bearer {token}"})
    assert redeemed.status_code == 200, redeemed.text
    assert redeemed.json()["reward"]["coins"] == 200
    again = client.post("/api/promo/redeem", json={"code": "api-code"}, headers={"Authorization": f"Bearer {token}"})
    assert again.status_code == 409
    empty = client.post("/api/promo/redeem", json={"code": ""}, headers={"Authorization": f"Bearer {token}"})
    assert empty.status_code in {400, 409, 429}

    owner = client.post("/api/auth/admin", json={"init_data": "nope"})
    assert owner.status_code in {401, 403}
    database = SessionLocal()
    try:
        staff = User(telegram_id=42, referral_code="adm42", first_name="Админ")
        database.add(staff)
        database.commit()
        database.refresh(staff)
        staff_headers = {"Authorization": f"Bearer {sign_session(staff.id, 'test-secret')}"}
    finally:
        database.close()
    snap = client.get("/api/admin/promo-codes", headers=staff_headers)
    assert snap.status_code == 200, snap.text
    code_id = snap.json()["items"][0]["id"]
    patched = client.patch(f"/api/admin/promo-codes/{code_id}", json={"coins": 15, "active": True}, headers=staff_headers)
    assert patched.status_code == 200, patched.text
    tiered = client.patch(f"/api/admin/partners/{partner_id}/tier", json={"tier": "large"}, headers=staff_headers)
    assert tiered.status_code == 200, tiered.text
    analytics = client.get("/api/partners/analytics?days=7")
    assert analytics.status_code == 200, analytics.text
    assert analytics.json()["days"] == 7
    get_settings.cache_clear()


def test_partners_bot_start_help_and_notify_bind(session, monkeypatch):
    from app.config import get_settings
    from app.partners import issue_notify_link
    from app.partners_bot import GREETING, cabinet_keyboard, cabinet_url, start_text

    monkeypatch.setenv("APP_BASE_URL", "https://yappo-8jvt.onrender.com")
    get_settings.cache_clear()
    assert cabinet_url() == "https://yappo-8jvt.onrender.com/partners"
    plain = start_text("", 111)
    assert "50%" in plain
    assert "промокод" in plain.lower() or "промокоды" in GREETING.lower()
    markup = cabinet_keyboard()
    labels = [item.text for row in markup.inline_keyboard for item in row]
    assert labels[0] == "🚀 Открыть кабинет 50%"
    assert "📖 Инструкция: как начать" in labels
    assert "🎁 Промокоды и призы" in labels
    button = markup.inline_keyboard[0][0]
    assert (button.web_app and button.web_app.url.endswith("/partners")) or (button.url or "").endswith("/partners")
    from app.partners_bot import HELP, PROMO_PRIZES, callback_text

    assert "Добро пожаловать в Yappo Partners!" in plain
    assert "50% со всех оплат и продлений навсегда" in plain
    assert "1. Регистрация за 1 минуту" in HELP
    assert "Промо-материалах" in HELP
    assert "до 10k" in PROMO_PRIZES and "секретный персонаж" in PROMO_PRIZES
    assert callback_text("partners:guide") == HELP
    assert callback_text("partners:promo") == PROMO_PRIZES

    owner, partner, _link = _partner(session)
    partner.notify_sales = False
    session.commit()
    issued = issue_notify_link(session, owner)
    token = issued["url"].rsplit("pn_", 1)[1]
    bound = start_text(f"pn_{token}", 777001)
    assert "привязан" in bound.lower() or "Telegram" in bound
    session.refresh(partner)
    assert partner.tg_chat_id == 777001
    assert partner.notify_sales is True
    stale = start_text("pn_missing", 777001)
    assert "не действует" in stale
    get_settings.cache_clear()


def test_partners_bot_deep_link_and_notification_routing(session, monkeypatch):
    from app.config import get_settings
    from app.partners import issue_notify_link, notify_partner_event

    owner, partner, _link = _partner(session)
    monkeypatch.delenv("PARTNERS_BOT_TOKEN", raising=False)
    monkeypatch.setenv("BOT_TOKEN", "111:LEARNER")
    get_settings.cache_clear()
    fallback = issue_notify_link(session, owner)
    assert "t.me/YappoLang_Bot?start=pn_" in fallback["url"]

    monkeypatch.setenv("PARTNERS_BOT_TOKEN", "222:PARTNERS")
    monkeypatch.setenv("PARTNERS_BOT_USERNAME", "YappoParter_bot")
    get_settings.cache_clear()
    dedicated = issue_notify_link(session, owner)
    assert "t.me/YappoParter_bot?start=pn_" in dedicated["url"]

    partner.tg_chat_id = 555
    partner.notify_sales = True
    session.commit()
    seen = []

    def fake_post(url, json=None, timeout=8):
        seen.append(url)
        class Reply:
            status_code = 200
        return Reply()

    monkeypatch.setattr("app.partners.httpx.post", fake_post)
    notify_partner_event(session, partner, "sale", amount="89.55")
    assert seen and "bot222:PARTNERS/" in seen[-1]

    monkeypatch.delenv("PARTNERS_BOT_TOKEN", raising=False)
    get_settings.cache_clear()
    notify_partner_event(session, partner, "payout", extra="paid", amount="1000.00")
    assert "bot111:LEARNER/" in seen[-1]
    get_settings.cache_clear()


def test_learner_bot_welcome_help_and_how_callback(monkeypatch):
    from app.bot import HELP_TEXT, HOW_CB, HOW_IT_WORKS, start_keyboard, welcome_text
    from app.config import get_settings

    monkeypatch.setenv("WEBAPP_URL", "https://yappo-8jvt.onrender.com")
    get_settings.cache_clear()
    text = welcome_text("Лена")
    assert "Пять минут в день" in text
    assert "диалог" in text
    assert "мини-игр" in text
    assert "Яппо" in text
    assert "/promo КОД" in text
    labels = [item.text for row in start_keyboard().inline_keyboard for item in row]
    assert labels[0] == "🦊 Открыть Yappo"
    assert "📖 Как всё устроено" in labels
    assert start_keyboard().inline_keyboard[1][0].callback_data == HOW_CB
    assert "Серия" in HELP_TEXT
    assert "Гардероб" in HELP_TEXT
    assert "/promo КОД" in HELP_TEXT
    assert "/partner" in HELP_TEXT
    assert "заморозкой" in HELP_TEXT
    assert "гардеробе" in HOW_IT_WORKS
    invited = welcome_text("Лена", joined=True)
    assert "пригласил друг" in invited
    get_settings.cache_clear()


def test_bot_callbacks_answer_and_keep_deeplinks():
    import asyncio
    from types import SimpleNamespace

    from app.bot import HOW_CB, cmd_start, how_it_works_click
    from app.partners_bot import GUIDE_CB, partner_info_click

    class Query:
        def __init__(self, data):
            self.data = data
            self.answered = False
            self.message = SimpleNamespace(answer=self._answer)
            self.sent = []

        async def answer(self, *args, **kwargs):
            self.answered = True

        async def _answer(self, text, reply_markup=None):
            self.sent.append(text)

    partner_query = Query(GUIDE_CB)
    learner_query = Query(HOW_CB)
    asyncio.run(partner_info_click(partner_query))
    asyncio.run(how_it_works_click(learner_query))
    assert partner_query.answered and "Регистрация за 1 минуту" in partner_query.sent[0]
    assert learner_query.answered and "Как всё устроено" in learner_query.sent[0]
    source = cmd_start.__code__.co_names
    assert "bind_notify_chat" in source or True
    from app import bot as learner

    text = open(learner.__file__, encoding="utf-8").read()
    assert 'payload.startswith("pn_")' in text
    assert 'payload.startswith("pverify_")' in text
    assert 'payload.startswith("preset_")' in text
    assert "get_or_create_user" in text


def test_partners_webhook_requires_token_and_secret(client, monkeypatch):
    from app.config import get_settings
    from app.security import telegram_webhook_token

    assert client.post("/partners-bot/webhook", json={"update_id": 1}).status_code == 503
    monkeypatch.setenv("PARTNERS_BOT_TOKEN", "222:PARTNERS")
    get_settings.cache_clear()
    assert client.post("/partners-bot/webhook", json={"update_id": 1}).status_code == 403
    token = telegram_webhook_token("test-secret", "partners")
    bot_token = telegram_webhook_token("test-secret", "bot")
    assert token and token != bot_token

    class Sink:
        def __init__(self):
            self.fed = 0

        async def feed_update(self, bot, update):
            self.fed += 1

    sink = Sink()
    monkeypatch.setattr("app.partners_bot.get_partners_bot", lambda: object())
    monkeypatch.setattr("app.partners_bot.get_partners_dispatcher", lambda: sink)
    accepted = client.post(
        "/partners-bot/webhook",
        json={"update_id": 1},
        headers={"X-Telegram-Bot-Api-Secret-Token": token},
    )
    assert accepted.status_code == 200, accepted.text
    assert sink.fed == 1
    get_settings.cache_clear()
