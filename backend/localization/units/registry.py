"""Unit catalog, measurement systems and currencies.

From libraries:
  * pint  - conversion between units (including °C/°F and the US vs imperial
            gallon)
  * babel - currency in use in each territory, unit names and symbols, and
            number/currency formatting (CLDR data)

Kept here because no library provides it:
  * the curated list of units offered in the selector;
  * the measurement system of each country (metric/US/UK) - CLDR has it in
    measurementData, but babel does not expose it in the Python API;
  * the map "unit X -> equivalent unit in system Y" (cm->in, m->yd, kg->lb,
    L->gal, °C->°F), which is a product sheet display preference.

Panel overrides: Region.measurement_system and Region.units (see
region_overrides) sit in front of bare CLDR, so a country registered in the
Markets section can override the system and the usual unit per dimension.
"""

from __future__ import annotations

import unicodedata
from functools import lru_cache

from django.conf import settings
from django.core.cache import cache

from babel.core import get_global
from babel.numbers import (
    get_currency_name,
    get_currency_symbol,
    get_territory_currencies,
    list_currencies,
)
from babel.units import get_unit_name

DIMENSIONS = ("length", "mass", "volume", "area", "temperature")

DIMENSION_LABELS = {
    "length": "Comprimento",
    "mass": "Massa",
    "volume": "Volume",
    "area": "Área",
    "temperature": "Temperatura",
    "currency": "Moeda",
    "label": "Outras unidades (sem conversão)",
}

BASE_UNITS = {
    "length": "centimeter",
    "mass": "gram",
    "volume": "milliliter",
    "area": "square_centimeter",
    "temperature": "celsius",
}

# Unit the selector suggests for the dimension (before applying the country).
PREFERRED_BASE = {
    "length": "centimeter",
    "mass": "kilogram",
    "volume": "liter",
    "area": "square_meter",
    "temperature": "celsius",
}

# code -> (dimension, pint expression, CLDR id, aliases)
UNIT_SPECS = {
    # --- length ---------------------------------------------------------- #
    "millimeter": ("length", "mm", "millimeter", ("mm", "milimetro", "milimetros")),
    "centimeter": ("length", "cm", "centimeter", ("cm", "centimetro", "centimetros")),
    "meter": ("length", "m", "meter", ("m", "metro", "metros")),
    "kilometer": ("length", "km", "kilometer", ("km", "quilometro", "quilometros")),
    "inch": ("length", "inch", "inch", ("in", "inch", "inches", "polegada", "polegadas")),
    "foot": ("length", "foot", "foot", ("ft", "foot", "feet", "pe", "pes")),
    "yard": ("length", "yard", "yard", ("yd", "yard", "yards", "jarda", "jardas")),
    "mile": ("length", "mile", "mile", ("mi", "mile", "miles", "milha", "milhas")),

    # --- mass ------------------------------------------------------------ #
    "milligram": ("mass", "mg", "milligram", ("mg", "miligrama", "miligramas")),
    "gram": ("mass", "g", "gram", ("g", "grama", "gramas", "gram", "grams")),
    "kilogram": ("mass", "kg", "kilogram", (
        "kg", "quilo", "quilos", "quilograma", "quilogramas", "kilogram", "kilograms",
    )),
    "tonne": ("mass", "metric_ton", "metric-ton", ("t", "ton", "tonne", "tonelada", "toneladas")),
    "ounce": ("mass", "ounce", "ounce", ("oz", "ounce", "ounces", "onca", "oncas")),
    "pound": ("mass", "pound", "pound", ("lb", "lbs", "pound", "pounds", "libra", "libras")),
    "stone": ("mass", "stone", "stone", ("st", "stone", "stones")),

    # --- volume ----------------------------------------------------------- #
    "milliliter": ("volume", "ml", "milliliter", ("ml", "mililitro", "mililitros")),
    "liter": ("volume", "liter", "liter", (
        "l", "lt", "litro", "litros", "liter", "liters", "litre", "litres",
    )),
    "cubic_centimeter": ("volume", "cm**3", "cubic-centimeter", ("cm3", "cm³", "cc")),
    "cubic_meter": ("volume", "m**3", "cubic-meter", ("m3", "m³")),
    "fluid_ounce": ("volume", "fluid_ounce", "fluid-ounce", (
        "fl oz", "floz", "onca liquida", "oncas liquidas",
    )),
    "cup": ("volume", "cup", "cup", ("cup", "cups", "xicara", "xicaras")),
    "pint": ("volume", "pint", "pint", ("pt", "pint", "pints")),
    "quart": ("volume", "quart", "quart", ("qt", "quart", "quarts")),
    "gallon": ("volume", "gallon", "gallon", ("gal", "gallon", "gallons", "galao", "galoes")),
    "gallon_imperial": ("volume", "imperial_gallon", "gallon-imperial", (
        "gal imp", "gal_imp", "galao imperial", "imperial gallon",
    )),

    # --- area ------------------------------------------------------------- #
    "square_millimeter": ("area", "mm**2", "square-millimeter", ("mm2", "mm²")),
    "square_centimeter": ("area", "cm**2", "square-centimeter", ("cm2", "cm²")),
    "square_meter": ("area", "m**2", "square-meter", ("m2", "m²")),
    "square_inch": ("area", "inch**2", "square-inch", ("in2", "in²", "sq in")),
    "square_foot": ("area", "foot**2", "square-foot", ("ft2", "ft²", "sq ft")),
    "square_yard": ("area", "yard**2", "square-yard", ("yd2", "yd²", "sq yd")),

    # --- temperature ------------------------------------------------------ #
    "celsius": ("temperature", "degC", "celsius", (
        "c", "°c", "celsius", "grau celsius", "graus celsius", "degc",
    )),
    "fahrenheit": ("temperature", "degF", "fahrenheit", (
        "f", "°f", "fahrenheit", "grau fahrenheit", "graus fahrenheit", "degf",
    )),
    "kelvin": ("temperature", "kelvin", "kelvin", ("k", "kelvin")),
}

