# backend/audit/views.py
from rest_framework import viewsets
from rest_framework.permissions import DjangoModelPermissions, IsAuthenticated

from audit.models import AuditLog
from audit.serializers import AuditLogSerializer


class AuditLogViewSet(viewsets.ReadOnlyModelViewSet):
    queryset = AuditLog.objects.all()
    serializer_class = AuditLogSerializer
    permission_classes = [IsAuthenticated, DjangoModelPermissions]

    def get_queryset(self):
        queryset = AuditLog.objects.select_related("actor")
        params = self.request.query_params

        model_label = params.get("model_label", "").strip()
        if model_label:
            queryset = queryset.filter(model_label=model_label)

        object_id = params.get("object_id", "").strip()
        if object_id:
            queryset = queryset.filter(object_id=object_id)

        action = params.get("action", "").strip()
        if action:
            queryset = queryset.filter(action=action)

        actor = params.get("actor", "").strip()
        if actor:
            queryset = queryset.filter(actor__username=actor)

        return queryset