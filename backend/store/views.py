from django.db.models import Prefetch, Q
from rest_framework import viewsets
from rest_framework.decorators import action
from rest_framework.exceptions import ValidationError
from rest_framework.parsers import FormParser, JSONParser, MultiPartParser
from rest_framework.permissions import AllowAny, DjangoModelPermissionsOrAnonReadOnly
from rest_framework.response import Response

from markets.models import ALL_MARKETS
from store.models import Store, StoreDomain, normalize_host
from store.serializers import StoreSerializer
from store.services import resolve_store

class StoreViewSet(viewsets.ModelViewSet):
    serializer_class = StoreSerializer
    permission_classes = [DjangoModelPermissionsOrAnonReadOnly]
    parser_classes = (MultiPartParser, FormParser, JSONParser)
    lookup_field = "slug"

    def get_queryset(self):
        queryset = Store.objects.prefetch_related(
            "markets",
            Prefetch("domains", queryset=StoreDomain.objects.order_by("-is_primary", "domain")),
        )
        if not self.request.user.has_perm("store.change_store"):
            queryset = queryset.filter(is_active=True)

        search = self.request.query_params.get("q", "").strip()
        if search:
            queryset = queryset.filter(
                Q(name__icontains=search) | Q(domains__domain__icontains=search)
            ).distinct()

        market = self.request.query_params.get("market", "").strip().upper()
        # "ALL" (Todos os países) não filtra nada.
        if market and market != ALL_MARKETS:
            # Loja sem mercados declarados é considerada global.
            queryset = queryset.filter(
                Q(markets__code=market) | Q(markets__isnull=True)
            ).distinct()

        return queryset.order_by("position", "name")

    @action(detail=False, methods=["get"], permission_classes=[AllowAny], url_path="resolve")
    def resolve(self, request):
        """Resolve a loja a partir da URL do afiliado. Usado enquanto o editor cola o link."""
        url = request.query_params.get("url", "").strip()
        if not url:
            raise ValidationError({"url": "Informe a URL do link de afiliado."})

        match = resolve_store(url)
        if match is None:
            return Response(
                {
                    "matched": False,
                    "host": normalize_host(url),
                    "matched_by": None,
                    "store": None,
                }
            )

        payload = StoreSerializer(match.store, context=self.get_serializer_context()).data
        return Response(
            {
                "matched": True,
                "host": match.host,
                "matched_by": match.matched_by,
                "matched_value": match.matched_value,
                "store": payload,
            }
        )