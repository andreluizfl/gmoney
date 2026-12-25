from django.contrib.contenttypes.models import ContentType
from django.db import models

from core.models import TimeStampedModel


class Translation(TimeStampedModel):
    """Uma linha por (objeto, campo, idioma).

    Guardar a tradução fora do modelo original permite acrescentar idiomas
    sem migração e manter estado de revisão por idioma.
    """

    class Status(models.TextChoices):
        MACHINE = "machine", "Automática"
        REVIEWED = "reviewed", "Revisada"
        MANUAL = "manual", "Manual"

    content_type = models.ForeignKey(ContentType, on_delete=models.CASCADE, related_name="translations")
    object_id = models.CharField(max_length=64)
    field = models.CharField(max_length=64)
    locale = models.CharField(max_length=10)
    text = models.TextField()
    source_hash = models.CharField(max_length=40, blank=True)
    status = models.CharField(max_length=10, choices=Status.choices, default=Status.MACHINE)

    class Meta:
        ordering = ("locale", "field")
        constraints = [
            models.UniqueConstraint(
                fields=["content_type", "object_id", "field", "locale"],
                name="unique_translation_per_object_field_locale",
            ),
        ]
        indexes = [
            models.Index(fields=["content_type", "object_id", "locale"]),
        ]

    def __str__(self):
        return f"{self.field} [{self.locale}] {self.object_id}"