import uuid

from django.core.exceptions import ValidationError
from django.db import models
from django.db.models.signals import post_delete, post_save
from django.dispatch import receiver

from core.models import TimeStampedModel

from markets.flags import (
    ALL_MARKETS_MASK,
    codes_from_mask,
    market_bit,
    mask_from_codes,
    mask_has,
)

from markets.services import mask_for_links

class Category(TimeStampedModel):
    """Root rows are segments; child rows are categories."""

    class Kind(models.TextChoices):
        GROUP = "grupo", "Grupo"
        PRODUCT = "produto", "Produto"

    name = models.CharField(max_length=100)
    slug = models.SlugField(max_length=120, unique=True)
    parent = models.ForeignKey(
        "self", null=True, blank=True, on_delete=models.PROTECT, related_name="children"
    )
    kind = models.CharField(
        max_length=10,
        choices=Kind.choices,
        default=Kind.GROUP,
        help_text="Grupo aceita subcategorias. Produto é folha e recebe produtos.",
    )
    description = models.TextField(blank=True)
    icon = models.CharField(max_length=50, blank=True, help_text="Nome do ícone lucide.")
    image = models.ImageField(upload_to="categories/", blank=True, null=True)
    position = models.PositiveSmallIntegerField(default=0)
    is_active = models.BooleanField(default=True)

    class Meta:
        ordering = ("position", "name")
        verbose_name_plural = "categories"

    def __str__(self):
        return self.name

    @property
    def is_segment(self) -> bool:
        return self.parent_id is None

    @property
    def is_leaf(self) -> bool:
        return not self.children.exists()

    def clean(self):
        errors = {}

        if self.parent_id and self.pk and self.parent_id == self.pk:
            errors["parent"] = "A categoria não pode ser pai de si mesma."
        elif self.parent_id:
            parent = self.parent
            if parent.kind == self.Kind.PRODUCT:
                errors["parent"] = "Categoria de produto é folha e não aceita subcategorias."
            else:
                node = parent
                seen = {parent.pk}
                while node.parent_id:
                    node = node.parent
                    if self.pk and node.pk == self.pk:
                        errors["parent"] = (
                            "Hierarquia circular: a categoria não pode ficar dentro dela mesma."
                        )
                        break
                    if node.pk in seen:
                        break
                    seen.add(node.pk)

        if self.kind == self.Kind.PRODUCT and self.pk and self.children.exists():
            errors["kind"] = "Categoria com subcategorias precisa ser do tipo grupo."

        if errors:
            raise ValidationError(errors)

class Product(TimeStampedModel):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    name = models.CharField(max_length=200)
    slug = models.SlugField(max_length=220, unique=True)
    brand = models.CharField(max_length=100, blank=True)
    category = models.ForeignKey(Category, on_delete=models.PROTECT, related_name="products")
    summary = models.CharField(max_length=500, blank=True)
    editorial_notes = models.TextField(blank=True)
    keywords = models.CharField(max_length=500, blank=True)

    reference_price = models.DecimalField(
        max_digits=10,
        decimal_places=2,
        null=True,
        blank=True,
        help_text="Preço médio ou estimado. O preço de cada loja fica no AffiliateLink.",
    )
    price_checked_at = models.DateTimeField(null=True, blank=True)

    # FLAG de mercados (não editável pelo usuário): um bit por país, no mesmo
    # espírito de um enum de flags em C/C++. Derivada dos links de afiliado —
    # ver recalculate_markets_mask(). Bit ligado = o anúncio é oferecido ali.
    markets_mask = models.PositiveBigIntegerField(
        default=0,
        editable=False,
        db_index=True,
        help_text=(
            "FLAG bit a bit dos mercados em que o anúncio é oferecido. "
            "Derivada dos links de afiliado; não editável no painel."
        ),
    )

    is_active = models.BooleanField(default=True)

    # Product page visits: the counter lives on the row itself. It is written
    # only by /api/products/<id>/view/ (editable=False blocks manual edits).
    views = models.PositiveIntegerField(default=0, editable=False)

    class Meta:
        ordering = ("-created_at",)
        indexes = [
            models.Index(fields=["is_active", "-created_at"]),
            models.Index(fields=["category", "is_active"]),
            models.Index(fields=["brand"]),
        ]

    def __str__(self):
        return self.name

    def market_codes(self):
        """Códigos dos mercados ligados na FLAG."""
        return codes_from_mask(self.markets_mask)

    def has_market(self, code):
        """AND: True quando o país está ligado na FLAG."""
        return mask_has(self.markets_mask, code)

    def recalculate_markets_mask(self, commit=True):
        """Recalcula a FLAG a partir dos links de afiliado.

        Custo O(M), executado só em escrita:
          * link ativo de loja ativa com país  -> liga o bit do país;
          * link ativo de loja ativa sem país  -> liga os bits dos mercados da
            loja; loja sem mercados = oferta global -> liga todos os bits.
        """
        mask = 0
        if self.pk:
            links = (
                self.affiliate_links.filter(is_active=True, store__is_active=True)
                .select_related("country", "store")
                .prefetch_related("store__markets")
            )
            mask = mask_for_links(links)

        self.markets_mask = mask
        if commit and self.pk:
            # .update() evita sinal e não mexe em updated_at.
            Product.objects.filter(pk=self.pk).update(markets_mask=mask)
        return mask

