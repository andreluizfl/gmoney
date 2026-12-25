# backend/markets/services.py
from decimal import Decimal
from decimal import InvalidOperation

SYMBOLS = {"BRL": "R$", "USD": "$", "EUR": "€", "ARS": "$", "GBP": "£", "MXN": "$"}


def request_market(request):
    return getattr(request, "market", None)


def filter_links_for_market(links, market):
    """Links visíveis no site para o mercado informado.

    Loja desativada é descartada aqui também: qualquer ponto que use este
    helper para montar ofertas respeita o status da loja.
    """
    if not market:
        return [link for link in links if link.store.is_active]
    return [
        link
        for link in links
        if link.store.is_active and (not link.country_id or link.country_id == market)
    ]


def format_money(amount, currency):
    if amount is None:
        return None
    try:
        value = Decimal(str(amount))
    except (InvalidOperation, TypeError, ValueError):
        return str(amount)

    symbol = SYMBOLS.get((currency or "").upper(), "")
    body = f"{value:,.2f}"
    # separador pt-BR quando a moeda é do Brasil
    if (currency or "").upper() in {"BRL", "EUR", "ARS"}:
        body = body.replace(",", "|").replace(".", ",").replace("|", ".")
    return f"{symbol} {body}".strip()