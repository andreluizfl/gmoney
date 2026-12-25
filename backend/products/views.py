from collections import defaultdict
from datetime import timedelta

from django.db import transaction
from django.db.models import Count, F, Max, Prefetch, ProtectedError, Q, Sum
from django.db.models.functions import TruncDate
from django.http import Http404, HttpResponseRedirect
from django.shortcuts import get_object_or_404
from django.utils import timezone
from rest_framework import status, viewsets
from rest_framework.decorators import (
    action,
    api_view,
    authentication_classes,
    permission_classes as drf_permission_classes,
)
from rest_framework.permissions import (
    AllowAny,
    DjangoModelPermissionsOrAnonReadOnly,
    IsAuthenticated,
)
from rest_framework.response import Response

from markets.models import ALL_MARKETS, Market
from products.models import (
    AffiliateLink,
    AffiliateLinkClick,
    Category,
    Product,
    ProductImage,
    ProductVideo,
    ProductView,
    SpecificationAttribute,
    SpecificationTemplate,
    SpecificationTemplateItem,
)
from products.serializers import (
    CategorySerializer,
    CategoryTreeSerializer,
    CategoryWriteSerializer,
    ProductImageSerializer,
    ProductImageUploadSerializer,
    ProductSerializer,
    ProductVideoSerializer,
    ProductVideoUploadSerializer,
    ProductWriteSerializer,
    SegmentSerializer,
    SpecificationAttributeSerializer,
    SpecificationTemplateSerializer,
    SpecificationTemplateWriteSerializer,
)

NO_PERMISSION_MESSAGE = "Sem permissão para editar produtos."


def _can_edit_product(request) -> bool:
    return bool(
        request.user
        and request.user.is_authenticated
        and request.user.has_perm("products.change_product")
    )


def descendant_category_ids(slug):
    """Ids of the category and its whole subtree, at any depth."""
    ids = set(Category.objects.filter(slug=slug).values_list("id", flat=True))
    if not ids:
        return set()

    frontier = set(ids)
    while frontier:
        frontier = set(
            Category.objects.filter(parent_id__in=frontier)
            .exclude(id__in=ids)
            .values_list("id", flat=True)
        )
        ids |= frontier

    return ids


def market_products_q(market):
    """Products visible in the given market (ISO code, e.g. BR).

    Same rule used by the model and the panel (empty Product.markets = every
    market):

      * the listing declares its countries in Product.markets -> shows up in
        the listed markets;
      * a listing with no countries marked -> shows up in every market.
    """
    with_market = Product.objects.filter(markets__code=market).values("pk")
    without_market = Product.objects.filter(markets__isnull=True).values("pk")
    return Q(pk__in=with_market) | Q(pk__in=without_market)


class SegmentViewSet(viewsets.ReadOnlyModelViewSet):
    serializer_class = SegmentSerializer
    permission_classes = [DjangoModelPermissionsOrAnonReadOnly]
    queryset = Category.objects.all()
    lookup_field = "slug"

    def get_queryset(self):
        return Category.objects.filter(is_active=True, parent__isnull=True).order_by(
            "position", "name"
        )


