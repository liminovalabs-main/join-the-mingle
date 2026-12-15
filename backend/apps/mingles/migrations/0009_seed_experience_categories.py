"""Seed canonical ExperienceCategory rows matching built-in Mingler categories."""
from django.db import migrations


DEFAULT_CATEGORIES = [
    ('cultural', 'Arts & Culture', 10),
    ('games', 'Games & Trivia', 20),
    ('cooking', 'Cooking Classes', 30),
    ('wine_tasting', 'Wine Tastings', 40),
    ('wellness', 'Wellness', 50),
    ('physical_activities', 'Physical Activities', 60),
    ('cocktails', 'Cocktail Evenings', 70),
    ('dinner', 'Dinner Parties', 80),
    ('brunch', 'Brunches', 90),
    ('other', 'Other', 100),
]


def seed_categories(apps, schema_editor):
    ExperienceCategory = apps.get_model('mingles', 'ExperienceCategory')
    for slug, label, order in DEFAULT_CATEGORIES:
        ExperienceCategory.objects.get_or_create(
            slug=slug,
            defaults={'label': label, 'display_order': order, 'is_active': True},
        )


def unseed_categories(apps, schema_editor):
    pass


class Migration(migrations.Migration):

    dependencies = [
        ('mingles', '0008_experiencecategory_mingle_curated_margin_type_and_more'),
    ]

    operations = [
        migrations.RunPython(seed_categories, unseed_categories),
    ]