class ProductImage(models.Model):
    product = models.ForeignKey(Product, on_delete=models.CASCADE, related_name="images")
    image = models.ImageField(upload_to="products/%Y/%m/")
    alt_text = models.CharField(max_length=160, blank=True)
    position = models.PositiveSmallIntegerField(default=0)

    class Meta:
        ordering = ("position", "id")

    @property
    def is_main(self) -> bool:
        return self.position == 0

@receiver(post_delete, sender=ProductImage)
def _delete_product_image_file(sender, instance, **kwargs):
    """Remove the stored file when the product image row is deleted."""
    if instance.image and instance.image.name:
        try:
            instance.image.storage.delete(instance.image.name)
        except Exception:  # noqa: BLE001 — a missing file must not break the delete
            pass

class ProductVideo(models.Model):
    """Product video (MP4, WebM or MOV).

    `position` is shared with ProductImage: the display order is the single
    list of images and videos sorted by (position, id). The poster is
    optional — without it the site uses the first frame of the video itself.
    """

    product = models.ForeignKey(Product, on_delete=models.CASCADE, related_name="videos")
    video = models.FileField(upload_to="products/videos/%Y/%m/")
    poster = models.ImageField(
        upload_to="products/videos/posters/%Y/%m/", blank=True, null=True
    )
    alt_text = models.CharField(max_length=160, blank=True)
    position = models.PositiveSmallIntegerField(default=0)

    class Meta:
        ordering = ("position", "id")

    def __str__(self):
        return f"{self.product}: vídeo {self.pk}"

@receiver(post_delete, sender=ProductVideo)
def _delete_product_video_files(sender, instance, **kwargs):
    """Remove video and poster files from storage when the row is deleted."""
    for field_name in ("video", "poster"):
        stored = getattr(instance, field_name, None)
        if stored and stored.name:
            try:
                stored.storage.delete(stored.name)
            except Exception:  # noqa: BLE001 — a missing file must not break the delete
                pass

class SpecificationAttribute(TimeStampedModel):
    """Catalog key for specifications (suggestion for the Key field)."""

    class ValueType(models.TextChoices):
        TEXT = "text", "Texto"
        NUMBER = "number", "Número"
        BOOLEAN = "boolean", "Sim/Não"

    name = models.CharField(max_length=80)
    category = models.ForeignKey(
        Category, null=True, blank=True, on_delete=models.CASCADE, related_name="spec_attributes"
    )
    unit = models.CharField(max_length=20, blank=True)
    value_type = models.CharField(max_length=10, choices=ValueType.choices, default=ValueType.TEXT)
    position = models.PositiveSmallIntegerField(default=0)

    class Meta:
        ordering = ("position", "name")
        constraints = [
            models.UniqueConstraint(
                fields=["category", "name"],
                name="unique_attribute_per_category",
                nulls_distinct=False,
            ),
        ]

    def __str__(self):
        return f"{self.name} ({self.unit})" if self.unit else self.name