# Label units: they do not convert, they only require a number (128 GB, 220 V).
LABEL_UNITS = {
    "gb": ("Gigabyte", ("gb", "gigabyte", "gigabytes")),
    "tb": ("Terabyte", ("tb", "terabyte", "terabytes")),
    "mb": ("Megabyte", ("mb", "megabyte", "megabytes")),
    "kb": ("Kilobyte", ("kb", "kilobyte", "kilobytes")),
    "w": ("Watt", ("w", "watt", "watts")),
    "kw": ("Quilowatt", ("kw", "quilowatt", "kilowatt")),
    "v": ("Volt", ("v", "volt", "volts")),
    "hz": ("Hertz", ("hz", "hertz")),
    "khz": ("Quilohertz", ("khz",)),
    "ghz": ("Gigahertz", ("ghz",)),
    "mah": ("Miliampère-hora", ("mah",)),
    "wh": ("Watt-hora", ("wh",)),
    "kwh": ("Quilowatt-hora", ("kwh",)),
    "rpm": ("Rotação por minuto", ("rpm",)),
    "db": ("Decibel", ("db", "decibel", "decibeis")),
    "px": ("Pixel", ("px", "pixel", "pixels")),
    "mp": ("Megapixel", ("mp", "mpx", "megapixel", "megapixels")),
    "bps": ("Bits por segundo", ("bps", "kbps", "mbps", "gbps")),
    "bit": ("Bit", ("bit", "bits")),
    "kcal": ("Caloria", ("cal", "kcal", "caloria", "calorias")),
    "un": ("Unidade", ("un", "und", "unid", "unidade", "unidades")),
}

# Short names CLDR does not cover in Portuguese (typing shortcuts only).
CURRENCY_ALIASES = {
    "dolar": "USD", "dolares": "USD",
    "euro": "EUR", "euros": "EUR",
    "libra": "GBP", "libras": "GBP",
    "real": "BRL", "reais": "BRL",
    "iene": "JPY", "yuan": "CNY",
}

# --------------------------------------------------------------------------- #
# Measurement system of each country - mirror of the CLDR measurementData.
#
# CLDR (supplementalData):
#   <measurementSystem type="metric" territories="001"/>   -> default
#   <measurementSystem type="US" territories="LR MM US"/>
#   <measurementSystem type="UK" territories="GB"/>
#   <measurementSystem type="US" category="temperature" territories="BS BZ KY PR PW"/>
#   <measurementSystem type="metric" category="temperature" territories="LR MM"/>
# --------------------------------------------------------------------------- #
_SYSTEM_BY_TERRITORY = {"US": "US", "LR": "US", "MM": "US", "GB": "UK"}
_TEMPERATURE_SYSTEM_BY_TERRITORY = {
    "BS": "US", "BZ": "US", "KY": "US", "PR": "US", "PW": "US",
    "LR": "metric", "MM": "metric",
}

