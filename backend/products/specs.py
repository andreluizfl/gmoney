"""Product characteristic presentation in the visitor country unit.

The effective unit of a row is the one chosen in the selector
(`ProductSpecification.unit`); when empty it falls back to the unit of the
catalog attribute. The typed number stays in `value_text`; conversion
(pint/babel) happens only here, at display time.
"""

from localization.units import SpecValueError, convert_many, normalize_unit, parse_values


def spec_unit(spec) -> str:
    """Canonical code of the row unit (selector) or of the catalog attribute."""
    attribute = spec.attribute if getattr(spec, "attribute_id", None) else None
    raw = (getattr(spec, "unit", "") or "").strip()
    if not raw and attribute is not None:
        raw = (attribute.unit or "").strip()
    return normalize_unit(raw) or ""


def spec_numbers(spec) -> list:
    """Numbers typed in the row. Raises SpecValueError when they are not numbers."""
    raw = (spec.value_text or "").strip()
    if raw:
        return [float(value) for value in parse_values(raw)]
    if spec.value_number is not None:
        return [float(spec.value_number)]
    return []


def spec_payload(spec, region="") -> dict:
    """Display fields of a characteristic for the given region.

    `valor`          text already converted and formatted for the country;
    `value_original` number as typed (what the panel reopens in the field);
    `unit`           stored code (the panel selector selects this one);
    `display_unit`   symbol of the unit displayed in the country;
    `error`          message when the stored text is not numeric (legacy data).
    """
    unit = spec_unit(spec)
    raw = (spec.value_text or "").strip()

    payload = {
        "nome": spec.display_key,
        "chave": spec.display_key,
        "valor": raw,
        "value_original": raw,
        "unit": unit,
        "unit_symbol": "",
        "display_unit": "",
        "display_unit_code": "",
        "dimension": "",
        "converted": False,
        "available": True,
        "attribute": spec.attribute_id,
        "error": "",
    }

    try:
        numbers = spec_numbers(spec)
    except SpecValueError as exc:
        # Legacy value that is not a number: show as is and flag it in the panel.
        payload["error"] = str(exc)
        return payload

    if not numbers:
        return payload

    typed = " x ".join(f"{value:g}" for value in numbers)
    if not raw:
        payload["value_original"] = typed

    if not unit:
        payload["valor"] = typed
        return payload

    converted = convert_many(numbers, unit, region)
    payload.update({
        "valor": converted["text"],
        "unit_symbol": converted["source_symbol"],
        "display_unit": converted["symbol"],
        "display_unit_code": converted["unit"],
        "dimension": converted["dimension"],
        "converted": converted["converted"],
        "available": converted["available"],
    })
    return payload