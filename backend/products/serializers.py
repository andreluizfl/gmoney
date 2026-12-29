# backend/products/serializers.py
from django.core.exceptions import ValidationError as DjangoValidationError
from django.db import transaction
from rest_framework import serializers
from rest_framework.validators import UniqueValidator

from core.utils import unique_slug
from localization.mixins import TranslatableSerializerMixin
from localization.services import resolve_region
from markets.flags import MARKET_INFO
from markets.models import Market
from markets.services import (
    ensure_market,
    filter_links_for_market,
    format_money,
    product_market_codes,
)
from products.models import (
    AffiliateLink,
    Category,
    Product,
    ProductImage,
    ProductSpecification,
    ProductVideo,
    SpecificationAttribute,
    SpecificationTemplate,
    SpecificationTemplateItem,
)
from products.specs import spec_payload
from store.models import Store
from store.services import resolve_store, store_accepts_url, store_has_url_rules

# Image uploaded from the panel: size limit and accepted types.
MAX_PRODUCT_IMAGE_MB = 5
PRODUCT_IMAGE_TYPES = ("image/jpeg", "image/png", "image/webp", "image/gif")

# Video uploaded from the panel: size limit and accepted types.
MAX_PRODUCT_VIDEO_MB = 50
PRODUCT_VIDEO_TYPES = ("video/mp4", "video/webm", "video/quicktime", "video/ogg")

def _currency_of(market_code):
    return (
        Market.objects.filter(code=market_code)
        .values_list("currency", flat=True)
        .first()
        or ""
    )

def next_media_position(product) -> int:
    """Next free `position` taking images and videos into account together."""
    last_positions = [
        product.images.order_by("-position").values_list("position", flat=True).first(),
        product.videos.order_by("-position").values_list("position", flat=True).first(),
    ]
    values = [pos for pos in last_positions if pos is not None]
    return 0 if not values else max(values) + 1

def format_price(value):
    if value is None:
        return ""
    text = f"{value:,.2f}"
    text = text.replace(",", "X").replace(".", ",").replace("X", ".")
    if text.endswith(",00"):
        text = text[:-3]
    return f"R$ {text}"

def clean_or_raise(instance, field):
    try:
        instance.full_clean()
    except DjangoValidationError as exc:
        payload = exc.message_dict if hasattr(exc, "message_dict") else exc.messages
        raise serializers.ValidationError({field: payload})

def image_url_for(image_field, request):
    """Absolute URL for a stored file (or its path when there is no request)."""
    if not image_field:
        return None
    return request.build_absolute_uri(image_field.url) if request else image_field.url

# --------------------------------------------------------------------------- #
# Public read
# --------------------------------------------------------------------------- #

class CategorySerializer(serializers.ModelSerializer):
    nome = serializers.CharField(source="name")
    parent = serializers.SlugRelatedField(slug_field="slug", read_only=True)
    imagem = serializers.SerializerMethodField()
    is_leaf = serializers.SerializerMethodField()
    caminho = serializers.SerializerMethodField()
    children_count = serializers.SerializerMethodField()
    products_count = serializers.SerializerMethodField()

    class Meta:
        model = Category
        fields = (
            "slug",
            "nome",
            "parent",
            "kind",
            "is_leaf",
            "caminho",
            "children_count",
            "products_count",
            "icon",
            "description",
            "imagem",
            "position",
            "is_active",
        )

    def get_imagem(self, obj):
        return obj.image.name if obj.image else None

    def get_children_count(self, obj):
        value = getattr(obj, "children_count", None)
        return value if value is not None else obj.children.count()

    def get_products_count(self, obj):
        value = getattr(obj, "products_count", None)
        return value if value is not None else obj.products.count()

    def get_is_leaf(self, obj):
        return self.get_children_count(obj) == 0

    def get_caminho(self, obj):
        slugs = []
        node = obj
        seen = set()
        while node is not None and node.pk not in seen:
            seen.add(node.pk)
            slugs.append(node.slug)
            node = node.parent if node.parent_id else None
        return list(reversed(slugs))

