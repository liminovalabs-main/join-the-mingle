from django.db import migrations


def seed_platform_settings(apps, schema_editor):
    PlatformSetting = apps.get_model('administration', 'PlatformSetting')
    defaults = [
        ('booking_fee', '2.00', 'Initial per-place booking fee in GBP'),
        ('vat_registered', False, 'UK VAT registration status (below £90,000 threshold)'),
        ('vat_rate', '0.00', 'Initial UK VAT rate prior to VAT registration'),
        ('vat_model', 'agent', 'Disclosed agent UK VAT accounting model'),
    ]
    for key, value, notes in defaults:
        if not PlatformSetting.objects.filter(key=key).exists():
            PlatformSetting.objects.create(key=key, value=value, notes=notes)


class Migration(migrations.Migration):

    dependencies = [
        ('administration', '0002_initial'),
    ]

    operations = [
        migrations.RunPython(seed_platform_settings, migrations.RunPython.noop),
    ]
