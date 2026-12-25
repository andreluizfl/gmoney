# backend/audit/services.py
import logging

from django.core.exceptions import ValidationError
from django.core.validators import validate_ipv46_address
from django.db import transaction

from audit.context import get_actor, get_client_ip, get_path, get_request, get_user_agent
from audit.models import AuditLog

logger = logging.getLogger(__name__)


def _valid_ip(value):
    if not value:
        return None
    try:
        validate_ipv46_address(value)
    except ValidationError:
        return None
    return value


def _object_repr(instance):
    try:
        return str(instance)[:255]
    except Exception:
        return instance.__class__.__name__


def record(
    action,
    *,
    instance=None,
    changes=None,
    actor=None,
    model_label="",
    object_id="",
    object_repr="",
):
    """Registra uma ação no log de auditoria.

    Nunca interrompe o fluxo de negócio: o INSERT roda em um savepoint próprio
    (transaction.atomic), então uma falha no log é desfeita sem abortar a
    transação de quem chamou — foi isso que derrubou o `migrate` quando a
    tabela ainda não existia.
    """
    try:
        request = get_request()
        if actor is None:
            actor = get_actor(request)

        if instance is not None:
            model_label = model_label or instance._meta.label
            object_id = object_id or str(instance.pk or "")
            object_repr = object_repr or _object_repr(instance)

        payload = {
            "actor": actor,
            "actor_repr": (getattr(actor, "username", "") or "")[:150],
            "action": action,
            "model_label": model_label,
            "object_id": str(object_id or "")[:64],
            "object_repr": (object_repr or "")[:255],
            "changes": changes or {},
            "ip_address": _valid_ip(get_client_ip(request)),
            "user_agent": get_user_agent(request),
            "path": get_path(request),
        }

        with transaction.atomic():
            AuditLog.objects.create(**payload)
    except Exception:
        logger.warning(
            "Falha ao registrar log de auditoria (action=%s)", action, exc_info=True
        )