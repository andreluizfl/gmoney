from django.contrib import admin
from django.db.models import Count
from django.utils.html import format_html

from products.models import (
    AffiliateLink,
    Category,
    Product,
    ProductImage,
    ProductSpecification,
    SpecificationAttribute,
    SpecificationTemplate,
    SpecificationTemplateItem,
)

# --------------------------------------------------------------------------- #
# Categorias / segmentos
# --------------------------------------------------------------------------- #

@admin.register(Category)
class CategoryAdmin(admin.ModelAdmin):
    list_display = (
        "name", "slug", "parent", "kind", "eh_segmento", "num_produtos",
        "position", "is_active",
    )
    list_filter = ("is_active", "kind", "parent")
    search_fields = ("name", "slug", "description")
    prepopulated_fields = {"slug": ("name",)}
    list_editable = ("position", "is_active")
    ordering = ("position", "name")
    autocomplete_fields = ("parent",)
    fields = (
        "name",
        "slug",
        "parent",
        "kind",
        "icon",
        "description",
        "image",
        "position",
        "is_active",
    )
    list_per_page = 50
    save_on_top = True

    def get_queryset(self, request):
        return (
            super()
            .get_queryset(request)
            .select_related("parent")
            .annotate(num_products=Count("products"))
        )

    @admin.display(description="Segmento", boolean=True)
    def eh_segmento(self, obj):
        return obj.parent_id is None

    @admin.display(description="Produtos", ordering="num_products")
    def num_produtos(self, obj):
        return obj.num_products

# --------------------------------------------------------------------------- #
# Atributos de especificação (catálogo de chaves)
# --------------------------------------------------------------------------- #

@admin.register(SpecificationAttribute)
class SpecificationAttributeAdmin(admin.ModelAdmin):
    list_display = ("name", "category", "unit", "value_type", "position")
    list_filter = ("value_type", "category")
    search_fields = ("name", "unit")
    autocomplete_fields = ("category",)
    list_editable = ("position",)
    ordering = ("position", "name")
    list_per_page = 50

# --------------------------------------------------------------------------- #
# Combos de especificações técnicas
# --------------------------------------------------------------------------- #

class SpecificationTemplateItemInline(admin.TabularInline):
    model = SpecificationTemplateItem
    extra = 1
    autocomplete_fields = ("attribute",)
    fields = ("attribute", "key", "default_value", "position")
    ordering = ("position", "id")


@admin.register(SpecificationTemplate)
class SpecificationTemplateAdmin(admin.ModelAdmin):
    list_display = ("name", "category", "qtd_itens", "position", "is_active")
    list_filter = ("is_active", "category")
    search_fields = ("name", "description", "category__name")
    autocomplete_fields = ("category",)
    list_editable = ("position", "is_active")
    ordering = ("position", "name")
    inlines = [SpecificationTemplateItemInline]
    list_per_page = 50

    def get_queryset(self, request):
        return super().get_queryset(request).select_related("category").annotate(
            num_items=Count("items")
        )

    @admin.display(description="Itens", ordering="num_items")
    def qtd_itens(self, obj):
        return obj.num_items

# --------------------------------------------------------------------------- #
# Inlines do produto
# --------------------------------------------------------------------------- #

class ProductImageInline(admin.TabularInline):
    model = ProductImage
    extra = 1
    fields = ("image", "alt_text", "position")
    ordering = ("position", "id")

class ProductSpecificationInline(admin.TabularInline):
    model = ProductSpecification
    extra = 1
    autocomplete_fields = ("attribute",)
    fields = ("attribute", "key", "value_text", "value_number", "position")
    ordering = ("position", "id")

class AffiliateLinkInline(admin.TabularInline):
    model = AffiliateLink
    extra = 1
    autocomplete_fields = ("store",)
    fields = ("store", "url", "price_text", "position", "is_active", "clicks", "last_clicked_at")
    readonly_fields = ("clicks", "last_clicked_at")

# --------------------------------------------------------------------------- #
# Produto
# --------------------------------------------------------------------------- #

@admin.register(Product)
class ProductAdmin(admin.ModelAdmin):
    list_display = ("name", "brand", "category", "preco", "ativo", "created_at")
    list_filter = ("is_active", "category__parent", "brand")
    search_fields = ("name", "brand", "slug", "keywords", "summary")
    prepopulated_fields = {"slug": ("name",)}
    autocomplete_fields = ("category",)
    readonly_fields = ("id", "created_at")
    inlines = (
        ProductImageInline,
        ProductSpecificationInline,
        AffiliateLinkInline,
    )
    list_per_page = 25
    save_on_top = True

    fieldsets = (
        ("Identificação", {"fields": ("id", "name", "slug", "brand", "category", "is_active")}),
        ("Conteúdo", {"fields": ("summary", "editorial_notes", "keywords")}),
        ("Preço de referência", {"fields": ("reference_price", "price_checked_at")}),
        ("Auditoria", {"fields": ("created_at",), "classes": ("collapse",)}),
    )

    def get_queryset(self, request):
        return super().get_queryset(request).select_related("category", "category__parent")

    @admin.display(description="Preço de referência")
    def preco(self, obj):
        if obj.reference_price is None:
            return "-"
        return format_html("R$ {}", obj.reference_price)

    @admin.display(description="Ativo", boolean=True)
    def ativo(self, obj):
        return obj.is_active

# --------------------------------------------------------------------------- #
# Tabelas associadas (acesso direto, sem passar pelo produto)
# --------------------------------------------------------------------------- #

@admin.register(ProductImage)
class ProductImageAdmin(admin.ModelAdmin):
    list_display = ("product", "image", "alt_text", "position")
    search_fields = ("product__name", "alt_text")
    autocomplete_fields = ("product",)
    list_per_page = 50

@admin.register(ProductSpecification)
class ProductSpecificationAdmin(admin.ModelAdmin):
    list_display = ("product", "chave", "attribute", "value_text", "value_number", "position")
    list_filter = ("attribute",)
    search_fields = ("product__name", "key", "attribute__name", "value_text")
    autocomplete_fields = ("product", "attribute")
    list_per_page = 50

    @admin.display(description="Chave")
    def chave(self, obj):
        return obj.display_key

@admin.register(AffiliateLink)
class AffiliateLinkAdmin(admin.ModelAdmin):
    list_display = (
        "product", "store", "url", "price_text", "is_active", "position",
        "clicks", "last_clicked_at",
    )
    list_filter = ("is_active", "store")
    search_fields = ("product__name", "store__name", "url")
    autocomplete_fields = ("product", "store")
    readonly_fields = ("clicks", "last_clicked_at")
    list_per_page = 50