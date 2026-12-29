"""World list of territories and their CLDR defaults, for the panel.

The Markets section reads from here: the manager picks a country from the
world list and the form opens with the default currency, language,
measurement system and usual units already filled — all of them editable
before saving. Nothing is hardcoded: currency and language come from CLDR
through babel, the measurement system from the CLDR mirror in registry.
"""

from __future__ import annotations

from babel import Locale
from babel.core import get_global
from babel.numbers import get_territory_currencies

from localization.units.registry import (
    DIMENSION_LABELS,
    DIMENSIONS,
    babel_locale_tag,
    cldr_measurement_system,
    label_for,
    preferred_unit,
    symbol_for,
)

# Territories that are not countries (aggregates and special codes).
NOT_COUNTRIES = frozenset({
    "EU", "EZ", "UN", "ZZ", "QO", "XA", "XB", "AC", "CP", "DG", "EA", "IC", "TA",
})


def territory_codes() -> list:
    """ISO 3166-1 alpha-2 codes of every country CLDR knows."""
    try:
        data = get_global("territory_currencies") or {}
    except Exception:  # noqa: BLE001
        data = {}
    codes = [
        code
        for code in data
        if isinstance(code, str)
        and len(code) == 2
        and code.isalpha()
        and code.isupper()
        and code not in NOT_COUNTRIES
    ]
    return sorted(codes)


def territory_name(code, locale=None) -> str:
    try:
        parsed = Locale.parse(babel_locale_tag(locale))
        return parsed.territories.get(code) or code
    except Exception:  # noqa: BLE001
        return code


def territory_language(code) -> str:
    """Most spoken language of the territory (CLDR territory_languages)."""
    code = (code or "").strip().upper()
    if not code:
        return ""
    try:
        languages = (get_global("territory_languages") or {}).get(code) or {}
    except Exception:  # noqa: BLE001
        languages = {}
    if not languages:
        return ""

    def weight(item):
        return float((item[1] or {}).get("population_percent") or 0)

    return max(languages.items(), key=weight)[0]


def _territory_currency(code) -> str:
    try:
        currencies = get_territory_currencies(code)
    except Exception:  # noqa: BLE001
        currencies = []
    return currencies[0].upper() if currencies else ""


def territory_summary(code, locale=None) -> dict:
    """Light row for the country picker (no unit conversion involved)."""
    code = (code or "").strip().upper()
    currency = _territory_currency(code)
    return {
        "code": code,
        "name": territory_name(code, locale),
        "currency": currency,
        "currency_symbol": symbol_for(currency, locale) if currency else "",
        "language": territory_language(code),
        "measurement_system": cldr_measurement_system(code),
    }


def region_defaults(code, locale=None) -> dict:
    """CLDR defaults of a country: what the panel form opens with."""
    code = (code or "").strip().upper()
    summary = territory_summary(code, locale)
    currency = summary["currency"]
    language = summary["language"]

    units = {}
    unit_details = {}
    for dimension in DIMENSIONS:
        unit = preferred_unit(code, dimension)
        units[dimension] = unit
        if unit:
            unit_details[dimension] = {
                "code": unit,
                "symbol": symbol_for(unit, locale),
                "label": label_for(unit, locale),
            }

    return {
        **summary,
        "currency_label": label_for(currency, locale) if currency else "",
        "locale": f"{language}-{code.lower()}" if language else "",
        "units": units,
        "unit_details": unit_details,
        "dimensions": DIMENSION_LABELS,
    }