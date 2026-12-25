from django.core.management.base import BaseCommand

from markets.models import Market

SEED = [
    ("BR", "Brasil", "BRL", "pt-br", 1),
    ("US", "Estados Unidos", "USD", "en", 2),
    ("AR", "Argentina", "ARS", "es", 3),
    ("MX", "México", "MXN", "es", 4),
    ("ES", "Espanha", "EUR", "es", 5),
]


class Command(BaseCommand):
    help = "Cria/atualiza o catálogo básico de mercados."

    def handle(self, *args, **options):
        for code, name, currency, locale, position in SEED:
            Market.objects.update_or_create(
                code=code,
                defaults={
                    "name": name,
                    "currency": currency,
                    "default_locale": locale,
                    "position": position,
                    "is_active": True,
                },
            )
        self.stdout.write(self.style.SUCCESS(f"{len(SEED)} mercados disponíveis."))