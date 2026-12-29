"""Daily exchange rates for currency conversion.

Primary: ExchangeRate-API Open Access - no key, daily update, attribution
         required (https://www.exchangerate-api.com).
Backup:  Frankfurter - no key, central bank reference rates
         (https://frankfurter.dev).

No rate is hardcoded: there is a cache (6h fresh / 7 days stale). When both
sources fail, convert() returns None and the display keeps the original
currency, flagging the rate as unavailable.
"""

from __future__ import annotations

import json
import urllib.error
import urllib.request
from datetime import datetime, timezone

from django.conf import settings
from django.core.cache import cache

PRIMARY_URL = "https://open.er-api.com/v6/latest/USD"
BACKUP_URL = "https://api.frankfurter.dev/v1/latest?base=USD"

FRESH_KEY = "localization:fx:fresh"
STALE_KEY = "localization:fx:stale"
FRESH_TTL = 60 * 60 * 6
STALE_TTL = 60 * 60 * 24 * 7
TIMEOUT = int(getattr(settings, "CURRENCY_RATES_TIMEOUT", 6))
USER_AGENT = "gmoney/1.0 (currency conversion)"

ATTRIBUTION = {
    "text": "Rates By Exchange Rate API",
    "url": "https://www.exchangerate-api.com",
}


def _get_json(url):
    request = urllib.request.Request(url, headers={"User-Agent": USER_AGENT})
    with urllib.request.urlopen(request, timeout=TIMEOUT) as response:
        return json.loads(response.read().decode("utf-8"))


def _clean_rates(rates) -> dict:
    clean = {}
    for code, value in (rates or {}).items():
        try:
            number = float(value)
        except (TypeError, ValueError):
            continue
        if number > 0:
            clean[str(code).upper()] = number
    return clean


def _from_primary(payload):
    if not isinstance(payload, dict) or payload.get("result") != "success":
        return None
    rates = _clean_rates(payload.get("rates"))
    if not rates:
        return None
    return {
        "base": (payload.get("base_code") or "USD").upper(),
        "rates": rates,
        "date": payload.get("time_last_update_utc") or "",
        "source": "open.er-api.com",
    }


def _from_backup(payload):
    if not isinstance(payload, dict):
        return None
    rates = _clean_rates(payload.get("rates"))
    if not rates:
        return None
    return {
        "base": (payload.get("base") or "USD").upper(),
        "rates": rates,
        "date": payload.get("date") or "",
        "source": "api.frankfurter.dev",
    }


def _fetch():
    for url, parser in ((PRIMARY_URL, _from_primary), (BACKUP_URL, _from_backup)):
        try:
            data = parser(_get_json(url))
        except (urllib.error.URLError, urllib.error.HTTPError, ValueError, OSError):
            continue
        if data:
            data["fetched_at"] = datetime.now(timezone.utc).isoformat()
            data["stale"] = False
            return data
    return None


def get_rates(force=False):
    """Rate table (USD base). Returns None when nothing is available."""
    if not force:
        fresh = cache.get(FRESH_KEY)
        if fresh:
            return fresh

    data = _fetch()
    if data:
        cache.set(FRESH_KEY, data, FRESH_TTL)
        cache.set(STALE_KEY, data, STALE_TTL)
        return data

    stale = cache.get(STALE_KEY)
    if stale:
        return {**stale, "stale": True}
    return None


def invalidate():
    cache.delete(FRESH_KEY)
    cache.delete(STALE_KEY)


def convert(amount, source, target):
    """Converts `amount` from `source` to `target` with the daily rate.

    Returns None when there is no rate for the pair.
    """
    source = (source or "").strip().upper()
    target = (target or "").strip().upper()
    value = float(amount or 0)

    if not source:
        return None
    if not target or target == source:
        return {
            "value": value,
            "rate": 1.0,
            "from_currency": source,
            "to_currency": source,
            "date": "",
            "source": "",
            "stale": False,
        }

    table = get_rates()
    if not table:
        return None

    rates = table.get("rates") or {}
    if source not in rates or target not in rates:
        return None

    rate = rates[target] / rates[source]
    return {
        "value": value * rate,
        "rate": rate,
        "from_currency": source,
        "to_currency": target,
        "date": table.get("date") or "",
        "source": table.get("source") or "",
        "stale": bool(table.get("stale")),
    }


def payload(force=False) -> dict:
    """Response of the rate endpoint."""
    table = get_rates(force=force)
    if not table:
        return {
            "available": False,
            "base": "USD",
            "rates": {},
            "date": "",
            "source": "",
            "stale": False,
            "attribution": ATTRIBUTION,
        }
    return {
        "available": True,
        "base": table.get("base") or "USD",
        "rates": table.get("rates") or {},
        "date": table.get("date") or "",
        "source": table.get("source") or "",
        "stale": bool(table.get("stale")),
        "attribution": ATTRIBUTION,
    }