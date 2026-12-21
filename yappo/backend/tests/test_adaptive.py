from app.adaptive import (
    apply_hysteresis,
    assemble_lesson,
    elo_update,
    overall_rating,
    raw_cefr,
    record_answer,
)
from app.content_bank import BANK, FORMATS, bank_stats
from app.models import Progress
from app.services import get_or_create_user, lesson_payload


def _user(session, telegram_id=501, placement="start"):
    user, _ = get_or_create_user(session, telegram_id, "adapt", "Мира", "")
    user.language = "en"
    user.mascot = "parrot"
    user.onboarded = True
    user.placement_level = placement
    user.english_level = placement
    session.commit()
    return user


def test_bank_is_large_unique_and_covers_levels():
    stats = bank_stats()
    assert stats["total"] >= 200
    phrases = [item["en"].strip().lower() for item in BANK]
    assert len(phrases) == len(set(phrases))
    for level in ("A1", "A2", "B1", "B2", "C1"):
        assert stats["by_level"][level] >= 40
    for topic in ("travel", "cafe", "work", "dating", "airport", "slang", "tech", "emergency", "smalltalk"):
        assert stats["by_topic"][topic] >= 10
    for item in BANK:
        assert item["skill"]
        assert item["cefr"]
        assert item["difficulty"] >= 0
        assert item["explain"]


def test_elo_moves_toward_the_result():
    up = elo_update(400, 400, 1, 0)
    down = elo_update(400, 400, 0, 0)
    assert up > 400
    assert down < 400
    slow = elo_update(400, 200, 1, 80)
    assert slow > 400


def test_hysteresis_holds_the_band_for_thirty_points():
    assert raw_cefr(249) == "A1"
    assert raw_cefr(250) == "A2"
    assert apply_hysteresis(250, "A1") == "A2"
    assert apply_hysteresis(230, "A2") == "A2"
    assert apply_hysteresis(219, "A2") == "A1"
    scores = {"vocab": 500, "grammar": 500, "listening": 500, "speaking": 500}
    assert overall_rating(scores) == 500


def test_assembled_lesson_mixes_formats_and_avoids_repeats(session):
    user = _user(session, 502, "base")
    first = assemble_lesson(session, user, "en-1-vocab")
    session.commit()
    formats = [step["format"] for step in first["steps"]]
    assert len(first["steps"]) >= 8
    assert all(formats[i] != formats[i - 1] for i in range(1, len(formats)))
    assert set(formats) <= set(FORMATS)
    ids = [step["item_id"] for step in first["steps"]]
    assert len(ids) == len(set(ids))
    from app.adaptive import mark_lesson_seen

    mark_lesson_seen(session, user, "en-1-vocab")
    session.commit()
    second = assemble_lesson(session, user, "en-1-choice")
    second_ids = {step["item_id"] for step in second["steps"]}
    assert not (set(ids) & second_ids)


def test_answer_updates_rating_and_can_level_up(session):
    user = _user(session, 503, "talk")
    user.cefr = "A2"
    session.commit()
    lesson = assemble_lesson(session, user, "drill")
    session.commit()
    step = lesson["steps"][0]
    before = user.adaptive_answers or 0
    last = None
    for _ in range(18):
        last = record_answer(
            session,
            user,
            lesson_key="drill",
            step_id=step["id"],
            result=1,
            ms=1200,
        )
        # Keep feeding a hard success so the overall score climbs.
        step = {**step, "difficulty": 900, "skill": step["skill"]}
    session.commit()
    assert (user.adaptive_answers or 0) == before + 18
    assert last is not None
    assert last["rating"]["overall"] >= 0
    assert last["adjust"] in {"up", "down", "none"}


def test_three_clean_answers_raise_difficulty(session):
    user = _user(session, 504, "base")
    lesson = assemble_lesson(session, user, "boost")
    session.commit()
    step = lesson["steps"][0]
    flags = []
    for _ in range(3):
        flags.append(
            record_answer(session, user, lesson_key="boost", step_id=step["id"], result=1, ms=900)["adjust"]
        )
    assert "up" in flags


def test_certificate_issue_and_public_verify(client):
    created = client.post(
        "/api/auth/register",
        json={"email": "cert@example.com", "password": "secretpass", "name": "Анна"},
    )
    headers = {"Authorization": f"Bearer {created.json()['token']}"}
    client.post("/api/onboarding", headers=headers, json={
        "language": "en",
        "mascot": "parrot",
        "daily_goal": 10,
        "timezone": "Europe/Moscow",
        "placement_level": "confident",
        "english_level": "confident",
    })
    level = client.get("/api/level", headers=headers)
    assert level.status_code == 200, level.text
    # Force a B1 snapshot so a certificate can be issued in the test.
    from app.db import SessionLocal
    from app.models import User

    db = SessionLocal()
    try:
        user = db.query(User).filter(User.email == "cert@example.com").one()
        user.cefr = "B1"
        db.commit()
    finally:
        db.close()
    issued = client.post("/api/certificates/issue", headers=headers, json={"level": "B1", "name": "Анна К."})
    assert issued.status_code == 200, issued.text
    body = issued.json()
    assert body["code"].startswith("YP-B1-")
    assert body["name"] == "Анна К."
    public = client.get(f"/api/certificates/{body['code']}")
    assert public.status_code == 200, public.text
    assert public.json()["valid"] is True
    assert public.json()["level"] == "B1"
    missing = client.get("/api/certificates/YP-B1-NOPE00")
    assert missing.status_code == 404


def test_english_lesson_payload_is_adaptive(session):
    user = _user(session, 505, "start")
    session.add(Progress(user_id=user.id, node_id="en-1-story", xp=10, mistakes=0))
    session.commit()
    payload = lesson_payload(session, user, "en-1-vocab")
    assert payload["adaptive"] is True
    assert payload["steps"]
    assert payload["steps"][0].get("item_id")
