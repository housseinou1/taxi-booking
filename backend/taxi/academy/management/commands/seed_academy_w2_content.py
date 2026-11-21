"""Seed authored multilingual learning materials for wave-2+ courses.

Content packs are keyed by ``catalog_code``. Idempotent: modules upsert on
``(course, order)``; questions upsert on ``(course, module, order)``.

Currently authored (human-review pending before publication):
    D6 — Vehicle Maintenance and Daily Safety Inspections (2 modules,
         2 module quizzes, 6 exam questions — all in en/ar/fr)

After seeding a pack, run ``seed_academy_catalog`` (or
``academy_content_audit --sync``) so ``approved_languages`` reflects the new
materials — human QA remains the publication gate.
"""

from django.core.management.base import BaseCommand

from academy.models import Course, CourseModule, Question


def _pack(catalog_code, modules, quizzes, exams):
    return {"code": catalog_code, "modules": modules, "quizzes": quizzes, "exams": exams}


CONTENT_PACKS = [
    _pack(
        "D6",
        modules=[
            {
                "order": 1,
                "duration_minutes": 12,
                "title": {
                    "en": "The daily walk-around inspection",
                    "ar": "الفحص اليومي للمركبة قبل العمل",
                    "fr": "L'inspection quotidienne avant le travail",
                },
                "content": {
                    "en": (
                        "Every professional driver in Mauritania should begin the day with a "
                        "five-minute walk-around inspection. Check the four tyres for visible "
                        "damage and correct pressure — desert heat accelerates pressure loss. "
                        "Look under the vehicle for oil or coolant leaks. Test lights, indicators "
                        "and the horn. Verify brake response on the first metres of driving, and "
                        "check engine oil, coolant and windscreen-washer levels weekly. A defect "
                        "found before departure costs minutes; the same defect on the Nouakchott–"
                        "Rosso road can cost a life. Record anything abnormal and report it before "
                        "accepting rides."
                    ),
                    "ar": (
                        "على كل سائق محترف في موريتانيا أن يبدأ يومه بفحص شامل للمركبة يستغرق خمس "
                        "دقائق. افحص الإطارات الأربعة بحثاً عن أي تلف ظاهر وتأكد من ضغط الهواء — "
                        "فحرارة الصحراء تسرّع فقدان الضغط. انظر تحت المركبة بحثاً عن تسريبات الزيت "
                        "أو سائل التبريد. اختبر الأضواء وإشارات الانعطاف والمنبه. تحقق من استجابة "
                        "الفرامل في الأمتار الأولى من القيادة، وراجع مستويات زيت المحرك وسائل "
                        "التبريد وماء المساحات أسبوعياً. عيب يُكتشف قبل الانطلاق يكلّف دقائق؛ "
                        "والعيب نفسه على طريق نواكشوط–روصو قد يكلّف حياة. سجّل أي خلل غير طبيعي "
                        "وأبلغ عنه قبل قبول الرحلات."
                    ),
                    "fr": (
                        "Chaque chauffeur professionnel en Mauritanie devrait commencer sa journée "
                        "par une inspection de cinq minutes autour du véhicule. Vérifiez les quatre "
                        "pneus : dommages visibles et pression correcte — la chaleur du désert "
                        "accélère la perte de pression. Regardez sous le véhicule pour détecter "
                        "des fuites d'huile ou de liquide de refroidissement. Testez les feux, les "
                        "clignotants et le klaxon. Vérifiez la réponse des freins sur les premiers "
                        "mètres, et contrôlez chaque semaine les niveaux d'huile moteur, de "
                        "refroidissement et de lave-glace. Un défaut détecté avant le départ coûte "
                        "quelques minutes ; le même défaut sur la route Nouakchott–Rosso peut coûter "
                        "une vie. Notez toute anomalie et signalez-la avant d'accepter des courses."
                    ),
                },
            },
            {
                "order": 2,
                "duration_minutes": 10,
                "interactive": True,
                "title": {
                    "en": "Deciding when a vehicle is unsafe to drive",
                    "ar": "متى تكون المركبة غير آمنة للقيادة",
                    "fr": "Décider quand un véhicule n'est pas sûr à conduire",
                },
                "content": {
                    "en": (
                        "Not every defect means staying home — but some do. Stop driving "
                        "immediately for: brake pedal sinking to the floor, steering that pulls "
                        "hard or vibrates, any red oil or battery warning light that stays on, "
                        "visible tyre cords or sidewall bulges, overheating gauge in the red, or "
                        "smoke from the engine bay. Scenario: a passenger is waiting, your tyre "
                        "shows a sidewall bulge. The professional answer is always the same — "
                        "cancel or reschedule the ride, explain honestly, and drive only to the "
                        "nearest safe repair point. Your income for one trip is never worth a "
                        "blowout at speed with a customer on board."
                    ),
                    "ar": (
                        "ليس كل عطل يعني البقاء في المنزل — لكن بعض الأعطال تستوجب ذلك. توقف عن "
                        "القيادة فوراً في الحالات التالية: دواسة الفرامل تغوص حتى الأرض، توجيه "
                        "يسحب بقوة أو يهتز، أي ضوء تحذير أحمر للزيت أو البطارية يبقى مضاءً، أسلاك "
                        "الإطار ظاهرة أو انتفاخ في الجدار الجانبي، مؤشر الحرارة في المنطقة الحمراء، "
                        "أو دخان من حجرة المحرك. سيناريو: راكب في الانتظار وإطارك يظهر انتفاخاً في "
                        "الجدار الجانبي. الإجابة المهنية واحدة دائماً — ألغِ الرحلة أو أعد جدولتها، "
                        "واشرح بصدق، ولا تقد إلا إلى أقرب نقطة إصلاح آمنة. دخل رحلة واحدة لا يساوي "
                        "أبداً انفجار إطار بسرعة وعلى متن المركبة عميل."
                    ),
                    "fr": (
                        "Tout défaut n'oblige pas à rester à la maison — mais certains si. Arrêtez "
                        "de conduire immédiatement si : la pédale de frein s'enfonce jusqu'au "
                        "plancher, la direction tire fort ou vibre, un voyant rouge d'huile ou de "
                        "batterie reste allumé, les tringles du pneu sont visibles ou le flanc "
                        "présente une hernie, la jauge de température est dans le rouge, ou de la "
                        "fumée sort du moteur. Scénario : un passager attend et votre pneu montre "
                        "une hernie au flanc. La réponse professionnelle est toujours la même — "
                        "annulez ou reportez la course, expliquez honnêtement, et ne roulez que "
                        "jusqu'au point de réparation sûr le plus proche. Le gain d'une course ne "
                        "vaut jamais un éclatement à vive allure avec un client à bord."
                    ),
                },
            },
        ],
        quizzes=[
            {
                "module_order": 1,
                "order": 1,
                "type": "tf",
                "text": {
                    "en": "A daily five-minute walk-around inspection is enough to catch most safety-critical defects before work.",
                    "ar": "الفحص اليومي للمركبة لمدة خمس دقائق يكفي لاكتشاف معظم العيوب الخطيرة على السلامة قبل العمل.",
                    "fr": "Une inspection quotidienne de cinq minutes suffit à repérer la plupart des défauts critiques avant le travail.",
                },
                "correct": "true",
                "explanation": {
                    "en": "Tyres, leaks, lights and brakes can all be checked in about five minutes.",
                    "ar": "يمكن فحص الإطارات والتسريبات والأضواء والفرامل في حوالي خمس دقائق.",
                    "fr": "Pneus, fuites, feux et freins se contrôlent en cinq minutes environ.",
                },
            },
            {
                "module_order": 2,
                "order": 2,
                "type": "tf",
                "text": {
                    "en": "You may keep driving passengers normally as long as a red warning light only appears briefly.",
                    "ar": "يمكنك الاستمرار في نقل الركاب بشكل طبيعي ما دام ضوء التحذير الأحمر يظهر لفترة قصيرة فقط.",
                    "fr": "On peut continuer à transporter des passagers normalement même si un voyant rouge s'allume brièvement.",
                },
                "correct": "false",
                "explanation": {
                    "en": "A persistent red warning light requires stopping — passenger safety comes first.",
                    "ar": "ضوء التحذير الأحمر المستمر يستوجب التوقف — سلامة الركاب أولاً.",
                    "fr": "Un voyant rouge persistant impose l'arrêt — la sécurité des passagers d'abord.",
                },
            },
        ],
        exams=[
            {
                "order": 1,
                "type": "tf",
                "text": {
                    "en": "Tyre pressure should be checked daily because desert heat accelerates pressure loss.",
                    "ar": "يجب فحص ضغط الإطارات يومياً لأن حرارة الصحراء تسرّع فقدان الضغط.",
                    "fr": "La pression des pneus doit être vérifiée chaque jour car la chaleur du désert accélère les pertes.",
                },
                "correct": "true",
                "explanation": {
                    "en": "Heat expands air and weakens casings — under-inflated tyres overheat and fail.",
                    "ar": "الحرارة تمدد الهواء وتضعف هيكل الإطار — الإطارات منخفضة الضغط تسخن وتتلف.",
                    "fr": "La chaleur dilate l'air et fragilise la carcasse — un pneu sous-gonflé surchauffe et cède.",
                },
            },
            {
                "order": 2,
                "type": "tf",
                "text": {
                    "en": "An oil or coolant leak visible under the parked vehicle can be ignored until the next service.",
                    "ar": "يمكن تجاهل تسريب الزيت أو سائل التبريد الظاهر تحت المركبة حتى الصيانة القادمة.",
                    "fr": "Une fuite d'huile ou de liquide de refroidissement visible sous le véhicule peut attendre le prochain entretien.",
                },
                "correct": "false",
                "explanation": {
                    "en": "Leaks signal failing seals or hoses and can escalate to engine damage or fire.",
                    "ar": "التسريبات تدل على تلف الجوانات أو الخراطيم وقد تتطور إلى عطب في المحرك أو حريق.",
                    "fr": "Une fuite signale un joint ou un flexible défaillant et peut mener à une casse moteur ou un incendie.",
                },
            },
            {
                "order": 3,
                "type": "tf",
                "text": {
                    "en": "If the brake pedal sinks to the floor, you should cancel the ride and stop driving the vehicle.",
                    "ar": "إذا غاصت دواسة الفرامل حتى الأرض، يجب إلغاء الرحلة والتوقف عن قيادة المركبة.",
                    "fr": "Si la pédale de frein s'enfonce jusqu'au plancher, il faut annuler la course et arrêter de conduire.",
                },
                "correct": "true",
                "explanation": {
                    "en": "A sinking pedal indicates hydraulic failure — the vehicle cannot brake safely.",
                    "ar": "دواسة غاطسة تعني عطلاً هيدروليكياً — المركبة لا يمكنها الفرملة بأمان.",
                    "fr": "Une pédale qui s'enfonce indique une défaillance hydraulique — le véhicule ne freine plus sûrement.",
                },
            },
            {
                "order": 4,
                "type": "tf",
                "text": {
                    "en": "A sidewall bulge on a tyre is cosmetic damage and does not affect safety.",
                    "ar": "الانتفاخ في الجدار الجانبي للإطار هو ضرر تجميلي ولا يؤثر على السلامة.",
                    "fr": "Une hernie sur le flanc d'un pneu n'est qu'un défaut esthétique sans danger.",
                },
                "correct": "false",
                "explanation": {
                    "en": "A bulge means the casing has failed — the tyre can blow out at any moment.",
                    "ar": "الانتفاخ يعني تلف هيكل الإطار — قد ينفجر في أي لحظة.",
                    "fr": "Une hernie signifie que la carcasse a cédé — le pneu peut éclater à tout moment.",
                },
            },
            {
                "order": 5,
                "type": "tf",
                "text": {
                    "en": "Brakes should be tested on the first metres of driving, not discovered to be faulty in traffic.",
                    "ar": "يجب اختبار الفرامل في الأمتار الأولى من القيادة، وليس اكتشاف عطلها وسط الزحام.",
                    "fr": "Les freins se testent sur les premiers mètres, pas en pleine circulation.",
                },
                "correct": "true",
                "explanation": {
                    "en": "A gentle first test confirms brake response before joining traffic.",
                    "ar": "اختبار أولي خفيف يؤكد استجابة الفرامل قبل دخول الزحام.",
                    "fr": "Un premier test doux confirme la réponse des freins avant de rejoindre la circulation.",
                },
            },
            {
                "order": 6,
                "type": "tf",
                "text": {
                    "en": "Professional drivers record and report any abnormal defect before accepting rides.",
                    "ar": "يسجل السائقون المحترفون أي خلل غير طبيعي ويبلغون عنه قبل قبول الرحلات.",
                    "fr": "Un chauffeur professionnel note et signale toute anomalie avant d'accepter des courses.",
                },
                "correct": "true",
                "explanation": {
                    "en": "Documenting defects protects the driver, the passenger and the vehicle owner.",
                    "ar": "توثيق العيوب يحمي السائق والراكب ومالك المركبة.",
                    "fr": "Documenter les défauts protège le chauffeur, le passager et le propriétaire du véhicule.",
                },
            },
        ],
    ),
]


