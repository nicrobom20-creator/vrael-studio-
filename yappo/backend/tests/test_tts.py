from pathlib import Path

from fastapi.testclient import TestClient

from app.tts import VOICES, ensure_audio, voice_for


def test_each_course_language_has_a_native_voice():
    assert voice_for("en-GB") == "en-US-JennyNeural"
    assert voice_for("en") == VOICES["en"]
    assert voice_for("fr-FR") == "fr-FR-DeniseNeural"
    assert voice_for("es-ES") == "es-ES-ElviraNeural"
    assert voice_for("de-DE") == "de-DE-KatjaNeural"
    assert voice_for("zh-CN") == "zh-CN-XiaoxiaoNeural"
    assert voice_for("cmn") == "zh-CN-XiaoxiaoNeural"
    assert voice_for("ru-RU") == "ru-RU-SvetlanaNeural"


def test_tts_caches_and_serves_with_a_long_lifetime(tmp_path, monkeypatch):
    monkeypatch.setenv("TTS_DIR", str(tmp_path))

    async def fake_synth(text, voice, dest: Path):
        assert voice == "en-US-JennyNeural"
        assert text == "Hello"
        dest.write_bytes(b"ID3" + b"hello-audio" * 20)

    monkeypatch.setattr("app.tts.synthesize", fake_synth)
    import asyncio

    first = asyncio.run(ensure_audio("Hello", "en-GB"))
    second = asyncio.run(ensure_audio("Hello", "en"))
    assert first == second
    assert first.read_bytes().startswith(b"ID3")

    from app.main import create_app

    with TestClient(create_app()) as client:
        response = client.get("/api/tts", params={"text": "Hello", "lang": "en-US"})
        assert response.status_code == 200, response.text
        assert response.headers["content-type"].startswith("audio/mpeg")
        assert "max-age=31536000" in response.headers["cache-control"]
        assert response.content.startswith(b"ID3")
        missing = client.get("/api/tts", params={"text": "", "lang": "en"})
        assert missing.status_code == 400