class CategoryTreeSerializer(serializers.ModelSerializer):
    nome = serializers.CharField(source="name")
    filhos = serializers.SerializerMethodField()

    class Meta:
        model = Category
        fields = ("slug", "nome", "icon", "filhos")

    def get_filhos(self, obj):
        children = getattr(obj, "_tree_children", None)
        if children is None:
            children = list(
                obj.children.filter(is_active=True).order_by("position", "name")
            )
        return CategoryTreeSerializer(children, many=True, context=self.context).data

class SegmentSerializer(serializers.ModelSerializer):
    nome = serializers.CharField(source="name")
    imagem = serializers.SerializerMethodField()

    class Meta:
        model = Category
        fields = ("slug", "nome", "icon", "description", "imagem")

    def get_imagem(self, obj):
        return obj.image.name if obj.image else None

class ProductImageSerializer(serializers.ModelSerializer):
    """Product image in the API response (panel and site).

    `kind` lets the panel merge images and videos into a single ordered list.
    """

    kind = serializers.SerializerMethodField()
    url = serializers.SerializerMethodField()

    class Meta:
        model = ProductImage
        fields = ("id", "kind", "url", "alt_text", "position")

    def get_kind(self, obj):
        return "image"

    def get_url(self, obj):
        return image_url_for(obj.image, self.context.get("request"))

class ProductVideoSerializer(serializers.ModelSerializer):
    """Product video in the API response (panel and site)."""

    kind = serializers.SerializerMethodField()
    url = serializers.SerializerMethodField()
    poster_url = serializers.SerializerMethodField()

    class Meta:
        model = ProductVideo
        fields = ("id", "kind", "url", "poster_url", "alt_text", "position")

    def get_kind(self, obj):
        return "video"

    def get_url(self, obj):
        return image_url_for(obj.video, self.context.get("request"))

    def get_poster_url(self, obj):
        return image_url_for(obj.poster, self.context.get("request"))

