"""URL patterns for the Bookings domain."""
from django.urls import path

from apps.bookings.views import (
    AbandonCheckoutView,
    BookingCalendarView,
    BookingCancelView,
    BookingCreateView,
    BookingDetailView,
    GroupCheckoutView,
    InvitationAcceptView,
    InvitationDetailView,
    MyBookingsListView,
)
from apps.payments.views import StripeCheckoutView

urlpatterns = [
    path('', BookingCreateView.as_view(), name='booking-create'),
    path('group-checkout/', GroupCheckoutView.as_view(), name='booking-group-checkout'),
    path('invitations/<str:invite_token>/', InvitationDetailView.as_view(), name='booking-invitation-detail'),
    path('invitations/<str:invite_token>/accept/', InvitationAcceptView.as_view(), name='booking-invitation-accept'),
    path('my-bookings/', MyBookingsListView.as_view(), name='booking-my-list'),
    path('<uuid:id>/', BookingDetailView.as_view(), name='booking-detail'),
    path('<uuid:id>/checkout/', StripeCheckoutView.as_view(), name='booking-checkout'),
    path('<uuid:id>/cancel/', BookingCancelView.as_view(), name='booking-cancel'),
    path('<uuid:id>/abandon-checkout/', AbandonCheckoutView.as_view(), name='booking-abandon-checkout'),
    path('<uuid:id>/calendar/', BookingCalendarView.as_view(), name='booking-calendar'),
]
