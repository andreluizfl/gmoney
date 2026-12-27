# backend/gift/serializers.py
from django.core.exceptions import ValidationError as DjangoValidationError
from django.db import transaction
from rest_framework import serializers

from gift.models import (
    DISPLAY_SECONDS_MAX,
    DISPLAY_SECONDS_MIN,
    MAX_MEDIA_PER_GIFT,
    Gift,
    GiftMedia,
    GiftPanel,
    GiftPanelItem,
    GiftProduct,
    validate_image_file,
    validate_video_file,
)
from localization.mixins import TranslatableSerializerMixin
from products.models import Product

VIDEO_EXTENSIONS = (".mp4", ".mov", ".m4v", ".webm", ".avi", ".mkv")

def _is_video(file):
    tipo = (getattr(file, "content_type", "") or "").lower()
    nome = (file.name or "").lower()
    return tipo.startswith("video/") or nome.endswith(VIDEO_EXTENSIONS)

def _is_gif(file):
    tipo = (getattr(file, "content_type", "") or "").lower()
    return tipo == "image/gif" or (file.name or "").lower().endswith(".gif")

def _erro_de_validacao(exc):
    """Converte ValidationError do Django no formato de erro do DRF."""
    payload = exc.message_dict if hasattr(exc, "message_dict") else {"detail": exc.messages}
    return serializers.ValidationError(payload)

def _link_valido(valor):
    """Link aceito: URL absoluta (http/https) ou caminho interno do site (/...)."""
    valor = (valor or "").strip()
    if valor and not valor.startswith(("http://", "https://", "/")):
        raise serializers.ValidationError(
            "Informe uma URL (https://...) ou um caminho interno (/produtos?q=...)."
        )
    return valor

class GiftMediaSerializer(serializers.ModelSerializer):
    url = serializers.SerializerMethodField()
    poster_url = serializers.SerializerMethodField()
    display_seconds = serializers.SerializerMethodField()
    display_ms = serializers.SerializerMethodField()
    link_efetivo = serializers.SerializerMethodField()

    class Meta:
        model = GiftMedia
        fields = (
            "id",
            "kind",
            "url",
            "poster_url",
            "alt_text",
            "caption",
            "position",
            "link",
            "link_efetivo",
            "display_seconds",
            "display_ms",
            "width",
            "height",
            "duration_ms",
            "size_bytes",
            "mime",
        )
        extra_kwargs = {"position": {"required": False}}

    def _absolute(self, field):
        if not field:
            return None
        url = field.url
        request = self.context.get("request")
        return request.build_absolute_uri(url) if request else url

    def get_url(self, obj):
        return self._absolute(obj.file) if obj.file else (obj.external_url or None)

    def get_poster_url(self, obj):
        return self._absolute(obj.poster)

    def get_display_seconds(self, obj):
        """Número em segundos (2.5), não string decimal ("2.50")."""
        return float(obj.display_seconds) if obj.display_seconds is not None else None

    def get_display_ms(self, obj):
        """Pronto para setTimeout: 2.5 s -> 2500. None = use o padrão do carrossel."""
        return obj.display_ms()

    def get_link_efetivo(self, obj):
        """Destino final do clique: link do frame -> link geral do presente."""
        return (obj.link or "").strip() or (obj.gift.link or "").strip() or None

class GiftMediaUploadSerializer(serializers.Serializer):
    """POST /api/gifts/{slug}/media/ — uma mídia por requisição (multipart)."""

    file = serializers.FileField(required=False)
    external_url = serializers.URLField(required=False, allow_blank=True)
    alt_text = serializers.CharField(required=False, allow_blank=True, max_length=160)
    caption = serializers.CharField(required=False, allow_blank=True, max_length=200)
    position = serializers.IntegerField(required=False, min_value=0)
    poster = serializers.ImageField(required=False)
    link = serializers.CharField(required=False, allow_blank=True, max_length=600)
    display_seconds = serializers.DecimalField(
        max_digits=5,
        decimal_places=2,
        required=False,
        allow_null=True,
        min_value=DISPLAY_SECONDS_MIN,
        max_value=DISPLAY_SECONDS_MAX,
        error_messages={
            "max_value": f"O tempo de exibição vai até {int(DISPLAY_SECONDS_MAX)} segundos.",
            "min_value": f"O tempo de exibição mínimo é {DISPLAY_SECONDS_MIN} segundo.",
            "invalid": "Informe o tempo em segundos, por exemplo 2.5.",
        },
    )

    def validate_file(self, value):
        if _is_video(value):
            validate_video_file(value)
        else:
            validate_image_file(value)
        return value

    def validate_link(self, value):
        return _link_valido(value)

    def validate(self, attrs):
        arquivo = attrs.get("file")
        url = (attrs.get("external_url") or "").strip()
        if arquivo and url:
            raise serializers.ValidationError(
                {"external_url": "Envie arquivo ou URL, não os dois."}
            )
        if not arquivo and not url:
            raise serializers.ValidationError(
                {"file": "Selecione um arquivo de imagem ou vídeo."}
            )
        return attrs

    def create(self, validated_data):
        gift = self.context["gift"]

        if gift.media.count() >= MAX_MEDIA_PER_GIFT:
            raise serializers.ValidationError(
                {"media": f"Um presente aceita no máximo {MAX_MEDIA_PER_GIFT} mídias."}
            )

        arquivo = validated_data.pop("file", None)
        poster = validated_data.pop("poster", None)
        url = (validated_data.pop("external_url", "") or "").strip()

        if arquivo is None:
            kind = GiftMedia.Kind.VIDEO
        elif _is_video(arquivo):
            kind = GiftMedia.Kind.VIDEO
        elif _is_gif(arquivo):
            kind = GiftMedia.Kind.GIF
        else:
            kind = GiftMedia.Kind.IMAGE

        position = validated_data.pop("position", None)
        if position is None:
            ultima = (
                gift.media.order_by("-position").values_list("position", flat=True).first()
            )
            position = 0 if ultima is None else ultima + 1

        # display_seconds e link (quando enviados) vêm em validated_data.
        media = GiftMedia(gift=gift, kind=kind, position=position, **validated_data)
        if arquivo is not None:
            media.file = arquivo
        if url:
            media.external_url = url
        if poster is not None:
            media.poster = poster

        try:
            media.full_clean()
            media.save()
        except DjangoValidationError as exc:
            raise _erro_de_validacao(exc) from exc
        return media

