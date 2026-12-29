from localization.services import resolve_locale, translations_for


class TranslatableSerializerMixin:
    """Troca campos do serializer pelo texto traduzido do locale da requisição.

    translatable_fields pode ser:
      ("title", "excerpt")                    -> chave igual ao campo
      {"nome": "name", "resumo": "summary"}   -> chave do serializer : campo original
    """

    translatable_fields = ()

    def _translation_map(self):
        fields = self.translatable_fields or ()
        if isinstance(fields, dict):
            return dict(fields)
        return {name: name for name in fields}

    def to_representation(self, instance):
        data = super().to_representation(instance)
        mapping = self._translation_map()
        if not mapping or not hasattr(instance, "_meta"):
            return data

        found = translations_for(
            instance, mapping.values(), resolve_locale(self.context.get("request"))
        )
        for key, source_field in mapping.items():
            text = found.get(source_field)
            if text and key in data:
                data[key] = text
        return data