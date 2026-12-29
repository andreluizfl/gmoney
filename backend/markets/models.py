from localization.models import Region

MARKETS_CACHE_KEY = "markets:active-codes"
ALL_MARKETS = "ALL"


class Market(Region):
    """Mercado = proxy de localization.Region.

    Não existe tabela própria: Market herda a tabela de Region. Region é a
    tabela de verdade e Market só preserva os nomes usados pelo restante do
    código (máscara de bits de produto, middleware, endpoints).
    """

    class Meta:
        proxy = True
        ordering = ("position", "name")
        verbose_name = "Mercado"
        verbose_name_plural = "Mercados"

    def __str__(self):
        return f"{self.code} — {self.name}"