# backend/markets/admin.py
from django.contrib import admin

from markets.models import Market


@admin.register(Market)
class MarketAdmin(admin.ModelAdmin):
    list_display = ("code", "name", "currency", "default_locale", "is_active", "position")
    list_editable = ("name", "currency", "default_locale", "is_active", "position")
    list_filter = ("is_active",)
    search_fields = ("code", "name")
    ordering = ("position", "name")