# System each unit belongs to (anything missing here is metric).
UNIT_SYSTEMS = {
    "inch": "US", "foot": "US", "yard": "US", "mile": "US",
    "ounce": "US", "pound": "US",
    "fluid_ounce": "US", "cup": "US", "pint": "US", "quart": "US", "gallon": "US",
    "square_inch": "US", "square_foot": "US", "square_yard": "US",
    "fahrenheit": "US",
    "stone": "UK", "gallon_imperial": "UK",
}

# Equivalent unit in each system (display preference).
# Key: stored unit -> target system -> displayed unit.
SYSTEM_EQUIVALENTS = {
    "length": {
        "millimeter": {"US": "inch", "UK": "inch"},
        "centimeter": {"US": "inch", "UK": "inch"},
        "meter": {"US": "yard", "UK": "yard"},
        "kilometer": {"US": "mile", "UK": "mile"},
        "inch": {"metric": "centimeter"},
        "foot": {"metric": "centimeter"},
        "yard": {"metric": "meter"},
        "mile": {"metric": "kilometer"},
    },
    "mass": {
        "milligram": {"US": "ounce", "UK": "ounce"},
        "gram": {"US": "ounce", "UK": "ounce"},
        "kilogram": {"US": "pound", "UK": "pound"},
        "tonne": {"US": "pound", "UK": "pound"},
        "ounce": {"metric": "gram"},
        "pound": {"metric": "kilogram"},
        "stone": {"metric": "kilogram", "US": "pound"},
    },
    "volume": {
        "milliliter": {"US": "fluid_ounce", "UK": "fluid_ounce"},
        "cubic_centimeter": {"US": "fluid_ounce", "UK": "fluid_ounce"},
        "liter": {"US": "gallon", "UK": "gallon_imperial"},
        "cubic_meter": {"US": "gallon", "UK": "gallon_imperial"},
        "fluid_ounce": {"metric": "milliliter"},
        "cup": {"metric": "milliliter"},
        "pint": {"metric": "milliliter"},
        "quart": {"metric": "liter"},
        "gallon": {"metric": "liter", "UK": "gallon_imperial"},
        "gallon_imperial": {"metric": "liter", "US": "gallon"},
    },
    "area": {
        "square_millimeter": {"US": "square_inch", "UK": "square_inch"},
        "square_centimeter": {"US": "square_inch", "UK": "square_inch"},
        "square_meter": {"US": "square_foot", "UK": "square_foot"},
        "square_inch": {"metric": "square_centimeter"},
        "square_foot": {"metric": "square_meter"},
        "square_yard": {"metric": "square_meter"},
    },
    "temperature": {
        "celsius": {"US": "fahrenheit"},
        "fahrenheit": {"metric": "celsius", "UK": "celsius"},
    },
}

_CLDR = {code: spec[2] for code, spec in UNIT_SPECS.items()}


# --------------------------------------------------------------------------- #
# Text and locale
# --------------------------------------------------------------------------- #
def fold(text) -> str:
    """Lowercase, no accent, no trailing dot, collapsed spaces."""
    raw = unicodedata.normalize("NFKD", str(text or "").strip().lower())
    raw = "".join(ch for ch in raw if not unicodedata.combining(ch))
    raw = raw.replace("\u00a0", " ")
    return " ".join(raw.split()).rstrip(".")


def default_locale() -> str:
    """Site locale (settings.LANGUAGE_CODE) in babel format (pt_BR)."""
    return (getattr(settings, "LANGUAGE_CODE", "en") or "en").replace("-", "_")


def babel_locale_tag(locale=None) -> str:
    """'pt-br' / 'pt_BR' / None -> 'pt_BR'."""
    tag = (locale or "").strip().replace("-", "_")
    return tag or default_locale()


# --------------------------------------------------------------------------- #
# Names and symbols (babel / CLDR)
# --------------------------------------------------------------------------- #
@lru_cache(maxsize=None)
def _unit_name(code, length, locale):
    cldr = _CLDR.get(code)
    if not cldr:
        return ""
    try:
        return get_unit_name(cldr, length=length, locale=locale) or ""
    except Exception:  # noqa: BLE001 - missing CLDR entry must not break the catalog
        return ""


@lru_cache(maxsize=None)
def currency_label(code, locale=None) -> str:
    try:
        return get_currency_name(code, locale=babel_locale_tag(locale)) or code
    except Exception:  # noqa: BLE001
        return code


@lru_cache(maxsize=None)
def currency_symbol(code, locale=None) -> str:
    try:
        return get_currency_symbol(code, locale=babel_locale_tag(locale)) or code
    except Exception:  # noqa: BLE001
        return code


