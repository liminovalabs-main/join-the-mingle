"""Views for in-app notifications and Twilio SMS status callbacks."""
import logging
from django.conf import settings
from django.shortcuts import get_object_or_404
from django.utils.decorators import method_decorator
from django.views.decorators.csrf import csrf_exempt
from rest_framework import permissions, status
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.notifications.models import Notification, NotificationDeliveryLog
from apps.notifications.serializers import NotificationSerializer
from apps.users.permissions import IsActiveAccount

logger = logging.getLogger(__name__)

PERMANENT_SMS_FAILURE_CODES = {'21211', '21614', '30003', '30005', '30006', '30008'}


class NotificationListView(APIView):
    """List in-app notifications and unread count for the authenticated member."""

    permission_classes = [permissions.IsAuthenticated, IsActiveAccount]

    def get(self, request):
        qs = Notification.objects.filter(recipient=request.user).order_by('-created_at')
        unread_count = qs.filter(is_read=False).count()
        return Response(
            {
                'success': True,
                'unread_count': unread_count,
                'notifications': NotificationSerializer(qs[:50], many=True).data,
            },
            status=status.HTTP_200_OK,
        )


class NotificationReadView(APIView):
    """Mark a single notification as read."""

    permission_classes = [permissions.IsAuthenticated, IsActiveAccount]

    def post(self, request, id):
        notif = get_object_or_404(Notification, id=id, recipient=request.user)
        if not notif.is_read:
            notif.is_read = True
            notif.save(update_fields=['is_read', 'updated_at'])
        return Response({'success': True, 'notification': NotificationSerializer(notif).data})


class NotificationReadAllView(APIView):
    """Mark all notifications for the authenticated member as read."""

    permission_classes = [permissions.IsAuthenticated, IsActiveAccount]

    def post(self, request):
        updated = Notification.objects.filter(recipient=request.user, is_read=False).update(is_read=True)
        return Response({'success': True, 'updated': updated})


@method_decorator(csrf_exempt, name='dispatch')
class TwilioStatusWebhookView(APIView):
    """Receive Twilio SMS delivery callbacks with `X-Twilio-Signature` validation."""

    permission_classes = [permissions.AllowAny]
    authentication_classes = []

    def post(self, request):
        auth_token = getattr(settings, 'TWILIO_AUTH_TOKEN', '') or ''
        signature = request.headers.get('X-Twilio-Signature', '')

        if auth_token:
            from twilio.request_validator import RequestValidator
            validator = RequestValidator(auth_token)
            url = request.build_absolute_uri()
            post_params = request.data.dict() if hasattr(request.data, 'dict') else dict(request.data)
            if not signature or not validator.validate(url, post_params, signature):
                return Response({'error': 'Invalid X-Twilio-Signature.'}, status=status.HTTP_403_FORBIDDEN)

        message_sid = request.data.get('MessageSid', '')
        message_status = (request.data.get('MessageStatus') or '').lower()
        error_code = str(request.data.get('ErrorCode') or '')

        if message_sid:
            log = NotificationDeliveryLog.objects.select_related('user__profile').filter(
                provider_message_id=message_sid
            ).first()
            if log:
                log.status = message_status or log.status
                if error_code:
                    log.error_message = f'Twilio error {error_code}'
                log.save(update_fields=['status', 'error_message', 'updated_at'])

                if (
                    message_status in ('failed', 'undelivered')
                    and error_code in PERMANENT_SMS_FAILURE_CODES
                    and log.user is not None
                    and hasattr(log.user, 'profile')
                ):
                    profile = log.user.profile
                    profile.mobile_verified_at = None
                    profile.save(update_fields=['mobile_verified_at', 'updated_at'])

        return Response({'received': True}, status=status.HTTP_200_OK)
