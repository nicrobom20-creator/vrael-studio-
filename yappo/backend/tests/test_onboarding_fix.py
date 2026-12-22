from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
FRONTEND = ROOT / "frontend" / "src"


def test_onboarding_daily_goal_options_succeed(client):
    for idx, minutes in enumerate((5, 10, 15)):
        created = client.post("/api/auth/demo", json={"device_id": f"onboard-min-{idx}-{minutes}"})
        assert created.status_code == 200, created.text
        token = created.json()["token"]
        headers = {"Authorization": f"Bearer {token}"}
        res = client.post(
            "/api/onboarding",
            headers=headers,
            json={
                "language": "en",
                "mascot": "parrot",
                "daily_goal": minutes,
                "reminder_time": "19:00",
                "timezone": "Europe/Moscow",
                "english_level": "start",
                "study_goal": "fun",
                "languages": ["en"],
                "placement_level": "start",
                "age_band": "adult",
                "consent_terms": True,
                "consent_voice": True,
                "reminders": False,
            },
        )
        assert res.status_code == 200, res.text
        body = res.json()
        assert body["onboarded"] is True
        assert body["daily_goal"] == minutes


def test_onboarding_ios_safe_area_and_night_button_feedback():
    onboarding = (FRONTEND / "screens" / "Onboarding.tsx").read_text(encoding="utf-8")
    night_css = (FRONTEND / "night.css").read_text(encoding="utf-8")
    app_tsx = (FRONTEND / "App.tsx").read_text(encoding="utf-8")
    api_ts = (FRONTEND / "api.ts").read_text(encoding="utf-8")

    # CTA container must clear iOS Home Indicator safe area and use Telegram stable viewport height
    assert "env(safe-area-inset-bottom)" in onboarding
    assert "--tg-viewport-stable-height" in onboarding
    assert "Открываем урок…" in onboarding

    # Night theme must not swallow selected choice highlight or disabled button feedback
    assert ".night .choice-btn.choice-on" in night_css
    assert ".night .flat-btn:disabled" in night_css

    # Onboarding branch must render toast so API errors are never silently hidden
    onboarding_branch = app_tsx.split("if (!user || !user.onboarded)", 1)[1].split("return (", 2)[1]
    assert "{toast &&" in onboarding_branch

    # Haptic helper must never throw and block button onClick handlers
    haptic_fn = api_ts.split("export function haptic", 1)[1]
    assert "try {" in haptic_fn and "catch" in haptic_fn
