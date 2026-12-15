"""Administration URL patterns."""
from django.urls import path

from apps.administration.operator_views import (
    AdminActionCenterView,
    AdminAnalyticsCohortsView,
    AdminAuditLogListView,
    AdminBookingExtendHoldView,
    AdminBookingListView,
    AdminBookingNoShowView,
    AdminBookingRefundOverrideView,
    AdminCommsLogListView,
    AdminExperienceCategoryView,
    AdminFeedbackListView,
    AdminMingleDuplicateView,
    AdminMingleRosterView,
    AdminPartnerEnquiryDetailView,
    AdminPartnerEnquiryListView,
    AdminReferralGrantView,
    AdminReferralRevokeView,
    AdminSafetyReportDetailView,
    AdminSafetyReportListView,
    AdminSupportEnquiryDetailView,
    AdminSupportEnquiryListView,
    AdminVenueDetailView,
    AdminVenueListCreateView,
)
from apps.administration.views import (
    AdminAnalyticsFinancialsView,
    AdminAnalyticsMinglesView,
    AdminAnalyticsOverviewView,
    AdminAnalyticsPipelineView,
    AdminIdentityReviewListView,
    AdminIdentityReviewResolveView,
    AdminMingleCancelView,
    AdminMingleDetailView,
    AdminMingleListCreateView,
    AdminMingleSMSView,
    AdminReferralsView,
    AdminUserListView,
    AdminUserModerateView,
    MingleApprovalActionView,
    PendingMingleListView,
    PendingVenueListView,
    PlatformCommissionSettingView,
    VenueApprovalActionView,
)

urlpatterns = [
    # Founder Approvals Queue — Venues
    path('approvals/venues/', PendingVenueListView.as_view(), name='admin-approvals-venues-list'),
    path('approvals/venues/<uuid:id>/', VenueApprovalActionView.as_view(), name='admin-approvals-venues-action'),

    # Founder Approvals Queue — Mingles
    path('approvals/mingles/', PendingMingleListView.as_view(), name='admin-approvals-mingles-list'),
    path('approvals/mingles/<uuid:id>/', MingleApprovalActionView.as_view(), name='admin-approvals-mingles-action'),

    # Operator Mingles & Targeted SMS
    path('mingles/', AdminMingleListCreateView.as_view(), name='admin-mingles-list'),
    path('mingles/<uuid:id>/', AdminMingleDetailView.as_view(), name='admin-mingles-detail'),
    path('mingles/<uuid:id>/cancel/', AdminMingleCancelView.as_view(), name='admin-mingles-cancel'),
    path('mingles/<uuid:id>/sms/', AdminMingleSMSView.as_view(), name='admin-mingles-sms'),
    path('mingles/<uuid:id>/roster/', AdminMingleRosterView.as_view(), name='admin-mingles-roster'),
    path('mingles/<uuid:id>/duplicate/', AdminMingleDuplicateView.as_view(), name='admin-mingles-duplicate'),

    # Operator Bookings, 24h Holds, No-Shows & Exception Refunds
    path('bookings/', AdminBookingListView.as_view(), name='admin-bookings-list'),
    path('bookings/<uuid:id>/no-show/', AdminBookingNoShowView.as_view(), name='admin-bookings-no-show'),
    path('bookings/<uuid:id>/refund-override/', AdminBookingRefundOverrideView.as_view(), name='admin-bookings-refund-override'),
    path('bookings/<uuid:id>/extend-hold/', AdminBookingExtendHoldView.as_view(), name='admin-bookings-extend-hold'),

    # Operator Venues & Partnership Enquiries
    path('categories/', AdminExperienceCategoryView.as_view(), name='admin-categories'),
    path('venues/', AdminVenueListCreateView.as_view(), name='admin-venues-list'),
    path('venues/<uuid:id>/', AdminVenueDetailView.as_view(), name='admin-venues-detail'),
    path('partner-enquiries/', AdminPartnerEnquiryListView.as_view(), name='admin-partner-enquiries'),
    path('partner-enquiries/<uuid:id>/', AdminPartnerEnquiryDetailView.as_view(), name='admin-partner-enquiry-detail'),

    # Trust, Safety, Support, Feedback & Comms Logs
    path('safety-reports/', AdminSafetyReportListView.as_view(), name='admin-safety-reports'),
    path('safety-reports/<uuid:id>/', AdminSafetyReportDetailView.as_view(), name='admin-safety-report-detail'),
    path('support-enquiries/', AdminSupportEnquiryListView.as_view(), name='admin-support-enquiries'),
    path('support-enquiries/<uuid:id>/', AdminSupportEnquiryDetailView.as_view(), name='admin-support-enquiry-detail'),
    path('feedback/', AdminFeedbackListView.as_view(), name='admin-feedback-list'),
    path('comms-logs/', AdminCommsLogListView.as_view(), name='admin-comms-logs'),

    # Member Moderation & Identity Reviews
    path('users/', AdminUserListView.as_view(), name='admin-users-list'),
    path('users/<uuid:id>/moderate/', AdminUserModerateView.as_view(), name='admin-users-moderate'),
    path('identity-reviews/', AdminIdentityReviewListView.as_view(), name='admin-identity-reviews'),
    path('identity-reviews/<uuid:id>/resolve/', AdminIdentityReviewResolveView.as_view(), name='admin-identity-review-resolve'),

    # Referrals, Audit Log & Platform Settings
    path('referrals/', AdminReferralsView.as_view(), name='admin-referrals'),
    path('referrals/grant/', AdminReferralGrantView.as_view(), name='admin-referrals-grant'),
    path('referrals/<uuid:id>/revoke/', AdminReferralRevokeView.as_view(), name='admin-referrals-revoke'),
    path('audit-logs/', AdminAuditLogListView.as_view(), name='admin-audit-logs'),
    path('action-center/', AdminActionCenterView.as_view(), name='admin-action-center'),
    path('platform-settings/', PlatformCommissionSettingView.as_view(), name='admin-platform-settings'),
    path('platform-settings/commission/', PlatformCommissionSettingView.as_view(), name='admin-platform-commission'),

    # Read-Only Analytics
    path('analytics/overview/', AdminAnalyticsOverviewView.as_view(), name='admin-analytics-overview'),
    path('analytics/mingles/', AdminAnalyticsMinglesView.as_view(), name='admin-analytics-mingles'),
    path('analytics/pipeline/', AdminAnalyticsPipelineView.as_view(), name='admin-analytics-pipeline'),
    path('analytics/cohorts/', AdminAnalyticsCohortsView.as_view(), name='admin-analytics-cohorts'),
    path('analytics/financials/', AdminAnalyticsFinancialsView.as_view(), name='admin-analytics-financials'),
]
