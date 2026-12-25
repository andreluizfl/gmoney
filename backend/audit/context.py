# backend/audit/context.py
"""Contexto da requisição corrente para o log de auditoria (thread-local)."""
import contextlib
import threading

_state = threading.local()


def set_request(request):
    _state.request = request


def clear_request():
    _state.request = None


def get_request():
    return getattr(_state, "request", None)


def get_actor(request=None):
    request = request or get_request()
    user = getattr(request, "user", None)
    if user is not None and getattr(user, "is_authenticated", False):
        return user
    return None


def get_client_ip(request=None):
    request = request or get_request()
    if request is None:
        return None
    forwarded = request.META.get("HTTP_X_FORWARDED_FOR", "")
    if forwarded:
        return forwarded.split(",")[0].strip() or None
    return request.META.get("REMOTE_ADDR") or None


def get_user_agent(request=None):
    request = request or get_request()
    if request is None:
        return ""
    return (request.META.get("HTTP_USER_AGENT") or "")[:255]


def get_path(request=None):
    request = request or get_request()
    if request is None:
        return ""
    return (request.path or "")[:255]


def _suppression_depth():
    return getattr(_state, "suppress", 0)


@contextlib.contextmanager
def tracking_suppressed():
    """Evita o registro automático quando a ação é registrada manualmente."""
    depth = _suppression_depth()
    _state.suppress = depth + 1
    try:
        yield
    finally:
        _state.suppress = depth


def is_tracking_suppressed():
    return _suppression_depth() > 0