# backend/audit/serializers.py
from rest_framework import serializers

from audit.models import AuditLog


class AuditLogSerializer(serializers.ModelSerializer):
    actor_name = serializers.CharField(source="actor_repr", read_only=True)

    class Meta:
        model = AuditLog
        fields = (
            "id",
            "created_at",
            "actor",
            "actor_name",
            "action",
            "model_label",
            "object_id",
            "object_repr",
            "changes",
            "ip_address",
            "user_agent",
            "path",
        )
        read_only_fields = fields