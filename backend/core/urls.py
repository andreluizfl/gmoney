# backend/core/urls.py
from django.conf import settings
from django.conf.urls.static import static
from django.contrib import admin
from django.urls import include, path
from dj_rest_auth.views import LoginView, LogoutView, UserDetailsView
from rest_framework.routers import DefaultRouter

from articles.views import ArticleViewSet
from audit.views import AuditLogViewSet
from gift.views import GiftPanelViewSet, GiftViewSet
from localization.views import CatalogView, LanguageViewSet, LocaleView, RegionViewSet
from markets.views import MarketViewSet
from products.views import (
    CategoryViewSet,
    ProductViewSet,
    SegmentViewSet,
    SpecificationAttributeViewSet,
    SpecificationTemplateViewSet,
    affiliate_link_go,
    affiliate_link_stats,
    product_stats,
    product_view,
)
from siteconfig.views import HomepageView
from store.views import StoreViewSet

router = DefaultRouter()
router.register("segments", SegmentViewSet, basename="segments")
router.register("categories", CategoryViewSet, basename="categories")
router.register("products", ProductViewSet, basename="products")
router.register("attributes", SpecificationAttributeViewSet, basename="attributes")
router.register("spec-templates", SpecificationTemplateViewSet, basename="spec-templates")
router.register("stores", StoreViewSet, basename="stores")
router.register("gift-panels", GiftPanelViewSet, basename="gift-panels")
router.register("gifts", GiftViewSet, basename="gifts")
router.register("articles", ArticleViewSet, basename="articles")
router.register("markets", MarketViewSet, basename="markets")
router.register("languages", LanguageViewSet, basename="languages")
router.register("regions", RegionViewSet, basename="regions")
router.register("audit-logs", AuditLogViewSet, basename="audit-logs")

urlpatterns = [
    path("admin/", admin.site.urls),
    path("api/home/", HomepageView.as_view(), name="homepage"),
    path("api/locale/", LocaleView.as_view(), name="locale"),
    path("api/catalog/", CatalogView.as_view(), name="catalog"),
    path("api/auth/login/", LoginView.as_view(), name="rest_login"),
    path("api/auth/logout/", LogoutView.as_view(), name="rest_logout"),
    path("api/auth/user/", UserDetailsView.as_view(), name="rest_user_details"),
    # Rastreio de cliques: /go/ conta e redireciona; /stats/ alimenta o dashboard.
    path("api/links/stats/", affiliate_link_stats, name="affiliate-link-stats"),
    path("api/links/<int:pk>/go/", affiliate_link_go, name="affiliate-link-go"),
    # Visitas às fichas de produto. Precisam vir ANTES do router de "products",
    # senão /api/products/stats/ cairia na rota de detalhe (lookup por pk).
    path("api/products/stats/", product_stats, name="product-stats"),
    path("api/products/<uuid:pk>/view/", product_view, name="product-view"),
    path("api/", include(router.urls)),
]

if settings.DEBUG:
    urlpatterns += static(settings.MEDIA_URL, document_root=settings.MEDIA_ROOT)