"""Unit engine endpoints: catalog, conversion and exchange rates."""

from rest_framework import permissions, status
from rest_framework.response import Response
from rest_framework.views import APIView

from localization.services import resolve_locale, resolve_region
from localization.units import rates
from localization.units.catalog import build_catalog
from localization.units.conversion import convert_many
from localization.units.parsing import SpecValueError, parse_values
from localization.units.registry import normalize_unit


class UnitCatalogView(APIView):
    """GET /api/localization/units/

    Unit groups (for the selector) and the profile of every registered country
    (currency, locale, measurement system and usual unit per dimension).
    """

    permission_classes = [permissions.AllowAny]

    def get(self, request):
        return Response(build_catalog(locale=resolve_locale(request)))


class UnitConvertView(APIView):
    """GET|POST /api/localization/units/convert/

    Parameters:
      unit   required - source unit (code, symbol or name)
      value  required - number or list of measures ("55 x 70 x 180")
      region optional - target country; default = request region
                        (X-Market, cookie or ?market=)
    """

    permission_classes = [permissions.AllowAny]

    def get(self, request):
        return self._run(request, request.query_params)

    def post(self, request):
        return self._run(request, request.data or {})

    def _run(self, request, data):
        raw_unit = data.get("unit") or ""
        code = normalize_unit(raw_unit)
        if code is None:
            return Response(
                {"detail": f'Unidade desconhecida: "{raw_unit}".'},
                status=status.HTTP_400_BAD_REQUEST,
            )
        if not code:
            return Response(
                {"detail": "Informe a unidade de origem (unit)."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        raw_value = data.get("value")

        if isinstance(raw_value, (list, tuple)):
            values = list(raw_value)
        else:
            try:
                values = parse_values(raw_value)
            except SpecValueError as exc:
                return Response({"detail": str(exc)}, status=status.HTTP_400_BAD_REQUEST)

        if not values:
            return Response(
                {"detail": "Informe o valor (value)."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        region = (data.get("region") or "").strip().upper() or resolve_region(request)

        return Response(convert_many(values, code, region))


class CurrencyRatesView(APIView):
    """GET /api/localization/rates/ - daily rates (USD base)."""

    permission_classes = [permissions.AllowAny]

    def get(self, request):
        return Response(rates.payload(force=request.GET.get("refresh") == "1"))