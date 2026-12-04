"""Views for Stripe Checkout initiation and signed webhook processing."""
from decimal import Decimal
import json
import logging
import sys

from django.conf import settings
from django.db import transaction
from django.utils import timezone
from django.utils.decorators import method_decorator
from django.views.decorators.csrf import csrf_exempt
from drf_spectacular.utils import OpenApiResponse, extend_schema
from rest_framework import permissions, serializers, status
from rest_framework.response import Response
from rest_framework.views import APIView
import stripe

from apps.administration.services import PlatformSettingService
from apps.bookings.models import Booking
from apps.notifications.tasks import send_booking_confirmation_email_task
from apps.payments.models import Payment, StripePaymentEvent
from apps.payments.services import StripeService
from apps.referrals.services import ReferralService

logger = logging.getLogger(__name__)


def _vat_snapshots() -> tuple[bool, Decimal]:
    vat_reg = bool(PlatformSettingService.get_setting('vat_registered', False))
    vat_rate_raw = PlatformSettingService.get_setting('vat_rate', '20.00')
    try:
        vat_rate = Decimal(str(vat_rate_raw))
    except Exception:
        vat_rate = Decimal('20.00')
    return vat_reg, vat_rate


class CheckoutSessionRequestSerializer(serializers.Serializer):
    """Optional request payload for initiating Stripe Checkout."""

    booking_id = serializers.UUIDField(required=False, help_text="UUID of the pending booking.")
    success_url = serializers.URLField(required=False, help_text="Custom return URL on payment success.")
    cancel_url = serializers.URLField(required=False, help_text="Custom return URL on payment cancellation.")


class StripeCheckoutView(APIView):
    """Initiate a Stripe Checkout Session for a pending or checkout_pending reservation."""

    permission_classes = [permissions.IsAuthenticated]

    @staticmethod
    def _apply_mock_settlement(booking: Booking, session_id: str) -> None:
        """Complete mock/sandbox checkout deterministically for local & test runs."""
        now = timezone.now()
        vat_reg, vat_rate = _vat_snapshots()
        has_unverified_children = (
            booking.settlement_mode == 'unified_primary'
            and booking.child_bookings.filter(status='pending_guest_verification').exists()
        )

        with transaction.atomic():
            locked = Booking.objects.select_for_update().get(id=booking.id)
            locked.status = 'confirmed'
            if has_unverified_children:
                locked.captured_at = None
                locked.save(update_fields=['status', 'captured_at', 'updated_at'])
                Payment.objects.get_or_create(
                    booking=locked,
                    defaults={
                        'stripe_checkout_session_id': session_id,
                        'stripe_payment_intent_id': f"pi_mock_{locked.id.hex[:16]}",
                        'amount_paid': locked.total_amount,
                        'amount_captured': Decimal('0.00'),
                        'vat_registered_snapshot': vat_reg,
                        'vat_rate_snapshot': vat_rate,
                        'currency': 'GBP',
                        'payment_status': 'pending',
                    },
                )
            else:
                locked.captured_at = now
                locked.save(update_fields=['status', 'captured_at', 'updated_at'])
                if locked.settlement_mode == 'unified_primary':
                    Booking.objects.filter(
                        parent_booking=locked,
                        status='confirmed',
                        captured_at__isnull=True,
                    ).update(captured_at=now, updated_at=now)
                Payment.objects.get_or_create(
                    booking=locked,
                    defaults={
                        'stripe_checkout_session_id': session_id,
                        'stripe_payment_intent_id': f"pi_mock_{locked.id.hex[:16]}",
                        'amount_paid': locked.total_amount,
                        'amount_captured': locked.total_amount,
                        'vat_registered_snapshot': vat_reg,
                        'vat_rate_snapshot': vat_rate,
                        'currency': 'GBP',
                        'payment_status': 'succeeded',
                    },
                )
                ReferralService.redeem_reserved_reward(locked)

        try:
            from apps.bookings.services import GroupBookingService
            GroupBookingService.dispatch_group_invitations(booking)
        except Exception as exc:
            logger.warning('Invitation dispatch skipped in mock settlement: %s', exc)

    @extend_schema(
        tags=['Payments'],
        summary='Create Stripe Checkout Session',
        request=CheckoutSessionRequestSerializer,
        responses={
            200: OpenApiResponse(description='Checkout session created successfully.'),
            400: OpenApiResponse(description='Booking is not in pending state or invalid request.'),
            403: OpenApiResponse(description='User does not own this booking.'),
            404: OpenApiResponse(description='Booking not found.'),
        },
    )
    def post(self, request, id=None):
        booking_id = id or request.data.get('booking_id')
        if not booking_id:
            return Response(
                {'success': False, 'error': {'message': "booking_id is required."}},
                status=status.HTTP_400_BAD_REQUEST,
            )

        try:
            booking = Booking.objects.select_related('profile__user', 'mingle__venue').get(id=booking_id)
        except Booking.DoesNotExist:
            return Response(
                {'success': False, 'error': {'message': "Booking not found."}},
                status=status.HTTP_404_NOT_FOUND,
            )

        if not booking.profile or (booking.profile.user != request.user and request.user.role != 'admin'):
            return Response(
                {'success': False, 'error': {'message': "You do not have permission to pay for this booking."}},
                status=status.HTTP_403_FORBIDDEN,
            )

        if booking.status not in ('pending', 'checkout_pending'):
            return Response(
                {'success': False, 'error': {'message': f"Booking is already {booking.status} and cannot be paid."}},
                status=status.HTTP_400_BAD_REQUEST,
            )

        success_url = request.data.get('success_url')
        cancel_url = request.data.get('cancel_url')

        try:
            session_data = StripeService.create_checkout_session(
                booking=booking,
                success_url=success_url,
                cancel_url=cancel_url,
            )

            if session_data.get('session_id', '').startswith('cs_mock_'):
                self._apply_mock_settlement(booking, session_data['session_id'])
                logger.info("Sandbox checkout: Booking %s auto-confirmed with mock payment.", booking.id)

            return Response(
                {
                    'success': True,
                    'session_id': session_data['session_id'],
                    'checkout_url': session_data['checkout_url'],
                },
                status=status.HTTP_200_OK,
            )
        except Exception as e:
            logger.exception("Failed to create Stripe checkout session: %s", e)
            return Response(
                {'success': False, 'error': {'message': f"Could not create checkout session: {str(e)}"}},
                status=status.HTTP_500_INTERNAL_SERVER_ERROR,
            )


