from rest_framework import serializers

from markets.models import Market


class MarketSerializer(serializers.ModelSerializer):
    class Meta:
        model = Market
        fields = ("code", "name", "currency", "default_locale", "is_active", "position")