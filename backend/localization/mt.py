"""Free machine translation for content (products and articles).

Providers, tried in order:
  1. MyMemory       - https://mymemory.translated.net (no key, daily quota)
  2. Lingva         - https://lingva.ml (free Google Translate mirror)
  3. LibreTranslate - configurable instance (settings.LIBRETRANSLATE_URL)

Nothing is hardcoded about the content: every translation is cached by
(provider, source, target, sha1(text)) for 7 days. When every provider fails
the caller gets an error per item and the original text is kept.
"""

from __future__ import annotations

import json
import re
import urllib.error
import urllib.parse
import urllib.request
from hashlib import sha1

from django.conf import settings
from django.core.cache import cache

MYMEMORY_URL = "https://api.mymemory.translated.net/get"
LINGVA_URL = "https://lingva.ml/api/v1"
LIBRE_URL = getattr(settings, "LIBRETRANSLATE_URL", "https://libretranslate.com/translate")
LIBRE_KEY = getattr(settings, "LIBRETRANSLATE_API_KEY", "")
TIMEOUT = int(getattr(settings, "TRANSLATE_TIMEOUT", 8))
CACHE_TTL = 60 * 60 * 24 * 7
MAX_CHUNK = 450  # MyMemory rejects queries above 500 bytes
USER_AGENT = "gmoney/1.0 (content translation)"


class TranslationError(RuntimeError):
    """Provider refused or returned nothing usable."""


def _cache_key(provider, source, target, text):
    digest = sha1(text.encode("utf-8")).hexdigest()
    return f"localization:mt:{provider}:{source}:{target}:{digest}"


def _chunks(text, limit=MAX_CHUNK):
    """Splits a long text on sentence boundaries, keeping chunks under `limit` bytes."""
    text = str(text or "")
    if len(text.encode("utf-8")) <= limit:
        return [text] if text.strip() else []

    parts = re.split(r"(?<=[.!?;:])\s+|\n+", text)
    chunks, current = [], ""
    for part in parts:
        part = part.strip()
        if not part:
            continue
        candidate = f"{current} {part}".strip()
        if len(candidate.encode("utf-8")) <= limit:
            current = candidate
            continue
        if current:
            chunks.append(current)
        while len(part.encode("utf-8")) > limit:
            cut = len(part)
            while cut > 0 and len(part[:cut].encode("utf-8")) > limit:
                cut -= 1
            chunks.append(part[:cut])
            part = part[cut:]
        current = part
    if current:
        chunks.append(current)
    return chunks


def _mymemory(text, source, target):
    query = urllib.parse.urlencode({"q": text, "langpair": f"{source}|{target}"})
    request = urllib.request.Request(
        f"{MYMEMORY_URL}?{query}", headers={"User-Agent": USER_AGENT}
    )
    with urllib.request.urlopen(request, timeout=TIMEOUT) as response:
        body = json.loads(response.read().decode("utf-8"))
    status = int(body.get("responseStatus") or 0)
    translated = ((body.get("responseData") or {}).get("translatedText") or "").strip()
    if status != 200 or not translated or "MYMEMORY WARNING" in translated.upper():
        raise TranslationError(translated or f"MyMemory respondeu {status}.")
    return translated


def _lingva(text, source, target):
    url = f"{LINGVA_URL}/{source}/{target}/{urllib.parse.quote(text, safe='')}"
    request = urllib.request.Request(url, headers={"User-Agent": USER_AGENT})
    with urllib.request.urlopen(request, timeout=TIMEOUT) as response:
        body = json.loads(response.read().decode("utf-8"))
    translated = (body.get("translation") or "").strip()
    if not translated:
        raise TranslationError("Lingva não retornou tradução.")
    return translated


def _libretranslate(text, source, target):
    payload = {"q": text, "source": source, "target": target, "format": "text"}
    if LIBRE_KEY:
        payload["api_key"] = LIBRE_KEY
    request = urllib.request.Request(
        LIBRE_URL,
        data=json.dumps(payload).encode("utf-8"),
        headers={"Content-Type": "application/json", "User-Agent": USER_AGENT},
    )
    with urllib.request.urlopen(request, timeout=TIMEOUT) as response:
        body = json.loads(response.read().decode("utf-8"))
    translated = (body.get("translatedText") or "").strip()
    if not translated:
        raise TranslationError("LibreTranslate não retornou tradução.")
    return translated


PROVIDER_FUNCS = {
    "mymemory": _mymemory,
    "lingva": _lingva,
    "libretranslate": _libretranslate,
}


def provider_status() -> list:
    """Providers offered to the panel (order = fallback order)."""
    return [
        {
            "name": "mymemory",
            "label": "MyMemory",
            "url": "https://mymemory.translated.net",
            "configured": True,
        },
        {
            "name": "lingva",
            "label": "Lingva",
            "url": "https://lingva.ml",
            "configured": True,
        },
        {
            "name": "libretranslate",
            "label": "LibreTranslate",
            "url": LIBRE_URL,
            "configured": bool(LIBRE_KEY),
        },
    ]


def _translate_chunk(text, source, target):
    """One chunk: cache hit first, then each provider in order."""
    for provider, func in PROVIDER_FUNCS.items():
        if provider == "libretranslate" and not LIBRE_KEY:
            continue
        key = _cache_key(provider, source, target, text)
        cached = cache.get(key)
        if cached:
            return {"text": cached, "provider": provider, "cached": True}
        try:
            translated = func(text, source, target)
        except (urllib.error.URLError, urllib.error.HTTPError, ValueError, OSError, TranslationError):
            continue
        if translated:
            cache.set(key, translated, CACHE_TTL)
            return {"text": translated, "provider": provider, "cached": False}
    raise TranslationError("Nenhum provedor de tradução respondeu.")


def translate_text(text, target, source="pt") -> dict:
    """Translates one text. Returns {text, provider, cached}."""
    raw = str(text or "")
    if not raw.strip():
        return {"text": raw, "provider": "", "cached": False}

    source = (source or "pt").strip().lower()
    target = (target or "").strip().lower()
    if not target or target == source:
        return {"text": raw, "provider": "", "cached": False}

    pieces, provider, cached = [], "", True
    for chunk in _chunks(raw):
        result = _translate_chunk(chunk, source, target)
        pieces.append(result["text"])
        provider = provider or result["provider"]
        cached = cached and result["cached"]
    return {"text": " ".join(pieces), "provider": provider, "cached": cached}


def translate_texts(texts, target, source="pt") -> list:
    """Batch translation: one result per input, errors isolated per item."""
    results = []
    for text in texts:
        try:
            out = translate_text(text, target, source)
            results.append(
                {"source": text, "text": out["text"], "provider": out["provider"], "error": ""}
            )
        except Exception as exc:  # noqa: BLE001 - one item must not break the batch
            results.append({"source": text, "text": text, "provider": "", "error": str(exc)})
    return results