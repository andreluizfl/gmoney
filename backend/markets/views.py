from rest_framework.permissions import AllowAny
from rest_framework.viewsets import ReadOnlyModelViewSet

from markets.models import Market
from markets.serializers import MarketSerializer


class MarketViewSet(ReadOnlyModelViewSet):
    serializer_class = MarketSerializer
    permission_classes = [AllowAny]
    lookup_field = "code"
    queryset = Market.objects.filter(is_active=True)

    def get_queryset(self):
        return Market.objects.filter(is_active=True).order_by("position", "name")