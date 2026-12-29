"""Panel API for the Languages section and content translation."""

from __future__ import annotations

import re

from django.contrib.contenttypes.models import ContentType
from django.db.models import ProtectedError, Q
from rest_framework import serializers
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView
from rest_framework.viewsets import ModelViewSet

from localization import mt
from localization.models import Language, Translation
from localization.services import invalidate as invalidate_catalog, save_translation

CODE_LANGUAGE = re.compile(r"^[a-z]{2,3}(-[a-z0-9]{2,4})?$")

PROTECTED_MESSAGE = (
    "Idioma em uso: existem traduções, regiões ou é o padrão do site. "
    "Desative em vez de excluir."
)

PRODUCT_FIELDS = ("name", "summary", "editorial_notes")
ARTICLE_FIELDS = ("title", "excerpt", "meta_title", "meta_description")


def _site_default_language() -> str:
    try:
        from siteconfig.models import SiteSettings

        return SiteSettings.load().default_language_id or ""
    except Exception:  # noqa: BLE001
        return ""


class LanguageAdminSerializer(serializers.ModelSerializer):
    """Idioma escrito pelo painel.

    `is_default` é somente leitura: o padrão do site é definido em
    Configurações (SiteSettings.default_language), não no cadastro do idioma.
    """

    fallback = serializers.SlugRelatedField(
        slug_field="code",
        queryset=Language.objects.all(),
        required=False,
        allow_null=True,
    )
    is_default = serializers.SerializerMethodField()

    class Meta:
        model = Language
        fields = (
            "code",
            "name",
            "native_name",
            "gettext_locale",
            "provider_code",
            "fallback",
            "is_active",
            "position",
            "is_default",
        )

    def get_is_default(self, obj):
        return obj.code == _site_default_language()

    def validate_code(self, value):
        code = (value or "").strip().lower()
        if not CODE_LANGUAGE.match(code):
            raise serializers.ValidationError(
                "Use o código ISO 639-1 em minúsculas (pt, en, es)."
            )
        if self.instance is not None and code != self.instance.code:
            raise serializers.ValidationError("O código do idioma não pode ser alterado.")
        return code

    def validate(self, attrs):
        code = attrs.get("code", getattr(self.instance, "code", ""))
        fallback = attrs.get("fallback", getattr(self.instance, "fallback", None))
        if fallback is not None and fallback.code == code:
            raise serializers.ValidationError(
                {"fallback": "O idioma não pode ser fallback de si mesmo."}
            )

        is_active = attrs.get("is_active", getattr(self.instance, "is_active", True))
        if (
            self.instance is not None
            and not is_active
            and self.instance.code == _site_default_language()
        ):
            raise serializers.ValidationError(
                {"is_active": "Este é o idioma padrão do site. Troque o padrão antes de desativar."}
            )
        return attrs


class LanguageAdminViewSet(ModelViewSet):
    """CRUD dos idiomas do site, em ordem alfabética de nome."""

    serializer_class = LanguageAdminSerializer
    permission_classes = [IsAuthenticated]
    lookup_field = "code"
    pagination_class = None
    queryset = Language.objects.all()

    def get_queryset(self):
        queryset = Language.objects.all().order_by("name")
        active = self.request.query_params.get("active")
        if active in ("1", "true", "True"):
            queryset = queryset.filter(is_active=True)
        elif active in ("0", "false", "False"):
            queryset = queryset.filter(is_active=False)
        term = (self.request.query_params.get("q") or "").strip()
        if term:
            queryset = queryset.filter(
                Q(name__icontains=term)
                | Q(native_name__icontains=term)
                | Q(code__icontains=term)
            )
        return queryset

    def perform_create(self, serializer):
        serializer.save()
        invalidate_catalog()

    def perform_update(self, serializer):
        serializer.save()
        invalidate_catalog()

    def perform_destroy(self, instance):
        instance.delete()
        invalidate_catalog()

    def destroy(self, request, *args, **kwargs):
        instance = self.get_object()
        if instance.code == _site_default_language():
            return Response(
                {"detail": "Este é o idioma padrão do site. Troque o padrão antes de excluir."},
                status=409,
            )
        try:
            return super().destroy(request, *args, **kwargs)
        except ProtectedError:
            return Response({"detail": PROTECTED_MESSAGE}, status=409)