class CategoryViewSet(viewsets.ModelViewSet):
    permission_classes = [DjangoModelPermissionsOrAnonReadOnly]
    queryset = Category.objects.all()
    lookup_field = "slug"

    def get_serializer_class(self):
        if self.action in ("create", "update", "partial_update"):
            return CategoryWriteSerializer
        return CategorySerializer

    def get_queryset(self):
        can_edit = self.request.user.has_perm("products.change_category")

        # The public product count respects the request market.
        market = (getattr(self.request, "market", "") or "").strip().upper()
        if can_edit or not market:
            products_count = Count("products", distinct=True)
        else:
            products_count = Count(
                "products",
                filter=Q(products__markets__code=market) | Q(products__markets__isnull=True),
                distinct=True,
            )

        qs = Category.objects.select_related(
            "parent", "parent__parent", "parent__parent__parent"
        ).annotate(
            children_count=Count("children", distinct=True),
            products_count=products_count,
        )

        if not can_edit:
            qs = qs.filter(is_active=True)
        elif self.action == "list" and self.request.query_params.get("incluir_inativas") != "1":
            qs = qs.filter(is_active=True)

        qs = qs.order_by("position", "name")

        parent = self.request.query_params.get("parent", "").strip()
        if parent == "root":
            qs = qs.filter(parent__isnull=True)
        elif parent:
            qs = qs.filter(parent__slug=parent)

        kind = self.request.query_params.get("kind", "").strip()
        if kind in Category.Kind.values:
            qs = qs.filter(kind=kind)

        return qs

    @action(detail=False, methods=["get"], url_path="tree")
    def tree(self, request):
        """Nested tree with active categories only. Public."""
        nodes = list(Category.objects.filter(is_active=True).order_by("position", "name"))

        children_by_parent = defaultdict(list)
        for node in nodes:
            children_by_parent[node.parent_id].append(node)

        def attach(node):
            node._children_cache = children_by_parent.get(node.id, [])
            for child in node._children_cache:
                attach(child)

        roots = children_by_parent.get(None, [])
        for root in roots:
            attach(root)

        serializer = CategoryTreeSerializer(
            roots, many=True, context=self.get_serializer_context()
        )
        return Response(serializer.data)

    def destroy(self, request, *args, **kwargs):
        instance = self.get_object()
        blocked = Response(
            {"detail": "Existem subcategorias ou produtos vinculados a esta categoria."},
            status=status.HTTP_400_BAD_REQUEST,
        )
        try:
            instance.delete()
        except ProtectedError:
            return blocked

        return Response(status=status.HTTP_204_NO_CONTENT)


