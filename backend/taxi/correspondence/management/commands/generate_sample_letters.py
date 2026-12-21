"""Generate local sample official letters for CEO review. Not for production deploy."""

from __future__ import annotations

from pathlib import Path

from django.contrib.auth import get_user_model
from django.contrib.auth.models import Group
from django.core.management.base import BaseCommand

from correspondence.models import CorrespondenceDocument
from correspondence.services.reference import allocate_reference
from correspondence.services.render import render_pdf, render_word
from correspondence.services.workflow import record_version, transition


SAMPLES = [
    {
        "category": "administration",
        "template_key": "official_administrative_letter",
        "language": "en",
        "subject": "Official administrative correspondence",
        "recipient_name": "Administrative Affairs Office",
        "recipient_address": "Nouakchott, Mauritania",
        "body": "We hereby address this official administrative letter regarding the matter indicated above.",
        "greeting": "Dear Sir or Madam,",
        "closing": "Yours faithfully,",
    },
    {
        "category": "hr",
        "template_key": "employment_certificate",
        "language": "fr",
        "subject": "Certificat de travail",
        "recipient_name": "Direction des Ressources Humaines",
        "recipient_address": "Nouakchott, Mauritanie",
        "body": "Le présent certificat atteste la situation d'emploi de la personne nommée.",
        "greeting": "Madame, Monsieur,",
        "closing": "Veuillez agréer nos salutations distinguées.",
    },
    {
        "category": "government",
        "template_key": "letter_to_ministries",
        "language": "ar",
        "subject": "رسالة رسمية إلى وزارة",
        "recipient_name": "الوزارة المختصة",
        "recipient_address": "نواكشوط، موريتانيا",
        "body": "يشرفنا مخاطبة الوزارة بشأن الموضوع المشار إليه أعلاه.",
        "greeting": "السادة المحترمون،",
        "closing": "وتفضلوا بقبول فائق الاحترام.",
    },
]


class Command(BaseCommand):
    help = "Create sample official letters and write PDF/Word files for local CEO review."

    def add_arguments(self, parser):
        parser.add_argument("--output", default="../../release/correspondence-20261219/samples")

    def handle(self, *args, **options):
        User = get_user_model()
        ceo, _ = User.objects.get_or_create(
            email="ceo-correspondence-sample@local.test",
            defaults={"is_staff": True, "is_superuser": True},
        )
        ceo.is_staff = True
        ceo.is_superuser = True
        ceo.set_password("unused-local-sample")
        ceo.save()
        group, _ = Group.objects.get_or_create(name="CEO")
        ceo.groups.add(group)

        output = Path(options["output"]).resolve()
        output.mkdir(parents=True, exist_ok=True)

        for sample in SAMPLES:
            document = CorrespondenceDocument.objects.create(
                reference=allocate_reference(sample["category"]),
                created_by=ceo,
                department="Administration" if sample["category"] != "hr" else "Human Resources",
                city_name="Nouakchott",
                place_of_issuance="Nouakchott",
                **sample,
            )
            record_version(document, ceo)
            # Samples remain unsigned drafts. NIF and registration stay hidden
            # until the CEO stores the official numbers.
            (output / f"{document.reference}.pdf").write_bytes(render_pdf(document))
            (output / f"{document.reference}.doc").write_bytes(render_word(document))
            self.stdout.write(self.style.SUCCESS(document.reference))