class ProductSerializer(TranslatableSerializerMixin, serializers.ModelSerializer):
    translatable_fields = {
        "nome": "name",
        "resumo": "summary",
        "consideracoes": "editorial_notes",
    }
    
    nome = serializers.CharField(source="name")
    marca = serializers.CharField(source="brand")
    resumo = serializers.CharField(source="summary")
    consideracoes = serializers.CharField(source="editorial_notes")

    categoria = serializers.SerializerMethodField()
    categoria_slug = serializers.SerializerMethodField()
    segmento = serializers.SerializerMethodField()
    preco = serializers.SerializerMethodField()
    preco_valor = serializers.SerializerMethodField()
    mercados = serializers.SerializerMethodField()
    mercados_mask = serializers.IntegerField(read_only=True)
    images = serializers.SerializerMethodField()
    image_items = serializers.SerializerMethodField()
    videos = serializers.SerializerMethodField()
    media = serializers.SerializerMethodField()
    specs = serializers.SerializerMethodField()
    links = serializers.SerializerMethodField()

    class Meta:
        model = Product
        fields = (
            "id",
            "slug",
            "nome",
            "marca",
            "categoria",
            "categoria_slug",
            "segmento",
            "resumo",
            "consideracoes",
            "keywords",
            "preco",
            "preco_valor",
            "price_checked_at",
            "is_active",
            "mercados",
            "mercados_mask",
            "images",
            "image_items",
            "videos",
            "media",
            "specs",
            "links",
        )

    def get_categoria(self, obj):
        return obj.category.name if obj.category_id else ""

    def get_categoria_slug(self, obj):
        return obj.category.slug if obj.category_id else ""

    def get_segmento(self, obj):
        node = obj.category
        while node and node.parent_id:
            node = node.parent
        return node.slug if node else ""

    def get_preco(self, obj):
        return format_price(obj.reference_price)

    def get_preco_valor(self, obj):
        return str(obj.reference_price) if obj.reference_price is not None else None

    def get_mercados(self, obj):
        """Mercados ligados na FLAG do produto (derivados dos links de afiliado).

        A FLAG `Product.markets_mask` é a fonte de verdade; o nome vem do
        registro de mercados (markets.flags) e, quando a linha existe no banco,
        da própria tabela Market.
        """
        codes = product_market_codes(obj)
        if not codes:
            return []

        nomes = dict(Market.objects.filter(code__in=codes).values_list("code", "name"))
        return [
            {
                "code": code,
                "nome": nomes.get(code) or MARKET_INFO.get(code, {}).get("name") or code,
            }
            for code in codes
        ]

    def get_images(self, obj):
        """File names — consumed by productImage() in the panel/list."""
        return [item.image.name for item in obj.images.all() if item.image]

    def get_image_items(self, obj):
        """Images with id and ready URL — what the panel form consumes."""
        request = self.context.get("request")
        return [
            {
                "id": item.pk,
                "url": image_url_for(item.image, request),
                "alt_text": item.alt_text or "",
                "position": item.position,
            }
            for item in obj.images.all()
            if item.image
        ]

    def get_videos(self, obj):
        """Videos with id, URL and poster — what the panel form consumes."""
        request = self.context.get("request")
        return [
            {
                "id": item.pk,
                "kind": "video",
                "url": image_url_for(item.video, request),
                "poster_url": image_url_for(item.poster, request),
                "alt_text": item.alt_text or "",
                "position": item.position,
            }
            for item in obj.videos.all()
            if item.video
        ]

    def get_media(self, obj):
        """Single ordered list of images and videos (display order)."""
        request = self.context.get("request")
        items = []

        for item in obj.images.all():
            if not item.image:
                continue
            items.append(
                {
                    "id": item.pk,
                    "kind": "image",
                    "url": image_url_for(item.image, request),
                    "poster_url": None,
                    "alt_text": item.alt_text or "",
                    "position": item.position,
                }
            )

        for item in obj.videos.all():
            if not item.video:
                continue
            items.append(
                {
                    "id": item.pk,
                    "kind": "video",
                    "url": image_url_for(item.video, request),
                    "poster_url": image_url_for(item.poster, request),
                    "alt_text": item.alt_text or "",
                    "position": item.position,
                }
            )

        items.sort(key=lambda entry: (entry["position"], entry["id"]))
        return items

    def get_specs(self, obj):
        """Characteristics in Key/Value form, converted for the request country.

        `nome` and `chave` carry the characteristic name (free text or from the
        catalog); `attribute` is the catalog attribute id when the key came
        from the catalog, so the panel can recognise the suggestion when the
        product is reopened.

        `valor` leaves already converted and formatted for the visitor country
        (see products.specs.spec_payload). The number as typed stays in
        `value_original` and the selector code in `unit` — it is what the panel
        reopens in the form, so saving never overwrites the stored number with
        the converted one.

        The value may be empty: the characteristic is still returned, so a row
        saved without a value does not vanish from the form on reopen.
        """
        request = self.context.get("request")
        region = resolve_region(request) if request is not None else ""
        return [spec_payload(spec, region) for spec in obj.specifications.all()]

    def get_links(self, obj):
        """Product offers.

        A disabled store disappears from the site: its link is dropped from the
        public response. Users allowed to edit (panel) still see the full list.
        """
        request = self.context.get("request")
        user = getattr(request, "user", None)
        can_edit = bool(
            user and user.is_authenticated and user.has_perm("products.change_product")
        )

        return [
            {
                "id": link.pk,
                "loja": link.store.name,
                "loja_slug": link.store.slug,
                "url": link.url,
                "clicks": link.clicks,
                "preco": link.price_text or None,
                "pais": link.country_id or "",
            }
            for link in obj.affiliate_links.all()
            if link.is_active and (can_edit or link.store.is_active)
        ]

# --------------------------------------------------------------------------- #
# Write: product media
# --------------------------------------------------------------------------- #

class ProductImageUploadSerializer(serializers.ModelSerializer):
    """POST /api/products/{id}/images/ — multipart with `image`."""

    class Meta:
        model = ProductImage
        fields = ("image", "alt_text", "position")
        extra_kwargs = {
            "alt_text": {"required": False, "allow_blank": True},
            "position": {"required": False},
        }

    def validate_image(self, value):
        if value.size > MAX_PRODUCT_IMAGE_MB * 1024 * 1024:
            raise serializers.ValidationError(
                f"Imagem acima de {MAX_PRODUCT_IMAGE_MB} MB."
            )
        content_type = (getattr(value, "content_type", "") or "").lower()
        if content_type and content_type not in PRODUCT_IMAGE_TYPES:
            raise serializers.ValidationError(
                "Formato não aceito. Envie JPG, PNG, WebP ou GIF."
            )
        return value

    def create(self, validated_data):
        product = self.context["product"]
        position = validated_data.pop("position", None)
        if position is None:
            position = next_media_position(product)
        return ProductImage.objects.create(
            product=product, position=position, **validated_data
        )

