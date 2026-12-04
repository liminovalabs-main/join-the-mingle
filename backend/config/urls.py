"""Root URL configuration for Mingler API.

All API endpoints are versioned under /api/v1/.
Swagger and ReDoc documentation available at /api/docs/ and /api/redoc/.
"""
from django.contrib import admin
from django.urls import include, path
from apps.core.views import HealthCheckView
from drf_spectacular.views import (
    SpectacularAPIView,
    SpectacularRedocView,
    SpectacularSwaggerView,
)

urlpatterns = [
    # Health checks for container orchestration and Caddy smoke tests
    path('health/', HealthCheckView.as_view(), name='health-check'),
    path('api/v1/health/', HealthCheckView.as_view(), name='api-v1-health-check'),

    # Django Admin (moved to /django-admin/ so /admin belongs to the standalone Next.js Admin Console)
    path('django-admin/', admin.site.urls),

    # API v1 Routes
    path('api/v1/auth/', include('apps.users.urls.auth_urls')),
    path('api/v1/profiles/', include('apps.users.urls.profile_urls')),
    path('api/v1/venues/', include('apps.venues.urls')),
    path('api/v1/mingles/', include('apps.mingles.urls')),
    path('api/v1/bookings/', include('apps.bookings.urls')),
    path('api/v1/payments/', include('apps.payments.urls')),
    path('api/v1/interactions/', include('apps.interactions.urls')),
    path('api/v1/referrals/', include('apps.referrals.urls')),
    path('api/v1/notifications/', include('apps.notifications.urls')),
    path('api/v1/core/', include('apps.core.urls')),
    path('api/v1/admin/', include('apps.administration.urls')),

    # API Documentation
    path('api/schema/', SpectacularAPIView.as_view(), name='schema'),
    path('api/docs/', SpectacularSwaggerView.as_view(url_name='schema'), name='swagger-ui'),
    path('api/redoc/', SpectacularRedocView.as_view(url_name='schema'), name='redoc'),
]

# Serve media files in development or staging fallback when Cloudflare R2 is not enabled
import os
from django.conf import settings
from django.conf.urls.static import static

if settings.DEBUG:
    urlpatterns += static(settings.MEDIA_URL, document_root=settings.MEDIA_ROOT)
elif not os.environ.get('CLOUDFLARE_R2_ACCESS_KEY_ID'):
    from django.urls import re_path
    from django.views.static import serve

    urlpatterns += [
        re_path(r'^media/(?P<path>.*)$', serve, {'document_root': settings.MEDIA_ROOT}),
    ]