def symbol_for(code, locale=None) -> str:
    """Displayed symbol: 'cm', 'kg', 'L', 'gal', 'R$', 'GB'."""
    code = code or ""
    tag = babel_locale_tag(locale)
    if code in UNIT_SPECS:
        return _unit_name(code, "short", tag) or code
    if code in _currency_set():
        return currency_symbol(code, tag)
    if code in LABEL_UNITS:
        return code.upper()
    return code


def label_for(code, locale=None) -> str:
    """Long name: 'Centímetro', 'Quilograma', 'Real brasileiro'."""
    code = code or ""
    tag = babel_locale_tag(locale)
    if code in UNIT_SPECS:
        return _unit_name(code, "long", tag) or code
    if code in _currency_set():
        return currency_label(code, tag)
    if code in LABEL_UNITS:
        return LABEL_UNITS[code][0]
    return code


# --------------------------------------------------------------------------- #
# Currencies (babel / CLDR)
# --------------------------------------------------------------------------- #
@lru_cache(maxsize=1)
def currency_codes() -> tuple:
    """Currencies in use today, derived from CLDR through babel."""
    codes = set()
    try:
        territories = get_global("territory_currencies") or {}
    except Exception:  # noqa: BLE001
        territories = {}

    for territory in territories:
        try:
            codes.update(get_territory_currencies(territory))
        except Exception:  # noqa: BLE001
            continue

    if not codes:
        try:
            codes = set(list_currencies())
        except Exception:  # noqa: BLE001
            codes = set()

    return tuple(sorted(c for c in codes if len(c) == 3 and c.isalpha()))


@lru_cache(maxsize=1)
def _currency_set() -> frozenset:
    return frozenset(currency_codes())


# --------------------------------------------------------------------------- #
# Alias index (code, name, symbol, aliases)
# --------------------------------------------------------------------------- #
@lru_cache(maxsize=None)
def _alias_table(locale):
    table = {}

    def add(name, code):
        folded = fold(name)
        if not folded:
            return
        table.setdefault(folded, code)
        compact = folded.replace(" ", "")
        if compact and compact != folded:
            table.setdefault(compact, code)

    for code in UNIT_SPECS:
        add(code, code)
        add(label_for(code, locale), code)
        add(symbol_for(code, locale), code)
        for alias in UNIT_SPECS[code][3]:
            add(alias, code)

    for code, (label, aliases) in LABEL_UNITS.items():
        add(code, code)
        add(label, code)
        for alias in aliases:
            add(alias, code)

    # Currency: code and full name always; first name term and symbol only
    # when they identify a single currency ("R$" -> BRL, but "$" is ambiguous).
    first_terms, symbols = {}, {}
    for code in currency_codes():
        add(code, code)
        name = currency_label(code, locale)
        add(name, code)
        if name:
            first_terms.setdefault(fold(name).split(" ")[0], set()).add(code)
        symbol = currency_symbol(code, locale)
        if symbol:
            symbols.setdefault(fold(symbol), set()).add(code)

    for token, codes in (*first_terms.items(), *symbols.items()):
        if token and len(codes) == 1:
            table.setdefault(token, next(iter(codes)))

    for alias, code in CURRENCY_ALIASES.items():
        add(alias, code)

    return table


def normalize_unit(text, locale=None):
    """Canonical code of the unit ('L', 'litro', 'litros', 'R$' -> code).

    Returns "" for empty text and None when the unit is unknown.
    """
    folded = fold(text)
    if not folded:
        return ""
    table = _alias_table(babel_locale_tag(locale))
    if folded in table:
        return table[folded]
    compact = folded.replace(" ", "")
    return table.get(compact)


# --------------------------------------------------------------------------- #
# Lookups
# --------------------------------------------------------------------------- #
def dimension_of(code) -> str:
    code = code or ""
    if code in UNIT_SPECS:
        return UNIT_SPECS[code][0]
    if code in _currency_set():
        return "currency"
    if code in LABEL_UNITS:
        return "label"
    return ""


def is_currency(code) -> bool:
    return dimension_of(code) == "currency"


def physical_codes(dimension) -> list:
    return [code for code, spec in UNIT_SPECS.items() if spec[0] == dimension]


def label_codes() -> list:
    return list(LABEL_UNITS)


def unit_system(code) -> str:
    return UNIT_SYSTEMS.get(code, "metric")


