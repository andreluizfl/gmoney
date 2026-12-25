from django.db import models

from core.models import SingletonModel, TimeStampedModel


class SiteSettings(SingletonModel, TimeStampedModel):
    class GradientType(models.TextChoices):
        LINEAR = "linear", "Linear"
        RADIAL = "radial", "Radial"

    class GradientDirection(models.TextChoices):
        TO_TOP = "to top", "Para cima"
        TO_BOTTOM = "to bottom", "Para baixo"
        TO_LEFT = "to left", "Para a esquerda"
        TO_RIGHT = "to right", "Para a direita"
        TO_TOP_RIGHT = "to top right", "Para cima e à direita"
        TO_BOTTOM_RIGHT = "to bottom right", "Para baixo e à direita"
        TO_BOTTOM_LEFT = "to bottom left", "Para baixo e à esquerda"
        TO_TOP_LEFT = "to top left", "Para cima e à esquerda"

    site_name = models.CharField(max_length=120, default="GMONEY Consultoria")
    tagline = models.CharField(max_length=200, blank=True)

    header_title = models.CharField(max_length=200, blank=True)
    header_subtitle = models.CharField(max_length=300, blank=True)
    header_text = models.TextField(blank=True)
    header_cta_label = models.CharField(max_length=60, blank=True)
    header_cta_url = models.CharField(max_length=300, blank=True)

    footer_text = models.TextField(blank=True)
    footer_copyright = models.CharField(max_length=200, blank=True)

    primary_logo = models.ImageField(upload_to="branding/", blank=True, null=True)
    secondary_logo = models.ImageField(upload_to="branding/", blank=True, null=True)
    favicon = models.ImageField(upload_to="branding/", blank=True, null=True)

    # ------------------------------------------------------------------ #
    # Logo transparency
    #
    # PNGs with an alpha channel already carry their own transparency and are
    # rendered untouched. For logos without alpha, two effects can be applied
    # in the browser (see frontend/src/lib/logoEffect.js):
    #   * chroma key — removes a single background colour;
    #   * transparency gradient — linear (8 directions) or radial.
    # ------------------------------------------------------------------ #

    logo_chroma_enabled = models.BooleanField(
        default=False,
        help_text="Remove a cor de fundo do logo (chroma key), tornando-a transparente.",
    )
    logo_chroma_color = models.CharField(
        max_length=7,
        default="#000000",
        help_text="Cor de fundo a remover, em hexadecimal (ex.: #000000).",
    )
    logo_chroma_tolerance = models.PositiveSmallIntegerField(
        default=12,
        help_text="Tolerância da remoção de cor, de 0 a 100 (quanto maior, mais tons somem).",
    )

    logo_gradient_enabled = models.BooleanField(
        default=False,
        help_text="Aplica um gradiente de transparência sobre o logo.",
    )
    logo_gradient_type = models.CharField(
        max_length=10,
        choices=GradientType.choices,
        default=GradientType.LINEAR,
    )
    logo_gradient_direction = models.CharField(
        max_length=20,
        choices=GradientDirection.choices,
        default=GradientDirection.TO_BOTTOM,
    )
    logo_gradient_start = models.PositiveSmallIntegerField(
        default=100,
        help_text="Opacidade no início do gradiente (0 a 100).",
    )
    logo_gradient_end = models.PositiveSmallIntegerField(
        default=0,
        help_text="Opacidade no fim do gradiente (0 a 100).",
    )

    meta_description = models.CharField(max_length=300, blank=True)

    contact_email = models.EmailField(blank=True)
    contact_phone = models.CharField(max_length=30, blank=True)
    contact_whatsapp = models.CharField(
        max_length=30,
        blank=True,
        help_text="Somente números com DDI, ex.: 5516999999999.",
    )
    contact_hours = models.CharField(
        max_length=120,
        blank=True,
        help_text='Ex.: "Seg a sex, 9h às 18h".',
    )

    class Meta:
        verbose_name = "site settings"
        verbose_name_plural = "site settings"

    def __str__(self):
        return "Configurações do site"