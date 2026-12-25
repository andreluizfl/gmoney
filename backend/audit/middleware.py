# backend/audit/middleware.py
from audit.context import clear_request, set_request


class AuditContextMiddleware:
    """Deixa a requisição corrente disponível para o log de auditoria."""

    def __init__(self, get_response):
        self.get_response = get_response

    def __call__(self, request):
        set_request(request)
        try:
            response = self.get_response(request)
        finally:
            clear_request()
        return response