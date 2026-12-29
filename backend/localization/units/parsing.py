"""Reading of the value field: numbers only, or a list 'a x b x c'.

The value field stores numbers only; the unit comes from the selector.
An annotation in parentheses is tolerated and dropped:
"55 x 70 x 180 (L x P x A)".
"""

from __future__ import annotations

import re
from decimal import Decimal, InvalidOperation

NUMBER_RE = r"[+-]?\d+(?:[.,]\d+)*"
NUMBER_FULL_RE = re.compile(rf"^{NUMBER_RE}$")
PARENTHESES_RE = re.compile(r"\([^)]*\)")

# Measure separator: " x " with spaces, or "x"/"×"/"*" between digits.
# "box 5" is not a separator (the x is neither between spaces nor digits).
SEPARATOR_RE = re.compile(r"\s+[xX×*]\s+|(?<=\d)[xX×*](?=\d)")

MAX_COMPONENTS = 4  # "Width x Length x Height" plus one spare slot


class SpecValueError(ValueError):
    """Characteristic value that cannot be interpreted."""


def clean_text(text) -> str:
    return PARENTHESES_RE.sub(" ", str(text or "")).strip()


def split_components(text) -> list:
    cleaned = clean_text(text)
    if not cleaned:
        return []
    return [part.strip() for part in SEPARATOR_RE.split(cleaned) if part and part.strip()]


def parse_number(token) -> Decimal:
    """Reads a number in pt-BR convention: decimal comma, thousand dot.

    "1.234,5" -> 1234.5 | "1,5" -> 1.5 | "1.5" -> 1.5 | "1.234" -> 1234
    """
    raw = str(token or "").strip().replace(" ", "").replace("\u00a0", "")
    raw = raw.replace("−", "-").replace("–", "-")
    if not raw:
        raise SpecValueError("Informe um número.")

    negative = raw.startswith("-")
    digits = raw.lstrip("+-")

    if "," in digits and "." in digits:
        if digits.rfind(",") > digits.rfind("."):
            digits = digits.replace(".", "").replace(",", ".")
        else:
            digits = digits.replace(",", "")
    elif "," in digits:
        digits = digits.replace(",", ".")
    elif "." in digits and re.fullmatch(r"\d{1,3}(\.\d{3})+", digits):
        digits = digits.replace(".", "")

    if not re.fullmatch(r"\d+(?:\.\d+)?", digits):
        raise SpecValueError(f'Não foi possível ler o número "{token}".')

    try:
        value = Decimal(digits)
    except InvalidOperation as exc:
        raise SpecValueError(f'Não foi possível ler o número "{token}".') from exc

    return -value if negative else value


def parse_values(text) -> list:
    """Numbers in the value field.

    "400" -> [400] | "55 x 70 x 180" -> [55, 70, 180] | "" -> []
    Anything else raises SpecValueError.
    """
    raw = (text or "").strip()
    if not raw:
        return []

    parts = split_components(raw)
    if not parts:
        raise SpecValueError("Valor inválido.")
    if len(parts) > MAX_COMPONENTS:
        raise SpecValueError(
            f"Informe no máximo {MAX_COMPONENTS} medidas separadas por x."
        )

    values = []
    for part in parts:
        if not NUMBER_FULL_RE.match(part):
            raise SpecValueError(
                f'Valor inválido: "{part}". Informe apenas números — para dimensões '
                'use "55 x 70 x 180" (a unidade vem do seletor).'
            )
        values.append(parse_number(part))
    return values