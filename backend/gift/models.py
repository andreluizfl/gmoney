# backend/gift/models.py
from decimal import Decimal

from django.core.exceptions import ValidationError
from django.core.files.base import ContentFile
from django.core.validators import MaxValueValidator, MinValueValidator
from django.db import models
from django.db.models import Q
from django.db.models.signals import post_delete
from django.dispatch import receiver
from django.utils import timezone

from core.models import TimeStampedModel
from core.utils import unique_slug
from gift import media as media_utils

MAX_MEDIA_PER_GIFT = 10

# Tempo de permanência de uma mídia na tela, em segundos (aceita fração).
DISPLAY_SECONDS_MIN = Decimal("0.5")
DISPLAY_SECONDS_MAX = Decimal("60")


def validate_image_file(value):
    if value.size > 8 * 1024 * 1024:
        raise ValidationError("Imagem maior que 8 MB.")


def validate_video_file(value):
    if value.size > 50 * 1024 * 1024:
        raise ValidationError("Vídeo maior que 50 MB. Prefira um clipe curto ou hospede fora.")


class GiftPanel(TimeStampedModel):
    """O carrossel em si: configuração de exibição e janela de campanha."""

    name = models.CharField(max_length=120)
    slug = models.SlugField(max_length=140, unique=True, blank=True)
    title = models.CharField(max_length=160, blank=True)
    subtitle = models.CharField(max_length=240, blank=True)
    autoplay = models.BooleanField(default=True)
    autoplay_interval_ms = models.PositiveIntegerField(default=5000)
    position = models.PositiveSmallIntegerField(default=0)
    is_active = models.BooleanField(default=True)
    starts_at = models.DateTimeField(null=True, blank=True)
    ends_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        ordering = ("position", "-created_at")
        constraints = [
            models.CheckConstraint(
                condition=(
                    Q(ends_at__isnull=True)
                    | Q(starts_at__isnull=True)
                    | Q(ends_at__gt=models.F("starts_at"))
                ),
                name="gift_panel_window_valid",
            ),
        ]

    def __str__(self):
        return self.name

    def save(self, *args, **kwargs):
        if not self.slug:
            self.slug = unique_slug(Gift, self.title, fallback="presente", max_length=160)
        # Presente novo entra no fim da lista — o editor reordena no painel.
        if self._state.adding and not self.position:
            ultimo = Gift.objects.aggregate(m=models.Max("position"))["m"]
            self.position = (ultimo + 1) if ultimo is not None else 0
        super().save(*args, **kwargs)

    def is_live(self, now=None):
        now = now or timezone.now()
        if not self.is_active:
            return False
        if self.starts_at and self.starts_at > now:
            return False
        if self.ends_at and self.ends_at < now:
            return False
        return True

    def live_items(self, now=None):
        now = now or timezone.now()
        return (
            self.items.select_related("gift")
            .filter(is_active=True, gift__is_active=True)
            .filter(Q(gift__starts_at__isnull=True) | Q(gift__starts_at__lte=now))
            .filter(Q(gift__ends_at__isnull=True) | Q(gift__ends_at__gte=now))
            .order_by("position", "id")
        )


class Gift(TimeStampedModel):
    slug = models.SlugField(max_length=160, unique=True, blank=True)
    title = models.CharField(max_length=140)
    subtitle = models.CharField(max_length=200, blank=True)
    description = models.TextField(blank=True)
    badge = models.CharField(max_length=40, blank=True)
    cta_label = models.CharField(max_length=40, blank=True)

    # Link geral do presente: destino do clique no frame quando a mídia não
    # tem link próprio. Aceita URL absoluta (https://...) ou caminho interno.
    link = models.CharField(
        max_length=600,
        blank=True,
        help_text=(
            "Link geral do presente, usado quando o frame (imagem ou vídeo) não tem "
            "link próprio. Aceita endereço absoluto (https://...) ou caminho interno "
            "(/produtos?q=...)."
        ),
    )

    is_active = models.BooleanField(default=True)
    position = models.PositiveSmallIntegerField(default=0)
    starts_at = models.DateTimeField(null=True, blank=True)
    ends_at = models.DateTimeField(null=True, blank=True)

    products = models.ManyToManyField(
        "products.Product",
        through="GiftProduct",
        related_name="gifts",
        blank=True,
    )
    panels = models.ManyToManyField(
        "gift.GiftPanel",
        through="GiftPanelItem",
        related_name="gifts",
        blank=True,
    )

    class Meta:
        # Ordem controlada no painel; empate cai na data de criação.
        ordering = ("position", "-created_at")
        constraints = [
            models.CheckConstraint(
                condition=(
                    Q(ends_at__isnull=True)
                    | Q(starts_at__isnull=True)
                    | Q(ends_at__gt=models.F("starts_at"))
                ),
                name="gift_window_valid",
            ),
        ]

    def __str__(self):
        return self.title

    def save(self, *args, **kwargs):
        if not self.slug:
            self.slug = unique_slug(Gift, self.title, fallback="presente", max_length=160)
        # Presente novo entra no fim da lista — o editor reordena no painel.
        if self._state.adding and not self.position:
            ultimo = Gift.objects.aggregate(m=models.Max("position"))["m"]
            self.position = (ultimo + 1) if ultimo is not None else 0
        super().save(*args, **kwargs)

    def is_live(self, now=None):
        now = now or timezone.now()
        if not self.is_active:
            return False
        if self.starts_at and self.starts_at > now:
            return False
        if self.ends_at and self.ends_at < now:
            return False
        return True

    def price_from(self):
        """Menor preço entre os produtos do presente, usando override ou preço de referência."""
        values = []
        for item in self.product_items.select_related("product"):
            value = item.price_override
            if value is None:
                value = item.product.reference_price
            if value is not None:
                values.append(value)
        return min(values) if values else None


