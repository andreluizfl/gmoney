# backend/markets/flags.py
"""FLAG de mercados: um inteiro com um bit por país.

Mesmo espírito do enum de flags em C/C++:

    BR = 1 << 0   (00000001)
    US = 1 << 1   (00000010)
    AR = 1 << 2   (00000100)
    ...

Combinar países é OR; testar um país é AND:

    mask = mask_from_codes(["BR", "JP"])
    mask_has(mask, "BR")   # True
    mask_has(mask, "AR")   # False

A ordem de MARKET_CODES é fixa: um bit nunca muda de dono, então máscaras já
gravadas no banco continuam válidas. País novo entra sempre no fim da lista.
"""

MAX_BITS = 32

MARKET_CODES = (
    "BR", "US", "AR", "MX", "ES", "PT", "JP", "CA",
    "GB", "DE", "FR", "IT", "NL", "AU", "NZ", "CL",
    "CO", "PE", "UY", "PY", "BO", "VE", "EC", "CR",
    "PA", "DO", "GT", "HN", "SV", "NI", "IE", "CH",
)

MARKET_BITS = {code: 1 << index for index, code in enumerate(MARKET_CODES)}

ALL_MARKETS_MASK = 0
for _bit in MARKET_BITS.values():
    ALL_MARKETS_MASK |= _bit

# Metadados dos países do registro. Ficam em Python (e não no banco) porque o
# código do registro é a fonte de verdade: assim o link de afiliado aceita "BR"
# mesmo com a tabela Market vazia — a linha é criada sob demanda por
# markets.services.ensure_market(). A posição segue a ordem dos bits.
MARKET_INFO = {
    code: {"name": name, "currency": currency, "locale": locale, "position": index + 1}
    for index, (code, name, currency, locale) in enumerate(
        [
            ("BR", "Brasil", "BRL", "pt-br"),
            ("US", "Estados Unidos", "USD", "en"),
            ("AR", "Argentina", "ARS", "es"),
            ("MX", "México", "MXN", "es"),
            ("ES", "Espanha", "EUR", "es"),
            ("PT", "Portugal", "EUR", "pt"),
            ("JP", "Japão", "JPY", "ja"),
            ("CA", "Canadá", "CAD", "en"),
            ("GB", "Reino Unido", "GBP", "en"),
            ("DE", "Alemanha", "EUR", "de"),
            ("FR", "França", "EUR", "fr"),
            ("IT", "Itália", "EUR", "it"),
            ("NL", "Países Baixos", "EUR", "nl"),
            ("AU", "Austrália", "AUD", "en"),
            ("NZ", "Nova Zelândia", "NZD", "en"),
            ("CL", "Chile", "CLP", "es"),
            ("CO", "Colômbia", "COP", "es"),
            ("PE", "Peru", "PEN", "es"),
            ("UY", "Uruguai", "UYU", "es"),
            ("PY", "Paraguai", "PYG", "es"),
            ("BO", "Bolívia", "BOB", "es"),
            ("VE", "Venezuela", "VES", "es"),
            ("EC", "Equador", "USD", "es"),
            ("CR", "Costa Rica", "CRC", "es"),
            ("PA", "Panamá", "USD", "es"),
            ("DO", "República Dominicana", "DOP", "es"),
            ("GT", "Guatemala", "GTQ", "es"),
            ("HN", "Honduras", "HNL", "es"),
            ("SV", "El Salvador", "USD", "es"),
            ("NI", "Nicarágua", "NIO", "es"),
            ("IE", "Irlanda", "EUR", "en"),
            ("CH", "Suíça", "CHF", "de"),
        ]
    )
}


def market_bit(code) -> int:
    """Bit do país (ex.: "BR" -> 1, "US" -> 2). 0 quando o país não está no registro."""
    return MARKET_BITS.get((code or "").strip().upper(), 0)


def mask_from_codes(codes) -> int:
    """OR dos bits de uma coleção de códigos de país."""
    mask = 0
    for code in codes or ():
        mask |= market_bit(code)
    return mask


def codes_from_mask(mask) -> list:
    """Códigos ligados na FLAG, na ordem dos bits."""
    value = int(mask or 0)
    return [code for code in MARKET_CODES if value & MARKET_BITS[code]]


def mask_has(mask, code) -> bool:
    """AND: True quando o país está ligado na FLAG."""
    bit = market_bit(code)
    return bool(bit) and bool(int(mask or 0) & bit)


def market_name(code) -> str:
    """Nome do país pelo registro, com o próprio código como reserva."""
    normalized = (code or "").strip().upper()
    return MARKET_INFO.get(normalized, {}).get("name", normalized)