class ProductSpecification(models.Model):
    """Product characteristic in Key/Value form.

    `key` is the display name of the characteristic and accepts free text —
    the user may type a key that does not exist in the catalog. When the key
    comes from the catalog (`attribute`), `key` receives the attribute name on
    save, so renaming the attribute later does not corrupt existing products.

    `unit` is the unit picked in the selector for this value. When it is empty
    the display falls back to the catalog attribute unit.
    """

    product = models.ForeignKey(Product, on_delete=models.CASCADE, related_name="specifications")
    attribute = models.ForeignKey(
        SpecificationAttribute,
        null=True,
        blank=True,
        on_delete=models.PROTECT,
        related_name="values",
        help_text="Chave do catálogo, quando a característica veio de uma sugestão.",
    )
    key = models.CharField(
        max_length=120,
        blank=True,
        help_text=(
            "Nome da característica (chave). Preenchido com o nome do atributo quando a "
            "chave vem do catálogo; aceita texto livre."
        ),
    )
    value_text = models.CharField(max_length=255, blank=True)
    value_number = models.DecimalField(max_digits=10, decimal_places=3, null=True, blank=True)
    unit = models.CharField(
        max_length=20,
        blank=True,
        help_text=(
            "Unidade escolhida no seletor (cm, L, kg, °C, BRL...). "
            "Vazio = usa a unidade do atributo do catálogo."
        ),
    )
    position = models.PositiveSmallIntegerField(default=0)

    class Meta:
        ordering = ("position", "id")
        constraints = [
            models.UniqueConstraint(
                fields=["product", "attribute"],
                condition=models.Q(attribute__isnull=False),
                name="unique_spec_per_product",
            ),
        ]

    def __str__(self):
        return f"{self.product}: {self.display_key}"

    @property
    def display_key(self):
        if self.attribute_id and self.attribute:
            return self.attribute.name
        return (self.key or "").strip()

    def clean(self):
        if self.attribute_id:
            self.key = self.attribute.name
        else:
            self.key = (self.key or "").strip()
            if not self.key:
                raise ValidationError({"key": "Informe o nome da característica."})

        # The VALUE is optional: the characteristic may be registered before
        # the value is available (value_text empty / value_number null).
        # Only the key is required.

    def save(self, *args, **kwargs):
        if self.attribute_id and self.attribute:
            self.key = self.attribute.name
        super().save(*args, **kwargs)

class SpecificationTemplate(TimeStampedModel):
    """Reusable specification combo for a product category."""

    name = models.CharField(max_length=120)
    category = models.ForeignKey(
        Category, on_delete=models.CASCADE, related_name="spec_templates"
    )
    description = models.CharField(max_length=300, blank=True)
    is_active = models.BooleanField(default=True)

    class Meta:
        # Sem posição manual: o combo é listado por ordem alfabética do nome.
        ordering = ("name",)
        constraints = [
            models.UniqueConstraint(
                fields=["category", "name"], name="unique_spec_template_per_category"
            ),
        ]

    def __str__(self):
        return f"{self.name} ({self.category.name})"

    def clean(self):
        if self.category_id and self.category.kind != Category.Kind.PRODUCT:
            raise ValidationError(
                {"category": "Escolha uma categoria de produto (folha), não um segmento."}
            )

class SpecificationTemplateItem(models.Model):
    template = models.ForeignKey(
        SpecificationTemplate, on_delete=models.CASCADE, related_name="items"
    )
    attribute = models.ForeignKey(
        SpecificationAttribute,
        null=True,
        blank=True,
        on_delete=models.PROTECT,
        related_name="template_items",
    )
    key = models.CharField(max_length=120)
    default_value = models.CharField(
        max_length=255,
        blank=True,
        help_text="Valor sugerido ao aplicar o combo. Vazio = o usuário preenche.",
    )
    position = models.PositiveSmallIntegerField(default=0)

    class Meta:
        ordering = ("position", "id")

    def __str__(self):
        return f"{self.template.name}: {self.display_key}"

    @property
    def display_key(self):
        if self.attribute_id and self.attribute:
            return self.attribute.name
        return (self.key or "").strip()

    def clean(self):
        if self.attribute_id:
            self.key = self.attribute.name
        else:
            self.key = (self.key or "").strip()
            if not self.key:
                raise ValidationError({"key": "Informe o nome da característica."})

    def save(self, *args, **kwargs):
        if self.attribute_id and self.attribute:
            self.key = self.attribute.name
        super().save(*args, **kwargs)

