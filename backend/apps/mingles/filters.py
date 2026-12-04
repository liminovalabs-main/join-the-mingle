"""Filters for the Mingles catalog with public-tier privacy guards."""
from django.utils import timezone
import django_filters
from rest_framework import filters

from apps.mingles.models import Mingle


class MingleFilter(django_filters.FilterSet):
    """FilterSet for the Mingle experience catalog."""

    experience_type = django_filters.CharFilter(field_name='experience_type', lookup_expr='iexact')
    area = django_filters.CharFilter(field_name='venue__area', lookup_expr='iexact')
    date_from = django_filters.DateFilter(field_name='event_date', lookup_expr='gte')
    date_to = django_filters.DateFilter(field_name='event_date', lookup_expr='lte')
    price_max = django_filters.NumberFilter(field_name='ticket_price', lookup_expr='lte')
    upcoming_only = django_filters.BooleanFilter(method='filter_upcoming_only')
    is_curated = django_filters.BooleanFilter(field_name='is_curated')
    venue = django_filters.UUIDFilter(field_name='venue_id')

    class Meta:
        model = Mingle
        fields = [
            'experience_type',
            'area',
            'date_from',
            'date_to',
            'price_max',
            'is_curated',
            'venue',
        ]

    def filter_upcoming_only(self, queryset, name, value):
        if value:
            return queryset.filter(event_date__gte=timezone.now().date())
        return queryset


class PublicSafeSearchFilter(filters.SearchFilter):
    """Strips venue-identifying search fields for anonymous callers."""

    def get_search_fields(self, view, request):
        if request.user and request.user.is_authenticated:
            return ['title', 'description', 'venue__name', 'venue__area']
        return ['title', 'description']


class PublicSafeOrderingFilter(filters.OrderingFilter):
    """Strips `start_time` ordering for anonymous callers."""

    def get_valid_fields(self, queryset, view, context={}):
        request = context.get('request')
        if request and request.user and request.user.is_authenticated:
            allowed = ['event_date', 'start_time', 'ticket_price', 'created_at']
        else:
            allowed = ['event_date', 'ticket_price', 'created_at']
        return [(f, f) for f in allowed]
