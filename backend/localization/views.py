from django.db.models import ProtectedError
from rest_framework.permissions import AllowAny, DjangoModelPermissions, IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView
from rest_framework.viewsets import ModelViewSet

from localization.models import Language, Region
from localization.serializers import LanguageSerializer, RegionSerializer
from localization.services import (
    catalog,
    resolve_language,
    resolve_locale,
    resolve_region,
)

PROTECTED_MESSAGE = (
    "Registro em uso: existem traduções, regiões ou é o padrão do site. "
    "Desative em vez de excluir."
)


class LocaleView(APIView):
    """GET /api/locale/: locale resolvido para a requisição."""

    permission_classes = [AllowAny]

    def get(self, request):
        return Response(
            {
                "locale": resolve_locale(request),
                "language": resolve_language(request),
                "region": resolve_region(request),
            }
        )


class CatalogView(APIView):
    """GET /api/catalog/: idiomas e regiões ativos, para o site público.

    Endpoint aberto e cacheável. O frontend precisa desta lista sem estar
    autenticado, então nunca deve depender dos endpoints do painel.
    """

    permission_classes = [AllowAny]

    def get(self, request):
        data = catalog()
        return Response(
            {
                "languages": [
                    {
                        "code": row["code"],
                        "name": row["name"],
                        "native_name": row["native_name"],
                        "fallback": row["fallback_id"],
                    }
                    for row in data["languages"].values()
                ],
                "regions": [
                    {
                        "code": row["code"],
                        "name": row["name"],
                        "currency": row["currency"],
                        "language": row["default_language_id"],
                        "locale": row["default_locale"],
                    }
                    for row in data["regions"].values()
                ],
                "default_language": data["default_language"],
                "default_region": data["default_region"],
            }
        )


class LanguageViewSet(ModelViewSet):
    """CRUD de idiomas pelo painel.

    A lista é aberta apenas para autenticado: quem consome o site usa
    /api/catalog/. Aqui é gestão.
    """

    serializer_class = LanguageSerializer
    permission_classes = [IsAuthenticated, DjangoModelPermissions]
    lookup_field = "code"
    pagination_class = None
    queryset = Language.objects.all()

    def get_queryset(self):
        return Language.objects.all().order_by("position", "code")

    def destroy(self, request, *args, **kwargs):
        try:
            return super().destroy(request, *args, **kwargs)
        except ProtectedError:
            return Response({"detail": PROTECTED_MESSAGE}, status=409)


class RegionViewSet(ModelViewSet):
    """CRUD de regiões de comercialização pelo painel."""

    serializer_class = RegionSerializer
    permission_classes = [IsAuthenticated, DjangoModelPermissions]
    lookup_field = "code"
    pagination_class = None
    queryset = Region.objects.all()

    def get_queryset(self):
        queryset = Region.objects.all().order_by("position", "name")
        active = self.request.query_params.get("active")
        if active in ("1", "true", "True"):
            queryset = queryset.filter(is_active=True)
        elif active in ("0", "false", "False"):
            queryset = queryset.filter(is_active=False)
        return queryset

    def destroy(self, request, *args, **kwargs):
        try:
            return super().destroy(request, *args, **kwargs)
        except ProtectedError:
            return Response({"detail": PROTECTED_MESSAGE}, status=409)