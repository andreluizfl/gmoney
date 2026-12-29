# backend/articles/serializers.py
from django.core.exceptions import ValidationError as DjangoValidationError
from django.db import transaction
from rest_framework import serializers

from articles.models import Article, ArticleBlock, ArticleTag
from audit.models import AuditLog
from audit.services import record
from core.utils import unique_slug
from gift.models import Gift
from localization.mixins import TranslatableSerializerMixin
from products.models import Product


class ArticleTagSerializer(serializers.ModelSerializer):
    class Meta:
        model = ArticleTag
        fields = ("slug", "name")


class ArticleBlockSerializer(TranslatableSerializerMixin, serializers.ModelSerializer):
    translatable_fields = ("text",)
    product = serializers.SerializerMethodField()
    gift = serializers.SerializerMethodField()
    image_url = serializers.SerializerMethodField()
    video_file_url = serializers.SerializerMethodField()
    gift_panel_preview = serializers.SerializerMethodField()

    class Meta:
        model = ArticleBlock
        fields = (
            "id",
            "kind",
            "position",
            "anchor",
            "heading_level",
            "text",
            "data",
            "image_url",
            "image_alt",
            "image_caption",
            "video_url",
            "video_file_url",
            "product",
            "gift",
            "gift_panel_preview",
        )

    def get_image_url(self, obj):
        if not obj.image:
            return None
        request = self.context.get("request")
        return request.build_absolute_uri(obj.image.url) if request else obj.image.url

    def get_video_file_url(self, obj):
        if not obj.video_file:
            return None
        request = self.context.get("request")
        return request.build_absolute_uri(obj.video_file.url) if request else obj.video_file.url

    def get_product(self, obj):
        if not obj.product_id:
            return None
        product = obj.product
        main_image = product.images.first()
        return {
            "slug": product.slug,
            "name": product.name,
            "brand": product.brand,
            "summary": product.summary,
            "reference_price": product.reference_price,
            "image": main_image.image.name if main_image else None,
        }

    def get_gift(self, obj):
        if not obj.gift_id:
            return None
        return {"slug": obj.gift.slug, "title": obj.gift.title, "badge": obj.gift.badge}

    def get_gift_panel_preview(self, obj):
        if not obj.gift_id:
            return None
        media = obj.gift.media.first()
        return {
            "slug": obj.gift.slug,
            "title": obj.gift.title,
            "kind": media.kind if media else None,
        }


class ArticleListSerializer(TranslatableSerializerMixin, serializers.ModelSerializer):
    tags = ArticleTagSerializer(many=True, read_only=True)
    author_name = serializers.CharField(source="author.username", default=None, read_only=True)
    cover_url = serializers.SerializerMethodField()

    translatable_fields = ("title", "excerpt")

    class Meta:
        model = Article
        fields = (
            "id",
            "slug",
            "title",
            "excerpt",
            "cover_url",
            "cover_alt",
            "author_name",
            "is_published",
            "published_at",
            "created_at",
            "is_featured",
            "reading_minutes",
            "tags",
        )

    def get_cover_url(self, obj):
        if not obj.cover_image:
            return None
        request = self.context.get("request")
        return request.build_absolute_uri(obj.cover_image.url) if request else obj.cover_image.url


class ArticleDetailSerializer(ArticleListSerializer):
    blocks = serializers.SerializerMethodField()
    toc = serializers.SerializerMethodField()
    products = serializers.SerializerMethodField()

    class Meta(ArticleListSerializer.Meta):
        fields = ArticleListSerializer.Meta.fields + (
            "meta_title",
            "meta_description",
            "blocks",
            "toc",
            "products",
        )

    def get_blocks(self, obj):
        return ArticleBlockSerializer(obj.blocks.all(), many=True, context=self.context).data

    def get_toc(self, obj):
        return obj.table_of_contents()

    def get_products(self, obj):
        return [
            {"slug": product.slug, "name": product.name, "brand": product.brand}
            for product in obj.cited_products()
        ]


class ArticleBlockWriteSerializer(serializers.ModelSerializer):
    product = serializers.SlugRelatedField(
        slug_field="slug", queryset=Product.objects.all(), required=False, allow_null=True
    )
    gift = serializers.SlugRelatedField(
        slug_field="slug", queryset=Gift.objects.all(), required=False, allow_null=True
    )

    class Meta:
        model = ArticleBlock
        fields = (
            "id",
            "kind",
            "anchor",
            "heading_level",
            "text",
            "data",
            "image",
            "image_alt",
            "image_caption",
            "video_url",
            "video_file",
            "product",
            "gift",
        )
        extra_kwargs = {
            "id": {"required": False, "read_only": False},
            "anchor": {"required": False, "allow_blank": True},
            "heading_level": {"required": False},
            "text": {"required": False, "allow_blank": True},
            "data": {"required": False},
            "image": {"required": False, "allow_null": True},
            "image_alt": {"required": False, "allow_blank": True},
            "image_caption": {"required": False, "allow_blank": True},
            "video_url": {"required": False, "allow_blank": True},
            "video_file": {"required": False, "allow_null": True},
        }


