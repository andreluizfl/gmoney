from django.contrib import admin

from localization.models import Language, Region, Translation


@admin.register(Language)
class LanguageAdmin(admin.ModelAdmin):
    list_display = ("code", "name", "native_name", "fallback", "is_active", "position")
    list_filter = ("is_active",)
    search_fields = ("code", "name", "native_name")
    list_editable = ("is_active", "position")
    ordering = ("position", "code")


@admin.register(Region)
class RegionAdmin(admin.ModelAdmin):
    list_display = ("code", "name", "currency", "default_language", "is_active", "position")
    list_filter = ("is_active", "currency")
    search_fields = ("code", "name")
    list_editable = ("is_active", "position")
    autocomplete_fields = ("default_language",)
    ordering = ("position", "name")


@admin.register(Translation)
class TranslationAdmin(admin.ModelAdmin):
    list_display = ("field", "locale", "status", "content_type", "object_id", "updated_at")
    list_filter = ("locale", "status", "content_type")
    search_fields = ("field", "text", "object_id")
    autocomplete_fields = ("locale",)