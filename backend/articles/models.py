# backend/articles/models.py
import re
import uuid

from django.conf import settings
from django.core.exceptions import ValidationError
from django.db import models
from django.utils import timezone
from django.utils.text import slugify

from core.models import TimeStampedModel
from core.utils import unique_slug


class ArticleTag(TimeStampedModel):
    name = models.CharField(max_length=60)
    slug = models.SlugField(max_length=80, unique=True, blank=True)

    class Meta:
        ordering = ("name",)

    def __str__(self):
        return self.name

    def save(self, *args, **kwargs):
        if not self.slug:
            self.slug = unique_slug(ArticleTag, self.name, fallback="tag", max_length=80)
        super().save(*args, **kwargs)


class Article(TimeStampedModel):
    """Artigo do blog.

    Não existe estado editorial: o artigo está publicado ou não publicado
    (is_published). A data de publicação é informação do sistema
    (published_at, somente leitura) e o histórico de ações fica no app audit.
    """

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    title = models.CharField(max_length=200)
    slug = models.SlugField(max_length=220, unique=True, blank=True)
    excerpt = models.CharField(max_length=320, blank=True)
    cover_image = models.ImageField(upload_to="articles/covers/%Y/%m/", blank=True)
    cover_alt = models.CharField(max_length=160, blank=True)
    author = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.PROTECT,
        related_name="articles",
        null=True,
        blank=True,
    )
    is_published = models.BooleanField(default=False)
    published_at = models.DateTimeField(null=True, blank=True, editable=False)
    is_featured = models.BooleanField(default=False)
    reading_minutes = models.PositiveSmallIntegerField(default=1)
    meta_title = models.CharField(max_length=180, blank=True)
    meta_description = models.CharField(max_length=320, blank=True)
    tags = models.ManyToManyField(ArticleTag, related_name="articles", blank=True)

    class Meta:
        ordering = ("-published_at", "-created_at")
        indexes = [
            models.Index(fields=["is_published", "-published_at"], name="articles_ar_is_pub_idx"),
            models.Index(fields=["is_featured", "is_published"], name="articles_ar_feat_idx"),
        ]

    def __str__(self):
        return self.title

    def save(self, *args, **kwargs):
        if not self.slug:
            self.slug = unique_slug(Article, self.title, fallback="artigo", max_length=220)
        # Registro temporal automático: o sistema carimba a data de publicação —
        # inclusive quando o artigo é republicado depois de despublicado.
        if self.is_published:
            era_publicado = False
            if not self._state.adding:
                era_publicado = bool(
                    Article.objects.filter(pk=self.pk)
                    .values_list("is_published", flat=True)
                    .first()
                )
            if self.published_at is None or not era_publicado:
                self.published_at = timezone.now()
        super().save(*args, **kwargs)

    @property
    def is_public(self):
        return bool(self.is_published)

    def publish(self):
        """Publica o artigo e registra o instante no próprio sistema."""
        self.is_published = True
        self.published_at = timezone.now()
        self.recalculate_reading_time(commit=False)
        self.save(
            update_fields=["is_published", "published_at", "reading_minutes", "updated_at"]
        )

    def unpublish(self):
        """Retira o artigo do ar. O último published_at é preservado como histórico."""
        self.is_published = False
        self.save(update_fields=["is_published", "updated_at"])

    def publication_issues(self):
        """Pendências que impedem considerar o artigo pronto para publicação."""
        issues = []
        blocks = list(self.blocks.all())
        if not blocks:
            issues.append("Artigo publicado precisa de conteúdo.")
        for block in blocks:
            if (
                block.kind in {ArticleBlock.Kind.IMAGE, ArticleBlock.Kind.TEXT_IMAGE}
                and not block.image
            ):
                issues.append(f"Bloco {block.position + 1}: imagem sem arquivo.")
            elif (
                block.kind == ArticleBlock.Kind.VIDEO
                and not block.video_url
                and not block.video_file
            ):
                issues.append(f"Bloco {block.position + 1}: vídeo sem URL ou arquivo.")
            elif block.kind == ArticleBlock.Kind.TABLE:
                rows = block.data.get("rows") if isinstance(block.data, dict) else None
                if not isinstance(rows, list) or not rows:
                    issues.append(f"Bloco {block.position + 1}: tabela sem linhas.")
        return issues

    def table_of_contents(self):
        return [
            {"level": block.heading_level, "title": block.text, "anchor": block.anchor}
            for block in self.blocks.filter(kind=ArticleBlock.Kind.HEADING).order_by("position", "id")
        ]

    def cited_products(self):
        from products.models import Product

        return Product.objects.filter(
            article_blocks__article=self,
            article_blocks__kind=ArticleBlock.Kind.PRODUCT,
        ).distinct()

    def recalculate_reading_time(self, commit=True):
        words = 0
        blocks = self.blocks.filter(
            kind__in=[
                ArticleBlock.Kind.PARAGRAPH,
                ArticleBlock.Kind.QUOTE,
                ArticleBlock.Kind.LIST,
                ArticleBlock.Kind.TEXT_IMAGE,
                ArticleBlock.Kind.TABLE,
            ]
        )
        for block in blocks:
            if block.kind == ArticleBlock.Kind.LIST and isinstance(block.data, dict):
                text = " ".join(str(item) for item in block.data.get("items", []))
            elif block.kind == ArticleBlock.Kind.TABLE and isinstance(block.data, dict):
                text = " ".join(
                    str(cell)
                    for row in block.data.get("rows", [])
                    if isinstance(row, list)
                    for cell in row
                )
            else:
                text = block.text or ""
            words += len(re.findall(r"\w+", text))
        self.reading_minutes = max(1, round(words / 200))
        if commit:
            self.save(update_fields=["reading_minutes", "updated_at"])
        return self.reading_minutes


