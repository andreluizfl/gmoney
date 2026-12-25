from rest_framework.permissions import AllowAny
from rest_framework.response import Response
from rest_framework.views import APIView

from localization.services import resolve_locale


class LocaleView(APIView):
    """GET /api/locale/ — devolve o locale resolvido para a requisição."""

    permission_classes = [AllowAny]

    def get(self, request):
        return Response({"locale": resolve_locale(request)})