class ProductVideoUploadSerializer(serializers.ModelSerializer):
    """POST /api/products/{id}/videos/ — multipart with `video` (poster optional)."""

    class Meta:
        model = ProductVideo
        fields = ("video", "poster", "alt_text", "position")
        extra_kwargs = {
            "alt_text": {"required": False, "allow_blank": True},
            "poster": {"required": False, "allow_null": True},
            "position": {"required": False},
        }

    def validate_video(self, value):
        if value.size > MAX_PRODUCT_VIDEO_MB * 1024 * 1024:
            raise serializers.ValidationError(
                f"Vídeo acima de {MAX_PRODUCT_VIDEO_MB} MB."
            )
        content_type = (getattr(value, "content_type", "") or "").lower()
        if content_type and content_type not in PRODUCT_VIDEO_TYPES:
            raise serializers.ValidationError(
                "Formato não aceito. Envie MP4, WebM ou MOV."
            )
        return value

    def validate_poster(self, value):
        if value is None:
            return value
        if value.size > MAX_PRODUCT_IMAGE_MB * 1024 * 1024:
            raise serializers.ValidationError(
                f"Imagem de capa acima de {MAX_PRODUCT_IMAGE_MB} MB."
            )
        content_type = (getattr(value, "content_type", "") or "").lower()
        if content_type and content_type not in PRODUCT_IMAGE_TYPES:
            raise serializers.ValidationError(
                "Formato de capa não aceito. Envie JPG, PNG, WebP ou GIF."
            )
        return value

    def create(self, validated_data):
        product = self.context["product"]
        position = validated_data.pop("position", None)
        if position is None:
            position = next_media_position(product)
        return ProductVideo.objects.create(
            product=product, position=position, **validated_data
        )

# --------------------------------------------------------------------------- #
# Write: categories
# --------------------------------------------------------------------------- #

class CategoryWriteSerializer(serializers.ModelSerializer):
    slug = serializers.SlugField(
        required=False,
        allow_blank=True,
        validators=[UniqueValidator(queryset=Category.objects.all())],
    )
    parent = serializers.SlugRelatedField(
        slug_field="slug",
        queryset=Category.objects.all(),
        required=False,
        allow_null=True,
    )

    class Meta:
        model = Category
        fields = (
            "name",
            "slug",
            "parent",
            "kind",
            "icon",
            "description",
            "position",
            "is_active",
        )
        extra_kwargs = {
            "kind": {"required": False},
            "icon": {"required": False, "allow_blank": True},
            "description": {"required": False, "allow_blank": True},
            "position": {"required": False},
            "is_active": {"required": False},
        }

    def _validate_model(self, instance):
        try:
            instance.full_clean()
        except DjangoValidationError as exc:
            detail = (
                exc.message_dict
                if hasattr(exc, "message_dict")
                else {"non_field_errors": exc.messages}
            )
            detail.pop("slug", None)
            if detail:
                raise serializers.ValidationError(detail)

    def create(self, validated_data):
        if not validated_data.get("slug"):
            validated_data["slug"] = unique_slug(
                Category, validated_data.get("name", ""), fallback="categoria"
            )
        instance = Category(**validated_data)
        self._validate_model(instance)
        instance.save()
        return instance

    def update(self, instance, validated_data):
        if "slug" in validated_data and not validated_data["slug"]:
            validated_data.pop("slug")
        for field, value in validated_data.items():
            setattr(instance, field, value)
        self._validate_model(instance)
        instance.save()
        return instance

    def to_representation(self, instance):
        return CategorySerializer(instance, context=self.context).data

# --------------------------------------------------------------------------- #
# Write: specifications (Key/Value) and links (nested in the product)
# --------------------------------------------------------------------------- #

