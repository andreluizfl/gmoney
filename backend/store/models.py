import re
from urllib.parse import urlsplit

from django.core.exceptions import ValidationError
from django.db import models

from core.models import TimeStampedModel
from core.utils import unique_slug

from django.db.models.signals import m2m_changed, post_save
from django.dispatch import receiver


def normalize_host(url: str) -> str:
    """Extrai o host de uma URL ou domínio solto, sem www e em minúsculas."""
    raw = (url or "").strip().lower()
    if not raw:
        return ""
    if "://" not in raw:
        raw = f"https://{raw}"
    try:
        host = urlsplit(raw).hostname or ""
    except ValueError:
        return ""
    host = host.strip(".")
    if host.startswith("www."):
        host = host[4:]
    return host


def normalize_url(url: str) -> str:
    """Completa o protocolo padrão quando o usuário digita só o domínio.

    "www.amazon.com.br" e "amazon.com.br" viram "https://www.amazon.com.br".
    Quem já traz um protocolo (http://, https://, etc.) passa intacto.
    """
    raw = (url or "").strip()
    if not raw:
        return ""
    if "://" in raw:
        return raw
    return f"https://{raw.lstrip('/')}"


class Store(TimeStampedModel):
    name = models.CharField(max_length=80)
    slug = models.SlugField(max_length=100, unique=True, blank=True)
    logo = models.ImageField(upload_to="stores/", blank=True, null=True)
    website_url = models.URLField(max_length=500, blank=True)
    url_pattern = models.CharField(
        max_length=500,
        blank=True,
        help_text="Regex opcional aplicada à URL do afiliado. Deixe vazio para casar apenas por domínio.",
    )
    auto_match_enabled = models.BooleanField(
        default=True,
        help_text="Permite que links de afiliado sejam associados a esta loja sem escolha manual.",
    )
    enforce_url_match = models.BooleanField(
        default=True,
        help_text="Recusa links cuja URL não caia no domínio nem no regex desta loja.",
    )
    markets = models.ManyToManyField(
        "markets.Market",
        related_name="stores",
        blank=True,
        help_text="Países onde a loja comercializa (ex.: Amazon -> BR e US).",
    )
    is_active = models.BooleanField(default=True)
    position = models.PositiveSmallIntegerField(default=0)

    class Meta:
        ordering = ("position", "name")

    def __str__(self):
        return self.name

    def save(self, *args, **kwargs):
        # O protocolo é prefixo padrão: quem digita só o domínio não precisa
        # informá-lo, e o banco guarda sempre a URL completa.
        self.website_url = normalize_url(self.website_url)
        if not self.slug:
            self.slug = unique_slug(Store, self.name, fallback="loja", max_length=140)
        super().save(*args, **kwargs)
        self._ensure_primary_domain()

    def _ensure_primary_domain(self):
        """Loja criada com website_url ganha o domínio principal sem digitação extra."""
        host = normalize_host(self.website_url)
        if not host or self.domains.exists():
            return
        if StoreDomain.objects.filter(domain=host).exists():
            return
        primary = self.markets.order_by("position").first()
        StoreDomain.objects.create(
            store=self, domain=host, is_primary=True, country=primary
        )

    def clean(self):
        if not self.url_pattern:
            return
        try:
            re.compile(self.url_pattern)
        except re.error as exc:
            raise ValidationError({"url_pattern": f"Regex inválida: {exc}"}) from exc

    def matches_url(self, url):
        if not self.url_pattern:
            return False
        return re.search(self.url_pattern, url or "") is not None

    def sells_in(self, market_code):
        if not market_code:
            return True
        codes = {m.code for m in self.markets.all()}
        return not codes or market_code in codes


class StoreDomain(models.Model):
    store = models.ForeignKey(Store, on_delete=models.CASCADE, related_name="domains")
    domain = models.CharField(max_length=255, unique=True)
    country = models.ForeignKey(
        "markets.Market",
        null=True,
        blank=True,
        on_delete=models.SET_NULL,
        related_name="domains",
        help_text="País deste domínio (amazon.com.br -> BR, amazon.com -> US).",
    )
    is_primary = models.BooleanField(default=False)

    class Meta:
        ordering = ("domain",)
        constraints = [
            models.UniqueConstraint(
                fields=["store"],
                condition=models.Q(is_primary=True),
                name="one_primary_domain_per_store",
            ),
        ]

    def __str__(self):
        return self.domain

    def clean(self):
        normalized = normalize_host(self.domain)
        if not normalized:
            raise ValidationError({"domain": "Informe um domínio válido."})
        if normalized.count(".") < 1:
            raise ValidationError({"domain": "Informe o domínio completo, com extensão."})
        self.domain = normalized

    def save(self, *args, **kwargs):
        self.domain = normalize_host(self.domain)
        if not self.domain:
            raise ValidationError({"domain": "Informe um domínio válido."})
        super().save(*args, **kwargs)
        

# --------------------------------------------------------------------------- #
# A loja influencia a FLAG de mercados do produto: loja inativa deixa de
# oferecer, e link sem país herda os mercados da loja.
# --------------------------------------------------------------------------- #

@receiver(post_save, sender=Store)
def _store_saved_refresh_masks(sender, instance, **kwargs):
    from products.models import recalculate_masks_for_store

    recalculate_masks_for_store(instance)


@receiver(m2m_changed, sender=Store.markets.through)
def _store_markets_changed_refresh_masks(sender, instance, action, **kwargs):
    if action not in {"post_add", "post_remove", "post_clear"}:
        return
    from products.models import recalculate_masks_for_store

    recalculate_masks_for_store(instance)