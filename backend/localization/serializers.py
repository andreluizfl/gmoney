import re

from rest_framework import serializers

from localization.models import Language, Region

CODE_LANGUAGE = re.compile(r"^[a-z]{2,3}(-[a-z0-9]{2,4})?$")
CODE_REGION = re.compile(r"^[A-Z]{2}$")
CODE_CURRENCY = re.compile(r"^[A-Z]{3}$")


def _site_settings():
    from siteconfig.models import SiteSettings

    return SiteSettings.load()


class LanguageSerializer(serializers.ModelSerializer):
    fallback = serializers.SlugRelatedField(
        slug_field="code",
        queryset=Language.objects.all(),
        required=False,
        allow_null=True,
    )

    class Meta:
        model = Language
        fields = (
            "code",
            "name",
            "native_name",
            "gettext_locale",
            "provider_code",
            "fallback",
            "is_active",
            "position",
        )

    def validate_code(self, value):
        code = (value or "").strip().lower()
        if not CODE_LANGUAGE.match(code):
            raise serializers.ValidationError(
                "Use o código ISO 639-1 em minúsculas. Ex.: pt, en, es, pt-br."
            )
        return code

    def validate(self, attrs):
        instance = self.instance
        code = attrs.get("code") or (instance.code if instance else "")
        fallback = attrs.get("fallback", instance.fallback if instance else None)

        if fallback is not None and fallback.code == code:
            raise serializers.ValidationError(
                {"fallback": "O idioma não pode ser fallback de si mesmo."}
            )

        is_active = attrs.get("is_active", instance.is_active if instance else True)
        if instance is not None and is_active is False:
            if _site_settings().default_language_id == instance.code:
                raise serializers.ValidationError(
                    {"is_active": "Este é o idioma padrão do site. Troque o padrão antes de desativar."}
                )
        return attrs


class RegionSerializer(serializers.ModelSerializer):
    default_language = serializers.SlugRelatedField(
        slug_field="code",
        queryset=Language.objects.all(),
        required=False,
        allow_null=True,
    )

    class Meta:
        model = Region
        fields = (
            "code",
            "name",
            "currency",
            "default_language",
            "default_locale",
            "timezone",
            "phone_prefix",
            "tax_id_label",
            "tax_id_required",
            "is_active",
            "position",
        )
        read_only_fields = ("default_locale",)

    def validate_code(self, value):
        code = (value or "").strip().upper()
        if not CODE_REGION.match(code):
            raise serializers.ValidationError("Use o código ISO 3166-1 alpha-2. Ex.: BR, US, AR.")
        return code

    def validate_currency(self, value):
        currency = (value or "").strip().upper()
        if not CODE_CURRENCY.match(currency):
            raise serializers.ValidationError("Use o código ISO 4217. Ex.: BRL, USD, ARS.")
        return currency

    def validate_default_language(self, value):
        if value is not None and not value.is_active:
            raise serializers.ValidationError("Escolha um idioma ativo.")
        return value

    def validate(self, attrs):
        instance = self.instance
        is_active = attrs.get("is_active", instance.is_active if instance else True)
        if instance is not None and is_active is False:
            if _site_settings().default_region_id == instance.code:
                raise serializers.ValidationError(
                    {"is_active": "Esta é a região padrão do site. Troque o padrão antes de desativar."}
                )
        return attrs