"""Production settings for Mingler platform (Hostinger VPS + Docker + Caddy).

Extends base settings with:
- Strict SECRET_KEY enforcement & DEBUG=False by default
- Django 5.1 STORAGES (WhiteNoise Brotli/Gzip manifest static files + optional R2 media)
- HTTPS/HSTS/Cookie security behind Caddy reverse proxy
- Internal Docker network hostnames ('backend') + configurable DOMAIN
- Optional Sentry error reporting when SENTRY_DSN is configured
"""
import os

from django.core.exceptions import ImproperlyConfigured

from config.settings.base import *  # noqa: F401,F403

# ──────────────────────────────────────────────
# Security & Core
# ──────────────────────────────────────────────
DEBUG = os.environ.get('DJANGO_DEBUG', 'False').lower() in ('true', '1', 'yes')

SECRET_KEY = os.environ.get('DJANGO_SECRET_KEY', '').strip()
if not SECRET_KEY:
    if DEBUG:
        SECRET_KEY = 'django-insecure-debug-fallback-only'
    else:
        raise ImproperlyConfigured(
            'DJANGO_SECRET_KEY environment variable must be set in production.'
        )

DOMAIN = os.environ.get('DOMAIN', 'mingler.co.uk').strip()
WWW_DOMAIN = os.environ.get('WWW_DOMAIN', f'www.{DOMAIN}').strip()

raw_allowed_hosts = os.environ.get('DJANGO_ALLOWED_HOSTS', '')
ALLOWED_HOSTS = [h.strip() for h in raw_allowed_hosts.split(',') if h.strip()]

# Always allow primary domain, www, internal Docker hostname ('backend'), and local health probes
for required_host in [DOMAIN, WWW_DOMAIN, 'backend', 'localhost', '127.0.0.1']:
    if required_host and required_host not in ALLOWED_HOSTS:
        ALLOWED_HOSTS.append(required_host)

# ──────────────────────────────────────────────
# SSL / HTTPS (Behind Caddy Reverse Proxy)
# ──────────────────────────────────────────────
SECURE_SSL_REDIRECT = os.environ.get('SECURE_SSL_REDIRECT', 'True').lower() in ('true', '1', 'yes')
# Exempt internal container healthchecks from HTTPS redirect
SECURE_REDIRECT_EXEMPT = [r'^health/$']
SECURE_PROXY_SSL_HEADER = ('HTTP_X_FORWARDED_PROTO', 'https')
SESSION_COOKIE_SECURE = True
CSRF_COOKIE_SECURE = True
SESSION_COOKIE_HTTPONLY = True
SESSION_COOKIE_SAMESITE = 'Lax'
CSRF_COOKIE_SAMESITE = 'Lax'

# ──────────────────────────────────────────────
# HSTS (HTTP Strict Transport Security)
# ──────────────────────────────────────────────
SECURE_HSTS_SECONDS = int(os.environ.get('SECURE_HSTS_SECONDS', 31536000))  # 1 year
SECURE_HSTS_INCLUDE_SUBDOMAINS = True
SECURE_HSTS_PRELOAD = True

# ──────────────────────────────────────────────
# Content Security Headers
# ──────────────────────────────────────────────
SECURE_CONTENT_TYPE_NOSNIFF = True
SECURE_BROWSER_XSS_FILTER = True
SECURE_REFERRER_POLICY = 'strict-origin-when-cross-origin'
X_FRAME_OPTIONS = 'DENY'

# ──────────────────────────────────────────────
# Static & Media Files (Django 5.1 STORAGES API + WhiteNoise)
# ──────────────────────────────────────────────
STATIC_URL = '/static/'
STATIC_ROOT = BASE_DIR / 'staticfiles'

# Preserve R2 media storage if configured in base.py, otherwise use FileSystemStorage
default_media_storage = globals().get('STORAGES', {}).get(
    'default',
    {'BACKEND': 'django.core.files.storage.FileSystemStorage'},
)
STORAGES = {
    'default': default_media_storage,
    'staticfiles': {
        'BACKEND': 'whitenoise.storage.CompressedManifestStaticFilesStorage',
    },
}

# ──────────────────────────────────────────────
# CORS & CSRF Trusted Origins
# ──────────────────────────────────────────────
raw_cors = os.environ.get('CORS_ALLOWED_ORIGINS', '')
CORS_ALLOWED_ORIGINS = [origin.strip() for origin in raw_cors.split(',') if origin.strip()]

frontend_url = os.environ.get('FRONTEND_URL', f'https://{DOMAIN}').strip()
for default_cors in [frontend_url, f'https://{DOMAIN}', f'https://{WWW_DOMAIN}']:
    if default_cors and default_cors not in CORS_ALLOWED_ORIGINS:
        CORS_ALLOWED_ORIGINS.append(default_cors)

CORS_ALLOW_CREDENTIALS = True

raw_csrf = os.environ.get('CSRF_TRUSTED_ORIGINS', '')
CSRF_TRUSTED_ORIGINS = [origin.strip() for origin in raw_csrf.split(',') if origin.strip()]

for default_csrf in [frontend_url, f'https://{DOMAIN}', f'https://{WWW_DOMAIN}']:
    if default_csrf and default_csrf.startswith('https://') and default_csrf not in CSRF_TRUSTED_ORIGINS:
        CSRF_TRUSTED_ORIGINS.append(default_csrf)

# ──────────────────────────────────────────────
# Database (PostgreSQL over private Docker 'data' network)
# ──────────────────────────────────────────────
if os.environ.get('DATABASE_URL'):
    try:
        import dj_database_url
        DATABASES['default'] = dj_database_url.config(  # noqa: F405
            conn_max_age=60,
            conn_health_checks=True,
        )
    except ImportError:
        DATABASES['default']['CONN_MAX_AGE'] = 60  # noqa: F405
        DATABASES['default']['CONN_HEALTH_CHECKS'] = True  # noqa: F405
else:
    DATABASES['default']['CONN_MAX_AGE'] = 60  # noqa: F405
    DATABASES['default']['CONN_HEALTH_CHECKS'] = True  # noqa: F405

# ──────────────────────────────────────────────
# Celery / Redis
# ──────────────────────────────────────────────
if os.environ.get('CELERY_TASK_ALWAYS_EAGER', 'False').lower() in ('true', '1') or not os.environ.get('CELERY_BROKER_URL'):
    CELERY_TASK_ALWAYS_EAGER = True
    CELERY_TASK_EAGER_PROPAGATES = True

# ──────────────────────────────────────────────
# Optional Sentry Error Monitoring
# ──────────────────────────────────────────────
SENTRY_DSN = os.environ.get('SENTRY_DSN', '').strip()
if SENTRY_DSN:
    import sentry_sdk
    from sentry_sdk.integrations.celery import CeleryIntegration
    from sentry_sdk.integrations.django import DjangoIntegration

    sentry_sdk.init(
        dsn=SENTRY_DSN,
        integrations=[DjangoIntegration(), CeleryIntegration()],
        traces_sample_rate=float(os.environ.get('SENTRY_TRACES_SAMPLE_RATE', '0.1')),
        send_default_pii=False,
    )
