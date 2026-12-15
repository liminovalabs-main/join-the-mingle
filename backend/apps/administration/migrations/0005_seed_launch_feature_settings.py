"""Seed launch verification gate toggles and Stripe Identity unit fee setting."""
from django.db import migrations


LAUNCH_SETTINGS = [
    (
        'require_identity_verification',
        False,
        'Initial launch setting: Stripe Identity gate off until founders toggle on in Admin Settings.',
    ),
    (
        'require_sms_verification',
        True,
        'First-booking mobile SMS OTP check toggle in Admin Settings.',
    ),
    (
        'stripe_identity_unit_fee',
        '1.50',
        'Unit cost in GBP per completed Stripe Identity verification check for Financial P&L split.',
    ),
]


def seed_launch_settings(apps, schema_editor):
    PlatformSetting = apps.get_model('administration', 'PlatformSetting')
    for key, value, notes in LAUNCH_SETTINGS:
        if not PlatformSetting.objects.filter(key=key).exists():
            PlatformSetting.objects.create(key=key, value=value, notes=notes)


def unseed_launch_settings(apps, schema_editor):
    pass


class Migration(migrations.Migration):

    dependencies = [
        ('administration', '0004_adminauditlog'),
    ]

    operations = [
        migrations.RunPython(seed_launch_settings, unseed_launch_settings),
    ]
