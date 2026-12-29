from django.contrib.contenttypes.models import ContentType
from django.core.cache import cache
from django.db import models
from django.db.models.signals import post_delete, post_save
from django.dispatch import receiver

from core.models import TimeStampedModel

class Language(models.Model):
    """Idioma. Tabela de verdade: todo texto traduzível do site deriva daqui.

    Novo idioma entra pelo painel, sem migração e sem deploy. O que decide
    se ele aparece no site é is_active mais a presença em SiteSettings.
    """

    code = models.CharField(
        max_length=10, primary_key=True, help_text="ISO 639-1 (pt, en, es)."
    )
    name = models.CharField(max_length=60)
    native_name = models.CharField(max_length=60, blank=True)
    gettext_locale = models.CharField(
        max_length=20, blank=True, help_text="Locale do gettext (pt_BR, en, es)."
    )
    provider_code = models.CharField(
        max_length=10, blank=True, help_text="Código enviado à API de tradução (pt, en)."
    )
    fallback = models.ForeignKey(
        "self",
        null=True,
        blank=True,
        on_delete=models.SET_NULL,
        related_name="fallback_of",
        help_text="Idioma usado quando não existe tradução neste.",
    )
    is_active = models.BooleanField(default=True)
    position = models.PositiveSmallIntegerField(default=0)

    class Meta:
        ordering = ("position", "code")
        verbose_name = "Idioma"
        verbose_name_plural = "Idiomas"

    def __str__(self):
        return f"{self.native_name or self.name} ({self.code})"

    def save(self, *args, **kwargs):
        self.code = (self.code or "").strip().lower()[:10]
        if self.fallback_id and self.fallback_id == self.code:
            self.fallback = None
        super().save(*args, **kwargs)

class Region(models.Model):
    """Região de comercialização. Tabela de verdade de país/mercado.

    Guarda o que é comercial (moeda, idioma padrão, fuso, documento fiscal) e
    é a única fonte de país do sistema. markets.Market é um proxy desta tabela.

    `measurement_system` e `units` são o override do painel sobre o CLDR: o
    formulário abre com os padrões do país e o gestor pode alterar antes de
    salvar. Vazio = o CLDR decide (ver localization.units.registry).
    """

    class MeasurementSystem(models.TextChoices):
        METRIC = "metric", "Métrico"
        US = "US", "EUA (imperial)"
        UK = "UK", "Reino Unido (imperial)"

    code = models.CharField(
        max_length=2, primary_key=True, help_text="ISO 3166-1 alpha-2 (BR, US, AR)."
    )
    name = models.CharField(max_length=80)
    currency = models.CharField(
        max_length=3, default="USD", help_text="ISO 4217 (BRL, USD, ARS)."
    )
    default_language = models.ForeignKey(
        Language,
        null=True,
        blank=True,
        on_delete=models.SET_NULL,
        related_name="regions",
        help_text="Idioma usado nesta região quando o visitante não escolhe outro.",
    )
    default_locale = models.CharField(
        max_length=10,
        blank=True,
        help_text="Derivado em save(): idioma-região em minúsculas (pt-br).",
    )
    measurement_system = models.CharField(
        max_length=8,
        blank=True,
        choices=MeasurementSystem.choices,
        help_text="Sistema de medida do país. Vazio = derivado do país (CLDR).",
    )
    units = models.JSONField(
        default=dict,
        blank=True,
        help_text=(
            'Unidade usual por grandeza: {"length": "centimeter", "mass": "kilogram", ...}. '
            "Vazio = padrão do país."
        ),
    )
    timezone = models.CharField(max_length=64, blank=True)
    phone_prefix = models.CharField(max_length=8, blank=True)
    tax_id_label = models.CharField(max_length=40, blank=True)
    tax_id_required = models.BooleanField(default=False)
    is_active = models.BooleanField(default=True)
    position = models.PositiveSmallIntegerField(default=0)

    class Meta:
        ordering = ("position", "name")
        verbose_name = "Região"
        verbose_name_plural = "Regiões"

    def __str__(self):
        return f"{self.code} — {self.name}"

    def save(self, *args, **kwargs):
        self.code = (self.code or "").strip().upper()[:2]
        self.currency = (self.currency or "").strip().upper()[:3] or "USD"
        if self.default_language_id:
            self.default_locale = f"{self.default_language_id}-{self.code}".lower()
        else:
            self.default_locale = ""
        update_fields = kwargs.get("update_fields")
        if update_fields is not None:
            kwargs["update_fields"] = set(update_fields) | {"code", "currency", "default_locale"}
        super().save(*args, **kwargs)

@receiver(post_save, sender=Region)
@receiver(post_delete, sender=Region)
def _invalidate_region_caches(sender, instance, **kwargs):
    """Mercado mudou no painel: catálogo público e overrides do motor caem."""
    cache.delete("localization:region-overrides")
    try:
        from localization.services import invalidate

        invalidate()
    except Exception:  # noqa: BLE001 — cache fora do ar não pode quebrar o save
        pass

class Translation(TimeStampedModel):
    """Uma linha por (objeto, campo, idioma).

    Guardar a tradução fora do modelo original permite acrescentar idiomas
    sem migração e manter estado de revisão por idioma.
    """

    class Status(models.TextChoices):
        MACHINE = "machine", "Automática"
        REVIEWED = "reviewed", "Revisada"
        MANUAL = "manual", "Manual"

    content_type = models.ForeignKey(
        ContentType, on_delete=models.CASCADE, related_name="translations"
    )
    object_id = models.CharField(max_length=64)
    field = models.CharField(max_length=64)
    locale = models.ForeignKey(
        Language,
        db_column="locale",
        on_delete=models.PROTECT,
        related_name="translations",
        help_text="Idioma da tradução (Language.code).",
    )
    text = models.TextField()
    source_hash = models.CharField(max_length=40, blank=True)
    status = models.CharField(max_length=10, choices=Status.choices, default=Status.MACHINE)

    class Meta:
        ordering = ("locale", "field")
        constraints = [
            models.UniqueConstraint(
                fields=["content_type", "object_id", "field", "locale"],
                name="unique_translation_per_object_field_locale",
            ),
        ]
        indexes = [
            models.Index(fields=["content_type", "object_id", "locale"]),
        ]

    def __str__(self):
        return f"{self.field} [{self.locale_id}] {self.object_id}"