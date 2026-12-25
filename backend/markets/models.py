from django.core.cache import cache
from django.db import models

MARKETS_CACHE_KEY = "markets:active-codes"

# Código sentinela de "Todos os países": o visitante escolhe no seletor do site
# e o backend entende que nenhum filtro de mercado deve ser aplicado.
ALL_MARKETS = "ALL"

class Market(models.Model):
    """Mercado = país/região onde um anúncio pode ser comercializado.

    Separado do idioma: o site pode ser lido em português e vender nos EUA.
    """

    code = models.CharField(
        max_length=2, primary_key=True, help_text="ISO 3166-1 alpha-2 (BR, US, AR)."
    )
    name = models.CharField(max_length=80)
    currency = models.CharField(max_length=3, help_text="ISO 4217 (BRL, USD, ARS).")
    default_locale = models.CharField(max_length=10, blank=True)
    is_active = models.BooleanField(default=True)
    position = models.PositiveSmallIntegerField(default=0)

    class Meta:
        ordering = ("position", "name")
        verbose_name_plural = "markets"

    def __str__(self):
        return f"{self.code} — {self.name}"

    def save(self, *args, **kwargs):
        self.code = (self.code or "").upper()[:2]
        self.currency = (self.currency or "").upper()[:3]
        super().save(*args, **kwargs)
        cache.delete(MARKETS_CACHE_KEY)

    def delete(self, *args, **kwargs):
        result = super().delete(*args, **kwargs)
        cache.delete(MARKETS_CACHE_KEY)
        return result