class ArticleWriteSerializer(serializers.ModelSerializer):
    slug = serializers.SlugField(required=False, allow_blank=True)
    is_published = serializers.BooleanField(required=False)
    published_at = serializers.DateTimeField(read_only=True)
    tags = serializers.ListField(
        child=serializers.CharField(max_length=60), required=False, write_only=True
    )
    blocks = ArticleBlockWriteSerializer(many=True, required=False)

    class Meta:
        model = Article
        fields = (
            "title",
            "slug",
            "excerpt",
            "cover_image",
            "cover_alt",
            "is_published",
            "published_at",
            "is_featured",
            "meta_title",
            "meta_description",
            "tags",
            "blocks",
        )
        extra_kwargs = {
            "excerpt": {"required": False, "allow_blank": True},
            "cover_image": {"required": False, "allow_null": True},
            "cover_alt": {"required": False, "allow_blank": True},
            "is_featured": {"required": False},
            "meta_title": {"required": False, "allow_blank": True},
            "meta_description": {"required": False, "allow_blank": True},
        }

    def validate(self, attrs):
        published = attrs.get(
            "is_published", getattr(self.instance, "is_published", False)
        )
        blocks = attrs.get("blocks")

        if published:
            if blocks is not None and len(blocks) == 0:
                raise serializers.ValidationError(
                    {"blocks": "Artigo publicado precisa de conteúdo."}
                )
            if blocks is None and self.instance and not self.instance.blocks.exists():
                raise serializers.ValidationError(
                    {"blocks": "Artigo publicado precisa de conteúdo."}
                )

        return attrs

    # ------------------------------------------------------------------ tags
    def _sync_tags(self, article, names):
        before = sorted(article.tags.values_list("name", flat=True))

        tags = []
        for name in names:
            name = name.strip()
            if not name:
                continue
            tag, _ = ArticleTag.objects.get_or_create(
                slug=unique_slug(ArticleTag, name, fallback="tag", max_length=80),
                defaults={"name": name[:60]},
            )
            tags.append(tag)
        article.tags.set(tags)

        after = sorted(tag.name for tag in tags)
        if before != after:
            record(
                AuditLog.Action.UPDATE,
                instance=article,
                changes={"tags": {"old": before, "new": after}},
            )

    # ---------------------------------------------------------------- blocos
    def _sync_blocks(self, article, blocks):
        atuais = {block.id: block for block in article.blocks.all()}
        mantidos = []

        for index, item in enumerate(blocks):
            item = dict(item)
            block_id = item.pop("id", None)
            block = atuais.get(block_id) if block_id else None
            if block is None:
                block = ArticleBlock(article=article)

            for field, value in item.items():
                setattr(block, field, value)
            block.position = index

            try:
                block.full_clean()
            except DjangoValidationError as exc:
                payload = exc.message_dict if hasattr(exc, "message_dict") else exc.messages
                raise serializers.ValidationError({"blocks": {index: payload}}) from exc

            block.save()
            mantidos.append(block.id)

        # Blocos removidos no editor: o post_delete de signals.py apaga os arquivos.
        removidos = article.blocks.exclude(id__in=mantidos)
        if removidos.exists():
            removidos.delete()

        if not article.excerpt:
            first_paragraph = article.blocks.filter(kind=ArticleBlock.Kind.PARAGRAPH).first()
            if first_paragraph:
                article.excerpt = first_paragraph.text[:320]
                article.save(update_fields=["excerpt", "updated_at"])

        article.recalculate_reading_time()

    def _check_publication(self, article):
        if not article.is_published:
            return
        issues = article.publication_issues()
        if issues:
            raise serializers.ValidationError({"blocks": issues})

    # --------------------------------------------------------------- create
    def create(self, validated_data):
        tags = validated_data.pop("tags", None)
        blocks = validated_data.pop("blocks", None)
        with transaction.atomic():
            article = Article.objects.create(**validated_data)
            if tags is not None:
                self._sync_tags(article, tags)
            if blocks is not None:
                self._sync_blocks(article, blocks)
            self._check_publication(article)
        return article

    # --------------------------------------------------------------- update
    def update(self, instance, validated_data):
        tags = validated_data.pop("tags", None)
        blocks = validated_data.pop("blocks", None)
        if "slug" in validated_data and not validated_data["slug"]:
            validated_data.pop("slug")

        was_published = instance.is_published

        with transaction.atomic():
            for field, value in validated_data.items():
                setattr(instance, field, value)
            instance.save()
            if tags is not None:
                self._sync_tags(instance, tags)
            if blocks is not None:
                self._sync_blocks(instance, blocks)
            self._check_publication(instance)

        if instance.is_published and not was_published:
            record(
                AuditLog.Action.PUBLISH,
                instance=instance,
                changes={
                    "is_published": {"old": False, "new": True},
                    "published_at": {
                        "old": None,
                        "new": instance.published_at.isoformat()
                        if instance.published_at
                        else None,
                    },
                },
            )
        elif was_published and not instance.is_published:
            record(
                AuditLog.Action.UNPUBLISH,
                instance=instance,
                changes={"is_published": {"old": True, "new": False}},
            )

        return instance

    def to_representation(self, instance):
        return ArticleDetailSerializer(instance, context=self.context).data