"""Neural speech for lesson words. Files are cached; the browser only speaks if the voice matches the language."""

import asyncio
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


def _writable(path: Path) -> bool:
    try:
        path.mkdir(parents=True, exist_ok=True)
        probe = path / ".write"
        probe.write_bytes(b"ok")
        probe.unlink()
    except OSError:
        return False
    return True


def cache_dir() -> Path:
    raw = os.environ.get("TTS_DIR", "").strip()
    if raw:
        path = Path(raw)
        path.mkdir(parents=True, exist_ok=True)
        return path
    local = Path(__file__).resolve().parent.parent / "var" / "tts"
    for path in (Path("/data/tts"), Path("/tmp/yappo-tts"), local):
        if _writable(path):
            return path
    local.mkdir(parents=True, exist_ok=True)
    return local


def file_for(text: str, lang: str) -> Path:
    voice = voice_for(lang)
    digest = hashlib.sha256(f"{voice}\n{LEARNER_RATE}\n{text.strip()}".encode()).hexdigest()[:24]
    return cache_dir() / f"{digest}.mp3"


async def synthesize(text: str, voice: str, dest: Path) -> None:
    import edge_tts

    communicate = edge_tts.Communicate(text, voice, rate=LEARNER_RATE)
    await communicate.save(str(dest))


_inflight: dict[str, asyncio.Task] = {}
_guard = asyncio.Lock()
_BACKOFF = (0.3, 0.8)


def _ready(path: Path) -> bool:
    return path.is_file() and path.stat().st_size > 200


async def _build(path: Path, text: str, voice: str) -> Path:
    last: Exception | None = None
    temporary = path.with_suffix(".part")
    for attempt in range(3):
        try:
            await synthesize(text, voice, temporary)
            if _ready(temporary):
                temporary.replace(path)
                logger.info("tts cached voice=%s bytes=%s", voice, path.stat().st_size)
                return path
            temporary.unlink(missing_ok=True)
            last = RuntimeError("empty audio")
        except Exception as error:
            temporary.unlink(missing_ok=True)
            last = error
            logger.info("tts attempt %s failed voice=%s", attempt + 1, voice)
        if attempt < 2:
            await asyncio.sleep(_BACKOFF[attempt])
    raise last or RuntimeError("tts failed")


async def ensure_audio(text: str, lang: str) -> Path:
    clean = " ".join((text or "").split())
    if not clean:
        raise ValueError("empty")
    if len(clean) > 280:
        clean = clean[:280]
    path = file_for(clean, lang)
    if _ready(path):
        return path
    key = str(path)
    async with _guard:
        if _ready(path):
            return path
        task = _inflight.get(key)
        if task is None:
            task = asyncio.create_task(_build(path, clean, voice_for(lang)))
            _inflight[key] = task
    try:
        return await task
    finally:
        if task.done():
            async with _guard:
                if _inflight.get(key) is task:
                    _inflight.pop(key, None)
