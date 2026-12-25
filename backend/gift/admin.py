# backend/gift/admin.py
from django.contrib import admin

from gift.models import MAX_MEDIA_PER_GIFT, Gift, GiftMedia, GiftPanel, GiftPanelItem, GiftProduct


class GiftMediaInline(admin.TabularInline):
    model = GiftMedia
    extra = 1
    max_num = MAX_MEDIA_PER_GIFT
    fields = (
        "kind",
        "file",
        "external_url",
        "poster",
        "alt_text",
        "caption",
        "position",
        "link",
        "display_seconds",
        "width",
        "height",
        "duration_ms",
        "size_bytes",
        "mime",
    )
    readonly_fields = ("width", "height", "duration_ms", "size_bytes", "mime")
    ordering = ("position", "id")


class GiftProductInline(admin.TabularInline):
    model = GiftProduct
    extra = 1
    autocomplete_fields = ("product",)


@admin.register(Gift)
class GiftAdmin(admin.ModelAdmin):
    list_display = ("title", "slug", "link", "is_active", "starts_at", "ends_at")
    list_filter = ("is_active",)
    search_fields = ("title", "slug", "subtitle", "link")
    prepopulated_fields = {"slug": ("title",)}
    inlines = [GiftMediaInline, GiftProductInline]


@admin.register(GiftMedia)
class GiftMediaAdmin(admin.ModelAdmin):
    list_display = (
        "gift",
        "kind",
        "position",
        "link",
        "display_seconds",
        "width",
        "height",
        "duration_ms",
        "size_bytes",
    )
    list_filter = ("kind",)
    search_fields = ("gift__title", "alt_text", "caption", "link")
    autocomplete_fields = ("gift",)
    ordering = ("gift", "position", "id")
    list_editable = ("position", "display_seconds")


class GiftPanelItemInline(admin.TabularInline):
    model = GiftPanelItem
    extra = 1
    autocomplete_fields = ("gift",)
    ordering = ("position",)


@admin.register(GiftPanel)
class GiftPanelAdmin(admin.ModelAdmin):
    list_display = ("name", "slug", "autoplay", "is_active", "position")
    list_filter = ("is_active", "autoplay")
    prepopulated_fields = {"slug": ("name",)}
    inlines = [GiftPanelItemInline]