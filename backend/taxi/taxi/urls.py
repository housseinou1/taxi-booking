from django.contrib import admin
from django.urls import path, include
from django.conf import settings
from django.conf.urls.static import static
from drf_spectacular.views import SpectacularAPIView, SpectacularSwaggerView

from legal.views import account_deletion_page, account_deletion_request, account_deletion_verify, account_deletion_confirm
from taxi.media_security import secure_media
from taxi.drivers.urls import admin_document_urlpatterns, admin_qr_urlpatterns
from taxi.drivers.views_verification import VerifyDriverView
from taxi.rides.share_admin_views import share_analytics, share_analytics_chart
from taxi.ai_support import support_ai
from health.views import app_version, readiness
from payments.withdrawal_accounts_views import admin_withdrawal_accounts_view


urlpatterns = [
    path("health/", readiness, name="health"),
    path("health/app-version/", app_version, name="health-app-version-alias"),
    path("api/health/", include("health.urls")),
    # Account deletion endpoints (legacy path kept for existing links)
    path("yala-account-deletion/", account_deletion_page, name="yala-account-deletion"),
    path("account-deletion/", account_deletion_page, name="account-deletion-page"),
    path("delete-account/", account_deletion_page, name="delete-account-page"),
    path("auth/account-deletion/request/", account_deletion_request, name="auth-account-deletion-request"),
    path("auth/account-deletion/verify/", account_deletion_verify, name="auth-account-deletion-verify"),
    path("auth/account-deletion/confirm/", account_deletion_confirm, name="auth-account-deletion-confirm"),

    # Admin document review endpoints (before Django admin catch-all)
    path("admin/documents/", include(admin_document_urlpatterns)),

    # Platform withdrawal account configuration (before Django admin catch-all)
    path("admin/withdrawal-accounts/", admin_withdrawal_accounts_view),

    # Admin QR verification endpoints
    path("api/v1/admin/", include(admin_qr_urlpatterns)),

    # QR Code Verification endpoint (rider-facing)
    path("api/v1/verify-driver/", VerifyDriverView.as_view(), name="api-verify-driver"),

    # Admin Share Analytics API
    path("api/admin/share/analytics/", share_analytics, name="share-analytics"),
    path("api/admin/share/analytics/chart/", share_analytics_chart, name="share-analytics-chart"),
    path("support/ai/", support_ai, name="support-ai"),

    # Pricing management dashboard (before the admin catch-all)
    path("admin/pricing/", include("app_settings.urls")),

    # Admin Approval Center
    path("admin/approvals/", include("taxi.admin_approvals.urls")),

    # Account lifecycle must be registered before the Django admin catch-all.
    path("admin/accounts/", include("account_lifecycle.urls")),

    path("admin/", admin.site.urls),

    path("auth/", include("authapp.urls")),
    path("auth/2fa/", include("admin_2fa.urls")),
    path("auth/integrity/", include("admin_2fa.integrity_urls")),

    path("locations/", include("locations.urls")),

    path("rides/", include("taxi.rides.urls")),

    path("drivers/", include("taxi.drivers.urls")),

    path("payments/", include("payments.urls")),

    path("notifications/", include("notifications.urls")),
    path("broadcasts/", include("broadcasts.urls")),

    path("chat/", include("chat.urls")),

    path("promotions/", include("promotions.urls")),

    path("deliveries/", include("deliveries.urls")),

    path("merchants/", include("merchants.urls")),

    path("partners/", include("partners.urls")),

    path("safety/", include("safety.urls")),

    path("security/", include("security.urls")),

    path("legal/", include("legal.urls")),

    path("cities/", include("cities.urls")),

    path("features/", include("features.urls")),

    path("intercity/", include("intercity.urls")),

    path("shifts/", include("shifts.urls")),

    path("incentives/", include("incentives.urls")),

    path("referrals/", include("referrals.urls")),
    path("ambassadors/", include("ambassadors.urls")),

    path("loyalty/", include("loyalty.urls")),

    path("operations/", include("operations.urls")),
    path("", include("employees.urls")),
    path("", include("correspondence.urls")),
    path("media/<path:media_path>", secure_media, name="secure-media"),
    path("api-gateway/", include("api_gateway.urls")),
    path("academy/", include("academy.urls")),
    path("api/schema/", SpectacularAPIView.as_view(), name="schema"),
    path("api/docs/", SpectacularSwaggerView.as_view(url_name="schema"), name="swagger-ui"),
]


if settings.DEBUG:
    urlpatterns += static(
        settings.MEDIA_URL,
        document_root=settings.MEDIA_ROOT
    )
