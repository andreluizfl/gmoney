"""Display conversion: unit and currency usual in the target country."""

from __future__ import annotations

from decimal import Decimal, ROUND_HALF_UP

from babel import Locale
from babel.core import get_global
from babel.numbers import format_currency, format_decimal

from . import rates
from .registry import (
    BASE_UNITS,
    DIMENSIONS,
    babel_locale_tag,
    convert_between,
    default_locale,
    dimension_of,
    display_unit_for,
    region_currency,
    symbol_for,
)


def _babel_locale(locale=None):
    try:
        return Locale.parse(babel_locale_tag(locale))
    except Exception:  # noqa: BLE001 - unknown locale: fall back to the site one
        try:
            return Locale.parse(default_locale())
        except Exception:  # noqa: BLE001
            return Locale.parse("en_US")


def territory_locale(region) -> str:
    """Most spoken language in the territory (CLDR): 'en-US'."""
    code = (region or "").strip().upper()
    if not code:
        return ""
    try:
        languages = (get_global("territory_languages") or {}).get(code) or {}
    except Exception:  # noqa: BLE001
        languages = {}
    if not languages:
        return ""

    def weight(item):
        data = item[1] or {}
        return float(data.get("population_percent") or 0)

    language = max(languages.items(), key=weight)[0]
    return f"{language}-{code.lower()}"


def locale_for_region(region="") -> str:
    """Country locale: site catalog -> CLDR -> site locale."""
    code = (region or "").strip().upper()
    if not code:
        return default_locale().replace("_", "-")

    try:
        from localization.services import catalog as site_catalog

        row = (site_catalog().get("regions") or {}).get(code) or {}
        locale = (row.get("default_locale") or "").strip()
        if locale:
            return locale
    except Exception:  # noqa: BLE001
        pass

    return territory_locale(code) or default_locale().replace("_", "-")


def format_number(value, locale="pt-BR") -> str:
    """Number in the country format: 105,67 (pt-BR) / 105.67 (en-US)."""
    number = Decimal(str(value)).quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)
    if number == number.to_integral_value():
        number = number.to_integral_value()
    return format_decimal(number, locale=_babel_locale(locale), decimal_quantization=False)


def format_money(amount, code, locale="pt-BR") -> str:
    """Currency value in the country format: R$ 1.234,50 / $246.90."""
    number = Decimal(str(amount)).quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)
    try:
        return format_currency(number, code or "USD", locale=_babel_locale(locale))
    except Exception:  # noqa: BLE001 - currency outside CLDR
        return f"{symbol_for(code, locale)} {format_number(number, locale)}".strip()


def convert_many(values, unit_code, region="") -> dict:
    """Converts numbers to the unit and currency usual in the target country.

    `values` are numbers already in the given unit (e.g. [400] in liters; for
    dimensions, [55, 70, 180] in centimeters).

    Returns:
        {
          "region", "locale", "dimension",
          "source_unit", "source_symbol",
          "unit", "symbol",          # unit displayed in the country
          "values": [105.67],        # converted numbers
          "value": "105.67",         # numbers formatted for the country
          "text": "105.67 gal",      # value + symbol
          "converted": True,
          "available": True,         # False = currency without a rate
          "rate": {"rate", "date", "source", "stale"} | None
        }
    """
    code = (unit_code or "").strip()
    region = (region or "").strip().upper()
    locale = locale_for_region(region)
    dimension = dimension_of(code)

    numbers = []
    for raw in values or []:
        try:
            numbers.append(float(raw))
        except (TypeError, ValueError):
            continue

    payload = {
        "region": region,
        "locale": locale,
        "dimension": dimension,
        "source_unit": code,
        "source_symbol": symbol_for(code, locale),
        "unit": code,
        "symbol": symbol_for(code, locale),
        "values": numbers,
        "value": "",
        "text": "",
        "converted": False,
        "available": True,
        "rate": None,
    }

    if not code:
        payload["value"] = " x ".join(format_number(v, locale) for v in numbers)
        payload["text"] = payload["value"]
        return payload

    # --- currency: converted with the daily rate -------------------------- #
    if dimension == "currency":
        target = region_currency(region) or code
        amount = numbers[0] if numbers else 0.0
        result = rates.convert(amount, code, target)

        if result is None:
            payload.update({
                "value": format_number(amount, locale),
                "text": format_money(amount, code, locale),
                "available": False,
            })
            return payload

        payload.update({
            "unit": target,
            "symbol": symbol_for(target, locale),
            "values": [round(result["value"], 2)],
            "value": format_number(result["value"], locale),
            "text": format_money(result["value"], target, locale),
            "converted": target != code,
            "rate": {
                "rate": result["rate"],
                "date": result["date"],
                "source": result["source"],
                "stale": result["stale"],
            },
        })
        return payload

    # --- physical dimension: source unit -> usual unit of the country ---- #
    if dimension in BASE_UNITS:
        target = display_unit_for(code, region)
        converted = [round(convert_between(v, code, target), 6) for v in numbers]
        text = " x ".join(format_number(v, locale) for v in converted)
        symbol = symbol_for(target, locale)
        payload.update({
            "unit": target,
            "symbol": symbol,
            "values": converted,
            "value": text,
            "text": f"{text} {symbol}".strip(),
            "converted": target != code,
        })
        return payload

    # --- label unit (GB, W, V...): does not convert ----------------------- #
    text = " x ".join(format_number(v, locale) for v in numbers)
    payload.update({
        "value": text,
        "text": f"{text} {payload['symbol']}".strip(),
    })
    return payload


def convert(value, unit_code, region="") -> dict:
    """Converts a single number (shortcut to convert_many)."""
    return convert_many([value], unit_code, region)


def dimensions_payload() -> dict:
    """Dimensions and base units (used by the catalog)."""
    return {"dimensions": {d: BASE_UNITS[d] for d in DIMENSIONS}}