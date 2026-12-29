"""Catalog of the engine: selector units and the profile of each country."""

from __future__ import annotations

from .conversion import locale_for_region
from .registry import (
    BASE_UNITS,
    DIMENSION_LABELS,
    DIMENSIONS,
    LABEL_UNITS,
    currency_codes,
    label_for,
    measurement_system,
    physical_codes,
    preferred_unit,
    region_currency,
    symbol_for,
)


def unit_groups(locale=None) -> list:
    """Every selector group: physical units, currencies and label units."""
    groups = []

    for dimension in DIMENSIONS:
        units = [
            {
                "code": code,
                "symbol": symbol_for(code, locale),
                "label": label_for(code, locale),
            }
            for code in physical_codes(dimension)
        ]
        units.sort(key=lambda item: item["label"])
        groups.append({
            "dimension": dimension,
            "label": DIMENSION_LABELS[dimension],
            "base": BASE_UNITS[dimension],
            "units": units,
        })

    currencies = [
        {
            "code": code,
            "symbol": symbol_for(code, locale),
            "label": label_for(code, locale),
        }
        for code in currency_codes()
    ]
    currencies.sort(key=lambda item: item["label"])
    groups.append({
        "dimension": "currency",
        "label": DIMENSION_LABELS["currency"],
        "base": "",
        "units": currencies,
    })

    labels = [
        {"code": code, "symbol": code.upper(), "label": label}
        for code, (label, _aliases) in LABEL_UNITS.items()
    ]
    labels.sort(key=lambda item: item["label"])
    groups.append({
        "dimension": "label",
        "label": DIMENSION_LABELS["label"],
        "base": "",
        "units": labels,
    })

    return groups


def region_profile(region, row=None, locale=None) -> dict:
    """Country profile: currency, locale, measurement system, usual unit."""
    row = row or {}
    currency = (row.get("currency") or "").strip().upper() or region_currency(region)

    return {
        "code": region,
        "currency": currency,
        "currency_symbol": symbol_for(currency, locale) if currency else "",
        "currency_label": label_for(currency, locale) if currency else "",
        "locale": (row.get("default_locale") or "").strip() or locale_for_region(region),
        "systems": {d: measurement_system(region, d) for d in DIMENSIONS},
        "preferred": {d: preferred_unit(region, d) for d in DIMENSIONS},
    }


def region_profiles(locale=None) -> list:
    """Registered countries (source: Region) with the usual unit per dimension."""
    try:
        from localization.services import catalog as site_catalog

        data = site_catalog()
    except Exception:  # noqa: BLE001
        data = {}

    profiles = [
        region_profile(code, row, locale)
        for code, row in (data.get("regions") or {}).items()
    ]
    profiles.sort(key=lambda item: item["code"])
    return profiles


def build_catalog(locale=None) -> dict:
    """Payload of GET /api/localization/units/."""
    return {
        "locale": locale or "",
        "groups": unit_groups(locale),
        "regions": region_profiles(locale),
        "dimensions": DIMENSION_LABELS,
        "base_units": BASE_UNITS,
    }