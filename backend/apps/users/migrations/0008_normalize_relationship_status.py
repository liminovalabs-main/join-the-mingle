from django.db import migrations


def normalize_relationship_status(apps, schema_editor):
    Profile = apps.get_model('users', 'Profile')
    Profile.objects.filter(relationship_status="It's complicated").update(
        relationship_status='Prefer not to say'
    )


class Migration(migrations.Migration):

    dependencies = [
        ('users', '0007_profile_dob_mismatch_count_profile_identity_status_and_more'),
    ]

    operations = [
        migrations.RunPython(normalize_relationship_status, migrations.RunPython.noop),
    ]
