# backend/core/utils.py
from django.utils.text import slugify


def unique_slug(model, value, *, field="slug", fallback="item", max_length=200):
    """Gera um slug único para o model informado."""
    base = slugify(value or "")[:max_length] or fallback
    candidate = base
    suffix = 2
    while model.objects.filter(**{field: candidate}).exists():
        candidate = f"{base}-{suffix}"
        suffix += 1
    return candidate