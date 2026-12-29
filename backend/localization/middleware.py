from localization.services import resolve_language, resolve_locale, resolve_region


class LocaleMiddleware:
    """Resolve idioma, região e locale uma vez e expõe na requisição.

    Precisa vir depois de SessionMiddleware (lê a escolha salva) e depois de
    markets.middleware.MarketMiddleware (aproveita request.market).
    """

    def __init__(self, get_response):
        self.get_response = get_response

    def __call__(self, request):
        request.language = resolve_language(request)
        request.region = resolve_region(request)
        request.locale = resolve_locale(request)

        response = self.get_response(request)
        if request.locale:
            response.headers.setdefault("Content-Language", request.language or request.locale)
        return response