class SpecificationWriteSerializer(serializers.ModelSerializer):
    """Product characteristic in Key/Value form.

    `key` accepts free text. When `attribute` is filled (key picked from the
    catalog), the backend stores the attribute name in `key` — so the displayed
    text does not depend on the attribute keeping the same name.

    The value is a NUMBER only (or "55 x 70 x 180" for dimensions): the unit
    comes separately in `unit`, the code picked in the selector. When `unit`
    is empty the attribute unit is used. Any text that cannot be read as a
    number is rejected on `value_text`, which is the field the panel flags.
    """

    attribute = serializers.PrimaryKeyRelatedField(
        queryset=SpecificationAttribute.objects.all(),
        required=False,
        allow_null=True,
    )
    key = serializers.CharField(required=False, allow_blank=True, max_length=120)
    unit = serializers.CharField(
        required=False, allow_blank=True, allow_null=True, max_length=20
    )

    class Meta:
        model = ProductSpecification
        fields = ("attribute", "key", "value_text", "value_number", "unit", "position")
        extra_kwargs = {
            "value_text": {"required": False, "allow_blank": True},
            "value_number": {"required": False, "allow_null": True},
            "position": {"required": False},
        }

    def validate(self, attrs):
        from decimal import Decimal

        from localization.units import SpecValueError, normalize_unit, parse_values

        attribute = attrs.get("attribute", getattr(self.instance, "attribute", None))
        key = (attrs.get("key") or "").strip()

        if attribute is not None:
            attrs["key"] = attribute.name
        elif key:
            attrs["key"] = key
        else:
            raise serializers.ValidationError(
                {"key": "Informe o nome da característica."}
            )

        # --- unit picked in the selector ---------------------------------- #
        raw_unit = attrs.get("unit", getattr(self.instance, "unit", ""))
        raw_unit = (raw_unit or "").strip()
        if raw_unit:
            code = normalize_unit(raw_unit)
            if code is None:
                raise serializers.ValidationError(
                    {"unit": f'Unidade desconhecida: "{raw_unit}".'}
                )
            attrs["unit"] = code
        else:
            attrs["unit"] = ""

        # --- value: number (or "a x b x c") when a unit is in play -------- #
        effective = attrs["unit"] or (
            (normalize_unit(attribute.unit) or "") if attribute is not None else ""
        )
        value_text = attrs.get("value_text", getattr(self.instance, "value_text", ""))
        value_text = (value_text or "").strip()

        if effective and value_text:
            try:
                numbers = parse_values(value_text)
            except SpecValueError as exc:
                raise serializers.ValidationError({"value_text": str(exc)})
            attrs["value_number"] = (
                Decimal(str(numbers[0])).quantize(Decimal("0.001"))
                if len(numbers) == 1
                else None
            )

        return attrs

class SpecificationTemplateItemSerializer(serializers.ModelSerializer):
    """Combo item on read: `nome` is the resolved key.

    The combo stores keys and a suggested value only; the unit shown here is
    the one suggested by the catalog attribute (`unidade`), never a value of
    the combo itself.
    """

    nome = serializers.CharField(source="display_key", read_only=True)
    unidade = serializers.SerializerMethodField()
    value_type = serializers.SerializerMethodField()

    class Meta:
        model = SpecificationTemplateItem
        fields = (
            "id",
            "attribute",
            "key",
            "nome",
            "unidade",
            "value_type",
            "default_value",
            "position",
        )

    def get_unidade(self, obj):
        from localization.units import normalize_unit

        if not obj.attribute_id:
            return ""
        return normalize_unit(obj.attribute.unit) or ""

    def get_value_type(self, obj):
        return obj.attribute.value_type if obj.attribute_id else "text"