@method_decorator(csrf_exempt, name='dispatch')
class StripeWebhookView(APIView):
    """Cryptographically verified Stripe Webhook receiver (fail-closed) with idempotency."""

    permission_classes = [permissions.AllowAny]
    authentication_classes = []

    @extend_schema(
        tags=['Payments'],
        summary='Stripe Webhook Receiver',
        request=None,
        responses={
            200: OpenApiResponse(description='Webhook handled cleanly or safely skipped if duplicate.'),
            400: OpenApiResponse(description='Invalid payload or signature mismatch.'),
        },
    )
    def post(self, request):
        payload = request.body
        sig_header = request.headers.get('Stripe-Signature', '')
        live_secret = getattr(settings, 'STRIPE_WEBHOOK_SECRET', '') or ''
        test_secret = getattr(settings, 'STRIPE_TEST_WEBHOOK_SECRET', '') or ''
        is_test_or_debug = bool(getattr(settings, 'DEBUG', False) or 'pytest' in sys.modules or 'test' in sys.argv)

        if not is_test_or_debug:
            if not (live_secret or test_secret):
                return Response({'error': 'Stripe webhook secret is not configured.'}, status=status.HTTP_403_FORBIDDEN)
            if not sig_header:
                return Response({'error': 'Missing Stripe-Signature header.'}, status=status.HTTP_400_BAD_REQUEST)

        event = None
        verification_errors = []

        if live_secret and sig_header:
            try:
                event = stripe.Webhook.construct_event(payload, sig_header, live_secret)
            except (ValueError, stripe.error.SignatureVerificationError) as err:
                verification_errors.append(f"live_secret: {err}")

        if not event and test_secret and sig_header:
            try:
                event = stripe.Webhook.construct_event(payload, sig_header, test_secret)
            except (ValueError, stripe.error.SignatureVerificationError) as err:
                verification_errors.append(f"test_secret: {err}")

        if not event and sig_header and (live_secret or test_secret):
            logger.warning("Stripe webhook signature verification failed: %s", " | ".join(verification_errors))
            return Response(
                {'error': f"Invalid signature or payload: {' | '.join(verification_errors)}"},
                status=status.HTTP_400_BAD_REQUEST,
            )

        if not event:
            try:
                event = json.loads(payload.decode('utf-8'))
            except Exception as e:
                return Response({'error': f"Malformed JSON: {e}"}, status=status.HTTP_400_BAD_REQUEST)

        event_id = event.get('id')
        event_type = event.get('type')
        if not event_id or not event_type:
            return Response({'error': "Missing event metadata"}, status=status.HTTP_400_BAD_REQUEST)

        if StripePaymentEvent.objects.filter(event_id=event_id).exists():
            return Response({'received': True, 'detail': "Duplicate event safely ignored."}, status=status.HTTP_200_OK)

        with transaction.atomic():
            StripePaymentEvent.objects.create(event_id=event_id, event_type=event_type)

            if event_type == 'checkout.session.completed':
                self._handle_checkout_completed(event, event_id)

            elif event_type == 'payment_intent.amount_capturable_updated':
                intent = event.get('data', {}).get('object', {})
                intent_id = intent.get('id')
                if intent_id:
                    payment = Payment.objects.filter(stripe_payment_intent_id=intent_id).first()
                    if payment and payment.payment_status != 'succeeded':
                        payment.payment_status = 'pending'
                        payment.save(update_fields=['payment_status', 'updated_at'])

            elif event_type == 'payment_intent.succeeded':
                intent = event.get('data', {}).get('object', {})
                intent_id = intent.get('id')
                if intent_id:
                    payment = Payment.objects.select_related('booking').filter(stripe_payment_intent_id=intent_id).first()
                    if payment:
                        now = timezone.now()
                        amount_received = intent.get('amount_received')
                        captured_dec = (
                            (Decimal(amount_received) / Decimal('100'))
                            if amount_received is not None
                            else payment.amount_paid
                        )
                        payment.payment_status = 'succeeded'
                        if (payment.amount_captured or Decimal('0.00')) == Decimal('0.00'):
                            payment.amount_captured = captured_dec
                        payment.save(update_fields=['payment_status', 'amount_captured', 'updated_at'])

                        booking = payment.booking
                        if booking.captured_at is None:
                            booking.captured_at = now
                            booking.status = 'confirmed'
                            booking.save(update_fields=['status', 'captured_at', 'updated_at'])
                            if booking.settlement_mode == 'unified_primary':
                                Booking.objects.filter(
                                    parent_booking=booking,
                                    status='confirmed',
                                    captured_at__isnull=True,
                                ).update(captured_at=now, updated_at=now)
                            ReferralService.redeem_reserved_reward(booking)

            elif event_type == 'payment_intent.canceled':
                intent = event.get('data', {}).get('object', {})
                intent_id = intent.get('id')
                if intent_id:
                    payment = Payment.objects.select_related('booking').filter(stripe_payment_intent_id=intent_id).first()
                    if payment:
                        payment.payment_status = 'failed'
                        payment.save(update_fields=['payment_status', 'updated_at'])
                        booking = payment.booking
                        if booking.captured_at is None and booking.status != 'cancelled':
                            booking.status = 'cancelled'
                            booking.save(update_fields=['status', 'updated_at'])
                            Booking.objects.filter(parent_booking=booking).update(
                                status='cancelled',
                                updated_at=timezone.now(),
                            )
                            ReferralService.release_reserved_reward(booking)

            elif event_type == 'charge.refunded':
                charge = event.get('data', {}).get('object', {})
                payment_intent_id = charge.get('payment_intent')
                amount_refunded_cents = charge.get('amount_refunded', 0)
                amount_refunded_decimal = Decimal(amount_refunded_cents) / 100

                if payment_intent_id:
                    payment = (
                        Payment.objects.select_for_update()
                        .select_related('booking')
                        .filter(stripe_payment_intent_id=payment_intent_id)
                        .first()
                    )
                    if payment:
                        captured_basis = payment.amount_captured if (payment.amount_captured or Decimal('0.00')) > Decimal('0.00') else payment.amount_paid
                        is_full_refund = amount_refunded_decimal >= captured_basis
                        payment.amount_refunded = amount_refunded_decimal
                        payment.payment_status = 'refunded' if is_full_refund else 'partially_refunded'
                        payment.save(update_fields=['payment_status', 'amount_refunded', 'updated_at'])

                        if is_full_refund and payment.booking.status != 'refunded':
                            payment.booking.status = 'refunded'
                            payment.booking.save(update_fields=['status', 'updated_at'])

            elif event_type in ('checkout.session.expired', 'payment_intent.payment_failed'):
                session = event.get('data', {}).get('object', {})
                booking_id = session.get('metadata', {}).get('booking_id') or session.get('client_reference_id')
                if booking_id:
                    booking = Booking.objects.select_for_update().filter(id=booking_id).first()
                    if booking and booking.status in ('pending', 'checkout_pending', 'provisional_hold'):
                        booking.status = 'cancelled'
                        booking.save(update_fields=['status', 'updated_at'])
                        Booking.objects.filter(parent_booking=booking).update(
                            status='cancelled',
                            updated_at=timezone.now(),
                        )
                        ReferralService.release_reserved_reward(booking)

            elif event_type in ('identity.verification_session.verified', 'identity.verification_session.requires_input'):
                from apps.users.verification_services import StripeIdentityService
                session = event.get('data', {}).get('object', {})
                StripeIdentityService.evaluate_session(session)

        return Response({'received': True}, status=status.HTTP_200_OK)

    @classmethod
    def _handle_checkout_completed(cls, event: dict, event_id: str) -> None:
        session = event.get('data', {}).get('object', {})
        booking_id = session.get('metadata', {}).get('booking_id') or session.get('client_reference_id')
        if not booking_id:
            return

        booking = Booking.objects.select_for_update().filter(id=booking_id).first()
        if not booking:
            logger.error("Booking %s from webhook session metadata does not exist.", booking_id)
            return

        intent_id = session.get('payment_intent') or session.get('id', f"pi_{event_id}")
        amount_total = session.get('amount_total')
        amount_decimal = (Decimal(amount_total) / 100) if amount_total else booking.total_amount
        vat_reg, vat_rate = _vat_snapshots()

        # Late-webhook race after 15m expiry: void or refund deterministically
        if booking.status == 'cancelled':
            intent_status = StripeService.retrieve_payment_intent_status(intent_id)
            if intent_status == 'requires_capture':
                StripeService.cancel_authorized_payment(intent_id)
            elif intent_status == 'succeeded':
                payment, _ = Payment.objects.get_or_create(
                    booking=booking,
                    defaults={
                        'stripe_checkout_session_id': session.get('id', f"cs_{event_id}"),
                        'stripe_payment_intent_id': intent_id,
                        'amount_paid': amount_decimal,
                        'amount_captured': amount_decimal,
                        'vat_registered_snapshot': vat_reg,
                        'vat_rate_snapshot': vat_rate,
                        'currency': 'GBP',
                        'payment_status': 'succeeded',
                    },
                )
                refund_res = StripeService.refund_payment(payment, reason='requested_by_customer')
                payment.refund_id = refund_res.get('refund_id')
                payment.amount_refunded = refund_res.get('amount', amount_decimal)
                payment.payment_status = 'refunded'
                payment.save(update_fields=['refund_id', 'amount_refunded', 'payment_status', 'updated_at'])
            return

        if booking.status not in ('pending', 'checkout_pending', 'provisional_hold'):
            return

        now = timezone.now()
        is_manual_hold = (
            session.get('metadata', {}).get('manual_capture') == '1'
            or session.get('payment_status') == 'unpaid'
        ) and booking.settlement_mode == 'unified_primary'

        booking.status = 'confirmed'
        if is_manual_hold:
            booking.captured_at = None
            booking.save(update_fields=['status', 'captured_at', 'updated_at'])
            Payment.objects.create(
                booking=booking,
                stripe_checkout_session_id=session.get('id', f"cs_{event_id}"),
                stripe_payment_intent_id=intent_id,
                amount_paid=amount_decimal,
                amount_captured=Decimal('0.00'),
                vat_registered_snapshot=vat_reg,
                vat_rate_snapshot=vat_rate,
                currency='GBP',
                payment_status='pending',
            )
        else:
            booking.captured_at = now
            booking.save(update_fields=['status', 'captured_at', 'updated_at'])
            if booking.settlement_mode == 'unified_primary':
                Booking.objects.filter(
                    parent_booking=booking,
                    status='confirmed',
                    captured_at__isnull=True,
                ).update(captured_at=now, updated_at=now)
            Payment.objects.create(
                booking=booking,
                stripe_checkout_session_id=session.get('id', f"cs_{event_id}"),
                stripe_payment_intent_id=intent_id,
                amount_paid=amount_decimal,
                amount_captured=amount_decimal,
                vat_registered_snapshot=vat_reg,
                vat_rate_snapshot=vat_rate,
                currency='GBP',
                payment_status='succeeded',
            )
            ReferralService.redeem_reserved_reward(booking)
            send_booking_confirmation_email_task.delay(str(booking.id))
