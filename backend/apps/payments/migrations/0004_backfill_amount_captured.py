from django.db import migrations, models


def backfill_amount_captured(apps, schema_editor):
    Payment = apps.get_model('payments', 'Payment')
    Payment.objects.filter(
        payment_status__in=['succeeded', 'partially_refunded', 'refunded'],
        amount_captured=0,
    ).update(amount_captured=models.F('amount_paid'))


class Migration(migrations.Migration):

    dependencies = [
        ('payments', '0003_payment_amount_captured_payment_vat_rate_snapshot_and_more'),
    ]

    operations = [
        migrations.RunPython(backfill_amount_captured, migrations.RunPython.noop),
    ]
