"""URL configuration for the Interactions app."""
from django.urls import path

from apps.interactions.views import (
    ConnectionCelebrateView,
    ConnectionDisconnectView,
    ConnectionListView,
    ConnectionSharingView,
    FriendListView,
    FriendRequestCreateView,
    FriendRequestRespondView,
    FriendSearchView,
    SafetyReportCreateView,
)

urlpatterns = [
    path('connections/', ConnectionListView.as_view(), name='connection-list'),
    path('connections/<uuid:id>/celebrate/', ConnectionCelebrateView.as_view(), name='connection-celebrate'),
    path('connections/<uuid:id>/disconnect/', ConnectionDisconnectView.as_view(), name='connection-disconnect'),
    path('connections/<uuid:id>/sharing/', ConnectionSharingView.as_view(), name='connection-sharing'),
    path('friends/', FriendListView.as_view(), name='friend-list'),
    path('friends/search/', FriendSearchView.as_view(), name='friend-search'),
    path('friends/request/', FriendRequestCreateView.as_view(), name='friend-request-create'),
    path('friends/requests/<uuid:id>/respond/', FriendRequestRespondView.as_view(), name='friend-request-respond'),
    path('report/', SafetyReportCreateView.as_view(), name='safety-report-create'),
]