class AffiliateLink(TimeStampedModel):
    """A product offer in a store, restricted to one country."""

    product = models.ForeignKey(Product, on_delete=models.CASCADE, related_name="affiliate_links")
    store = models.ForeignKey("store.Store", on_delete=models.PROTECT, related_name="affiliate_links")
    country = models.ForeignKey(
        "markets.Market",
        null=True,
        blank=True,
        on_delete=models.PROTECT,
        related_name="affiliate_links",
        help_text="País desta oferta. Vazio = vale para os mercados da loja.",
    )
    url = models.URLField(max_length=1000)
    price_text = models.CharField(
        max_length=50,
        blank=True,
        help_text="Texto livre de exibição (ex.: 'R$ 3.499'). Vazio = usa price_amount.",
    )
    price_amount = models.DecimalField(max_digits=10, decimal_places=2, null=True, blank=True)
    currency = models.CharField(max_length=3, blank=True, help_text="ISO 4217. Vazio = moeda do mercado.")
    is_active = models.BooleanField(default=True)
    position = models.PositiveSmallIntegerField(default=0)

    # Click tracking: the counter lives on the offer row. It is written only by
    # /api/links/<id>/go/ (editable=False blocks manual edits).
    clicks = models.PositiveIntegerField(default=0, editable=False)
    last_clicked_at = models.DateTimeField(null=True, blank=True, editable=False)

    class Meta:
        ordering = ("position", "store__position")
        constraints = [
            models.UniqueConstraint(
                fields=["product", "store", "country"],
                name="unique_link_per_product_store_country",
                nulls_distinct=False,
            ),
        ]
        indexes = [
            models.Index(fields=["store", "is_active"]),
            models.Index(fields=["country", "is_active"]),
        ]

    def __str__(self):
        return f"{self.product} @ {self.store} [{self.country_id or 'global'}]"

    def clean(self):
        errors = {}

        if not self.store_id or not self.url:
            return

        if self.store.url_pattern and not self.store.matches_url(self.url):
            errors["url"] = "A URL não corresponde ao padrão configurado nesta loja."

        if self.country_id:
            codes = set(self.store.markets.values_list("code", flat=True))
            if codes and self.country_id not in codes:
                errors["country"] = (
                    f"A loja {self.store.name} não comercializa em {self.country_id}."
                )

        if errors:
            raise ValidationError(errors)

    def save(self, *args, **kwargs):
        if self.country_id and not self.currency:
            try:
                self.currency = self.country.currency
            except Exception:  # noqa: BLE001
                pass
        super().save(*args, **kwargs)

    def price_for_display(self):
        from markets.services import format_money

        if self.price_text:
            return self.price_text
        if self.price_amount is not None:
            return format_money(self.price_amount, self.currency)
        return self.product.reference_price

class AffiliateLinkClick(models.Model):
    """One click on an affiliate link (history for the daily series)."""

    link = models.ForeignKey(
        AffiliateLink, on_delete=models.CASCADE, related_name="click_events"
    )
    created_at = models.DateTimeField(auto_now_add=True, db_index=True)
    market = models.CharField(
        max_length=2,
        blank=True,
        help_text="Mercado do visitante no momento do clique (X-Market/cookie).",
    )

    class Meta:
        ordering = ("-created_at",)
        indexes = [
            models.Index(fields=["link", "-created_at"], name="link_click_link_date_idx"),
        ]

    def __str__(self):
        return f"{self.link_id} @ {self.created_at:%d/%m/%Y %H:%M}"

class ProductView(models.Model):
    """One visit to a product page.

    The aggregated counter lives on Product.views (fast read in the panel).
    This table keeps the history, which is what allows building the daily
    series and crossing visits with link clicks (CTR). No IP and no
    user-agent: it is counting, not tracking a person.
    """

    product = models.ForeignKey(
        Product, on_delete=models.CASCADE, related_name="view_events"
    )
    created_at = models.DateTimeField(auto_now_add=True, db_index=True)
    market = models.CharField(
        max_length=2,
        blank=True,
        help_text="Mercado do visitante no momento da visita (X-Market/cookie).",
    )

    class Meta:
        ordering = ("-created_at",)
        indexes = [
            models.Index(fields=["product", "-created_at"], name="prod_view_prod_date_idx"),
        ]

    def __str__(self):
        return f"{self.product_id} @ {self.created_at:%d/%m/%Y %H:%M}"

# --------------------------------------------------------------------------- #
# FLAG de mercados: mantida em dia pelos links de afiliado
# --------------------------------------------------------------------------- #

def recalculate_product_mask(product_id):
    """Recalcula a FLAG de um produto (O(M) — só em escrita)."""
    if not product_id:
        return
    product = Product.objects.filter(pk=product_id).first()
    if product is not None:
        product.recalculate_markets_mask()

def recalculate_masks_for_store(store):
    """Recalcula a FLAG dos produtos que têm link na loja."""
    ids = (
        AffiliateLink.objects.filter(store=store)
        .values_list("product_id", flat=True)
        .distinct()
    )
    for product_id in ids:
        recalculate_product_mask(product_id)

@receiver(post_save, sender=AffiliateLink)
def _affiliate_link_saved(sender, instance, **kwargs):
    recalculate_product_mask(instance.product_id)

@receiver(post_delete, sender=AffiliateLink)
def _affiliate_link_deleted(sender, instance, **kwargs):
    # O(M) apenas aqui: ao remover um link é preciso varrer os restantes para
    # saber se o país continua tendo oferta.
    recalculate_product_mask(instance.product_id)