class GiftMedia(models.Model):
    """Um presente pode ter N mídias: imagem estática, GIF animado ou vídeo curto.

    `position` é a ordem de exibição — é exatamente a ordem dos cards no painel
    (arrastar e soltar grava novos valores aqui). `display_seconds` é quanto tempo
    esta mídia fica na tela; vazio usa o intervalo padrão do carrossel.
    `link` é o destino ao clicar neste frame; vazio = link geral do presente.

    O arquivo é redimensionado/transcodificado em save() (ver gift/media.py).
    """

    class Kind(models.TextChoices):
        IMAGE = "image", "Imagem estática"
        GIF = "gif", "GIF animado"
        VIDEO = "video", "Vídeo curto"

    gift = models.ForeignKey(Gift, on_delete=models.CASCADE, related_name="media")
    kind = models.CharField(max_length=10, choices=Kind.choices, default=Kind.IMAGE)
    file = models.FileField(upload_to="gifts/%Y/%m/", blank=True)
    external_url = models.URLField(max_length=600, blank=True)
    poster = models.ImageField(upload_to="gifts/posters/%Y/%m/", blank=True, validators=[validate_image_file])
    alt_text = models.CharField(max_length=160, blank=True)
    caption = models.CharField(max_length=200, blank=True)

    # Ordem de exibição. Começa em 0 e é renumerada a cada reordenação.
    position = models.PositiveSmallIntegerField(default=0)

    # Destino ao clicar neste frame. Vazio = usa o link geral do presente
    # (Gift.link); se ele também estiver vazio, cai na página do produto.
    link = models.CharField(
        max_length=600,
        blank=True,
        help_text=(
            "URL aberta ao clicar neste frame, em nova aba. Aceita endereço absoluto "
            "(https://...) ou caminho interno (/produtos?q=...). "
            "Vazio = link geral do presente."
        ),
    )

    # Tempo que esta mídia fica na tela do carrossel. Aceita fração (2.5 = 2,5 s).
    # Vazio = usa o intervalo padrão do carrossel (GiftPanel.autoplay_interval_ms).
    display_seconds = models.DecimalField(
        max_digits=5,
        decimal_places=2,
        null=True,
        blank=True,
        validators=[
            MinValueValidator(DISPLAY_SECONDS_MIN),
            MaxValueValidator(DISPLAY_SECONDS_MAX),
        ],
        help_text=(
            "Tempo de permanência desta mídia na tela, em segundos "
            "(aceita fração: 2.5 = dois segundos e meio). "
            "Vazio = usa o intervalo padrão do carrossel."
        ),
    )

    width = models.PositiveIntegerField(null=True, blank=True)
    height = models.PositiveIntegerField(null=True, blank=True)
    duration_ms = models.PositiveIntegerField(null=True, blank=True)
    size_bytes = models.PositiveIntegerField(null=True, blank=True)
    mime = models.CharField(max_length=40, blank=True)

    class Meta:
        ordering = ("position", "id")

    def __init__(self, *args, **kwargs):
        super().__init__(*args, **kwargs)
        self._prepared = False

    def __str__(self):
        return f"{self.gift} ({self.kind})"

    def display_ms(self, default_ms=None):
        """Tempo de permanência em milissegundos (2,5 s -> 2500).

        `default_ms` é o que o cliente usa quando a mídia não define o seu.
        """
        if self.display_seconds is None:
            return default_ms
        return int(round(self.display_seconds * 1000))

    def clean(self):
        has_file = bool(self.file)
        has_url = bool(self.external_url)
        file_name = (self.file.name or "").lower()

        if self.kind in {self.Kind.IMAGE, self.Kind.GIF} and not has_file:
            raise ValidationError({"file": "Imagem e GIF precisam de arquivo enviado."})
        if self.kind == self.Kind.VIDEO and not (has_file or has_url):
            raise ValidationError({"file": "Vídeo precisa de arquivo ou URL externa."})
        if has_file and has_url:
            raise ValidationError({"external_url": "Use arquivo ou URL, não os dois."})
        if self.kind == self.Kind.GIF and has_file and not file_name.endswith(".gif"):
            raise ValidationError({"file": "Tipo GIF exige arquivo .gif."})
        if self.kind == self.Kind.IMAGE and file_name.endswith(".gif"):
            raise ValidationError({"file": "Arquivo .gif deve usar o tipo GIF."})

        if self.link:
            valor = self.link.strip()
            if not valor.startswith(("http://", "https://", "/")):
                raise ValidationError(
                    {"link": "Informe uma URL (https://...) ou um caminho interno (/produtos?q=...)."}
                )

        if self.gift_id:
            irmaos = GiftMedia.objects.filter(gift_id=self.gift_id)
            if self.pk:
                irmaos = irmaos.exclude(pk=self.pk)
            if irmaos.count() >= MAX_MEDIA_PER_GIFT:
                raise ValidationError(
                    {"kind": f"Um presente aceita no máximo {MAX_MEDIA_PER_GIFT} mídias."}
                )

    # ------------------------- processamento do arquivo ------------------------- #

    def save(self, *args, **kwargs):
        self._prepare_media()
        super().save(*args, **kwargs)

    def _prepare_media(self):
        """Redimensiona/transcodifica o que acabou de ser enviado.

        Só age em arquivo novo (FieldFile com _committed=False), então salvar
        de novo um registro já gravado (ex.: mudar display_seconds, link ou
        position) não reprocessa nada.
        """
        if self._prepared or self.external_url:
            return

        if self.poster and getattr(self.poster, "_committed", True) is False:
            try:
                opt = media_utils.optimize_upload(
                    "image", self.poster, max_side=media_utils.POSTER_MAX_SIDE
                )
            except media_utils.MediaError as exc:
                raise ValidationError({"poster": str(exc)}) from exc
            self.poster = ContentFile(opt["content"], name=opt["name"])
            self._prepared = True

        if not self.file or getattr(self.file, "_committed", True):
            return

        self._prepared = True
        try:
            result = media_utils.optimize_upload(self.kind, self.file)
        except media_utils.MediaError as exc:
            raise ValidationError({"file": str(exc)}) from exc

        self.file = ContentFile(result["content"], name=result["name"])
        self.width = result["width"]
        self.height = result["height"]
        self.duration_ms = result["duration_ms"]
        self.size_bytes = len(result["content"])
        self.mime = result["mime"][:40]

        poster = result.get("poster")
        if poster and not self.poster:
            self.poster = ContentFile(poster[0], name=poster[1])


