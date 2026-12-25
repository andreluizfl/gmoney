from django.contrib import admin
from rest_framework.authtoken.models import Token

admin.site.site_header = "GMONEY — Administração do sistema"
admin.site.site_title = "GMONEY"
admin.site.index_title = "Tabelas do banco de dados"


@admin.register(Token)
class TokenAdmin(admin.ModelAdmin):
    list_display = ("key", "user", "created")
    search_fields = ("user__username", "key")
    autocomplete_fields = ("user",)
    readonly_fields = ("key", "created")
    list_per_page = 50