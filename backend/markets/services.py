# backend/markets/services.py
from decimal import Decimal
from decimal import InvalidOperation

from django.db.models import F, Q

from markets.flags import (
    ALL_MARKETS_MASK,
    MARKET_BITS,
    MARKET_INFO,
    codes_from_mask,
    market_bit,
    mask_from_codes,
    mask_has,
)

SYMBOLS = {"BRL": "R$", "USD": "$", "EUR": "€", "ARS": "$", "GBP": "£", "MXN": "$"}


def request_market(request):
    return getattr(request, "market", None)


def ensure_market(code):
    """Garante a linha Market do código e devolve a instância.

    O código válido vem do registro de FLAGs (markets.flags), não da tabela:
    assim o link de afiliado aceita "BR" mesmo com a tabela Market vazia — a
    linha é criada na hora, com os metadados do registro. Sem migração e sem
    depender de seed. Código fora do registro devolve None.
    """
    from markets.models import Market

    normalized = (code or "").strip().upper()
    if not normalized or normalized not in MARKET_BITS:
        return None

    info = MARKET_INFO.get(normalized, {})
    market, _created = Market.objects.get_or_create(
        code=normalized,
        defaults={
            "name": info.get("name", normalized),
            "currency": info.get("currency", normalized),
            "default_locale": info.get("locale", ""),
            "position": info.get("position", 0),
            "is_active": True,
        },
    )
    return market


def link_visible_in_market(link, market):
    """True quando o link de afiliado é oferecido no mercado informado.

    A disponibilidade vem do próprio link:
      * link com país -> vale só naquele país;
      * link sem país -> vale para os mercados da loja (todos, quando a loja
        não restringe mercados).
    Link inativo ou de loja inativa nunca é oferecido.
    """
    if not getattr(link.store, "is_active", True):
        return False

    code = (market or "").strip().upper()
    if not code:
        return True

    if link.country_id:
        return link.country_id == code

    store_codes = {m.code for m in link.store.markets.all()}
    return not store_codes or code in store_codes


def filter_links_for_market(links, market):
    """Links visíveis no site para o mercado informado.

    Loja desativada é descartada aqui também: qualquer ponto que use este
    helper para montar ofertas respeita o status da loja.
    """
    if not market:
        return [link for link in links if link.store.is_active]
    return [link for link in links if link_visible_in_market(link, market)]


def products_in_market(market):
    """Produtos disponíveis no mercado, lidos da FLAG `Product.markets_mask`.

    Custo O(N): um único AND bit a bit no banco — sem join com affiliate_links.
    Mercado sem bit no registro (ou vazio) devolve conjunto vazio.
    """
    from products.models import Product

    bit = market_bit(market)
    if not bit:
        return Product.objects.none()

    return Product.objects.annotate(
        _market_hit=F("markets_mask").bitand(bit)
    ).filter(_market_hit=bit)


def market_products_q(market):
    """Q para filtrar produtos pelo mercado usando a FLAG (para uso em Q/Count)."""
    return Q(pk__in=products_in_market(market).values("pk"))


def product_market_codes(product):
    """Códigos dos mercados ligados na FLAG do produto."""
    return codes_from_mask(getattr(product, "markets_mask", 0))


def mask_for_links(links) -> int:
    """FLAG resultante de uma lista de links de afiliado (regra da máscara).

    Usada pelo recálculo do produto:
      * link com país -> bit do país;
      * link sem país -> bits dos mercados da loja (loja sem mercados = global).
    """
    mask = 0
    for link in links:
        if not getattr(link, "is_active", True):
            continue
        if not getattr(link.store, "is_active", True):
            continue
        if link.country_id:
            mask |= market_bit(link.country_id)
            continue
        store_codes = [m.code for m in link.store.markets.all()]
        mask |= mask_from_codes(store_codes) if store_codes else ALL_MARKETS_MASK
    return mask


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