class Command(BaseCommand):
    help = "Seed authored trilingual learning materials for wave-2+ courses."

    def handle(self, *args, **options):
        for pack in CONTENT_PACKS:
            course = Course.objects.get(catalog_code=pack["code"])
            module_by_order = {}
            for spec in pack["modules"]:
                module, _ = CourseModule.objects.update_or_create(
                    course=course,
                    order=spec["order"],
                    defaults={
                        "title": spec["title"]["en"],
                        "content": spec["content"]["en"],
                        "title_i18n": spec["title"],
                        "content_i18n": spec["content"],
                        "content_type": "text",
                        "duration_minutes": spec["duration_minutes"],
                        "is_interactive": spec.get("interactive", False),
                    },
                )
                module_by_order[spec["order"]] = module
            for spec in pack["quizzes"]:
                Question.objects.update_or_create(
                    course=course,
                    module=module_by_order[spec["module_order"]],
                    order=spec["order"],
                    defaults={
                        "question_type": spec["type"],
                        "text": spec["text"]["en"],
                        "text_i18n": spec["text"],
                        "options": [],
                        "options_i18n": {},
                        "correct_answer": spec["correct"],
                        "explanation": spec["explanation"]["en"],
                        "explanation_i18n": spec["explanation"],
                    },
                )
            for spec in pack["exams"]:
                Question.objects.update_or_create(
                    course=course,
                    module=None,
                    order=spec["order"],
                    defaults={
                        "question_type": spec["type"],
                        "text": spec["text"]["en"],
                        "text_i18n": spec["text"],
                        "options": [],
                        "options_i18n": {},
                        "correct_answer": spec["correct"],
                        "explanation": spec["explanation"]["en"],
                        "explanation_i18n": spec["explanation"],
                    },
                )
            self.stdout.write(
                f"{pack['code']}: {len(pack['modules'])} modules, "
                f"{len(pack['quizzes'])} module quizzes, {len(pack['exams'])} exam questions."
            )