class TranslateTextView(APIView):
    """GET  /api/localization/translate/ -> provedores e idiomas de destino.
       POST /api/localization/translate/ -> traduz um lote de textos."""

    permission_classes = [IsAuthenticated]

    def get(self, request):
        providers = mt.provider_status()
        return Response(
            {
                "providers": providers,
                "available": any(item["configured"] for item in providers),
                "languages": [
                    {"code": row["code"], "name": row["name"]}
                    for row in Language.objects.filter(is_active=True)
                    .values("code", "name")
                    .order_by("name")
                ],
            }
        )

    def post(self, request):
        texts = request.data.get("texts")
        if isinstance(texts, str):
            texts = [texts]
        if not isinstance(texts, list) or not texts:
            return Response({"detail": "Informe uma lista de textos (texts)."}, status=400)
        if len(texts) > 50:
            return Response({"detail": "No máximo 50 textos por chamada."}, status=400)

        target = (request.data.get("target") or "").strip().lower()
        source = (request.data.get("source") or "pt").strip().lower()
        if not target:
            return Response({"detail": "Informe o idioma de destino (target)."}, status=400)
        if not Language.objects.filter(code=target).exists():
            return Response(
                {"detail": f'Idioma de destino não cadastrado: "{target}".'}, status=400
            )

        results = mt.translate_texts([str(item or "") for item in texts], target, source)
        return Response({"source": source, "target": target, "results": results})


class ContentTranslateView(APIView):
    """POST /api/localization/content/translate/

    Traduz um produto ou um artigo publicado em pt-BR para um idioma
    cadastrado e grava o resultado como linhas de Translation — o site já
    serve esses textos pelo TranslatableSerializerMixin.
    """

    permission_classes = [IsAuthenticated]

    def post(self, request):
        kind = (request.data.get("kind") or "").strip().lower()
        target = (request.data.get("target") or "").strip().lower()
        source = (request.data.get("source") or "pt").strip().lower()
        overwrite = bool(request.data.get("overwrite"))
        identifier = request.data.get("id")

        if kind not in ("product", "article"):
            return Response({"detail": 'Informe kind "product" ou "article".'}, status=400)
        if not target or not Language.objects.filter(code=target).exists():
            return Response(
                {"detail": f'Idioma de destino não cadastrado: "{target}".'}, status=400
            )
        if not identifier:
            return Response({"detail": "Informe o id do conteúdo."}, status=400)

        if kind == "product":
            from products.models import Product

            if not request.user.has_perm("products.change_product"):
                return Response({"detail": "Sem permissão para alterar produtos."}, status=403)
            instance = Product.objects.filter(pk=identifier).first()
            fields = PRODUCT_FIELDS
        else:
            from articles.models import Article

            if not request.user.has_perm("articles.change_article"):
                return Response({"detail": "Sem permissão para alterar artigos."}, status=403)
            instance = Article.objects.filter(pk=identifier).first()
            fields = ARTICLE_FIELDS

        if instance is None:
            return Response({"detail": "Conteúdo não encontrado."}, status=404)

        content_type = ContentType.objects.get_for_model(instance.__class__)
        existing = set(
            Translation.objects.filter(
                content_type=content_type,
                object_id=str(instance.pk),
                locale_id=target,
            ).values_list("field", flat=True)
        )

        pending, skipped = [], []
        for field in fields:
            text = (getattr(instance, field, "") or "").strip()
            if not text:
                continue
            if field in existing and not overwrite:
                skipped.append(field)
                continue
            pending.append((field, text))

        translated, errors = [], []
        if pending:
            results = mt.translate_texts([text for _, text in pending], target, source)
            for (field, _), result in zip(pending, results):
                if result.get("error"):
                    errors.append({"field": field, "error": result["error"]})
                    continue
                save_translation(instance, field, target, result["text"])
                translated.append({"field": field, "text": result["text"]})

        if kind == "article":
            from articles.models import ArticleBlock

            blocks = list(ArticleBlock.objects.filter(article=instance).exclude(text=""))
            block_ct = ContentType.objects.get_for_model(ArticleBlock)
            block_existing = set(
                Translation.objects.filter(
                    content_type=block_ct,
                    object_id__in=[str(block.pk) for block in blocks],
                    locale_id=target,
                    field="text",
                ).values_list("object_id", flat=True)
            )
            block_pending = [
                block for block in blocks if overwrite or str(block.pk) not in block_existing
            ]
            if block_pending:
                results = mt.translate_texts([block.text for block in block_pending], target, source)
                for block, result in zip(block_pending, results):
                    if result.get("error"):
                        errors.append({"field": f"block:{block.pk}", "error": result["error"]})
                        continue
                    save_translation(block, "text", target, result["text"])
                    translated.append({"field": f"block:{block.pk}", "text": result["text"]})

        return Response(
            {
                "kind": kind,
                "id": str(instance.pk),
                "target": target,
                "translated": translated,
                "skipped": skipped,
                "errors": errors,
            }
        )