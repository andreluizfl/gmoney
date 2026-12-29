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
from localization.languages_api import (
    ContentTranslateView,
    LanguageAdminViewSet,
    TranslateTextView,
)
from localization.regions_api import (
    RegionAdminViewSet,
    SiteLanguageView,
    TerritoryDetailView,
    TerritoryListView,
)
from localization.units.views import CurrencyRatesView, UnitCatalogView, UnitConvertView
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
router.register("localization/regions", RegionAdminViewSet, basename="localization-regions")
router.register("localization/languages", LanguageAdminViewSet, basename="localization-languages")
router.register("audit-logs", AuditLogViewSet, basename="audit-logs")

urlpatterns = [
    path("admin/", admin.site.urls),
    path("api/home/", HomepageView.as_view(), name="homepage"),
    path("api/locale/", LocaleView.as_view(), name="locale"),
    path("api/catalog/", CatalogView.as_view(), name="catalog"),
    # Unit engine: catalog (selector + country profiles),
    # conversion to the target country and daily exchange rates.
    path("api/localization/units/", UnitCatalogView.as_view(), name="unit-catalog"),
    path("api/localization/units/convert/", UnitConvertView.as_view(), name="unit-convert"),
    path("api/localization/rates/", CurrencyRatesView.as_view(), name="currency-rates"),
    # Markets: world list for the picker, CLDR defaults per country and the
    # site default language (Settings section).
    path("api/localization/territories/", TerritoryListView.as_view(), name="territory-list"),
    path(
        "api/localization/territories/<str:code>/",
        TerritoryDetailView.as_view(),
        name="territory-detail",
    ),
    path("api/localization/site-language/", SiteLanguageView.as_view(), name="site-language"),
    # Content translation: free providers (MyMemory, Lingva, LibreTranslate).
    path("api/localization/translate/", TranslateTextView.as_view(), name="translate-text"),
    path(
        "api/localization/content/translate/",
        ContentTranslateView.as_view(),
        name="translate-content",
    ),
    path("api/auth/login/", LoginView.as_view(), name="rest_login"),
    path("api/auth/logout/", LogoutView.as_view(), name="rest_logout"),
    path("api/auth/user/", UserDetailsView.as_view(), name="rest_user_details"),
    # Click tracking: /go/ counts and redirects; /stats/ feeds the dashboard.
    path("api/links/stats/", affiliate_link_stats, name="affiliate-link-stats"),
    path("api/links/<int:pk>/go/", affiliate_link_go, name="affiliate-link-go"),
    # Product page visits. They must come BEFORE the "products" router,
    # otherwise /api/products/stats/ would fall into the detail route.
    path("api/products/stats/", product_stats, name="product-stats"),
    path("api/products/<uuid:pk>/view/", product_view, name="product-view"),
    path("api/", include(router.urls)),
]

if settings.DEBUG:
    urlpatterns += static(settings.MEDIA_URL, document_root=settings.MEDIA_ROOT)