class SpecificationTemplateItemWriteSerializer(serializers.ModelSerializer):
    attribute = serializers.PrimaryKeyRelatedField(
        queryset=SpecificationAttribute.objects.all(),
        required=False,
        allow_null=True,
    )
    key = serializers.CharField(required=False, allow_blank=True, max_length=120)

    class Meta:
        model = SpecificationTemplateItem
        fields = ("attribute", "key", "default_value", "position")
        extra_kwargs = {
            "default_value": {"required": False, "allow_blank": True},
            "position": {"required": False},
        }

    def validate(self, attrs):
        attribute = attrs.get("attribute", getattr(self.instance, "attribute", None))
        key = (attrs.get("key") or "").strip()

        if attribute is not None:
            attrs["key"] = attribute.name
        elif key:
            attrs["key"] = key
        else:
            raise serializers.ValidationError(
                {"key": "Informe o nome da característica."}
            )

        return attrs

class SpecificationTemplateSerializer(serializers.ModelSerializer):
    category = serializers.SlugRelatedField(slug_field="slug", read_only=True)
    category_name = serializers.CharField(source="category.name", read_only=True)
    items = SpecificationTemplateItemSerializer(many=True, read_only=True)

    class Meta:
        model = SpecificationTemplate
        # Sem `position`: o combo é listado por ordem alfabética do nome.
        fields = (
            "id",
            "name",
            "category",
            "category_name",
            "description",
            "is_active",
            "items",
        )

class SpecificationTemplateWriteSerializer(serializers.ModelSerializer):
    category = serializers.SlugRelatedField(
        slug_field="slug", queryset=Category.objects.all()
    )
    items = SpecificationTemplateItemWriteSerializer(many=True, required=False)

    class Meta:
        model = SpecificationTemplate
        fields = ("name", "category", "description", "is_active", "items")
        extra_kwargs = {
            "description": {"required": False, "allow_blank": True},
            "is_active": {"required": False},
        }

    def validate_category(self, value):
        if value.kind != Category.Kind.PRODUCT:
            raise serializers.ValidationError(
                "Escolha uma categoria de produto (folha), não um segmento."
            )
        return value

    def validate_items(self, value):
        seen = set()
        for index, item in enumerate(value):
            key = (item.get("key") or "").strip()
            normalized = key.lower()
            if not normalized:
                raise serializers.ValidationError(
                    {index: "Informe o nome da característica."}
                )
            if normalized in seen:
                raise serializers.ValidationError(
                    {index: f"Característica repetida: {key}."}
                )
            seen.add(normalized)
        return value

    def _sync_items(self, template, items):
        template.items.all().delete()
        for index, item in enumerate(items):
            data = dict(item)
            data.setdefault("position", index)
            obj = SpecificationTemplateItem(template=template, **data)
            try:
                obj.full_clean()
            except DjangoValidationError as exc:
                payload = exc.message_dict if hasattr(exc, "message_dict") else exc.messages
                raise serializers.ValidationError({"items": payload})
            obj.save()

    def create(self, validated_data):
        items = validated_data.pop("items", None)
        with transaction.atomic():
            template = SpecificationTemplate.objects.create(**validated_data)
            if items is not None:
                self._sync_items(template, items)
        return template

    def update(self, instance, validated_data):
        items = validated_data.pop("items", None)
        with transaction.atomic():
            for field, value in validated_data.items():
                setattr(instance, field, value)
            instance.save()
            if items is not None:
                self._sync_items(instance, items)
        return instance

    def to_representation(self, instance):
        return SpecificationTemplateSerializer(instance, context=self.context).data

