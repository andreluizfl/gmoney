# backend/products/management/commands/recalc_markets_mask.py
from django.core.management.base import BaseCommand

from products.models import Product


class Command(BaseCommand):
    help = (
        "Recalcula a FLAG de mercados (Product.markets_mask) a partir dos links "
        "de afiliado ativos."
    )

    def add_arguments(self, parser):
        parser.add_argument(
            "--dry-run",
            action="store_true",
            help="Mostra o que mudaria sem gravar.",
        )

    def handle(self, *args, **options):
        dry_run = options["dry_run"]
        total = 0
        alterados = 0

        for product in Product.objects.all().iterator():
            antes = product.markets_mask
            depois = product.recalculate_markets_mask(commit=False)
            total += 1
            if antes == depois:
                continue
            alterados += 1
            if dry_run:
                self.stdout.write(f"[dry-run] {product.slug}: {antes} -> {depois}")
            else:
                Product.objects.filter(pk=product.pk).update(markets_mask=depois)

        self.stdout.write(
            self.style.SUCCESS(
                f"{total} produto(s) verificados, {alterados} atualizado(s)."
            )
        )