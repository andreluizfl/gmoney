# backend/siteconfig/admin.py
from django.contrib import admin
from django.utils.html import format_html

from siteconfig.models import SiteSettings


def preview(field):
    """Gera uma miniatura clicável a partir de um ImageField."""

    def render(self, obj):
        file = getattr(obj, field)
        if not file:
            return "—"
        return format_html(
            '<a href="{}" target="_blank">'
            '<img src="{}" style="max-height:80px;border-radius:4px" />'
            "</a>",
            file.url,
            file.url,
        )

    render.short_description = field.replace("_", " ").capitalize()
    return render


@admin.register(SiteSettings)
class SiteSettingsAdmin(admin.ModelAdmin):
    list_display = ("site_name", "tagline", "contact_email", "contact_phone", "contact_whatsapp")
    search_fields = ("site_name", "tagline", "contact_email", "contact_phone", "contact_whatsapp")
    save_on_top = True

    fieldsets = (
        (
            "Identidade",
            {"fields": ("site_name", "tagline")},
        ),
        (
            "Cabeçalho (hero da home)",
            {
                "fields": (
                    "header_title",
                    "header_subtitle",
                    "header_text",
                    "header_cta_label",
                    "header_cta_url",
                ),
                "description": "Textos do bloco principal que aparece no topo da home.",
            },
        ),
        (
            "Rodapé",
            {"fields": ("footer_text", "footer_copyright")},
        ),
        (
            "Branding",
            {
                "fields": (
                    "primary_logo",
                    "primary_logo_preview",
                    "secondary_logo",
                    "secondary_logo_preview",
                    "favicon",
                    "favicon_preview",
                ),
            },
        ),
        (
            "SEO",
            {"fields": ("meta_description",)},
        ),
        (
            "Contato",
            {
                "fields": (
                    "contact_email",
                    "contact_phone",
                    "contact_whatsapp",
                    "contact_hours",
                ),
                "description": (
                    "Aparecem na janela de contato (navbar) e no rodapé do site. "
                    "O WhatsApp deve conter DDI + número, só dígitos: 5516999999999."
                ),
            },
        ),
    )

    readonly_fields = (
        "primary_logo_preview",
        "secondary_logo_preview",
        "favicon_preview",
    )

    primary_logo_preview = preview("primary_logo")
    secondary_logo_preview = preview("secondary_logo")
    favicon_preview = preview("favicon")

    def has_add_permission(self, request):
        # Singleton: só existe uma linha. Se já foi criada, não oferece "Adicionar".
        if SiteSettings.objects.exists():
            return False
        return super().has_add_permission(request)

    def has_delete_permission(self, request, obj=None):
        # Apagar a configuração do site deixaria a home sem dados.
        return False