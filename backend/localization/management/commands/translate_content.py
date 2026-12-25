from django.apps import apps
from django.conf import settings
from django.core.management.base import BaseCommand

from localization.services import google_translate, save_translation, source_hash
from localization.models import Translation

TARGETS = {
    "article": ("articles", "Article", ("title", "excerpt")),
    "product": ("products", "Product", ("name", "summary", "editorial_notes")),
    "category": ("products", "Category", ("name", "description")),
    "gift": ("gift", "Gift", ("title", "subtitle")),
}


class Command(BaseCommand):
    help = "Traduz conteúdo via Google Translate e grava em localization.Translation."

    def add_arguments(self, parser):
        parser.add_argument("--locale", action="append", default=[])
        parser.add_argument("--type", dest="kind", default="all")

    def handle(self, *args, **options):
        locales = options["locale"] or [
            code for code, _ in settings.LANGUAGES if code != settings.LANGUAGE_CODE
        ]
        kinds = list(TARGETS) if options["kind"] == "all" else [options["kind"]]

        for locale in locales:
            for kind in kinds:
                if kind not in TARGETS:
                    self.stderr.write(f"Tipo desconhecido: {kind}")
                    continue
                app_label, model_name, fields = TARGETS[kind]
                model = apps.get_model(app_label, model_name)

                for obj in model.objects.all().iterator():
                    texts = [getattr(obj, f) or "" for f in fields]
                    if not any(t.strip() for t in texts):
                        continue

                    pending = []
                    for field, text in zip(fields, texts):
                        current = Translation.objects.filter(
                            locale=locale, field=field,
                            content_type__model=kind, object_id=str(obj.pk),
                        ).first()
                        if current and current.source_hash == source_hash(text):
                            continue
                        pending.append((field, text))

                    if not pending:
                        continue

                    translated = google_translate([t for _, t in pending], locale)
                    for (field, _), text in zip(pending, translated):
                        save_translation(obj, field, locale, text)
                    self.stdout.write(f"{kind} #{obj.pk} -> {locale}: {len(pending)} campo(s)")