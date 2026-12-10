"""Shared branded HTML email renderer for all Mingler transactional emails.

Ensures every email sent by the platform uses the official client `mingler`
wordmark PNG (lowercase with coral dot on the 'i', no trailing period) and
consistent Digital Atelier colors (#101B2D Deep Navy, #FF5C62 Coral, #FBF8F3 Ivory).
"""
from django.conf import settings
from django.utils.html import escape


DEFAULT_EMAIL_LOGO_URL = 'https://mingler.co.uk/images/brand/mingler-logo-transparent.png'


def get_mingler_logo_url() -> str:
    """Return the public HTTPS URL of the official light-on-navy mingler logo PNG."""
    configured = getattr(settings, 'EMAIL_LOGO_URL', '') or ''
    if configured:
        return configured
    frontend_url = (getattr(settings, 'FRONTEND_URL', '') or '').rstrip('/')
    if frontend_url.startswith('https://') and 'localhost' not in frontend_url:
        return f'{frontend_url}/images/brand/mingler-logo-transparent.png'
    return DEFAULT_EMAIL_LOGO_URL


def render_mingler_email(
    *,
    heading: str,
    body_html: str,
    badge: str = '',
    cta_label: str = '',
    cta_url: str = '',
    preheader: str = '',
) -> str:
    """Wrap email body HTML in the official branded Mingler transactional shell."""
    logo_url = escape(get_mingler_logo_url())
    safe_heading = escape(heading)
    safe_preheader = escape(preheader or heading)

    badge_html = ''
    if badge:
        badge_html = (
            f'<div style="margin-top: 14px;">'
            f'<span style="display: inline-block; background-color: #FF5C62; color: #FFFFFF; '
            f'padding: 5px 14px; border-radius: 9999px; font-size: 11px; font-weight: 700; '
            f'letter-spacing: 1.2px; text-transform: uppercase;">{escape(badge)}</span>'
            f'</div>'
        )

    cta_html = ''
    if cta_label and cta_url:
        cta_html = (
            f'<div style="text-align: center; margin: 28px 0 8px;">'
            f'<a href="{escape(cta_url)}" style="display: inline-block; background-color: #FF5C62; '
            f'color: #FFFFFF; text-decoration: none; padding: 14px 28px; border-radius: 9999px; '
            f'font-size: 15px; font-weight: 700; letter-spacing: 0.2px;">{escape(cta_label)}</a>'
            f'</div>'
        )

    return f"""<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <meta name="color-scheme" content="light dark">
  <meta name="supported-color-schemes" content="light dark">
  <title>{safe_heading}</title>
</head>
<body style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; background-color: #FBF8F3; margin: 0; padding: 32px 12px; color: #101B2D;">
  <div style="display: none; max-height: 0; overflow: hidden; opacity: 0; mso-hide: all;">{safe_preheader}</div>
  <table role="presentation" cellpadding="0" cellspacing="0" width="100%" style="max-width: 540px; margin: 0 auto; background-color: #FFFFFF; border-radius: 16px; overflow: hidden; border: 1px solid #E8E3DA;">
    <tr>
      <td bgcolor="#101B2D" style="background-color: #101B2D; padding: 30px 24px 26px; text-align: center;">
        <a href="https://mingler.co.uk" style="text-decoration: none; display: inline-block;">
          <img
            src="{logo_url}"
            alt="mingler"
            width="136"
            height="47"
            style="display: block; margin: 0 auto; height: 36px; width: auto; border: 0; color: #FBF8F3; font-size: 26px; font-weight: 800; letter-spacing: -0.5px;"
          />
        </a>
        <p style="color: rgba(251,248,243,0.72); margin: 10px 0 0; font-size: 12px; letter-spacing: 0.6px;">
          The Physical Social Network &middot; London
        </p>
        {badge_html}
      </td>
    </tr>
    <tr>
      <td style="padding: 34px 30px 30px; background-color: #FFFFFF;">
        <h2 style="color: #101B2D; margin: 0 0 14px; font-size: 21px; font-weight: 800; line-height: 1.3;">
          {safe_heading}
        </h2>
        {body_html}
        {cta_html}
      </td>
    </tr>
    <tr>
      <td bgcolor="#FAF8F4" style="background-color: #FAF8F4; padding: 18px 24px; text-align: center; border-top: 1px solid #EEEAE2;">
        <p style="color: #7A828E; font-size: 11px; margin: 0; line-height: 1.5;">
          &copy; 2026 mingler &middot; London, UK &middot;
          <a href="https://mingler.co.uk" style="color: #5478A8; text-decoration: none;">mingler.co.uk</a>
        </p>
      </td>
    </tr>
  </table>
</body>
</html>"""


def render_plain_text_as_branded_email(
    *,
    heading: str,
    text_body: str,
    badge: str = '',
    cta_label: str = '',
    cta_url: str = '',
) -> str:
    """Convert a plain-text email body into clean HTML wrapped in the Mingler shell."""
    paragraphs = [p.strip() for p in (text_body or '').strip().split('\n\n') if p.strip()]
    body_parts = []
    for para in paragraphs:
        formatted = escape(para).replace('\n', '<br />')
        body_parts.append(
            f'<p style="color: #374151; line-height: 1.65; font-size: 15px; margin: 0 0 16px;">{formatted}</p>'
        )
    return render_mingler_email(
        heading=heading,
        body_html='\n'.join(body_parts),
        badge=badge,
        cta_label=cta_label,
        cta_url=cta_url,
    )
