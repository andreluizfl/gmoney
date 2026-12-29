# backend/siteconfig/serializers.py
import re

from rest_framework import serializers

from localization.models import Language, Region
from siteconfig.constants import HOMEPAGE_CATEGORIES
from siteconfig.models import SiteSettings

LOGO_PREFIXES = ("primary_logo", "secondary_logo")

LOGO_EFFECT_FIELDS = (
    "chroma_enabled",
    "chroma_color",
    "chroma_tolerance",
    "gradient_enabled",
    "gradient_type",
    "gradient_direction",
    "gradient_start",
    "gradient_end",
    "clip_enabled",
    "clip_type",
)


def logo_effect_fields():
    """Nomes dos campos de transparência dos dois logos, já com o prefixo."""
    return tuple(
        f"{prefix}_{name}" for prefix in LOGO_PREFIXES for name in LOGO_EFFECT_FIELDS
    )


def logo_effect_extra_kwargs():
    kwargs = {}
    for field in logo_effect_fields():
        if field.endswith(("_color", "_type", "_direction")):
            kwargs[field] = {"required": False, "allow_blank": True}
        else:
            kwargs[field] = {"required": False}
    return kwargs


class HomeCategorySerializer(serializers.Serializer):
    slug = serializers.CharField()
    nome = serializers.CharField()
    icon = serializers.CharField(allow_blank=True)


class SiteSettingsSerializer(serializers.ModelSerializer):
    """Public read. Images come out as absolute URL (or path, without request)."""

    primary_logo = serializers.SerializerMethodField()
    secondary_logo = serializers.SerializerMethodField()
    favicon = serializers.SerializerMethodField()
    default_language = serializers.CharField(
        source="default_language_id", allow_null=True, read_only=True
    )
    default_region = serializers.CharField(
        source="default_region_id", allow_null=True, read_only=True
    )

    class Meta:
        model = SiteSettings
        fields = (
            "site_name",
            "tagline",
            "header_title",
            "header_subtitle",
            "header_text",
            "header_cta_label",
            "header_cta_url",
            "footer_text",
            "footer_copyright",
            "primary_logo",
            "secondary_logo",
            "favicon",
            *logo_effect_fields(),
            "meta_description",
            "contact_email",
            "contact_phone",
            "contact_whatsapp",
            "contact_hours",
            "default_language",
            "default_region",
            "updated_at",
        )

    def _image_url(self, field):
        if not field:
            return None
        request = self.context.get("request")
        return request.build_absolute_uri(field.url) if request else field.url

    def get_primary_logo(self, obj):
        return self._image_url(obj.primary_logo)

    def get_secondary_logo(self, obj):
        return self._image_url(obj.secondary_logo)

    def get_favicon(self, obj):
        return self._image_url(obj.favicon)


