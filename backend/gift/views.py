# backend/gift/views.py
from django.db import transaction
from django.db.models import Prefetch, Q
from django.shortcuts import get_object_or_404
from django.utils import timezone
from rest_framework import status, viewsets
from rest_framework.decorators import action
from rest_framework.permissions import DjangoModelPermissionsOrAnonReadOnly
from rest_framework.response import Response

from gift.models import Gift, GiftMedia, GiftPanel, GiftPanelItem, GiftProduct
from gift.serializers import (
    GiftMediaSerializer,
    GiftMediaUpdateSerializer,
    GiftMediaUploadSerializer,
    GiftPanelReadSerializer,
    GiftPanelWriteSerializer,
    GiftReadSerializer,
    GiftWriteSerializer,
)

MSGSEMPERMISSAO = "Sem permissão para editar presentes."


def _media_prefetch():
    """Mídias sempre na ordem de exibição (a mesma do painel)."""
    return Prefetch("media", queryset=GiftMedia.objects.order_by("position", "id"))


def _product_prefetch():
    return Prefetch(
        "product_items",
        queryset=GiftProduct.objects.select_related("product")
        .prefetch_related("product__affiliate_links__store")
        .order_by("position", "id"),
    )


def _pode_editar(request):
    return bool(
        request.user
        and request.user.is_authenticated
        and request.user.has_perm("gift.change_gift")
    )


def _filtro_de_campanha(agora):
    """Janela de campanha: só entra no ar entre starts_at e ends_at.

    Campo vazio = sem limite daquele lado:
      - starts_at vazio -> já pode aparecer
      - ends_at vazio   -> fica disponível por tempo indefinido
    """
    return Q(starts_at__isnull=True) | Q(starts_at__lte=agora), Q(
        ends_at__isnull=True
    ) | Q(ends_at__gte=agora)


class GiftPanelViewSet(viewsets.ModelViewSet):
    permission_classes = [DjangoModelPermissionsOrAnonReadOnly]
    lookup_field = "slug"

    def get_serializer_class(self):
        if self.action in ("create", "update", "partial_update"):
            return GiftPanelWriteSerializer
        return GiftPanelReadSerializer

    def get_queryset(self):
        queryset = GiftPanel.objects.all()
        if not self.request.user.has_perm("gift.change_giftpanel"):
            queryset = queryset.filter(is_active=True)

        return queryset.prefetch_related(
            Prefetch(
                "items",
                queryset=GiftPanelItem.objects.select_related("gift")
                .prefetch_related(
                    Prefetch("gift__media", queryset=GiftMedia.objects.order_by("position", "id")),
                    Prefetch(
                        "gift__product_items",
                        queryset=GiftProduct.objects.select_related("product").prefetch_related(
                            "product__affiliate_links__store"
                        ),
                    ),
                )
                .order_by("position", "id"),
            )
        ).order_by("position", "name")


class GiftViewSet(viewsets.ModelViewSet):
    permission_classes = [DjangoModelPermissionsOrAnonReadOnly]
    lookup_field = "slug"

    def get_serializer_class(self):
        if self.action in ("create", "update", "partial_update"):
            return GiftWriteSerializer
        return GiftReadSerializer

    def get_queryset(self):
        queryset = Gift.objects.prefetch_related(_media_prefetch(), _product_prefetch())

        # Visitante (inclusive AnonymousUser) só vê o que está ativo E dentro da
        # janela de campanha. Quem tem gift.change_gift vê tudo, para poder editar
        # agendados e expirados no painel.
        if not self.request.user.has_perm("gift.change_gift"):
            agora = timezone.now()
            inicio, fim = _filtro_de_campanha(agora)
            queryset = queryset.filter(is_active=True).filter(inicio, fim)

        return queryset.order_by("position", "-created_at")

    # ------------------------------- mídias ------------------------------- #

    @action(detail=True, methods=["post"], url_path="media")
    def upload_media(self, request, slug=None):
        """POST /api/gifts/{slug}/media/ — multipart com `file`, ou JSON com `external_url`."""
        if not _pode_editar(request):
            return Response({"detail": MSGSEMPERMISSAO}, status=status.HTTP_403_FORBIDDEN)

        gift = self.get_object()
        serializer = GiftMediaUploadSerializer(
            data=request.data,
            context={**self.get_serializer_context(), "gift": gift},
        )
        serializer.is_valid(raise_exception=True)
        media = serializer.save()
        return Response(
            GiftMediaSerializer(media, context=self.get_serializer_context()).data,
            status=status.HTTP_201_CREATED,
        )

    @action(detail=True, methods=["patch", "delete"], url_path=r"media/(?P<media_id>\d+)")
    def media_detail(self, request, slug=None, media_id=None):
        """PATCH/DELETE /api/gifts/{slug}/media/{id}/."""
        if not _pode_editar(request):
            return Response({"detail": MSGSEMPERMISSAO}, status=status.HTTP_403_FORBIDDEN)

        gift = self.get_object()
        media = get_object_or_404(GiftMedia, pk=media_id, gift=gift)

        if request.method == "DELETE":
            media.delete()
            return Response(status=status.HTTP_204_NO_CONTENT)

        serializer = GiftMediaUpdateSerializer(media, data=request.data, partial=True)
        serializer.is_valid(raise_exception=True)
        serializer.save()
        return Response(GiftMediaSerializer(media, context=self.get_serializer_context()).data)

    @action(detail=True, methods=["post"], url_path="media/order")
    def order_media(self, request, slug=None):
        """POST /api/gifts/{slug}/media/order/ — { "ids": [3, 1, 2] }.

        Renumera `position` na ordem recebida. Ids omitidos vão para o fim,
        mantendo a ordem relativa atual.
        """
        if not _pode_editar(request):
            return Response({"detail": MSGSEMPERMISSAO}, status=status.HTTP_403_FORBIDDEN)

        gift = self.get_object()
        ids = request.data.get("ids")
        if not isinstance(ids, list) or not ids or not all(str(i).isdigit() for i in ids):
            return Response(
                {"ids": "Envie a lista de ids na ordem desejada, por exemplo [3, 1, 2]."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        pedidos = [int(i) for i in ids]
        existentes = list(gift.media.order_by("position", "id").values_list("id", flat=True))
        desconhecidos = [i for i in pedidos if i not in existentes]
        if desconhecidos:
            return Response(
                {"ids": f"Mídias que não pertencem a este presente: {desconhecidos}."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        # ids repetidos entram uma vez só, na primeira posição pedida
        vistos = []
        for i in pedidos:
            if i not in vistos:
                vistos.append(i)

        final = vistos + [i for i in existentes if i not in vistos]

        with transaction.atomic():
            for index, media_id in enumerate(final):
                GiftMedia.objects.filter(gift=gift, pk=media_id).update(position=index)

        gift = self.get_queryset().get(pk=gift.pk)
        return Response(GiftReadSerializer(gift, context=self.get_serializer_context()).data)