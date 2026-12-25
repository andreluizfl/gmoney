# backend/store/admin.py
from django.contrib import admin

from store.models import Store, StoreDomain


class StoreDomainInline(admin.TabularInline):
    model = StoreDomain
    extra = 1


@admin.register(Store)
class StoreAdmin(admin.ModelAdmin):
    list_display = ("name", "slug", "is_active", "auto_match_enabled", "position")
    list_filter = ("is_active", "auto_match_enabled")
    search_fields = ("name", "slug", "domains__domain")
    prepopulated_fields = {"slug": ("name",)}
    inlines = [StoreDomainInline]


@admin.register(StoreDomain)
class StoreDomainAdmin(admin.ModelAdmin):
    list_display = ("domain", "store", "is_primary")
    search_fields = ("domain", "store__name")