# --------------------------------------------------------------------------- #
# Panel overrides (Region.measurement_system / Region.units)
# --------------------------------------------------------------------------- #
REGION_OVERRIDES_KEY = "localization:region-overrides"
REGION_OVERRIDES_TTL = 60


def region_overrides(region) -> dict:
    """Panel overrides for a country: measurement system and usual units.

    Cached for 60 s; the Region signal clears the key on every save/delete.
    An unregistered or inactive country returns {} and CLDR decides.
    """
    code = (region or "").strip().upper()
    if not code:
        return {}
    try:
        rows = cache.get(REGION_OVERRIDES_KEY)
        if rows is None:
            from localization.models import Region

            rows = {
                row["code"].upper(): {
                    "measurement_system": row.get("measurement_system") or "",
                    "units": row.get("units") or {},
                }
                for row in Region.objects.filter(is_active=True).values(
                    "code", "measurement_system", "units"
                )
            }
            cache.set(REGION_OVERRIDES_KEY, rows, REGION_OVERRIDES_TTL)
        return rows.get(code) or {}
    except Exception:  # noqa: BLE001 - cache/database down must not break display
        return {}


def cldr_measurement_system(region="", dimension="") -> str:
    """Measurement system from CLDR only (no panel override)."""
    code = (region or "").strip().upper()
    if not code:
        return "metric"
    if dimension == "temperature":
        forced = _TEMPERATURE_SYSTEM_BY_TERRITORY.get(code)
        if forced:
            return forced
    return _SYSTEM_BY_TERRITORY.get(code, "metric")


def measurement_system(region="", dimension="") -> str:
    """Measurement system of the country: panel override, else CLDR."""
    code = (region or "").strip().upper()
    if not code:
        return "metric"
    override = (region_overrides(code).get("measurement_system") or "").strip()
    if override:
        return override
    return cldr_measurement_system(code, dimension)


def region_currency(region="") -> str:
    """Currency of the country: site catalog (Region.currency) -> CLDR."""
    code = (region or "").strip().upper()
    if not code:
        return ""

    try:
        from localization.services import catalog as site_catalog

        row = (site_catalog().get("regions") or {}).get(code) or {}
        currency = (row.get("currency") or "").strip().upper()
        if currency:
            return currency
    except Exception:  # noqa: BLE001 - database/cache down must not break display
        pass

    try:
        currencies = get_territory_currencies(code)
    except Exception:  # noqa: BLE001
        currencies = []
    return currencies[0].upper() if currencies else ""


def display_unit_for(code, region="") -> str:
    """Unit displayed to a visitor of the given country."""
    code = (code or "").strip()
    if not code:
        return ""

    region = (region or "").strip().upper()
    dimension = dimension_of(code)

    if dimension == "currency":
        return region_currency(region) or code
    if dimension not in BASE_UNITS:
        return code  # label unit (GB, W, V) or unknown code

    system = measurement_system(region, dimension)
    if unit_system(code) == system:
        return code
    return (SYSTEM_EQUIVALENTS.get(dimension, {}).get(code) or {}).get(system) or code


def preferred_unit(region, dimension) -> str:
    """Usual unit of the country for the dimension (selector suggestion)."""
    if dimension == "currency":
        return region_currency(region)
    stored = (region_overrides(region).get("units") or {}).get(dimension) or ""
    if stored:
        return stored
    base = PREFERRED_BASE.get(dimension)
    return display_unit_for(base, region) if base else ""


# --------------------------------------------------------------------------- #
# Conversion (pint)
# --------------------------------------------------------------------------- #
@lru_cache(maxsize=1)
def ureg():
    """pint registry (created once per process)."""
    import pint

    return pint.UnitRegistry()


def convert_between(value, source, target):
    """Converts `value` from `source` to `target` using pint."""
    if not source or not target or source == target:
        return float(value)

    source_spec = UNIT_SPECS.get(source)
    target_spec = UNIT_SPECS.get(target)
    if not source_spec or not target_spec:
        return float(value)

    quantity = ureg().Quantity(float(value), source_spec[1])
    return float(quantity.to(target_spec[1]).magnitude)


def to_base(code, value):
    """Value in the given unit converted to the base unit of the dimension."""
    dimension = dimension_of(code)
    base = BASE_UNITS.get(dimension)
    if not base or base == code:
        return float(value)
    return convert_between(value, code, base)


def from_base(code, value):
    """Value in the base unit converted to the given unit."""
    dimension = dimension_of(code)
    base = BASE_UNITS.get(dimension)
    if not base or base == code:
        return float(value)
    return convert_between(value, base, code)