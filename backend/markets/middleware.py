from django.conf import settings
from django.core.cache import cache

from markets.models import ALL_MARKETS, Market, MARKETS_CACHE_KEY

QUERY_PARAM = "market"
GEO_HEADERS = ("HTTP_CF_IPCOUNTRY", "HTTP_X_COUNTRY_CODE", "HTTP_X_VERCEL_IP_COUNTRY")

def active_codes():
    codes = cache.get(MARKETS_CACHE_KEY)
    if codes is None:
        codes = list(Market.objects.filter(is_active=True).values_list("code", flat=True))
        cache.set(MARKETS_CACHE_KEY, codes, 300)
    return codes

class MarketMiddleware:
    """Resolve o mercado da requisição e expõe em request.market.

    Precedência: ?market= > X-Market > cookie > geo do proxy > região do
    Accept-Language > settings.DEFAULT_MARKET.

    O valor "ALL" (Todos os países) é escolha explícita: zera request.market
    para que nenhum filtro de localidade seja aplicado. Precisa vencer
    cookie/geo/idioma, senão o site voltaria a filtrar por um país.
    """

    def __init__(self, get_response):
        self.get_response = get_response

    def __call__(self, request):
        codes = active_codes()
        chosen, explicit = self._resolve(request, codes)
        request.market = chosen
        request.market_explicit = explicit

        response = self.get_response(request)
        response["X-Market"] = chosen or ALL_MARKETS
        if explicit:
            response.set_cookie(
                settings.MARKET_COOKIE,
                chosen or ALL_MARKETS,
                max_age=60 * 60 * 24 * 365,
                samesite="Lax",
            )
        return response

    def _first_valid(self, candidates, codes):
        for raw in candidates:
            code = (raw or "").strip().upper()[:2]
            if code and code in codes:
                return code
        return None

    def _resolve(self, request, codes):
        # 1) escolha explícita do usuário, na ordem de precedência.
        #    O primeiro valor reconhecível decide — inclusive "ALL".
        escolhas = (
            request.GET.get(QUERY_PARAM),
            request.META.get("HTTP_X_MARKET"),
            request.COOKIES.get(settings.MARKET_COOKIE),
        )
        for raw in escolhas:
            valor = (raw or "").strip().upper()
            if not valor:
                continue
            if valor == ALL_MARKETS:
                return "", True
            if valor[:2] in codes:
                return valor[:2], True

        # Sem mercado ativo cadastrado não há o que resolver: deixa vazio para
        # que nenhum filtro de localidade seja aplicado.
        if not codes:
            return "", False

        # 2) geolocalização do proxy/CDN
        geo = self._first_valid([request.META.get(h) for h in GEO_HEADERS], codes)
        if geo:
            return geo, False

        # 3) região do Accept-Language (ex.: pt-BR -> BR)
        accept = request.META.get("HTTP_ACCEPT_LANGUAGE", "")
        regions = []
        for part in accept.split(","):
            token = part.split(";")[0].strip()
            if "-" in token:
                regions.append(token.split("-")[1])
        from_header = self._first_valid(regions, codes)
        if from_header:
            return from_header, False

        return settings.DEFAULT_MARKET, False