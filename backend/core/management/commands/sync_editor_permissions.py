# backend/core/management/commands/sync_editor_permissions.py
from django.apps import apps
from django.contrib.auth import get_user_model
from django.contrib.auth.models import Group, Permission
from django.core.management.base import BaseCommand

EDITORIAL_MODELS = [
    ("products", "category"),
    ("products", "product"),
    ("products", "productimage"),
    ("products", "specificationattribute"),
    ("products", "productspecification"),
    # Combos de especificações (/api/spec-templates/): sem estas permissões o
    # grupo Editor recebe 403 ao criar/editar os combos no painel.
    ("products", "specificationtemplate"),
    ("products", "specificationtemplateitem"),
    ("products", "affiliatelink"),
    ("store", "store"),
    ("store", "storedomain"),
    ("gift", "gift"),
    ("gift", "giftmedia"),
    ("gift", "giftproduct"),
    ("gift", "giftpanel"),
    ("gift", "giftpanelitem"),
    ("articles", "article"),
    ("articles", "articleblock"),
    ("articles", "articletag"),
    ("siteconfig", "sitesettings"),
]

ACTIONS = ("view", "add", "change", "delete")

class Command(BaseCommand):
    help = "Garante que o grupo de editores tenha as permissões de CRUD dos apps editoriais."

    def add_arguments(self, parser):
        parser.add_argument("--group", default="Editor")
        parser.add_argument("--user", default=None)

    def handle(self, *args, **options):
        group, _ = Group.objects.get_or_create(name=options["group"])

        codenames = []
        app_labels = set()
        for app_label, model_name in EDITORIAL_MODELS:
            model = apps.get_model(app_label, model_name)
            app_labels.add(app_label)
            codenames.extend(f"{action}_{model._meta.model_name}" for action in ACTIONS)

        permissions = Permission.objects.filter(
            content_type__app_label__in=app_labels, codename__in=codenames
        )
        group.permissions.add(*permissions)

        message = f"Grupo {group.name}: {permissions.count()} permissões garantidas."
        if options["user"]:
            user = get_user_model().objects.get(username=options["user"])
            user.groups.add(group)
            message += f" Usuário {user.username} associado ao grupo."

        self.stdout.write(self.style.SUCCESS(message))