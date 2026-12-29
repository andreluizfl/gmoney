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

    class ClipType(models.TextChoices):
        RADIAL = "radial", "Radial (círculo)"
        SQUARE = "square", "Quadrangular (quadrado)"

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
    # Idioma e região padrão do site
    #
    # Language e Region são as tabelas de verdade (localization). Aqui fica
    # apenas qual delas o site usa como padrão. É o que resolve a ausência
    # de tradução e de escolha do visitante.
    # ------------------------------------------------------------------ #

    default_language = models.ForeignKey(
        "localization.Language",
        null=True,
        blank=True,
        on_delete=models.PROTECT,
        related_name="+",
        help_text="Idioma padrão do site. Último fallback quando não há tradução.",
    )
    default_region = models.ForeignKey(
        "localization.Region",
        null=True,
        blank=True,
        on_delete=models.PROTECT,
        related_name="+",
        help_text="Região de comercialização padrão do site.",
    )

    # ------------------------------------------------------------------ #
    # Transparência do logo — configuração INDIVIDUAL por logo
    #
    # PNGs with an alpha channel already carry their own transparency and are
    # rendered untouched. For logos without alpha, three effects can be applied
    # in the browser (see frontend/src/lib/logoEffect.js):
    #   * chroma key — removes a single background colour;
    #   * transparency gradient — linear (8 directions) or radial;
    #   * clip — recorta o logo em círculo (radial) ou quadrado (quadrangular).
    #
    # A logo principal (home) e a secundária (navbar) têm cada uma os seus
    # próprios campos, com o prefixo do campo de imagem correspondente.
    # ------------------------------------------------------------------ #

    # Logo principal ---------------------------------------------------- #
    primary_logo_chroma_enabled = models.BooleanField(
        default=False,
        help_text="Remove a cor de fundo do logo principal (chroma key), tornando-a transparente.",
    )
    primary_logo_chroma_color = models.CharField(
        max_length=7,
        default="#000000",
        help_text="Cor de fundo a remover no logo principal, em hexadecimal (ex.: #000000).",
    )
    primary_logo_chroma_tolerance = models.PositiveSmallIntegerField(
        default=12,
        help_text="Tolerância da remoção de cor no logo principal, de 0 a 100.",
    )
    primary_logo_gradient_enabled = models.BooleanField(
        default=False,
        help_text="Aplica um gradiente de transparência sobre o logo principal.",
    )
    primary_logo_gradient_type = models.CharField(
        max_length=10,
        choices=GradientType.choices,
        default=GradientType.LINEAR,
    )
    primary_logo_gradient_direction = models.CharField(
        max_length=20,
        choices=GradientDirection.choices,
        default=GradientDirection.TO_BOTTOM,
    )
    primary_logo_gradient_start = models.PositiveSmallIntegerField(
        default=100,
        help_text="Opacidade no início do gradiente do logo principal (0 a 100).",
    )
    primary_logo_gradient_end = models.PositiveSmallIntegerField(
        default=0,
        help_text="Opacidade no fim do gradiente do logo principal (0 a 100).",
    )
    primary_logo_clip_enabled = models.BooleanField(
        default=False,
        help_text="Recorta o logo principal na forma escolhida (radial ou quadrangular).",
    )
    primary_logo_clip_type = models.CharField(
        max_length=10,
        choices=ClipType.choices,
        default=ClipType.RADIAL,
    )

    # Logo secundário --------------------------------------------------- #
    secondary_logo_chroma_enabled = models.BooleanField(
        default=False,
        help_text="Remove a cor de fundo do logo secundário (chroma key), tornando-a transparente.",
    )
    secondary_logo_chroma_color = models.CharField(
        max_length=7,
        default="#000000",
        help_text="Cor de fundo a remover no logo secundário, em hexadecimal (ex.: #000000).",
    )
    secondary_logo_chroma_tolerance = models.PositiveSmallIntegerField(
        default=12,
        help_text="Tolerância da remoção de cor no logo secundário, de 0 a 100.",
    )
    secondary_logo_gradient_enabled = models.BooleanField(
        default=False,
        help_text="Aplica um gradiente de transparência sobre o logo secundário.",
    )
    secondary_logo_gradient_type = models.CharField(
        max_length=10,
        choices=GradientType.choices,
        default=GradientType.LINEAR,
    )
    secondary_logo_gradient_direction = models.CharField(
        max_length=20,
        choices=GradientDirection.choices,
        default=GradientDirection.TO_BOTTOM,
    )
    secondary_logo_gradient_start = models.PositiveSmallIntegerField(
        default=100,
        help_text="Opacidade no início do gradiente do logo secundário (0 a 100).",
    )
    secondary_logo_gradient_end = models.PositiveSmallIntegerField(
        default=0,
        help_text="Opacidade no fim do gradiente do logo secundário (0 a 100).",
    )
    secondary_logo_clip_enabled = models.BooleanField(
        default=False,
        help_text="Recorta o logo secundário na forma escolhida (radial ou quadrangular).",
    )
    secondary_logo_clip_type = models.CharField(
        max_length=10,
        choices=ClipType.choices,
        default=ClipType.RADIAL,
    )

    meta_description = models.CharField(max_length=300, blank=True)

    contact_email = models.EmailField(blank=True)
    contact_phone = models.CharField(max_length=30, blank=True)
    contact_whatsapp = models.CharField(
        max_length=30,
        blank=True,
        help_text="Somente números com DDI, ex.: 5516999999999.",
    )
    contact_hours = models.CharField(max_length=120, blank=True)