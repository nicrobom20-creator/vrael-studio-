from app.models import GameResult, User
from app.games import finish_memory, games_home, memory_pairs


def _person(session, level="start", telegram_id=6100):
    user = User(
        telegram_id=telegram_id,
        referral_code=f"g{telegram_id}",
        first_name="Аня",
        language="en",
        mascot="parrot",
        onboarded=True,
        timezone="Europe/Moscow",
        english_level=level,
        placement_level=level,
    )
    session.add(user)
    session.commit()
    session.refresh(user)
    return user


def test_memory_pairs_follow_the_level(session):
    easy = memory_pairs(_person(session, "start", 6101), 6)
    hard = memory_pairs(_person(session, "confident", 6102), 6)
    assert len(easy) == 6
    assert len(hard) == 6
    assert {item["front"] for item in easy} != {item["front"] for item in hard}
    assert any(item["front"] == "Hello" for item in easy)
    assert all(item["back"] for item in easy)


def test_memory_stores_best_score_and_xp(session):
    user = _person(session, telegram_id=6103)
    first = finish_memory(session, user, moves=8, seconds=40, pairs=6)
    assert first["xp"] > 0
    assert first["best_moves"] == 8
    session.refresh(user)
    gained = user.xp
    second = finish_memory(session, user, moves=12, seconds=50, pairs=6)
    session.refresh(user)
    assert second["best_moves"] == 8
    row = session.query(GameResult).filter_by(user_id=user.id, game="memory").one()
    assert row.played == 2
    assert row.best_score >= second["score"]
    home = games_home(session, user)
    assert home["memory"]["best_moves"] == 8
    assert user.xp >= gained