@receiver(post_delete, sender=GiftMedia)
def _apagar_arquivos_de_midia(sender, instance, **kwargs):
    """Apaga os arquivos do storage ao excluir a mídia.

    Signal (e não delete() no modelo) porque o mesmo precisa valer quando a
    mídia cai por cascade na exclusão do presente ou por queryset.delete().
    """
    for campo in (instance.file, instance.poster):
        if campo and campo.name:
            try:
                campo.storage.delete(campo.name)
            except Exception:  # noqa: BLE001 — arquivo já ausente não deve quebrar a exclusão
                pass


class GiftProduct(models.Model):
    gift = models.ForeignKey(Gift, on_delete=models.CASCADE, related_name="product_items")
    product = models.ForeignKey(
        "products.Product", on_delete=models.PROTECT, related_name="gift_items"
    )
    label = models.CharField(max_length=40, blank=True)
    price_override = models.DecimalField(max_digits=10, decimal_places=2, null=True, blank=True)
    position = models.PositiveSmallIntegerField(default=0)

    class Meta:
        ordering = ("position", "id")
        constraints = [
            models.UniqueConstraint(fields=["gift", "product"], name="unique_product_per_gift"),
        ]


class GiftPanelItem(models.Model):
    panel = models.ForeignKey(GiftPanel, on_delete=models.CASCADE, related_name="items")
    gift = models.ForeignKey(Gift, on_delete=models.CASCADE, related_name="panel_items")
    position = models.PositiveSmallIntegerField(default=0)
    is_active = models.BooleanField(default=True)

    class Meta:
        ordering = ("position", "id")
        constraints = [
            models.UniqueConstraint(fields=["panel", "gift"], name="unique_gift_per_panel"),
        ]