class GiftMediaUpdateSerializer(serializers.ModelSerializer):
    class Meta:
        model = GiftMedia
        fields = ("alt_text", "caption", "position", "poster", "display_seconds", "link")
        extra_kwargs = {
            "alt_text": {"required": False, "allow_blank": True},
            "caption": {"required": False, "allow_blank": True},
            "position": {"required": False},
            "poster": {"required": False},
            "display_seconds": {"required": False, "allow_null": True},
            "link": {"required": False, "allow_blank": True},
        }

    def validate_link(self, value):
        return _link_valido(value)

    def update(self, instance, validated_data):
        try:
            return super().update(instance, validated_data)
        except DjangoValidationError as exc:
            raise _erro_de_validacao(exc) from exc

class GiftOfferSerializer(serializers.Serializer):
    store = serializers.CharField()
    store_name = serializers.CharField()
    url = serializers.CharField()
    price = serializers.CharField(allow_null=True)
    product_slug = serializers.CharField()

class GiftReadSerializer(TranslatableSerializerMixin, serializers.ModelSerializer):
    media = GiftMediaSerializer(many=True, read_only=True)
    price_from = serializers.SerializerMethodField()
    offers = serializers.SerializerMethodField()
    products = serializers.SerializerMethodField()

    translatable_fields = ("title", "subtitle", "description")

    class Meta:
        model = Gift
        fields = (
            "id",
            "slug",
            "title",
            "subtitle",
            "description",
            "badge",
            "cta_label",
            "link",
            "media",
            "products",
            "offers",
            "price_from",
            "is_active",
            "position",
            "starts_at",
            "ends_at",
        )

    def get_products(self, obj):
        return [
            {
                "slug": item.product.slug,
                "name": item.product.name,
                "brand": item.product.brand,
                "label": item.label,
            }
            for item in obj.product_items.all()
        ]

    def _market(self):
        request = self.context.get("request")
        return getattr(request, "market", None) if request else None

    def _click_url(self, link):
        """Endereço que conta o clique e redireciona para a loja."""
        request = self.context.get("request")
        path = f"/api/links/{link.pk}/go/"
        return request.build_absolute_uri(path) if request else path

    def get_offers(self, obj):
        market = self._market()
        offers = []

        for item in obj.product_items.all():
            for link in item.product.affiliate_links.all():
                if not link.is_active:
                    continue
                # Loja desativada não gera oferta no carrossel nem na página Presentes.
                if not link.store.is_active:
                    continue
                # Oferta com país definido só vale para aquele mercado;
                # oferta sem país vale para qualquer um.
                if market and link.country_id and link.country_id != market:
                    continue
                offers.append(
                    {
                        "id": link.pk,
                        "store": link.store.slug,
                        "store_name": link.store.name,
                        "url": link.url,
                        "click_url": self._click_url(link),
                        "price": link.price_text or None,
                        "price_amount": str(link.price_amount)
                        if link.price_amount is not None
                        else None,
                        "currency": link.currency or "",
                        "country": link.country_id or "",
                        "product_slug": item.product.slug,
                        "store_position": link.store.position,
                    }
                )

        offers.sort(key=lambda offer: offer["store_position"])
        return [
            {key: value for key, value in offer.items() if key != "store_position"}
            for offer in offers[:8]
        ]

    def get_price_from(self, obj):
        value = obj.price_from()
        return f"{value:.2f}" if value is not None else None

class GiftPanelItemSerializer(serializers.ModelSerializer):
    gift = GiftReadSerializer(read_only=True)

    class Meta:
        model = GiftPanelItem
        fields = ("id", "gift", "position", "is_active")

