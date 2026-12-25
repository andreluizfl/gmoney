# backend/articles/signals.py
"""Ciclo de vida dos arquivos de mídia dos artigos.

Django não apaga arquivos do storage ao remover registros. Aqui o arquivo
físico é removido em três situações:
  1. exclusão do artigo (capa);
  2. exclusão de um bloco (imagem e vídeo) — dispara também na cascata;
  3. troca ou limpeza do arquivo no mesmo registro.
"""
import logging

from django.db.models.signals import post_delete, pre_save
from django.dispatch import receiver

from articles.models import Article, ArticleBlock

logger = logging.getLogger("articles")


def _delete_file(field_file):
    if not field_file:
        return
    name = getattr(field_file, "name", "") or ""
    if not name:
        return
    storage = field_file.storage
    try:
        if storage.exists(name):
            storage.delete(name)
    except Exception:  # nunca interromper a operação de negócio
        logger.warning("Falha ao remover arquivo de mídia de artigo: %s", name, exc_info=True)


@receiver(pre_save, sender=Article)
def article_cover_replaced(sender, instance, **kwargs):
    if not instance.pk:
        return
    old = Article._base_manager.filter(pk=instance.pk).first()
    if old is None:
        return
    if (old.cover_image.name or "") != (instance.cover_image.name or ""):
        _delete_file(old.cover_image)


@receiver(pre_save, sender=ArticleBlock)
def block_media_replaced(sender, instance, **kwargs):
    if not instance.pk:
        return
    old = ArticleBlock._base_manager.filter(pk=instance.pk).first()
    if old is None:
        return
    if (old.image.name or "") != (instance.image.name or ""):
        _delete_file(old.image)
    if (old.video_file.name or "") != (instance.video_file.name or ""):
        _delete_file(old.video_file)


@receiver(post_delete, sender=Article)
def article_cover_deleted(sender, instance, **kwargs):
    _delete_file(instance.cover_image)


@receiver(post_delete, sender=ArticleBlock)
def block_media_deleted(sender, instance, **kwargs):
    # O Django dispara post_delete para cada bloco da cascata da exclusão do artigo.
    _delete_file(instance.image)
    _delete_file(instance.video_file)