class AffiliateLinkWriteSerializer(serializers.ModelSerializer):
    """Oferta de um produto numa loja.

    O país é o CÓDIGO do registro de mercados (markets.flags), não uma linha
    obrigatória da tabela Market: o código é validado contra o registro e a
    linha é criada sob demanda por `ensure_market`. Assim salvar o link
    funciona mesmo com a tabela Market vazia (banco recém-migrado).
    """

    store = serializers.SlugRelatedField(
        slug_field="slug",
        queryset=Store.objects.all(),
        required=False,
        allow_null=True,
    )
    country = serializers.CharField(
        required=False,
        allow_blank=True,
        allow_null=True,
        max_length=2,
    )

    class Meta:
        model = AffiliateLink
        fields = ("store", "country", "url", "price_text", "position", "is_active")
        extra_kwargs = {
            "price_text": {"required": False, "allow_blank": True},
            "position": {"required": False},
            "is_active": {"required": False},
        }

    def validate_country(self, value):
        """Aceita o código do registro e devolve a instância de Market.

        Código do registro -> cria a linha se ainda não existir (get_or_create).
        Código fora do registro -> aceita apenas se o mercado já estiver
        cadastrado no banco (ex.: criado no admin).
        """
        code = (value or "").strip().upper()
        if not code:
            return None

        market = ensure_market(code)
        if market is None:
            market = Market.objects.filter(code=code).first()
        if market is None:
            raise serializers.ValidationError(
                f"País desconhecido: {code}. Use um código do registro de mercados "
                "(ex.: BR, US, AR)."
            )
        return market

    def _current(self, attrs, field):
        if field in attrs:
            return attrs[field]
        return getattr(self.instance, field, None)

    def validate(self, attrs):
        url = self._current(attrs, "url")
        store = self._current(attrs, "store")

        if store is None:
            match = resolve_store(url)
            if match is None:
                raise serializers.ValidationError(
                    {
                        "store": (
                            "Não foi possível identificar a loja pela URL. "
                            "Cadastre o domínio na loja ou informe a loja manualmente."
                        )
                    }
                )
            attrs["store"] = match.store
            return attrs

        if (
            store.enforce_url_match
            and store_has_url_rules(store)
            and not store_accepts_url(store, url)
        ):
            raise serializers.ValidationError(
                {
                    "url": (
                        f"A URL não cai em nenhum domínio cadastrado para {store.name}. "
                        "Cadastre o domínio ou escolha a loja correta."
                    )
                }
            )
        return attrs

# --------------------------------------------------------------------------- #
# Write: specification attributes (catalog of keys)
# --------------------------------------------------------------------------- #

class SpecificationAttributeSerializer(serializers.ModelSerializer):
    category = serializers.SlugRelatedField(
        slug_field="slug",
        queryset=Category.objects.all(),
        required=False,
        allow_null=True,
    )

    class Meta:
        model = SpecificationAttribute
        fields = ("id", "name", "category", "unit", "value_type", "position")
        extra_kwargs = {
            "unit": {"required": False, "allow_blank": True},
            "value_type": {"required": False},
            "position": {"required": False},
        }

    def validate_unit(self, value):
        """Stores the canonical unit code ("litro" -> "liter", "cm" -> "centimeter")."""
        from localization.units import normalize_unit

        raw = (value or "").strip()
        if not raw:
            return ""
        code = normalize_unit(raw)
        if code is None:
            raise serializers.ValidationError(f'Unidade desconhecida: "{raw}".')
        return code

    def to_representation(self, instance):
        from localization.units import normalize_unit

        data = super().to_representation(instance)
        data["unit"] = normalize_unit(instance.unit) or instance.unit or ""
        return data

    def validate(self, attrs):
        name = attrs.get("name", getattr(self.instance, "name", None))
        category = attrs.get("category", getattr(self.instance, "category", None))

        if name is None:
            return attrs

        qs = SpecificationAttribute.objects.filter(name__iexact=name, category=category)
        if self.instance:
            qs = qs.exclude(pk=self.instance.pk)

        if qs.exists():
            raise serializers.ValidationError(
                {"name": "Já existe um atributo com este nome nesta categoria."}
            )

        return attrs

# --------------------------------------------------------------------------- #
# Write: product
# --------------------------------------------------------------------------- #