class ProductViewSet(viewsets.ModelViewSet):
    permission_classes = [DjangoModelPermissionsOrAnonReadOnly]
    queryset = Product.objects.all()

    def get_serializer_class(self):
        if self.action in ("create", "update", "partial_update"):
            return ProductWriteSerializer
        return ProductSerializer

    def get_queryset(self):
        qs = Product.objects.select_related("category", "category__parent").prefetch_related(
            "markets",
            "images",
            "videos",
            "specifications__attribute",
            "affiliate_links__store",
            "affiliate_links__country",
        )

        can_edit = self.request.user.has_perm("products.change_product")
        if not can_edit:
            qs = qs.filter(is_active=True)
        elif self.action == "list":
            if self.request.query_params.get("incluir_inativos") != "1":
                qs = qs.filter(is_active=True)

        segmento = self.request.query_params.get("segmento", "").strip()
        if segmento:
            qs = qs.filter(category_id__in=descendant_category_ids(segmento))

        categoria = self.request.query_params.get("categoria", "").strip()
        if categoria:
            qs = qs.filter(category_id__in=descendant_category_ids(categoria))

        loja = self.request.query_params.get("loja", "").strip()
        if loja:
            # A disabled store never exposes products, not even through an
            # explicit filter.
            qs = qs.filter(
                affiliate_links__store__slug=loja,
                affiliate_links__is_active=True,
                affiliate_links__store__is_active=True,
            ).distinct()

        # Locality: explicit ?market= or the market resolved by
        # MarketMiddleware (X-Market header > cookie > geo > Accept-Language).
        # "ALL" = every country: no locality filter at all.
        market_param = self.request.query_params.get("market", "").strip().upper()
        resolved_market = (getattr(self.request, "market", "") or "").strip().upper()
        if market_param == ALL_MARKETS or resolved_market == ALL_MARKETS:
            market = ""
        else:
            market = market_param or ("" if can_edit else resolved_market)
        if market:
            if Market.objects.filter(code=market, is_active=True).exists():
                qs = qs.filter(market_products_q(market))
            elif Market.objects.filter(is_active=True).exists():
                # Unknown/inactive code while markets exist: show nothing.
                return qs.none()
            # No active market in the database (seed never ran): no filtering.

        q = self.request.query_params.get("q", "").strip()
        if q:
            qs = qs.filter(
                Q(name__icontains=q)
                | Q(brand__icontains=q)
                | Q(keywords__icontains=q)
                | Q(summary__icontains=q)
                | Q(category__name__icontains=q)
            )

        return qs.order_by("name") if not can_edit else qs.order_by("-created_at")

    # ------------------------------- images ------------------------------- #

    @action(detail=True, methods=["post"], url_path="images")
    def upload_image(self, request, pk=None):
        """POST /api/products/{id}/images/ — multipart with `image`."""
        if not _can_edit_product(request):
            return Response({"detail": NO_PERMISSION_MESSAGE}, status=status.HTTP_403_FORBIDDEN)

        product = self.get_object()
        serializer = ProductImageUploadSerializer(
            data=request.data,
            context={**self.get_serializer_context(), "product": product},
        )
        serializer.is_valid(raise_exception=True)
        image = serializer.save()
        return Response(
            ProductImageSerializer(image, context=self.get_serializer_context()).data,
            status=status.HTTP_201_CREATED,
        )

    @action(detail=True, methods=["delete"], url_path=r"images/(?P<image_id>\d+)")
    def delete_image(self, request, pk=None, image_id=None):
        """DELETE /api/products/{id}/images/{image_id}/."""
        if not _can_edit_product(request):
            return Response({"detail": NO_PERMISSION_MESSAGE}, status=status.HTTP_403_FORBIDDEN)

        product = self.get_object()
        image = get_object_or_404(ProductImage, pk=image_id, product=product)
        image.delete()
        return Response(status=status.HTTP_204_NO_CONTENT)

    @action(detail=True, methods=["post"], url_path="images/order")
    def order_images(self, request, pk=None):
        """POST /api/products/{id}/images/order/ — { "ids": [3, 1, 2] }.

        Legacy endpoint, kept for compatibility. The panel now uses
        /media/order/, which orders images and videos in a single list.
        """
        if not _can_edit_product(request):
            return Response({"detail": NO_PERMISSION_MESSAGE}, status=status.HTTP_403_FORBIDDEN)

        product = self.get_object()
        ids = request.data.get("ids")
        if not isinstance(ids, list) or not ids or not all(str(i).isdigit() for i in ids):
            return Response(
                {"ids": "Envie a lista de ids na ordem desejada, por exemplo [3, 1, 2]."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        requested = [int(i) for i in ids]
        existing = list(
            product.images.order_by("position", "id").values_list("id", flat=True)
        )
        unknown = [i for i in requested if i not in existing]
        if unknown:
            return Response(
                {"ids": f"Imagens que não pertencem a este produto: {unknown}."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        seen = []
        for i in requested:
            if i not in seen:
                seen.append(i)
        final = seen + [i for i in existing if i not in seen]

        with transaction.atomic():
            for index, image_id in enumerate(final):
                ProductImage.objects.filter(product=product, pk=image_id).update(position=index)

        return Response({"ids": final})

    # ------------------------------- videos ------------------------------- #

    @action(detail=True, methods=["post"], url_path="videos")
    def upload_video(self, request, pk=None):
        """POST /api/products/{id}/videos/ — multipart with `video` (poster optional)."""
        if not _can_edit_product(request):
            return Response({"detail": NO_PERMISSION_MESSAGE}, status=status.HTTP_403_FORBIDDEN)

        product = self.get_object()
        serializer = ProductVideoUploadSerializer(
            data=request.data,
            context={**self.get_serializer_context(), "product": product},
        )
        serializer.is_valid(raise_exception=True)
        video = serializer.save()
        return Response(
            ProductVideoSerializer(video, context=self.get_serializer_context()).data,
            status=status.HTTP_201_CREATED,
        )

    @action(detail=True, methods=["delete"], url_path=r"videos/(?P<video_id>\d+)")
    def delete_video(self, request, pk=None, video_id=None):
        """DELETE /api/products/{id}/videos/{video_id}/."""
        if not _can_edit_product(request):
            return Response({"detail": NO_PERMISSION_MESSAGE}, status=status.HTTP_403_FORBIDDEN)

        product = self.get_object()
        video = get_object_or_404(ProductVideo, pk=video_id, product=product)
        video.delete()
        return Response(status=status.HTTP_204_NO_CONTENT)

    # ------------------------- shared media ordering ------------------------- #

    @action(detail=True, methods=["post"], url_path="media/order")
    def order_media(self, request, pk=None):
        """POST /api/products/{id}/media/order/ — single order for images and videos.

        Body: {"items": [{"type": "image", "id": 3}, {"type": "video", "id": 1}]}

        The `position` of every media row becomes its index in the final list.
        Media not present in the body stay after it, in their current order.
        """
        if not _can_edit_product(request):
            return Response({"detail": NO_PERMISSION_MESSAGE}, status=status.HTTP_403_FORBIDDEN)

        product = self.get_object()
        items = request.data.get("items")
        if not isinstance(items, list) or not items:
            return Response(
                {
                    "items": (
                        "Envie a lista na ordem desejada, por exemplo "
                        '[{"type": "image", "id": 3}, {"type": "video", "id": 1}].'
                    )
                },
                status=status.HTTP_400_BAD_REQUEST,
            )

        current = {("image", i.pk) for i in product.images.all()}
        current |= {("video", v.pk) for v in product.videos.all()}

        final = []
        for entry in items:
            if not isinstance(entry, dict):
                return Response(
                    {"items": "Cada item precisa ter type (image/video) e id."},
                    status=status.HTTP_400_BAD_REQUEST,
                )
            kind = str(entry.get("type") or "").strip().lower()
            raw_id = entry.get("id")
            if kind not in ("image", "video") or not str(raw_id).isdigit():
                return Response(
                    {"items": "Cada item precisa ter type (image/video) e id numérico."},
                    status=status.HTTP_400_BAD_REQUEST,
                )
            key = (kind, int(raw_id))
            if key not in current:
                return Response(
                    {"items": f"Mídia que não pertence a este produto: {kind} {raw_id}."},
                    status=status.HTTP_400_BAD_REQUEST,
                )
            if key not in final:
                final.append(key)

        for kind, rows in (
            ("image", product.images.order_by("position", "id")),
            ("video", product.videos.order_by("position", "id")),
        ):
            for row in rows:
                key = (kind, row.pk)
                if key not in final:
                    final.append(key)

        with transaction.atomic():
            for index, (kind, media_id) in enumerate(final):
                if kind == "image":
                    ProductImage.objects.filter(product=product, pk=media_id).update(position=index)
                else:
                    ProductVideo.objects.filter(product=product, pk=media_id).update(position=index)

        return Response({"items": [{"type": k, "id": i} for k, i in final]})


class SpecificationAttributeViewSet(viewsets.ModelViewSet):
    """Catalog of specification keys (suggestions for the Key field)."""

    serializer_class = SpecificationAttributeSerializer
    permission_classes = [DjangoModelPermissionsOrAnonReadOnly]
    queryset = SpecificationAttribute.objects.all()

    def get_queryset(self):
        qs = SpecificationAttribute.objects.select_related("category")
        categoria = self.request.query_params.get("categoria", "").strip()
        if categoria:
            qs = qs.filter(Q(category__slug=categoria) | Q(category__isnull=True))

        return qs.order_by("position", "name")


class SpecificationTemplateViewSet(viewsets.ModelViewSet):
    """Reusable specification combos per product category."""

    permission_classes = [DjangoModelPermissionsOrAnonReadOnly]
    queryset = SpecificationTemplate.objects.all()

    def get_serializer_class(self):
        if self.action in ("create", "update", "partial_update"):
            return SpecificationTemplateWriteSerializer
        return SpecificationTemplateSerializer

    def get_queryset(self):
        qs = SpecificationTemplate.objects.select_related("category").prefetch_related(
            Prefetch(
                "items",
                queryset=SpecificationTemplateItem.objects.select_related("attribute").order_by(
                    "position", "id"
                ),
            )
        )

        can_edit = self.request.user.has_perm("products.change_specificationtemplate")
        if not can_edit:
            qs = qs.filter(is_active=True)

        categoria = self.request.query_params.get("categoria", "").strip()
        if categoria:
            qs = qs.filter(category__slug=categoria)

        return qs.order_by("position", "name")


# --------------------------------------------------------------------------- #
# Affiliate link click tracking
# --------------------------------------------------------------------------- #

def link_go_path(link_id):
    """Public path that counts the click and redirects to the store."""
    return f"/api/links/{link_id}/go/"


@api_view(["get"])
@drf_permission_classes([AllowAny])
@authentication_classes([])
def affiliate_link_go(request, pk):
    """GET /api/links/<id>/go/ — counts the click and redirects to the store."""
    link = (
        AffiliateLink.objects.select_related("store", "product")
        .filter(
            pk=pk,
            is_active=True,
            store__is_active=True,
            product__is_active=True,
        )
        .first()
    )
    if link is None:
        raise Http404("Link de afiliado indisponível.")

    now = timezone.now()
    # F() increments in the database: two simultaneous clicks never overwrite
    # each other.
    AffiliateLink.objects.filter(pk=link.pk).update(
        clicks=F("clicks") + 1,
        last_clicked_at=now,
    )
    AffiliateLinkClick.objects.create(
        link=link,
        market=(getattr(request, "market", "") or "")[:2],
    )

    response = HttpResponseRedirect(link.url)
    response["Cache-Control"] = "no-store, max-age=0"
    return response


@api_view(["get"])
@drf_permission_classes([IsAuthenticated])
def affiliate_link_stats(request):
    """GET /api/links/stats/ — base for the click dashboard (panel)."""
    if not (
        request.user.has_perm("products.view_affiliatelink")
        or request.user.has_perm("products.change_product")
    ):
        return Response(
            {"detail": "Sem permissão para ver as estatísticas de cliques."},
            status=status.HTTP_403_FORBIDDEN,
        )

    now = timezone.now()
    today = timezone.localdate()
    links = AffiliateLink.objects.select_related("product", "store")
    events = AffiliateLinkClick.objects.all()

    total_clicks = links.aggregate(total=Sum("clicks"))["total"] or 0
    clicks_today = events.filter(created_at__date=today).count()
    clicks_7d = events.filter(created_at__gte=now - timedelta(days=7)).count()

    # Last 30 days series, filling days without clicks with zero.
    start = now - timedelta(days=29)
    per_day = (
        events.filter(created_at__gte=start)
        .annotate(day=TruncDate("created_at", tzinfo=timezone.get_current_timezone()))
        .values("day")
        .annotate(total=Count("id"))
    )
    series_map = {row["day"].isoformat(): row["total"] for row in per_day if row["day"]}
    series = []
    for i in range(29, -1, -1):
        day = today - timedelta(days=i)
        series.append({"date": day.isoformat(), "clicks": series_map.get(day.isoformat(), 0)})

    top_links = [
        {
            "id": link.pk,
            "product": link.product.name,
            "product_slug": link.product.slug,
            "store": link.store.name,
            "store_slug": link.store.slug,
            "url": link.url,
            "click_url": request.build_absolute_uri(link_go_path(link.pk)),
            "clicks": link.clicks,
            "last_clicked_at": link.last_clicked_at,
            "is_active": bool(link.is_active and link.store.is_active and link.product.is_active),
        }
        for link in links.order_by("-clicks", "-last_clicked_at")[:15]
    ]

    by_store = [
        {
            "store": row["store__name"],
            "store_slug": row["store__slug"],
            "clicks": row["total"] or 0,
        }
        for row in links.values("store__name", "store__slug")
        .annotate(total=Sum("clicks"))
        .order_by("-total")[:10]
    ]

    return Response(
        {
            "total_clicks": total_clicks,
            "clicks_today": clicks_today,
            "clicks_last_7_days": clicks_7d,
            "links_tracked": links.count(),
            "by_day": series,
            "top_links": top_links,
            "by_store": by_store,
            "generated_at": now,
        }
    )


# --------------------------------------------------------------------------- #
# Product page visit tracking
# --------------------------------------------------------------------------- #

def product_view_path(product_id):
    """Public path that counts a visit to the product page."""
    return f"/api/products/{product_id}/view/"


@api_view(["post"])
@drf_permission_classes([AllowAny])
@authentication_classes([])
def product_view(request, pk):
    """POST /api/products/<id>/view/ — counts a visit to the product page.

    Site beacon: answers 204 with no body. Only active products are counted —
    an inactive product page returns 404 (ProductPage only calls this after the
    page actually opens, but the check here covers direct calls).
    """
    product = Product.objects.filter(pk=pk, is_active=True).only("pk").first()
    if product is None:
        raise Http404("Produto indisponível.")

    # F() increments in the database: two simultaneous visits never overwrite
    # each other.
    Product.objects.filter(pk=product.pk).update(views=F("views") + 1)
    ProductView.objects.create(
        product=product,
        market=(getattr(request, "market", "") or "")[:2],
    )

    response = Response(status=status.HTTP_204_NO_CONTENT)
    response["Cache-Control"] = "no-store, max-age=0"
    return response


@api_view(["get"])
@drf_permission_classes([IsAuthenticated])
def product_stats(request):
    """GET /api/products/stats/ — page visits, clicks and CTR (panel).

    Crosses the two metrics that exist today: ProductView (visits) and
    AffiliateLinkClick (offer clicks). The per-product CTR is
    clicks / visits — how many page openings became a store click.
    """
    if not (
        request.user.has_perm("products.view_product")
        or request.user.has_perm("products.change_product")
    ):
        return Response(
            {"detail": "Sem permissão para ver as estatísticas de produtos."},
            status=status.HTTP_403_FORBIDDEN,
        )

    now = timezone.now()
    today = timezone.localdate()
    tz = timezone.get_current_timezone()
    events = ProductView.objects.all()

    total_views = Product.objects.aggregate(total=Sum("views"))["total"] or 0
    total_clicks = AffiliateLink.objects.aggregate(total=Sum("clicks"))["total"] or 0
    views_today = events.filter(created_at__date=today).count()
    views_7d = events.filter(created_at__gte=now - timedelta(days=7)).count()

    # Last 30 days series with both metrics on the same axis, days without
    # events filled with zero (the chart cannot have holes).
    start = now - timedelta(days=29)
    views_per_day = {
        row["day"].isoformat(): row["total"]
        for row in events.filter(created_at__gte=start)
        .annotate(day=TruncDate("created_at", tzinfo=tz))
        .values("day")
        .annotate(total=Count("id"))
        if row["day"]
    }
    clicks_per_day = {
        row["day"].isoformat(): row["total"]
        for row in AffiliateLinkClick.objects.filter(created_at__gte=start)
        .annotate(day=TruncDate("created_at", tzinfo=tz))
        .values("day")
        .annotate(total=Count("id"))
        if row["day"]
    }

    series = []
    for i in range(29, -1, -1):
        day = (today - timedelta(days=i)).isoformat()
        series.append(
            {
                "date": day,
                "views": views_per_day.get(day, 0),
                "clicks": clicks_per_day.get(day, 0),
            }
        )

    # Clicks per product come from their own aggregation on AffiliateLink.
    # Annotating Sum() of one relation and Max() of another in the same query
    # would multiply rows (join fan-out) and inflate the numbers.
    clicks_by_product = {
        row["product_id"]: row["total"] or 0
        for row in AffiliateLink.objects.values("product_id").annotate(total=Sum("clicks"))
    }
    last_visit = {
        row["product_id"]: row["last"]
        for row in ProductView.objects.values("product_id").annotate(last=Max("created_at"))
    }

    ids_with_clicks = [pid for pid, total in clicks_by_product.items() if total]

    ranking = []
    for product in (
        Product.objects.filter(Q(views__gt=0) | Q(pk__in=ids_with_clicks))
        .select_related("category")
        .order_by("-views", "name")
    ):
        clicks = clicks_by_product.get(product.pk, 0)
        ctr = round(clicks / product.views * 100, 1) if product.views else 0
        ranking.append(
            {
                "id": str(product.pk),
                "name": product.name,
                "slug": product.slug,
                "category": product.category.name if product.category_id else "",
                "views": product.views,
                "clicks": clicks,
                "ctr": ctr,
                "last_viewed_at": last_visit.get(product.pk),
            }
        )

    ranking.sort(key=lambda row: (-row["views"], -row["clicks"], row["name"]))

    return Response(
        {
            "total_views": total_views,
            "views_today": views_today,
            "views_last_7_days": views_7d,
            "total_clicks": total_clicks,
            "ctr": round(total_clicks / total_views * 100, 1) if total_views else 0,
            "products_tracked": Product.objects.filter(views__gt=0).count(),
            "by_day": series,
            "top_products": ranking[:15],
            "generated_at": now,
        }
    )