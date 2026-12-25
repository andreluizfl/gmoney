from rest_framework.parsers import FormParser, JSONParser, MultiPartParser
from rest_framework.permissions import DjangoModelPermissionsOrAnonReadOnly
from rest_framework.response import Response
from rest_framework.views import APIView

from siteconfig.models import SiteSettings
from siteconfig.serializers import HomepageSerializer, SiteSettingsWriteSerializer


class HomepageView(APIView):
    permission_classes = [DjangoModelPermissionsOrAnonReadOnly]
    parser_classes = (MultiPartParser, FormParser, JSONParser)
    queryset = SiteSettings.objects.all()

    def get(self, request):
        settings_obj = SiteSettings.load()
        return Response(
            HomepageSerializer(settings_obj, context={"request": request}).data
        )

    def patch(self, request):
        settings_obj = SiteSettings.load()
        serializer = SiteSettingsWriteSerializer(
            settings_obj, data=request.data, partial=True
        )
        serializer.is_valid(raise_exception=True)
        serializer.save()

        return Response(
            HomepageSerializer(settings_obj, context={"request": request}).data
        )