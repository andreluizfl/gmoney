# backend/store/services.py
from dataclasses import dataclass

from store.models import Store, StoreDomain, normalize_host


def host_suffixes(host: str) -> list[str]:
    """amazon.com.br -> [amazon.com.br, com.br, br]"""
    labels = host.split(".")
    return [".".join(labels[index:]) for index in range(len(labels))]


@dataclass(frozen=True)
class StoreMatch:
    store: Store
    host: str
    matched_by: str
    matched_value: str


def resolve_store(url: str, *, active_only: bool = True) -> StoreMatch | None:
    """Descobre a loja de um link de afiliado pelo domínio, com regex como fallback."""
    host = normalize_host(url)
    if not host:
        return None

    domains = StoreDomain.objects.filter(domain__in=host_suffixes(host)).select_related("store")
    if active_only:
        domains = domains.filter(store__is_active=True)
    matches = list(domains.filter(store__auto_match_enabled=True))
    if matches:
        best = max(matches, key=lambda item: len(item.domain))
        return StoreMatch(best.store, host, "domain", best.domain)

    stores = Store.objects.exclude(url_pattern="").filter(auto_match_enabled=True)
    if active_only:
        stores = stores.filter(is_active=True)
    for store in stores.order_by("position", "name"):
        if store.matches_url(url):
            return StoreMatch(store, host, "pattern", store.url_pattern)
    return None


def store_has_url_rules(store) -> bool:
    """A loja tem como validar uma URL (domínio cadastrado ou regex)."""
    return bool(store.url_pattern) or store.domains.exists()


def store_accepts_url(store, url: str) -> bool:
    """True quando a URL cai em um domínio da loja ou no regex dela."""
    host = normalize_host(url)
    if host and store.domains.filter(domain__in=host_suffixes(host)).exists():
        return True
    return bool(store.url_pattern and store.matches_url(url))