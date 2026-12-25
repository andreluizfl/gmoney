# backend/store/management/commands/backfill_store_domains.py
from django.core.management.base import BaseCommand

from store.models import Store, StoreDomain, normalize_host


class Command(BaseCommand):
    help = "Cria StoreDomain a partir do website_url das lojas que ainda não têm domínio."

    def add_arguments(self, parser):
        parser.add_argument("--dry-run", action="store_true")

    def handle(self, *args, **options):
        created = 0
        for store in Store.objects.prefetch_related("domains").order_by("position", "name"):
            if store.domains.exists():
                continue
            host = normalize_host(store.website_url)
            if not host:
                self.stdout.write(
                    self.style.WARNING(f"{store.slug}: sem website_url, cadastre o domínio manualmente.")
                )
                continue
            if StoreDomain.objects.filter(domain=host).exists():
                self.stdout.write(
                    self.style.WARNING(f"{store.slug}: domínio {host} já pertence a outra loja.")
                )
                continue
            if options["dry_run"]:
                self.stdout.write(f"[dry-run] {store.slug} -> {host}")
                continue
            StoreDomain.objects.create(store=store, domain=host, is_primary=True)
            created += 1
        self.stdout.write(self.style.SUCCESS(f"{created} domínio(s) criado(s)."))