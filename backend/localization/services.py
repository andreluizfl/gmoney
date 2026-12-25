import json
import urllib.error
import urllib.request
from hashlib import sha1

from django.conf import settings
from django.contrib.contenttypes.models import ContentType

from localization.models import Translation

GOOGLE_ENDPOINT = "https://translation.googleapis.com/language/translate/v2"


def google_code(locale):
    """'pt-BR' -> 'pt'. A API aceita o código curto."""
    return (locale or "").split("-")[0].lower()


def resolve_locale(request=None):
    """Ordem: ?lang= na URL > Accept-Language > LANGUAGE_CODE."""
    if request is None:
        return settings.LANGUAGE_CODE

    explicit = (request.GET.get("lang") or "").strip()
    if explicit:
        return explicit

    header = request.META.get("HTTP_ACCEPT_LANGUAGE", "") if hasattr(request, "META") else ""
    if header:
        first = header.split(",")[0].strip()
        if first:
            return first

    return settings.LANGUAGE_CODE


def google_translate(texts, target, source=None):
    """Traduz uma lista de textos via Google Cloud Translation v2."""
    key = getattr(settings, "GOOGLE_TRANSLATE_API_KEY", "")
    if not key:
        raise RuntimeError("GOOGLE_TRANSLATE_API_KEY não configurada.")

    items = [t for t in texts]
    if not items:
        return []

    payload = {"q": items, "target": google_code(target), "format": "text"}
    if source:
        payload["source"] = google_code(source)

    request = urllib.request.Request(
        f"{GOOGLE_ENDPOINT}?key={key}",
        data=json.dumps(payload).encode("utf-8"),
        headers={"Content-Type": "application/json"},
    )
    try:
        with urllib.request.urlopen(request, timeout=settings.GOOGLE_TRANSLATE_TIMEOUT) as resp:
            body = json.loads(resp.read().decode("utf-8"))
    except urllib.error.HTTPError as exc:
        detail = exc.read().decode("utf-8", errors="replace")
        raise RuntimeError(f"Google Translate recusou a chamada ({exc.code}): {detail}") from exc

    return [item["translatedText"] for item in body["data"]["translations"]]


def source_hash(text):
    return sha1((text or "").encode("utf-8")).hexdigest()


def get_translation(instance, field, locale):
    ct = ContentType.objects.get_for_model(instance.__class__)
    row = (
        Translation.objects.filter(
            content_type=ct, object_id=str(instance.pk), field=field, locale=locale
        )
        .values_list("text", flat=True)
        .first()
    )
    return row


def translations_for(instance, fields, locale):
    """Devolve {field: texto} das traduções existentes para o objeto."""
    ct = ContentType.objects.get_for_model(instance.__class__)
    rows = Translation.objects.filter(
        content_type=ct,
        object_id=str(instance.pk),
        field__in=list(fields),
        locale=locale,
    ).values_list("field", "text")
    return {field: text for field, text in rows if text}


def save_translation(instance, field, locale, text, status=Translation.Status.MACHINE):
    ct = ContentType.objects.get_for_model(instance.__class__)
    original = getattr(instance, field, "") or ""
    obj, _ = Translation.objects.update_or_create(
        content_type=ct,
        object_id=str(instance.pk),
        field=field,
        locale=locale,
        defaults={"text": text, "status": status, "source_hash": source_hash(original)},
    )
    return obj