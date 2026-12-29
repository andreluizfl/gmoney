from django.apps import AppConfig
from django.db.models.signals import post_delete, post_save


class LocalizationConfig(AppConfig):
    default_auto_field = "django.db.models.BigAutoField"
    name = "localization"
    verbose_name = "Traduções"

    def ready(self):
        from localization.models import Language, Region, Translation
        from localization.services import invalidate

        senders = [Language, Region, Translation]
        try:
            from markets.models import Market

            senders.append(Market)
        except Exception:
            pass
        try:
            from siteconfig.models import SiteSettings

            senders.append(SiteSettings)
        except Exception:
            pass

        for model in senders:
            post_save.connect(
                invalidate,
                sender=model,
                dispatch_uid=f"localization.invalidate.{model.__name__}.save",
            )
            post_delete.connect(
                invalidate,
                sender=model,
                dispatch_uid=f"localization.invalidate.{model.__name__}.delete",
            )