# backend/articles/admin.py
from django.contrib import admin

from articles.models import Article, ArticleBlock, ArticleTag


class ArticleBlockInline(admin.StackedInline):
    model = ArticleBlock
    extra = 0
    autocomplete_fields = ("product", "gift")
    ordering = ("position",)


@admin.register(Article)
class ArticleAdmin(admin.ModelAdmin):
    list_display = ("title", "is_published", "published_at", "author", "reading_minutes", "is_featured")
    list_filter = ("is_published", "is_featured")
    search_fields = ("title", "slug", "excerpt")
    prepopulated_fields = {"slug": ("title",)}
    autocomplete_fields = ("author",)
    filter_horizontal = ("tags",)
    inlines = [ArticleBlockInline]
    readonly_fields = ("published_at",)


@admin.register(ArticleTag)
class ArticleTagAdmin(admin.ModelAdmin):
    list_display = ("name", "slug")
    search_fields = ("name",)