class ArticleBlock(models.Model):
    class Kind(models.TextChoices):
        HEADING = "heading", "Título de seção"
        PARAGRAPH = "paragraph", "Parágrafo"
        QUOTE = "quote", "Citação"
        LIST = "list", "Lista"
        IMAGE = "image", "Imagem"
        TEXT_IMAGE = "text_image", "Texto + imagem"
        VIDEO = "video", "Vídeo"
        TABLE = "table", "Tabela"
        PRODUCT = "product", "Produto"
        GIFT = "gift", "Carrossel de presentes"
        DIVIDER = "divider", "Divisor"

    class HeadingLevel(models.IntegerChoices):
        H2 = 2, "H2"
        H3 = 3, "H3"
        H4 = 4, "H4"

    article = models.ForeignKey(Article, on_delete=models.CASCADE, related_name="blocks")
    kind = models.CharField(max_length=12, choices=Kind.choices, default=Kind.PARAGRAPH)
    position = models.PositiveSmallIntegerField(default=0)
    anchor = models.SlugField(max_length=120, blank=True)
    heading_level = models.PositiveSmallIntegerField(
        choices=HeadingLevel.choices, default=HeadingLevel.H2
    )
    text = models.TextField(blank=True)
    data = models.JSONField(default=dict, blank=True)
    image = models.ImageField(upload_to="articles/%Y/%m/", blank=True)
    image_alt = models.CharField(max_length=160, blank=True)
    image_caption = models.CharField(max_length=200, blank=True)
    video_url = models.URLField(max_length=600, blank=True)
    video_file = models.FileField(upload_to="articles/videos/%Y/%m/", blank=True)
    product = models.ForeignKey(
        "products.Product",
        on_delete=models.PROTECT,
        related_name="article_blocks",
        null=True,
        blank=True,
    )
    gift = models.ForeignKey(
        "gift.Gift",
        on_delete=models.PROTECT,
        related_name="article_blocks",
        null=True,
        blank=True,
    )

    class Meta:
        ordering = ("position", "id")
        indexes = [models.Index(fields=["article", "position"])]

    def __str__(self):
        return f"{self.article_id} #{self.position} {self.kind}"

    def clean(self):
        if self.kind in {
            self.Kind.HEADING,
            self.Kind.PARAGRAPH,
            self.Kind.QUOTE,
            self.Kind.TEXT_IMAGE,
        } and not (self.text or "").strip():
            raise ValidationError({"text": "Este bloco exige texto."})
        if self.kind == self.Kind.TEXT_IMAGE and isinstance(self.data, dict):
            side = self.data.get("image_side", "right")
            if side not in {"left", "right"}:
                raise ValidationError(
                    {"data": "Posição da imagem deve ser 'left' ou 'right'."}
                )
        if self.kind == self.Kind.LIST:
            items = self.data.get("items") if isinstance(self.data, dict) else None
            if not items:
                raise ValidationError({"data": "Lista exige data.items com pelo menos um item."})
        if self.kind == self.Kind.TABLE:
            rows = self.data.get("rows") if isinstance(self.data, dict) else None
            if not isinstance(rows, list) or not rows:
                raise ValidationError(
                    {"data": "Tabela exige data.rows com pelo menos uma linha."}
                )
            for row in rows:
                if not isinstance(row, list):
                    raise ValidationError(
                        {"data": "Cada linha da tabela precisa ser uma lista de células."}
                    )
        if self.kind == self.Kind.VIDEO and self.video_url:
            if not self.video_url.startswith(("http://", "https://")):
                raise ValidationError({"video_url": "URL de vídeo inválida."})
        if self.kind == self.Kind.PRODUCT and not self.product_id:
            raise ValidationError({"product": "Bloco de produto exige produto."})
        if self.kind == self.Kind.GIFT and not self.gift_id:
            raise ValidationError({"gift": "Bloco de presentes exige um presente ou painel."})

    def save(self, *args, **kwargs):
        if self.kind == self.Kind.HEADING and not self.anchor:
            base = slugify(self.text)[:100] or "secao"
            anchor = base
            counter = 2
            while (
                self.article_id
                and ArticleBlock.objects.filter(article_id=self.article_id, anchor=anchor)
                .exclude(pk=self.pk)
                .exists()
            ):
                anchor = f"{base}-{counter}"
                counter += 1
            self.anchor = anchor

        # Limpa mídia/dados que não pertencem ao tipo atual do bloco.
        # O sinal pre_save de articles/signals.py apaga o arquivo órfão do storage.
        if self.kind not in {self.Kind.IMAGE, self.Kind.TEXT_IMAGE}:
            self.image = None
            self.image_alt = ""
            self.image_caption = ""
        if self.kind != self.Kind.VIDEO:
            self.video_url = ""
            self.video_file = None
        if self.kind != self.Kind.PRODUCT:
            self.product = None
        if self.kind != self.Kind.GIFT:
            self.gift = None

        super().save(*args, **kwargs)