# backend/audit/tracking.py
"""Captura automática de criações, alterações, exclusões e acessos.

Aplica-se a todos os models dos apps locais. O AuditLog em si e os apps de
infraestrutura ficam de fora para evitar recursão e ruído.

Proteções:
  * durante `migrate` o rastreamento fica desligado (pre_migrate/post_migrate),
    porque a tabela audit_auditlog pode ainda não existir;
  * antes de gravar, confirma que a tabela existe (consulta ao catálogo do banco,
    que não gera erro nem aborta transação);
  * o INSERT do log roda em savepoint dentro de audit/services.py.
"""
import logging
from datetime import date, datetime
from decimal import Decimal

from django.apps import apps
from django.contrib.auth.signals import user_logged_in, user_logged_out
from django.db import connection
from django.db.models.signals import (
    post_delete,
    post_migrate,
    post_save,
    pre_migrate,
    pre_save,
)

from audit.context import is_tracking_suppressed
from audit.models import AuditLog
from audit.services import record

logger = logging.getLogger(__name__)

EXCLUDED_APPS = {"audit", "admin", "contenttypes", "sessions"}
MASKED_FIELDS = {"password"}
IGNORED_FIELDS = {"created_at", "updated_at"}

_tracking_enabled = True
_table_exists = False


# --------------------------------------------------------------- migrações
def _on_pre_migrate(sender, **kwargs):
    global _tracking_enabled
    _tracking_enabled = False


def _on_post_migrate(sender, **kwargs):
    global _tracking_enabled
    # Só religa no último app do INSTALLED_APPS, para não capturar os objetos
    # criados pelos handlers post_migrate dos outros apps (permissões, sites).
    configs = list(apps.get_app_configs())
    if configs and sender is configs[-1]:
        _tracking_enabled = True


def _audit_table_exists():
    global _table_exists
    if _table_exists:
        return True
    try:
        _table_exists = (
            AuditLog._meta.db_table in connection.introspection.table_names()
        )
    except Exception:
        return False
    return _table_exists


def is_tracking_active():
    return _tracking_enabled and _audit_table_exists()


# ------------------------------------------------------------- serialização
def jsonable(value):
    if value is None or isinstance(value, (str, int, float, bool)):
        return value
    if isinstance(value, (datetime, date)):
        return value.isoformat()
    if isinstance(value, Decimal):
        return str(value)
    if isinstance(value, (list, tuple)):
        return [jsonable(item) for item in value]
    if isinstance(value, dict):
        return {str(key): jsonable(item) for key, item in value.items()}
    return str(value)


def is_tracked(sender):
    meta = getattr(sender, "_meta", None)
    if meta is None:
        return False
    if meta.app_label in EXCLUDED_APPS:
        return False
    if meta.abstract or meta.proxy:
        return False
    return True


def snapshot(instance):
    data = {}
    for field in instance._meta.concrete_fields:
        if field.name in IGNORED_FIELDS:
            continue
        value = getattr(instance, field.attname, None)
        if field.name in MASKED_FIELDS:
            data[field.name] = "***" if value else None
            continue
        data[field.name] = jsonable(value)
    return data


# ------------------------------------------------------------------- sinais
def _on_pre_save(sender, instance, raw=False, **kwargs):
    if raw or not is_tracking_active() or not is_tracked(sender):
        return
    if instance.pk is None:
        instance._audit_before = None
        return
    try:
        old = sender._base_manager.filter(pk=instance.pk).first()
    except Exception:
        old = None
    instance._audit_before = snapshot(old) if old is not None else None


def _on_post_save(sender, instance, created, raw=False, **kwargs):
    if raw or is_tracking_suppressed() or not is_tracking_active() or not is_tracked(sender):
        return
    current = snapshot(instance)
    if created:
        record(AuditLog.Action.CREATE, instance=instance, changes=current)
        return

    before = getattr(instance, "_audit_before", None)
    try:
        del instance._audit_before
    except AttributeError:
        pass

    if before is None:
        return

    changes = {}
    for key, new in current.items():
        old = before.get(key)
        if old != new:
            changes[key] = {"old": old, "new": new}

    if changes:
        record(AuditLog.Action.UPDATE, instance=instance, changes=changes)


def _on_post_delete(sender, instance, **kwargs):
    if is_tracking_suppressed() or not is_tracking_active() or not is_tracked(sender):
        return
    record(AuditLog.Action.DELETE, instance=instance, changes=snapshot(instance))


def _on_login(sender, request=None, user=None, **kwargs):
    if user is not None and is_tracking_active():
        record(AuditLog.Action.LOGIN, instance=user, model_label="auth.User")


def _on_logout(sender, request=None, user=None, **kwargs):
    if user is not None and is_tracking_active():
        record(AuditLog.Action.LOGOUT, instance=user, model_label="auth.User")


def connect():
    pre_migrate.connect(_on_pre_migrate, dispatch_uid="audit_pre_migrate")
    post_migrate.connect(_on_post_migrate, dispatch_uid="audit_post_migrate")
    pre_save.connect(_on_pre_save, dispatch_uid="audit_pre_save")
    post_save.connect(_on_post_save, dispatch_uid="audit_post_save")
    post_delete.connect(_on_post_delete, dispatch_uid="audit_post_delete")
    user_logged_in.connect(_on_login, dispatch_uid="audit_login")
    user_logged_out.connect(_on_logout, dispatch_uid="audit_logout")