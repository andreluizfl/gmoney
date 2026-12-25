# backend/articles/views.py
from django.db.models import Q
from rest_framework import viewsets
from rest_framework.decorators import action
from rest_framework.exceptions import NotFound, PermissionDenied, ValidationError
from rest_framework.permissions import DjangoModelPermissionsOrAnonReadOnly
from rest_framework.response import Response

from articles.models import Article, ArticleBlock, ArticleTag
from articles.serializers import (
    ArticleBlockSerializer,
    ArticleDetailSerializer,
    ArticleListSerializer,
    ArticleTagSerializer,
    ArticleWriteSerializer,
)
from audit.context import tracking_suppressed
from audit.models import AuditLog
from audit.services import record


class ArticleViewSet(viewsets.ModelViewSet):
    permission_classes = [DjangoModelPermissionsOrAnonReadOnly]
    lookup_field = "slug"

    def get_serializer_class(self):
        if self.action in ("create", "update", "partial_update"):
            return ArticleWriteSerializer
        if self.action == "list":
            return ArticleListSerializer
        return ArticleDetailSerializer

    def _can_edit(self):
        return self.request.user.has_perm("articles.change_article")

    def _base_queryset(self):
        queryset = Article.objects.all()
        if not self._can_edit():
            queryset = queryset.filter(is_published=True)
        return queryset

    def get_queryset(self):
        queryset = self._base_queryset().select_related("author").prefetch_related(
            "tags",
            ArticleBlock.objects.select_related("product", "gift").order_by("position", "id")
            if False
            else "blocks",
        )

        tag = self.request.query_params.get("tag", "").strip()
        if tag:
            queryset = queryset.filter(tags__slug=tag)

        if self.request.query_params.get("featured") == "1":
            queryset = queryset.filter(is_featured=True)

        search = self.request.query_params.get("q", "").strip()
        if search:
            queryset = queryset.filter(
                Q(title__icontains=search)
                | Q(excerpt__icontains=search)
                | Q(blocks__text__icontains=search)
            ).distinct()

        return queryset.order_by("-published_at", "-created_at")

    # ------------------------------------------------------------------ tags
    @action(detail=False, methods=["get"], url_path="tags")
    def tags(self, request):
        queryset = (
            ArticleTag.objects.filter(articles__in=self._base_queryset())
            .distinct()
            .order_by("name")
        )
        return Response(ArticleTagSerializer(queryset, many=True).data)

    # ------------------------------------------------------------- publicação
    @action(detail=True, methods=["post"], url_path="publish")
    def publish(self, request, slug=None):
        article = self.get_object()
        if not self._can_edit():
            raise PermissionDenied("Sem permissão para publicar artigos.")
        issues = article.publication_issues()
        if issues:
            raise ValidationError({"blocks": issues})
        with tracking_suppressed():
            article.publish()
        record(
            AuditLog.Action.PUBLISH,
            instance=article,
            changes={
                "is_published": {"old": False, "new": True},
                "published_at": {
                    "old": None,
                    "new": article.published_at.isoformat() if article.published_at else None,
                },
            },
        )
        return Response(
            ArticleDetailSerializer(article, context=self.get_serializer_context()).data
        )

    @action(detail=True, methods=["post"], url_path="unpublish")
    def unpublish(self, request, slug=None):
        article = self.get_object()
        if not self._can_edit():
            raise PermissionDenied("Sem permissão para despublicar artigos.")
        with tracking_suppressed():
            article.unpublish()
        record(
            AuditLog.Action.UNPUBLISH,
            instance=article,
            changes={"is_published": {"old": True, "new": False}},
        )
        return Response(
            ArticleDetailSerializer(article, context=self.get_serializer_context()).data
        )

    # ------------------------------------------------------------ mídia bloco
    def _get_block(self, article, block_id):
        block = article.blocks.filter(pk=block_id).first()
        if block is None:
            raise NotFound("Bloco não encontrado neste artigo.")
        if not self._can_edit():
            raise PermissionDenied("Sem permissão para editar o conteúdo do artigo.")
        return block

    def _block_payload(self, block):
        return ArticleBlockSerializer(block, context=self.get_serializer_context()).data

    @action(detail=True, methods=["post"], url_path=r"blocks/(?P<block_id>[^/.]+)/image")
    def block_image(self, request, slug=None, block_id=None):
        block = self._get_block(self.get_object(), block_id)

        if str(request.data.get("remove", "")).lower() in {"1", "true", "sim"}:
            # O pre_save de signals.py apaga o arquivo antigo do storage.
            block.image = None
            block.save(update_fields=["image"])
            return Response(self._block_payload(block))

        file = request.FILES.get("image")
        if not file:
            raise ValidationError({"image": "Envie o arquivo da imagem."})

        block.image = file
        block.save(update_fields=["image"])
        return Response(self._block_payload(block))

    @action(detail=True, methods=["post"], url_path=r"blocks/(?P<block_id>[^/.]+)/video")
    def block_video(self, request, slug=None, block_id=None):
        block = self._get_block(self.get_object(), block_id)

        if str(request.data.get("remove", "")).lower() in {"1", "true", "sim"}:
            block.video_file = None
            block.save(update_fields=["video_file"])
            return Response(self._block_payload(block))

        file = request.FILES.get("video")
        if not file:
            raise ValidationError({"video": "Envie o arquivo de vídeo."})

        block.video_file = file
        block.save(update_fields=["video_file"])
        return Response(self._block_payload(block))