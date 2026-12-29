"""Unit engine: catalog, value parsing and per-country conversion.

Built on pint (conversion) and babel (territory currency, unit names and
symbols, number and currency formatting). The catalog is the single source
of truth: the frontend reads everything through endpoints.
"""

from .registry import (
    BASE_UNITS,
    DIMENSION_LABELS,
    DIMENSIONS,
    LABEL_UNITS,
    PREFERRED_BASE,
    SYSTEM_EQUIVALENTS,
    UNIT_SPECS,
    UNIT_SYSTEMS,
    babel_locale_tag,
    currency_codes,
    default_locale,
    dimension_of,
    display_unit_for,
    from_base,
    is_currency,
    label_codes,
    label_for,
    measurement_system,
    normalize_unit,
    physical_codes,
    preferred_unit,
    region_currency,
    symbol_for,
    to_base,
    unit_system,
)
from .parsing import SpecValueError, parse_number, parse_values, split_components
from .conversion import (
    convert_between,
    convert_many,
    format_money,
    format_number,
    locale_for_region,
)

__all__ = [
    "BASE_UNITS", "DIMENSION_LABELS", "DIMENSIONS", "LABEL_UNITS",
    "PREFERRED_BASE", "SYSTEM_EQUIVALENTS", "UNIT_SPECS", "UNIT_SYSTEMS",
    "SpecValueError", "babel_locale_tag", "convert_between", "convert_many",
    "currency_codes", "default_locale", "dimension_of", "display_unit_for",
    "format_money", "format_number", "from_base", "is_currency", "label_codes",
    "label_for", "locale_for_region", "measurement_system", "normalize_unit",
    "parse_number", "parse_values", "physical_codes", "preferred_unit",
    "region_currency", "split_components", "symbol_for", "to_base", "unit_system",
]