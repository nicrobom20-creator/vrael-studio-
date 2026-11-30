"""Neural speech for lesson words. Files are cached; the browser only speaks if the voice matches the language."""

import hashlib
import logging
import os
from pathlib import Path

logger = logging.getLogger("yappo.tts")

# Learner pace is baked into the file. The slow button plays the same file at 0.75x.
LEARNER_RATE = "-12%"

VOICES = {
    "en": "en-US-JennyNeural",
    "fr": "fr-FR-DeniseNeural",
    "es": "es-ES-ElviraNeural",
    "de": "de-DE-KatjaNeural",
    "zh": "zh-CN-XiaoxiaoNeural",
    "ru": "ru-RU-SvetlanaNeural",
}


def voice_for(lang: str) -> str:
    raw = (lang or "en").strip().lower().replace("_", "-")
    prefix = raw.split("-", 1)[0]
    if prefix == "cmn":
        prefix = "zh"
    return VOICES.get(prefix, VOICES["en"])


def cache_dir() -> Path:
    raw = os.environ.get("TTS_DIR", "").strip()
    if raw:
        path = Path(raw)
    elif Path("/data").is_dir():
        path = Path("/data/tts")
    else:
        path = Path(__file__).resolve().parent.parent / "var" / "tts"
    path.mkdir(parents=True, exist_ok=True)
    return path


def file_for(text: str, lang: str) -> Path:
    voice = voice_for(lang)
    digest = hashlib.sha256(f"{voice}\n{LEARNER_RATE}\n{text.strip()}".encode()).hexdigest()[:24]
    return cache_dir() / f"{digest}.mp3"


async def synthesize(text: str, voice: str, dest: Path) -> None:
    import edge_tts

    communicate = edge_tts.Communicate(text, voice, rate=LEARNER_RATE)
    await communicate.save(str(dest))


async def ensure_audio(text: str, lang: str) -> Path:
    clean = " ".join((text or "").split())
    if not clean:
        raise ValueError("empty")
    if len(clean) > 280:
        clean = clean[:280]
    path = file_for(clean, lang)
    if path.is_file() and path.stat().st_size > 200:
        return path
    path.parent.mkdir(parents=True, exist_ok=True)
    temporary = path.with_suffix(".part")
    await synthesize(clean, voice_for(lang), temporary)
    if not temporary.is_file() or temporary.stat().st_size < 200:
        temporary.unlink(missing_ok=True)
        raise RuntimeError("empty audio")
    temporary.replace(path)
    logger.info("tts cached voice=%s bytes=%s", voice_for(lang), path.stat().st_size)
    return path
