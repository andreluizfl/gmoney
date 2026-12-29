"""Panel API for the Markets section and the site language setting."""

from django.db.models import ProtectedError, Q
from rest_framework import serializers
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView
from rest_framework.viewsets import ModelViewSet

from localization.models import Language, Region
from localization.services import invalidate as invalidate_catalog
from localization.territories import (
    region_defaults,
    territory_codes,
    territory_summary,
)
from localization.units.registry import (
    DIMENSION_LABELS,
    DIMENSIONS,
    currency_codes,
    dimension_of,
    normalize_unit,
)

CODE_REGION = "ABCDEFGHIJKLMNOPQRSTUVWXYZ"

PROTECTED_MESSAGE = (
    "Mercado em uso: existem produtos, links ou traduções apontando para ele. "
    "Desative em vez de excluir."
)


class RegionAdminSerializer(serializers.ModelSerializer):
    """Mercado (região de comercialização) escrito pelo painel.

    `measurement_system` e `units` vêm pré-preenchidos do CLDR no formulário e
    podem ser sobrescritos; vazio devolve a decisão ao padrão do país.
    """

    default_language = serializers.SlugRelatedField(
        slug_field="code",
        queryset=Language.objects.all(),
        required=False,
        allow_null=True,
    )
    units = serializers.DictField(child=serializers.CharField(allow_blank=True), required=False)
    currency_symbol = serializers.SerializerMethodField()
    currency_label = serializers.SerializerMethodField()

    class Meta:
        model = Region
        fields = (
            "code",
            "name",
            "currency",
            "currency_symbol",
            "currency_label",
            "default_language",
            "default_locale",
            "measurement_system",
            "units",
            "timezone",
            "phone_prefix",
            "tax_id_label",
            "tax_id_required",
            "is_active",
            "position",
        )
        read_only_fields = ("default_locale",)

    def get_currency_symbol(self, obj):
        from localization.units.registry import symbol_for

        return symbol_for(obj.currency) if obj.currency else ""

    def get_currency_label(self, obj):
        from localization.units.registry import label_for

        return label_for(obj.currency) if obj.currency else ""

    def validate_code(self, value):
        code = (value or "").strip().upper()
        if len(code) != 2 or any(ch not in CODE_REGION for ch in code):
            raise serializers.ValidationError("Use o código ISO 3166-1 alpha-2 (BR, US, AR).")
        return code

    def validate_currency(self, value):
        code = (value or "").strip().upper()
        if len(code) != 3:
            raise serializers.ValidationError("Use o código ISO 4217 de três letras (BRL, USD).")
        if code not in currency_codes():
            raise serializers.ValidationError(f'Moeda desconhecida: "{code}".')
        return code

    def validate_measurement_system(self, value):
        raw = (value or "").strip()
        if not raw:
            return ""
        if raw not in dict(Region.MeasurementSystem.choices):
            raise serializers.ValidationError(f'Sistema de medida desconhecido: "{raw}".')
        return raw

    def validate_units(self, value):
        if value is None:
            return {}
        clean = {}
        for dimension, raw in (value or {}).items():
            if dimension not in DIMENSIONS:
                raise serializers.ValidationError(f'Grandeza desconhecida: "{dimension}".')
            text = (raw or "").strip()
            if not text:
                continue
            code = normalize_unit(text)
            if code is None:
                raise serializers.ValidationError(f'Unidade desconhecida: "{text}".')
            if dimension_of(code) != dimension:
                raise serializers.ValidationError(
                    f'"{text}" não é unidade de {DIMENSION_LABELS[dimension]}.'
                )
            clean[dimension] = code
        return clean


class RegionAdminViewSet(ModelViewSet):
    """CRUD dos mercados cadastrados pelo painel.

    Lista em ordem alfabética de nome, com busca por nome/código e filtro de
    ativo/inativo — mesmo padrão das outras seções do painel.
    """

    serializer_class = RegionAdminSerializer
    permission_classes = [IsAuthenticated]
    lookup_field = "code"
    pagination_class = None
    queryset = Region.objects.all()

    def get_queryset(self):
        queryset = Region.objects.all().order_by("name")
        active = self.request.query_params.get("active")
        if active in ("1", "true", "True"):
            queryset = queryset.filter(is_active=True)
        elif active in ("0", "false", "False"):
            queryset = queryset.filter(is_active=False)
        term = (self.request.query_params.get("q") or "").strip()
        if term:
            queryset = queryset.filter(Q(name__icontains=term) | Q(code__icontains=term))
        return queryset

    def destroy(self, request, *args, **kwargs):
        try:
            return super().destroy(request, *args, **kwargs)
        except ProtectedError:
            return Response({"detail": PROTECTED_MESSAGE}, status=409)


class TerritoryListView(APIView):
    """GET /api/localization/territories/?q=est — países do mundo (seletor).

    Cada linha traz o resumo CLDR (moeda, idioma, sistema) e `registered`,
    que é o que o seletor usa para não oferecer duas vezes o mesmo país.
    """

    permission_classes = [IsAuthenticated]

    def get(self, request):
        registered = set(Region.objects.values_list("code", flat=True))
        term = (request.GET.get("q") or "").strip().lower()
        locale = request.GET.get("locale") or None

        rows = []
        for code in territory_codes():
            summary = territory_summary(code, locale)
            if term and term not in summary["name"].lower() and term not in code.lower():
                continue
            summary["registered"] = code in registered
            rows.append(summary)
        return Response(rows)


class TerritoryDetailView(APIView):
    """GET /api/localization/territories/<code>/ — padrões completos do país.

    É o que o formulário de mercado consome ao escolher o país: moeda, idioma,
    sistema de medida e unidade usual de cada grandeza, todos editáveis antes
    de salvar.
    """

    permission_classes = [IsAuthenticated]

    def get(self, request, code):
        code = (code or "").strip().upper()
        if code not in territory_codes():
            return Response({"detail": f'País desconhecido: "{code}".'}, status=404)
        return Response(region_defaults(code, request.GET.get("locale") or None))


class SiteLanguageView(APIView):
    """GET|PATCH /api/localization/site-language/ — idioma padrão do site.

    É a configuração global (SiteSettings.default_language), não um dado de
    país: o quadro fica dentro de Configurações no painel.
    """

    permission_classes = [IsAuthenticated]

    def get(self, request):
        from siteconfig.models import SiteSettings

        site = SiteSettings.load()
        return Response(
            {
                "default_language": site.default_language_id or "",
                "default_region": site.default_region_id or "",
            }
        )

    def patch(self, request):
        from siteconfig.models import SiteSettings

        if not request.user.has_perm("siteconfig.change_sitesettings"):
            return Response(
                {"detail": "Sem permissão para alterar as configurações do site."},
                status=403,
            )

        code = (request.data.get("default_language") or "").strip().lower()
        language = Language.objects.filter(code=code).first()
        if language is None:
            return Response({"detail": f'Idioma desconhecido: "{code}".'}, status=400)
        if not language.is_active:
            return Response(
                {"detail": "Ative o idioma antes de defini-lo como padrão do site."},
                status=400,
            )

        site = SiteSettings.load()
        site.default_language = language
        site.save()
        invalidate_catalog()
        return Response({"default_language": site.default_language_id or ""})