class ProductWriteSerializer(serializers.ModelSerializer):
    slug = serializers.SlugField(
        required=False,
        allow_blank=True,
        validators=[UniqueValidator(queryset=Product.objects.all())],
    )
    category = serializers.SlugRelatedField(
        slug_field="slug",
        queryset=Category.objects.all(),
    )
    specifications = SpecificationWriteSerializer(many=True, required=False)
    affiliate_links = AffiliateLinkWriteSerializer(many=True, required=False)

    class Meta:
        model = Product
        # `markets` saiu: o mercado do anúncio é derivado dos links de afiliado
        # e consolidado em Product.markets_mask (FLAG, não editável).
        fields = (
            "name",
            "slug",
            "brand",
            "summary",
            "editorial_notes",
            "keywords",
            "category",
            "reference_price",
            "price_checked_at",
            "is_active",
            "specifications",
            "affiliate_links",
        )
        extra_kwargs = {
            "brand": {"required": False, "allow_blank": True},
            "summary": {"required": False, "allow_blank": True},
            "editorial_notes": {"required": False, "allow_blank": True},
            "keywords": {"required": False, "allow_blank": True},
            "reference_price": {"required": False, "allow_null": True},
            "price_checked_at": {"required": False, "allow_null": True},
            "is_active": {"required": False},
        }

    def validate(self, attrs):
        category = attrs.get("category")
        if category is None:
            return attrs

        if category.kind != Category.Kind.PRODUCT:
            raise serializers.ValidationError(
                {
                    "category": (
                        "Escolha uma categoria do tipo produto. Categoria de grupo "
                        "não recebe produtos."
                    )
                }
            )

        return attrs

    def create(self, validated_data):
        specs = validated_data.pop("specifications", [])
        links = validated_data.pop("affiliate_links", [])

        if not validated_data.get("slug"):
            validated_data["slug"] = unique_slug(
                Product, validated_data.get("name", ""), fallback="produto"
            )

        with transaction.atomic():
            product = Product.objects.create(**validated_data)
            self._sync_specs(product, specs)
            self._sync_links(product, links)

        return product

    def update(self, instance, validated_data):
        specs = validated_data.pop("specifications", None)
        links = validated_data.pop("affiliate_links", None)
        if "slug" in validated_data and not validated_data["slug"]:
            validated_data.pop("slug")

        with transaction.atomic():
            for field, value in validated_data.items():
                setattr(instance, field, value)
            instance.save()
            if specs is not None:
                self._sync_specs(instance, specs)
            if links is not None:
                self._sync_links(instance, links)

        return instance

    def _sync_specs(self, product, items):
        """Rewrite the product characteristics in Key/Value form.

        The key is unique per product (case-insensitive) — the database only
        enforces that for catalog keys, so free-text keys are checked here.
        """
        seen = set()
        for index, item in enumerate(items):
            key = (item.get("key") or "").strip()
            normalized = key.lower()
            if not normalized:
                raise serializers.ValidationError(
                    {"specifications": {index: {"key": "Informe o nome da característica."}}}
                )
            if normalized in seen:
                raise serializers.ValidationError(
                    {"specifications": {index: {"key": f"Característica repetida: {key}."}}}
                )
            seen.add(normalized)

        product.specifications.all().delete()

        for index, item in enumerate(items):
            data = dict(item)
            data.setdefault("position", index)
            obj = ProductSpecification(product=product, **data)
            try:
                obj.full_clean()
            except DjangoValidationError as exc:
                payload = exc.message_dict if hasattr(exc, "message_dict") else exc.messages
                raise serializers.ValidationError({"specifications": {index: payload}})
            obj.save()

    def _sync_links(self, product, items):
        """Apply the offer list while preserving the rows that already exist.

        Deleting and recreating on every save would destroy the click counter,
        which lives on the AffiliateLink row. The (store, country) pair is
        compared: rows that stay are updated in place, rows that left are
        removed and only new offers are created.
        """
        wanted = {}
        for item in items:
            key = (item["store"].pk, getattr(item.get("country"), "pk", None))
            if key in wanted:
                raise serializers.ValidationError(
                    {
                        "affiliate_links": (
                            "Mais de um link para a mesma loja no mesmo país: "
                            f"{item['store'].slug}/{key[1] or 'global'}."
                        )
                    }
                )
            wanted[key] = item

        current = {
            (link.store_id, link.country_id): link
            for link in product.affiliate_links.all()
        }

        for key, link in current.items():
            if key not in wanted:
                link.delete()

        for key, item in wanted.items():
            existing = current.get(key)
            if existing is None:
                obj = AffiliateLink(product=product, **item)
            else:
                obj = existing
                for field, value in item.items():
                    setattr(obj, field, value)
            try:
                obj.full_clean()
            except DjangoValidationError as exc:
                payload = exc.message_dict if hasattr(exc, "message_dict") else exc.messages
                raise serializers.ValidationError({"affiliate_links": payload})
            obj.save()

    def to_representation(self, instance):
        return ProductSerializer(instance, context=self.context).data