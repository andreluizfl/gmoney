# backend/audit/admin.py
from django.contrib import admin

from audit.models import AuditLog


@admin.register(AuditLog)
class AuditLogAdmin(admin.ModelAdmin):
    list_display = ("created_at", "actor_repr", "action", "model_label", "object_repr")
    list_filter = ("action", "model_label")
    search_fields = ("actor_repr", "object_repr", "object_id")
    date_hierarchy = "created_at"
    readonly_fields = (
        "created_at",
        "actor",
        "actor_repr",
        "action",
        "model_label",
        "object_id",
        "object_repr",
        "changes",
        "ip_address",
        "user_agent",
        "path",
    )

    def has_add_permission(self, request):
        return False

    def has_change_permission(self, request, obj=None):
        return False

    def has_delete_permission(self, request, obj=None):
        return False