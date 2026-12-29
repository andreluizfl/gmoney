import json
import urllib.error
import urllib.request
from hashlib import sha1

from django.conf import settings
from django.contrib.contenttypes.models import ContentType
from django.core.cache import cache

from localization.models import Language, Region, Translation

CATALOG_CACHE_KEY = "localization:catalog"
CATALOG_TTL = 300
MARKETS_CACHE_KEY = "markets:active-codes"
GOOGLE_ENDPOINT = "https://translation.googleapis.com/language/translate/v2"


# --------------------------------------------------------------------------- #
# Catálogo em cache (idiomas e regiões ativos + padrões de SiteSettings)
#
# Não existe carga inicial: o catálogo é o que a gestão cadastrou. Banco vazio
# devolve catálogo vazio, e todo consumidor abaixo trata isso sem exceção.
# --------------------------------------------------------------------------- #

def invalidate(sender=None, **kwargs):
    cache.delete(CATALOG_CACHE_KEY)
    cache.delete(MARKETS_CACHE_KEY)


def _defaults():
    try:
        from siteconfig.models import SiteSettings

        site = SiteSettings.load()
        return site.default_language_id or "", site.default_region_id or ""
    except Exception:
        return "", ""


def _build_catalog():
    languages = {
        row["code"]: row
        for row in Language.objects.filter(is_active=True).values(
            "code", "name", "native_name", "fallback_id", "provider_code", "position"
        )
    }
    regions = {
        row["code"].upper(): row
        for row in Region.objects.filter(is_active=True).values(
            "code", "name", "currency", "default_language_id", "default_locale", "position"
        )
    }

    default_language, default_region = _defaults()
    if default_language not in languages:
        default_language = next(iter(languages), "")
    default_region = (default_region or "").upper()
    if default_region not in regions:
        default_region = next(iter(regions), "")

    return {
        "languages": languages,
        "regions": regions,
        "default_language": default_language,
        "default_region": default_region,
    }


def catalog():
    data = cache.get(CATALOG_CACHE_KEY)
    if data is None:
        data = _build_catalog()
        cache.set(CATALOG_CACHE_KEY, data, CATALOG_TTL)
    return data


# --------------------------------------------------------------------------- #
# Resolução de idioma e região
# --------------------------------------------------------------------------- #

def _match_language(token):
    data = catalog()
    raw = (token or "").strip().lower().replace("_", "-")
    if not raw:
        return None
    if raw in data["languages"]:
        return raw
    base = raw.split("-")[0]
    if base in data["languages"]:
        return base
    return None


def _accept_language_tokens(header):
    items = []
    for part in (header or "").split(","):
        chunk = part.strip()
        if not chunk:
            continue
        token, _, params = chunk.partition(";")
        weight = 1.0
        for param in params.split(";"):
            param = param.strip()
            if param.startswith("q="):
                try:
                    weight = float(param[2:])
                except ValueError:
                    weight = 0.0
        items.append((weight, token.strip()))
    items.sort(key=lambda pair: -pair[0])
    return [token for _, token in items]


def language_of(value):
    """Aceita 'pt-BR', 'pt-br', 'pt' e devolve o código do catálogo.

    Devolve string vazia quando nenhum idioma foi cadastrado.
    """
    found = _match_language(value)
    if found:
        return found
    return catalog()["default_language"]


def language_chain(value):
    """Idioma pedido, depois fallback declarado, depois o padrão do site."""
    data = catalog()
    chain, seen = [], set()
    current = language_of(value)
    while current and current not in seen:
        chain.append(current)
        seen.add(current)
        current = (data["languages"].get(current) or {}).get("fallback_id")
    default = data["default_language"]
    if default and default not in seen:
        chain.append(default)
    return chain


def resolve_region(request=None):
    data = catalog()
    regions = data["regions"]
    if not regions:
        return ""
    if request is not None:
        candidates = (
            request.GET.get("region"),
            request.GET.get("market"),
            request.META.get("HTTP_X_MARKET"),
            request.COOKIES.get(getattr(settings, "MARKET_COOKIE", "gmoney.market")),
            getattr(request, "market", None),
        )
        for raw in candidates:
            code = (raw or "").strip().upper()[:2]
            if code and code in regions:
                return code
    return data["default_region"]


def resolve_language(request=None):
    data = catalog()
    if request is not None:
        explicit = _match_language(request.GET.get("lang"))
        if explicit:
            return explicit
        session = getattr(request, "session", None)
        if session is not None:
            stored = _match_language(session.get("language"))
            if stored:
                return stored
        for token in _accept_language_tokens(request.META.get("HTTP_ACCEPT_LANGUAGE", "")):
            found = _match_language(token)
            if found:
                return found

    region = data["regions"].get(resolve_region(request) or "")
    if region:
        candidate = region.get("default_language_id")
        if candidate and candidate in data["languages"]:
            return candidate
    return data["default_language"]


def resolve_locale(request=None):
    """Locale no formato idioma-região ('pt-br'), ou só o idioma, ou vazio.

    Nunca devolve hífen solto: se faltar um dos lados, devolve o que existe.
    """
    language = resolve_language(request)
    region = resolve_region(request)
    if language and region:
        return f"{language}-{region}".lower()
    return language or ""


# --------------------------------------------------------------------------- #
# Tradução de conteúdo
# --------------------------------------------------------------------------- #

def provider_code(locale):
    data = catalog()
    language = language_of(locale)
    row = data["languages"].get(language) or {}
    return row.get("provider_code") or language


def google_translate(texts, target, source=None):
    """Traduz uma lista de textos via Google Cloud Translation v2."""
    key = getattr(settings, "GOOGLE_TRANSLATE_API_KEY", "")
    if not key:
        raise RuntimeError("GOOGLE_TRANSLATE_API_KEY não configurada.")

    items = list(texts)
    if not items:
        return []

    payload = {"q": items, "target": provider_code(target), "format": "text"}
    if source:
        payload["source"] = provider_code(source)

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
    chain = language_chain(locale)
    if not chain:
        return None
    found = dict(
        Translation.objects.filter(
            content_type=ContentType.objects.get_for_model(instance.__class__),
            object_id=str(instance.pk),
            field=field,
            locale_id__in=chain,
        ).values_list("locale_id", "text")
    )
    for language in chain:
        text = found.get(language)
        if text:
            return text
    return None


def translations_for(instance, fields, locale):
    """Devolve {field: texto} respeitando a cadeia de idiomas."""
    fields = list(fields or ())
    chain = language_chain(locale)
    if not fields or not chain:
        return {}
    rows = Translation.objects.filter(
        content_type=ContentType.objects.get_for_model(instance.__class__),
        object_id=str(instance.pk),
        field__in=fields,
        locale_id__in=chain,
    ).values_list("field", "locale_id", "text")

    by_field = {}
    for field, language, text in rows:
        if text:
            by_field.setdefault(field, {})[language] = text

    resolved = {}
    for field in fields:
        found = by_field.get(field, {})
        for language in chain:
            if language in found:
                resolved[field] = found[language]
                break
    return resolved


def save_translation(instance, field, locale, text, status=Translation.Status.MACHINE):
    code = language_of(locale)
    if not code:
        raise RuntimeError("Nenhum idioma cadastrado: cadastre um idioma antes de traduzir.")
    original = getattr(instance, field, "") or ""
    obj, _ = Translation.objects.update_or_create(
        content_type=ContentType.objects.get_for_model(instance.__class__),
        object_id=str(instance.pk),
        field=field,
        locale_id=code,
        defaults={"text": text, "status": status, "source_hash": source_hash(original)},
    )
    return obj