class GiftPanelItemWriteSerializer(serializers.ModelSerializer):
    gift = serializers.SlugRelatedField(slug_field="slug", queryset=Gift.objects.all())

    class Meta:
        model = GiftPanelItem
        fields = ("gift", "position", "is_active")
        extra_kwargs = {"position": {"required": False}, "is_active": {"required": False}}

class GiftPanelReadSerializer(serializers.ModelSerializer):
    items = serializers.SerializerMethodField()

    class Meta:
        model = GiftPanel
        fields = (
            "id",
            "slug",
            "name",
            "title",
            "subtitle",
            "autoplay",
            "autoplay_interval_ms",
            "items",
        )

    def get_items(self, obj):
        return GiftPanelItemSerializer(obj.live_items(), many=True, context=self.context).data

class GiftPanelWriteSerializer(serializers.ModelSerializer):
    slug = serializers.SlugField(required=False, allow_blank=True)
    items = GiftPanelItemWriteSerializer(many=True, required=False)

    class Meta:
        model = GiftPanel
        fields = (
            "name",
            "slug",
            "title",
            "subtitle",
            "autoplay",
            "autoplay_interval_ms",
            "is_active",
            "position",
            "starts_at",
            "ends_at",
            "items",
        )
        extra_kwargs = {
            "title": {"required": False, "allow_blank": True},
            "subtitle": {"required": False, "allow_blank": True},
            "autoplay": {"required": False},
            "autoplay_interval_ms": {"required": False},
            "is_active": {"required": False},
            "position": {"required": False},
            "starts_at": {"required": False, "allow_null": True},
            "ends_at": {"required": False, "allow_null": True},
        }

    def _sync_items(self, panel, items):
        panel.items.all().delete()
        for index, item in enumerate(items):
            GiftPanelItem.objects.create(
                panel=panel,
                position=item.get("position", index),
                is_active=item.get("is_active", True),
                gift=item["gift"],
            )

    def create(self, validated_data):
        items = validated_data.pop("items", None)
        with transaction.atomic():
            panel = GiftPanel.objects.create(**validated_data)
            if items is not None:
                self._sync_items(panel, items)
        return panel

    def update(self, instance, validated_data):
        items = validated_data.pop("items", None)
        if "slug" in validated_data and not validated_data["slug"]:
            validated_data.pop("slug")
        with transaction.atomic():
            for field, value in validated_data.items():
                setattr(instance, field, value)
            instance.save()
            if items is not None:
                self._sync_items(instance, items)
        return instance

    def to_representation(self, instance):
        return GiftPanelReadSerializer(instance, context=self.context).data

class GiftWriteSerializer(serializers.ModelSerializer):
    """Campos do presente.

    As mídias NÃO entram aqui: são gerenciadas por /api/gifts/{slug}/media/.
    Isso evita o antigo `media.all().delete()` a cada PATCH, que apagava os
    arquivos do storage toda vez que o presente era salvo.
    """

    slug = serializers.SlugField(required=False, allow_blank=True)
    product_slugs = serializers.ListField(
        child=serializers.SlugField(), required=False, write_only=True
    )

    class Meta:
        model = Gift
        fields = (
            "title",
            "slug",
            "subtitle",
            "description",
            "badge",
            "cta_label",
            "link",
            "is_active",
            "position",
            "starts_at",
            "ends_at",
            "product_slugs",
        )
        extra_kwargs = {
            "subtitle": {"required": False, "allow_blank": True},
            "description": {"required": False, "allow_blank": True},
            "badge": {"required": False, "allow_blank": True},
            "cta_label": {"required": False, "allow_blank": True},
            "link": {"required": False, "allow_blank": True},
            "is_active": {"required": False},
            "position": {"required": False},
            "starts_at": {"required": False, "allow_null": True},
            "ends_at": {"required": False, "allow_null": True},
        }

    def validate_link(self, value):
        return _link_valido(value)

    def _sync_products(self, gift, slugs):
        gift.product_items.all().delete()
        for index, slug in enumerate(slugs):
            try:
                product = Product.objects.get(slug=slug)
            except Product.DoesNotExist as exc:
                raise serializers.ValidationError(
                    {"product_slugs": f"Produto inexistente: {slug}"}
                ) from exc
            GiftProduct.objects.create(gift=gift, product=product, position=index)

    def create(self, validated_data):
        slugs = validated_data.pop("product_slugs", None)
        with transaction.atomic():
            gift = Gift.objects.create(**validated_data)
            if slugs is not None:
                self._sync_products(gift, slugs)
        return gift

    def update(self, instance, validated_data):
        slugs = validated_data.pop("product_slugs", None)
        if "slug" in validated_data and not validated_data["slug"]:
            validated_data.pop("slug")
        with transaction.atomic():
            for field, value in validated_data.items():
                setattr(instance, field, value)
            instance.save()
            if slugs is not None:
                self._sync_products(instance, slugs)
        return instance

    def to_representation(self, instance):
        return GiftReadSerializer(instance, context=self.context).data