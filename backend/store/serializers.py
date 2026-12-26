# backend/store/serializers.py
from django.core.exceptions import ValidationError as DjangoValidationError
from django.db import transaction
from rest_framework import serializers

from markets.models import Market
from store.models import Store, StoreDomain, normalize_host, normalize_url


class StoreDomainSerializer(serializers.ModelSerializer):
    class Meta:
        model = StoreDomain
        fields = ("id", "domain", "country", "is_primary")
        extra_kwargs = {"is_primary": {"required": False}}


class StoreSerializer(serializers.ModelSerializer):
    slug = serializers.SlugField(required=False, allow_blank=True)
    domains = StoreDomainSerializer(many=True, required=False)
    markets = serializers.PrimaryKeyRelatedField(
        many=True, queryset=Market.objects.all(), required=False
    )

    class Meta:
        model = Store
        fields = (
            "id",
            "name",
            "slug",
            "logo",
            "website_url",
            "url_pattern",
            "auto_match_enabled",
            "enforce_url_match",
            "markets",
            "domains",
            "is_active",
            "position",
        )
        extra_kwargs = {
            "logo": {"required": False, "allow_null": True},
            "website_url": {"required": False, "allow_blank": True},
            "url_pattern": {"required": False, "allow_blank": True},
            "is_active": {"required": False},
            "position": {"required": False},
        }

    def to_internal_value(self, data):
        """Aceita o site digitado sem protocolo.

        O URLField do DRF valida o formato dentro do próprio campo, antes de
        qualquer ``validate_<campo>`` — por isso o prefixo padrão precisa ser
        aplicado aqui. É o que evita o "Insira um URL válido." quando o editor
        digita só "www.amazon.com.br" ou "amazon.com.br".
        """
        if hasattr(data, "get"):
            raw = data.get("website_url")
            if isinstance(raw, str):
                normalizado = normalize_url(raw)
                if normalizado != raw:
                    if hasattr(data, "copy"):
                        data = data.copy()
                    else:
                        data = dict(data)
                    data["website_url"] = normalizado
        return super().to_internal_value(data)

    def validate_url_pattern(self, value):
        if not value:
            return value
        import re

        try:
            re.compile(value)
        except re.error as exc:
            raise serializers.ValidationError(f"Regex inválida: {exc}") from exc
        return value

    def validate_domains(self, value):
        seen = set()
        normalized = []
        for item in value:
            domain = normalize_host(item.get("domain", ""))
            if not domain:
                raise serializers.ValidationError("Domínio inválido.")
            if domain in seen:
                raise serializers.ValidationError(f"Domínio repetido na lista: {domain}")
            seen.add(domain)
            normalized.append({**item, "domain": domain})
        return normalized

    def _sync_domains(self, store, domains):
        """Aplica a lista de domínios preservando o que já existe.

        Antes isso apagava TODOS os domínios e recriava um a um com full_clean().
        Qualquer irregularidade em um domínio antigo (host sem extensão, por
        exemplo) derrubava o PATCH inteiro — inclusive quando o editor só mexeu
        em outro campo, como `is_active`. Agora:

          * domínio que continua na lista é ATUALIZADO no lugar (mantém `country`);
          * domínio que saiu é removido;
          * domínio novo é validado e criado.

        Só o que mudou é validado, então salvar a loja não esbarra em dados
        antigos que já estavam no banco.
        """
        atuais = {normalize_host(d.domain): d for d in store.domains.all()}

        desejados = {}
        for index, item in enumerate(domains):
            host = normalize_host(item.get("domain", ""))
            if not host:
                raise serializers.ValidationError(
                    {"domains": {index: "Informe um domínio válido."}}
                )
            if host in desejados:
                raise serializers.ValidationError(
                    {"domains": {index: f"Domínio repetido na lista: {host}"}}
                )
            desejados[host] = item

        # 1) sai o que não está mais na lista
        for host, atual in atuais.items():
            if host not in desejados:
                atual.delete()

        # 2) zera o "principal" antes de reaplicar: evita bater na constraint
        #    one_primary_domain_per_store ao trocar o principal de lugar
        if atuais:
            store.domains.update(is_primary=False)

        # 3) atualiza os existentes e cria os novos
        for host, item in desejados.items():
            atual = atuais.get(host)
            if atual is not None:
                atual.is_primary = bool(item.get("is_primary"))
                if "country" in item:
                    atual.country = item.get("country")
                atual.save()
                continue

            domain = StoreDomain(store=store, **item)
            try:
                domain.full_clean()
            except DjangoValidationError as exc:
                payload = exc.message_dict if hasattr(exc, "message_dict") else exc.messages
                raise serializers.ValidationError({"domains": payload}) from exc
            domain.save()

    def create(self, validated_data):
        domains = validated_data.pop("domains", None)
        markets = validated_data.pop("markets", None)
        with transaction.atomic():
            store = Store.objects.create(**validated_data)
            if markets is not None:
                store.markets.set(markets)
            if domains is not None:
                self._sync_domains(store, domains)
            store._ensure_primary_domain()
        return store

    def update(self, instance, validated_data):
        domains = validated_data.pop("domains", None)
        markets = validated_data.pop("markets", None)
        if "slug" in validated_data and not validated_data["slug"]:
            validated_data.pop("slug")
        with transaction.atomic():
            for field, value in validated_data.items():
                setattr(instance, field, value)
            instance.save()
            if markets is not None:
                instance.markets.set(markets)
            if domains is not None:
                self._sync_domains(instance, domains)
        return instance