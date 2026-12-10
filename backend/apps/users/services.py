"""Service layer functions for the users app.

Handles email dispatch for verification codes and account notifications.
"""
import logging
from django.conf import settings
from django.core.mail import send_mail
from django.utils.html import escape

from apps.notifications.email_branding import render_mingler_email

logger = logging.getLogger(__name__)


def send_verification_email(user, code: str) -> bool:
    """Send a 6-digit verification code email to the specified user."""
    subject = 'Verify your mingler account — London'
    display_name = getattr(user, 'profile', None) and user.profile.display_name or 'there'

    plain_message = (
        f"Hi {display_name},\n\n"
        f"Welcome to mingler — The Physical Social Network for London.\n\n"
        f"Your 6-digit email verification code is: {code}\n\n"
        f"This code will expire in 15 minutes.\n\n"
        f"If you did not request this, please ignore this email.\n\n"
        f"Best regards,\n"
        f"The mingler Team\n"
        f"mingler.co.uk"
    )

    body_html = f"""
      <p style="color: #4B5563; line-height: 1.65; font-size: 15px; margin: 0 0 24px;">
        Thank you for joining mingler. Please use the 6-digit verification code below to confirm your email and activate your account:
      </p>
      <div style="background-color: #FBF8F3; border: 1px dashed #D6CFC4; border-radius: 12px; padding: 22px 20px; text-align: center; margin: 0 0 24px;">
        <div style="font-size: 36px; font-weight: 800; letter-spacing: 8px; color: #FF5C62; font-family: monospace;">{escape(code)}</div>
        <div style="color: #7A828E; font-size: 12px; margin-top: 8px;">Valid for 15 minutes</div>
      </div>
      <p style="color: #6B7280; font-size: 13px; line-height: 1.5; margin: 0;">
        If you didn't create an account with mingler, you can safely ignore this email.
      </p>
    """
    html_message = render_mingler_email(
        heading=f"Welcome, {display_name}!",
        body_html=body_html,
        preheader=f"Your mingler verification code is {code}",
    )

    # Always log verification code to server logs for staging & observability
    logger.warning(
        "\n======================================================\n"
        "  [MINGLER VERIFICATION OTP]\n"
        "  Recipient: %s\n"
        "  Code: %s\n"
        "======================================================\n",
        user.email,
        code,
    )

    try:
        send_mail(
            subject=subject,
            message=plain_message,
            from_email=settings.DEFAULT_FROM_EMAIL,
            recipient_list=[user.email],
            html_message=html_message,
            fail_silently=False,
        )
        logger.info('Dispatched verification email to %s', user.email)
        return True
    except Exception as exc:
        logger.error('Failed to send verification email to %s (credentials or SMTP port issue): %s', user.email, exc)
        return False


def send_password_reset_email(user, code: str) -> bool:
    """Send a 6-digit password reset OTP email to the specified user."""
    subject = 'Reset your mingler password — London'
    display_name = getattr(user, 'profile', None) and user.profile.display_name or 'there'

    plain_message = (
        f"Hi {display_name},\n\n"
        f"We received a request to reset the password for your mingler account.\n\n"
        f"Your 6-digit password reset code is: {code}\n\n"
        f"This code will expire in 15 minutes.\n\n"
        f"If you did not request a password reset, please ignore this email. Your password will remain unchanged.\n\n"
        f"Best regards,\n"
        f"The mingler Team\n"
        f"mingler.co.uk"
    )

    body_html = f"""
      <p style="color: #4B5563; line-height: 1.65; font-size: 15px; margin: 0 0 24px;">
        Hello {escape(display_name)}, we received a request to reset your password. Use the 6-digit code below to set a new password:
      </p>
      <div style="background-color: #FBF8F3; border: 1px dashed #D6CFC4; border-radius: 12px; padding: 22px 20px; text-align: center; margin: 0 0 24px;">
        <div style="font-size: 36px; font-weight: 800; letter-spacing: 8px; color: #FF5C62; font-family: monospace;">{escape(code)}</div>
        <div style="color: #7A828E; font-size: 12px; margin-top: 8px;">Valid for 15 minutes</div>
      </div>
      <p style="color: #6B7280; font-size: 13px; line-height: 1.5; margin: 0;">
        If you did not request this password reset, you can safely ignore this email. Your current password remains secure.
      </p>
    """
    html_message = render_mingler_email(
        heading="Password Reset Request",
        body_html=body_html,
        preheader=f"Your mingler password reset code is {code}",
    )

    # Always log reset code to server logs for staging & observability
    logger.warning(
        "\n======================================================\n"
        "  [MINGLER PASSWORD RESET OTP]\n"
        "  Recipient: %s\n"
        "  Code: %s\n"
        "======================================================\n",
        user.email,
        code,
    )

    try:
        send_mail(
            subject=subject,
            message=plain_message,
            from_email=settings.DEFAULT_FROM_EMAIL,
            recipient_list=[user.email],
            html_message=html_message,
            fail_silently=False,
        )
        logger.info('Dispatched password reset email to %s', user.email)
        return True
    except Exception as exc:
        logger.error('Failed to send password reset email to %s (credentials or SMTP port issue): %s', user.email, exc)
        return False