class SiteSettingsWriteSerializer(serializers.ModelSerializer):
    IMAGE_FIELDS = ("primary_logo", "secondary_logo", "favicon")

    default_language = serializers.SlugRelatedField(
        slug_field="code",
        queryset=Language.objects.all(),
        required=False,
        allow_null=True,
    )
    default_region = serializers.SlugRelatedField(
        slug_field="code",
        queryset=Region.objects.all(),
        required=False,
        allow_null=True,
    )

    class Meta:
        model = SiteSettings
        fields = (
            "site_name",
            "tagline",
            "header_title",
            "header_subtitle",
            "header_text",
            "header_cta_label",
            "header_cta_url",
            "footer_text",
            "footer_copyright",
            "primary_logo",
            "secondary_logo",
            "favicon",
            *logo_effect_fields(),
            "meta_description",
            "contact_email",
            "contact_phone",
            "contact_whatsapp",
            "contact_hours",
            "default_language",
            "default_region",
        )
        extra_kwargs = {
            "site_name": {"required": False},
            "tagline": {"required": False, "allow_blank": True},
            "header_title": {"required": False, "allow_blank": True},
            "header_subtitle": {"required": False, "allow_blank": True},
            "header_text": {"required": False, "allow_blank": True},
            "header_cta_label": {"required": False, "allow_blank": True},
            "header_cta_url": {"required": False, "allow_blank": True},
            "footer_text": {"required": False, "allow_blank": True},
            "footer_copyright": {"required": False, "allow_blank": True},
            "primary_logo": {"required": False, "allow_null": True},
            "secondary_logo": {"required": False, "allow_null": True},
            "favicon": {"required": False, "allow_null": True},
            **logo_effect_extra_kwargs(),
            "meta_description": {"required": False, "allow_blank": True},
            "contact_email": {"required": False, "allow_blank": True},
            "contact_phone": {"required": False, "allow_blank": True},
            "contact_whatsapp": {"required": False, "allow_blank": True},
            "contact_hours": {"required": False, "allow_blank": True},
        }

    def to_internal_value(self, data):
        """multipart sends an empty string to remove an image; turn it into None."""
        if hasattr(data, "copy"):
            data = data.copy()
            for field in self.IMAGE_FIELDS:
                if data.get(field) == "":
                    data[field] = None
        return super().to_internal_value(data)

    # ------------------------------------------------------------------ #
    # Idioma e região padrão
    # ------------------------------------------------------------------ #

    def validate_default_language(self, value):
        if value is not None and not value.is_active:
            raise serializers.ValidationError("Escolha um idioma ativo.")
        return value

    def validate_default_region(self, value):
        if value is not None and not value.is_active:
            raise serializers.ValidationError("Escolha uma região ativa.")
        return value

    # ------------------------------------------------------------------ #
    # Logo transparency — validadores dos dois logos
    # ------------------------------------------------------------------ #

    def _normalizar_cor(self, value):
        """Accepts #RGB or #RRGGBB and normalises to #RRGGBB."""
        raw = (value or "").strip()
        if not raw:
            return "#000000"
        if not raw.startswith("#"):
            raw = f"#{raw}"
        body = raw[1:]
        if len(body) == 3:
            body = "".join(char * 2 for char in body)
        if len(body) != 6 or any(char not in "0123456789abcdefABCDEF" for char in body):
            raise serializers.ValidationError("Use uma cor hexadecimal, ex.: #1A2B3C.")
        return f"#{body.upper()}"

    def _clamp_percent(self, value, label):
        try:
            number = int(value)
        except (TypeError, ValueError):
            raise serializers.ValidationError(f"{label} deve ser um número de 0 a 100.")
        if number < 0 or number > 100:
            raise serializers.ValidationError(f"{label} deve ficar entre 0 e 100.")
        return number

    def validate_primary_logo_chroma_color(self, value):
        return self._normalizar_cor(value)

    def validate_secondary_logo_chroma_color(self, value):
        return self._normalizar_cor(value)

    def validate_primary_logo_chroma_tolerance(self, value):
        return self._clamp_percent(value, "A tolerância")

    def validate_secondary_logo_chroma_tolerance(self, value):
        return self._clamp_percent(value, "A tolerância")

    def validate_primary_logo_gradient_start(self, value):
        return self._clamp_percent(value, "A opacidade inicial")

    def validate_secondary_logo_gradient_start(self, value):
        return self._clamp_percent(value, "A opacidade inicial")

    def validate_primary_logo_gradient_end(self, value):
        return self._clamp_percent(value, "A opacidade final")

    def validate_secondary_logo_gradient_end(self, value):
        return self._clamp_percent(value, "A opacidade final")

    # ------------------------------------------------------------------ #
    # Contact: normalise what the site uses in tel:, wa.me and mailto:
    # ------------------------------------------------------------------ #

    def validate_contact_whatsapp(self, value):
        """The wa.me link only works with digits; we store DDI + number."""
        digits = re.sub(r"\D", "", value or "")
        if not digits:
            return ""
        if not 10 <= len(digits) <= 15:
            raise serializers.ValidationError(
                "Informe de 10 a 15 dígitos, com DDI. Ex.: 5516999999999."
            )
        return digits

    def validate_contact_phone(self, value):
        """Accepts a free mask, but requires enough digits for the tel: link."""
        raw = (value or "").strip()
        if not raw:
            return ""
        if len(re.sub(r"\D", "", raw)) < 8:
            raise serializers.ValidationError(
                "Informe ao menos 8 dígitos (DDD + número)."
            )
        return raw

    def validate_contact_email(self, value):
        return (value or "").strip()

    def validate_contact_hours(self, value):
        return (value or "").strip()


class HomepageSerializer(serializers.Serializer):
    """Payload of /api/home/: site settings + home categories."""

    def to_representation(self, instance):
        data = SiteSettingsSerializer(instance, context=self.context).data
        data["categorias"] = HomeCategorySerializer(
            HOMEPAGE_CATEGORIES, many=True
        ).data
        return data