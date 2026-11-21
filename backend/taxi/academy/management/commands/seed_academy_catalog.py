"""Phase 3 — seed the official 40-course YALA Academy catalog.

Idempotent: keyed on ``catalog_code``; safe to re-run. Creates all 40 courses
across the six official categories with Arabic/French/English metadata.

- Launch wave 1 (``launch_wave=1``): the 12 prioritized launch courses —
  full ar+fr+en titles/descriptions, a 3-module skeleton (orientation video,
  interactive scenario, recap quiz) and starter final-exam questions so the
  certification flow is immediately testable.
- Launch wave 2 (``launch_wave=2``): the remaining 28 courses — metadata only;
  lesson content is authored via the admin surface.

Usage:
    python manage.py seed_academy_catalog            # create/update, keep status
    python manage.py seed_academy_catalog --publish  # also mark courses published

Professional lesson/video content is authored separately — this command seeds
catalog structure and starter material only.
"""

from __future__ import annotations

from django.core.management.base import BaseCommand
from django.db import transaction

from academy.models import Course, CourseModule, Question

# (code, category, wave, audience, title_en, title_ar, title_fr, desc_en, desc_ar, desc_fr)
CATALOG = [
    # ── 1. Driver Excellence & Professional Transportation (D1–D10) ──────────
    ("D1", "driver", 1, "driver",
     "Become a Five-Star Professional Driver",
     "كن سائقًا محترفًا من فئة الخمس نجوم",
     "Devenez un chauffeur professionnel cinq étoiles",
     "Master outstanding customer service, professional behavior, punctuality, and passenger satisfaction.",
     "أتقن خدمة العملاء المتميزة والسلوك المهني والالتزام بالمواعيد ورضا الركاب.",
     "Maîtrisez un service client exceptionnel, le comportement professionnel, la ponctualité et la satisfaction des passagers."),
    ("D2", "driver", 1, "driver",
     "Mastering Mauritanian Roads and Navigation",
     "إتقان الطرق الموريتانية والملاحة",
     "Maîtriser les routes mauritaniennes et la navigation",
     "Learn urban navigation, road signs, traffic regulations, and safe driving techniques.",
     "تعلم الملاحة الحضرية وعلامات الطريق وقواعد المرور وتقنيات القيادة الآمنة.",
     "Apprenez la navigation urbaine, la signalisation, le code de la route et les techniques de conduite sûre."),
    ("D3", "driver", 1, "driver",
     "Road Safety and Accident Prevention",
     "السلامة على الطرق والوقاية من الحوادث",
     "Sécurité routière et prévention des accidents",
     "Develop defensive driving skills, understand road hazards, and respond appropriately to emergencies.",
     "طور مهارات القيادة الدفاعية وافهم مخاطر الطريق وتعامل بشكل صحيح مع حالات الطوارئ.",
     "Développez la conduite défensive, comprenez les dangers de la route et réagissez correctement aux urgences."),
    ("D4", "driver", 1, "driver",
     "Handling Difficult Passengers Professionally",
     "التعامل مع الركاب الصعاب باحترافية",
     "Gérer les passagers difficiles avec professionnalisme",
     "Practice conflict resolution, patience, respectful communication, and passenger management.",
     "تدرب على حل النزاعات والصبر والتواصل المحترم وإدارة الركاب.",
     "Pratiquez la résolution de conflits, la patience, la communication respectueuse et la gestion des passagers."),
    ("D5", "driver", 2, "driver",
     "Smart Driving: Increase Your Earnings",
     "القيادة الذكية: زد دخلك",
     "Conduite intelligente : augmentez vos revenus",
     "Learn efficient trip planning, expense management, fuel savings, and financial discipline.",
     "تعلم تخطيط الرحلات بكفاءة وإدارة المصاريف وتوفير الوقود والانضباط المالي.",
     "Apprenez la planification efficace des trajets, la gestion des dépenses, les économies de carburant et la discipline financière."),
    ("D6", "driver", 2, "driver",
     "Vehicle Maintenance and Daily Safety Inspections",
     "صيانة المركبات وفحوصات السلامة اليومية",
     "Entretien du véhicule et inspections quotidiennes de sécurité",
     "Identify common mechanical issues, perform preventive checks, and keep vehicles roadworthy.",
     "تعرف على الأعطال الميكانيكية الشائعة وقم بالفحوصات الوقائية وحافظ على صلاحية مركبتك للطريق.",
     "Identifiez les pannes mécaniques courantes, effectuez des contrôles préventifs et gardez votre véhicule en état."),
    ("D7", "driver", 2, "driver",
     "Emergency Response and Basic First Aid",
     "الاستجابة للطوارئ والإسعافات الأولية الأساسية",
     "Intervention d'urgence et premiers secours",
     "Learn how to react to accidents, medical emergencies, and dangerous situations.",
     "تعلم كيفية التعامل مع الحوادث والحالات الطبية الطارئة والمواقف الخطيرة.",
     "Apprenez à réagir aux accidents, aux urgences médicales et aux situations dangereuses."),
    ("D8", "driver", 2, "driver",
     "Fraud Prevention and Driver Account Security",
     "منع الاحتيال وأمان حساب السائق",
     "Prévention de la fraude et sécurité du compte chauffeur",
     "Recognize scams, protect personal information, and secure digital payments.",
     "تعرف على عمليات الاحتيال واحمِ معلوماتك الشخصية وأمّن المدفوعات الرقمية.",
     "Reconnaissez les arnaques, protégez vos informations personnelles et sécurisez les paiements numériques."),
    ("D9", "driver", 2, "driver",
     "Professional Ethics and Passenger Privacy",
     "الأخلاقيات المهنية وخصوصية الركاب",
     "Éthique professionnelle et vie privée des passagers",
     "Understand confidentiality, anti-harassment, customer rights, and professional responsibility.",
     "افهم السرية ومكافحة التحرش وحقوق العملاء والمسؤولية المهنية.",
     "Comprenez la confidentialité, la lutte contre le harcèlement, les droits des clients et la responsabilité professionnelle."),
    ("D10", "driver", 2, "driver",
     "From Professional Driver to Business Owner",
     "من سائق محترف إلى صاحب عمل",
     "De chauffeur professionnel à chef d'entreprise",
     "Discover entrepreneurship, financial planning, and opportunities for transportation businesses.",
     "اكتشف ريادة الأعمال والتخطيط المالي وفرص الأعمال في مجال النقل.",
     "Découvrez l'entrepreneuriat, la planification financière et les opportunités dans le transport."),

    # ── 2. Courier & Delivery Professional Training (C1–C6) ──────────────────
    ("C1", "courier", 1, "courier",
     "Become a Five-Star YALA Courier",
     "كن موصل طلبات يالا من فئة الخمس نجوم",
     "Devenez un coursier YALA cinq étoiles",
     "Build excellent delivery habits, professionalism, punctuality, and customer trust.",
     "ابنِ عادات توصيل ممتازة واحترافية والتزامًا بالمواعيد وثقة العملاء.",
     "Développez d'excellentes habitudes de livraison, le professionnalisme, la ponctualité et la confiance des clients."),
    ("C2", "courier", 1, "courier",
     "Fast, Smart, and Safe Deliveries",
     "توصيلات سريعة وذكية وآمنة",
     "Livraisons rapides, intelligentes et sûres",
     "Master route planning, delivery efficiency, and road safety.",
     "أتقن تخطيط المسارات وكفاءة التوصيل والسلامة على الطريق.",
     "Maîtrisez la planification d'itinéraires, l'efficacité des livraisons et la sécurité routière."),
    ("C3", "courier", 2, "courier",
     "Package Handling and Delivery Protection",
     "التعامل مع الطرود وحماية التوصيلات",
     "Manutention des colis et protection des livraisons",
     "Learn secure handling of food, parcels, fragile goods, and sensitive deliveries.",
     "تعلم التعامل الآمن مع الطعام والطرود والبضائع الهشة والتوصيلات الحساسة.",
     "Apprenez la manutention sûre des aliments, colis, marchandises fragiles et livraisons sensibles."),
    ("C4", "courier", 2, "courier",
     "Customer Communication and Successful Deliveries",
     "التواصل مع العملاء والتوصيلات الناجحة",
     "Communication client et livraisons réussies",
     "Practice delivery instructions, arrival updates, and respectful customer interactions.",
     "تدرب على تعليمات التوصيل وتحديثات الوصول والتعامل المحترم مع العملاء.",
     "Pratiquez les instructions de livraison, les mises à jour d'arrivée et les interactions respectueuses."),
    ("C5", "courier", 2, "courier",
     "Delivery Fraud Prevention and Digital Payments",
     "منع الاحتيال في التوصيل والمدفوعات الرقمية",
     "Prévention de la fraude et paiements numériques en livraison",
     "Protect delivery accounts, verify orders, and recognize suspicious transactions.",
     "احمِ حسابات التوصيل وتحقق من الطلبات وتعرف على المعاملات المشبوهة.",
     "Protégez les comptes de livraison, vérifiez les commandes et reconnaissez les transactions suspectes."),
    ("C6", "courier", 2, "courier",
     "Courier Safety and Emergency Awareness",
     "سلامة الموصل والوعي بالطوارئ",
     "Sécurité du coursier et gestion des urgences",
     "Understand bicycle and motorcycle safety, personal protection, and emergency procedures.",
     "افهم سلامة الدراجات الهوائية والنارية والحماية الشخصية وإجراءات الطوارئ.",
     "Comprenez la sécurité à vélo et à moto, la protection personnelle et les procédures d'urgence."),

    # ── 3. Rider Safety & Smart Transportation (R1–R6) ────────────────────────
    ("R1", "rider", 1, "rider",
     "Ride Smart: Your Complete Passenger Safety Guide",
     "اركب بذكاء: دليلك الكامل لسلامة الركاب",
     "Voyagez malin : votre guide complet de sécurité passager",
     "Learn safe ride booking, pickup verification, and personal safety.",
     "تعلم الحجز الآمن للرحلات والتحقق من نقطة الالتقاط والسلامة الشخصية.",
     "Apprenez la réservation sûre, la vérification du point de prise en charge et la sécurité personnelle."),
    ("R2", "rider", 2, "rider",
     "Know Your Driver Before You Ride",
     "اعرف سائقك قبل أن تركب",
     "Connaissez votre chauffeur avant de monter",
     "Understand driver identification, vehicle verification, and safe pickup practices.",
     "افهم التعرف على السائق والتحقق من المركبة وممارسات الالتقاط الآمن.",
     "Comprenez l'identification du chauffeur, la vérification du véhicule et les pratiques de prise en charge sûres."),
    ("R3", "rider", 2, "rider",
     "Protecting Your Payments and Personal Information",
     "حماية مدفوعاتك ومعلوماتك الشخصية",
     "Protégez vos paiements et vos informations personnelles",
     "Learn digital payment security, account protection, and fraud prevention.",
     "تعلم أمان المدفوعات الرقمية وحماية الحساب ومنع الاحتيال.",
     "Apprenez la sécurité des paiements numériques, la protection du compte et la prévention de la fraude."),
    ("R4", "rider", 2, "rider",
     "Travelling Safely with Children and Families",
     "السفر الآمن مع الأطفال والعائلات",
     "Voyager en sécurité avec des enfants et en famille",
     "Understand child safety, appropriate restraints, and responsible transportation.",
     "افهم سلامة الأطفال وأنظمة التثبيت المناسبة والنقل المسؤول.",
     "Comprenez la sécurité des enfants, les dispositifs de retenue adaptés et le transport responsable."),
    ("R5", "rider", 2, "rider",
     "Respectful Passenger Behavior and Communication",
     "سلوك الراكب المحترم والتواصل",
     "Comportement et communication respectueux du passager",
     "Learn passenger responsibilities, mutual respect, and conflict prevention.",
     "تعلم مسؤوليات الراكب والاحترام المتبادل ومنع النزاعات.",
     "Apprenez les responsabilités du passager, le respect mutuel et la prévention des conflits."),
    ("R6", "rider", 2, "rider",
     "Understanding Ride Prices, Receipts, and Complaints",
     "فهم أسعار الرحلات والإيصالات والشكاوى",
     "Comprendre les prix, les reçus et les réclamations",
     "Learn fare transparency, payment records, refunds, and customer support.",
     "تعلم شفافية الأسعار وسجلات الدفع والاستردادات ودعم العملاء.",
     "Apprenez la transparence tarifaire, les reçus de paiement, les remboursements et le support client."),

    # ── 4. Personal Development & Career Success (P1–P6) ──────────────────────
    ("P1", "personal", 2, "all",
     "Powerful Communication and Public Speaking",
     "التواصل الفعال والتحدث أمام الجمهور",
     "Communication efficace et prise de parole en public",
     "Develop confident speaking, active listening, and professional presentation skills.",
     "طور مهارات التحدث بثقة والاستماع الفعال والعرض المهني.",
     "Développez la prise de parole assurée, l'écoute active et les présentations professionnelles."),
    ("P2", "personal", 2, "all",
     "Emotional Intelligence and Self-Control",
     "الذكاء العاطفي وضبط النفس",
     "Intelligence émotionnelle et maîtrise de soi",
     "Learn to manage emotions, handle pressure, and make thoughtful decisions.",
     "تعلم إدارة العواطف والتعامل مع الضغوط واتخاذ قرارات مدروسة.",
     "Apprenez à gérer vos émotions, à gérer la pression et à prendre des décisions réfléchies."),
    ("P3", "personal", 2, "all",
     "Conflict Resolution Without Violence",
     "حل النزاعات دون عنف",
     "Résolution de conflits sans violence",
     "Practice peaceful problem-solving, negotiation, and respectful disagreement.",
     "تدرب على حل المشكلات بسلام والتفاوض والاختلاف باحترام.",
     "Pratiquez la résolution pacifique des problèmes, la négociation et le désaccord respectueux."),
    ("P4", "personal", 2, "all",
     "Leadership, Teamwork, and Responsibility",
     "القيادة والعمل الجماعي والمسؤولية",
     "Leadership, travail d'équipe et responsabilité",
     "Build leadership skills, accountability, cooperation, and decision-making.",
     "ابنِ مهارات القيادة والمساءلة والتعاون واتخاذ القرار.",
     "Développez le leadership, la responsabilité, la coopération et la prise de décision."),
    ("P5", "personal", 1, "all",
     "Customer Service Excellence",
     "التميز في خدمة العملاء",
     "Excellence du service client",
     "Learn to create positive customer experiences and build long-term trust.",
     "تعلم خلق تجارب إيجابية للعملاء وبناء الثقة طويلة الأمد.",
     "Apprenez à créer des expériences client positives et à bâtir une confiance durable."),
    ("P6", "personal", 2, "all",
     "Time Management and Personal Productivity",
     "إدارة الوقت والإنتاجية الشخصية",
     "Gestion du temps et productivité personnelle",
     "Improve organization, discipline, goal-setting, and daily performance.",
     "حسّن التنظيم والانضباط وتحديد الأهداف والأداء اليومي.",
     "Améliorez l'organisation, la discipline, la fixation d'objectifs et la performance quotidienne."),

    # ── 5. Business, Finance & Digital Skills (B1–B6) ──────────────────────────
    ("B1", "business", 1, "all",
     "Financial Literacy: Manage Your Money Wisely",
     "الثقافة المالية: أدر أموالك بحكمة",
     "Littératie financière : gérez votre argent sagement",
     "Understand budgeting, saving, financial planning, and responsible spending.",
     "افهم الميزانية والادخار والتخطيط المالي والإنفاق المسؤول.",
     "Comprenez la budgétisation, l'épargne, la planification financière et les dépenses responsables."),
    ("B2", "business", 2, "all",
     "Starting and Growing a Small Business in Mauritania",
     "إنشاء وتنمية مشروع صغير في موريتانيا",
     "Créer et développer une petite entreprise en Mauritanie",
     "Learn business planning, customer acquisition, pricing, and entrepreneurship.",
     "تعلم تخطيط الأعمال وجذب العملاء والتسعير وريادة الأعمال.",
     "Apprenez la planification d'entreprise, l'acquisition de clients, la tarification et l'entrepreneuriat."),
    ("B3", "business", 2, "all",
     "Digital Skills for Modern Professionals",
     "المهارات الرقمية للمحترفين العصريين",
     "Compétences numériques pour les professionnels modernes",
     "Develop practical smartphone, internet, email, and productivity skills.",
     "طور مهارات عملية في الهاتف الذكي والإنترنت والبريد الإلكتروني والإنتاجية.",
     "Développez des compétences pratiques en smartphone, internet, e-mail et productivité."),
    ("B4", "business", 1, "all",
     "Digital Payments and Financial Security",
     "المدفوعات الرقمية والأمان المالي",
     "Paiements numériques et sécurité financière",
     "Learn secure electronic transactions, mobile payment tools, and fraud awareness.",
     "تعلم المعاملات الإلكترونية الآمنة وأدوات الدفع عبر الهاتف والوعي بالاحتيال.",
     "Apprenez les transactions électroniques sécurisées, les outils de paiement mobile et la vigilance anti-fraude."),
    ("B5", "business", 2, "all",
     "Marketing Yourself and Building Your Reputation",
     "تسويق نفسك وبناء سمعتك",
     "Vous promouvoir et bâtir votre réputation",
     "Learn personal branding, customer trust, and professional communication.",
     "تعلم بناء العلامة الشخصية وثقة العملاء والتواصل المهني.",
     "Apprenez l'image de marque personnelle, la confiance des clients et la communication professionnelle."),
    ("B6", "business", 2, "all",
     "Introduction to Artificial Intelligence and Modern Technology",
     "مقدمة في الذكاء الاصطناعي والتقنيات الحديثة",
     "Introduction à l'intelligence artificielle et aux technologies modernes",
     "Discover practical, responsible uses of AI in everyday work and business.",
     "اكتشف الاستخدامات العملية والمسؤولة للذكاء الاصطناعي في العمل والأعمال اليومية.",
     "Découvrez des usages pratiques et responsables de l'IA dans le travail et les affaires."),

    # ── 6. Society, Culture & Community Responsibility (S1–S6) ────────────────
    ("S1", "society", 1, "all",
     "Mauritanian Hospitality and Professional Values",
     "الضيافة الموريتانية والقيم المهنية",
     "Hospitalité mauritanienne et valeurs professionnelles",
     "Explore cultural respect, hospitality, diversity, and professional conduct.",
     "استكشف احترام الثقافة والضيافة والتنوع والسلوك المهني.",
     "Explorez le respect culturel, l'hospitalité, la diversité et la conduite professionnelle."),
    ("S2", "society", 1, "all",
     "Respect, Inclusion, and Anti-Harassment",
     "الاحترام والشمول ومكافحة التحرش",
     "Respect, inclusion et lutte contre le harcèlement",
     "Promote dignity, equal treatment, and safe professional environments.",
     "عزز الكرامة والمساواة في المعاملة وبيئات العمل الآمنة.",
     "Promouvez la dignité, l'égalité de traitement et des environnements professionnels sûrs."),
    ("S3", "society", 2, "all",
     "Environmental Responsibility and Sustainable Transport",
     "المسؤولية البيئية والنقل المستدام",
     "Responsabilité environnementale et transport durable",
     "Learn fuel efficiency, pollution reduction, and environmentally conscious practices.",
     "تعلم كفاءة الوقود وتقليل التلوث والممارسات الصديقة للبيئة.",
     "Apprenez l'efficacité énergétique, la réduction de la pollution et les pratiques écoresponsables."),
    ("S4", "society", 2, "all",
     "Accessibility and Supporting People with Disabilities",
     "إمكانية الوصول ودعم ذوي الإعاقة",
     "Accessibilité et accompagnement des personnes handicapées",
     "Develop respectful, practical assistance skills for people with different mobility and accessibility needs.",
     "طور مهارات مساعدة عملية ومحترمة للأشخاص ذوي احتياجات التنقل وإمكانية الوصول المختلفة.",
     "Développez des compétences d'assistance respectueuses et pratiques pour les personnes à mobilité réduite."),
    ("S5", "society", 2, "all",
     "Community Safety and Responsible Citizenship",
     "سلامة المجتمع والمواطنة المسؤولة",
     "Sécurité communautaire et citoyenneté responsable",
     "Understand civic responsibility, public safety, and positive community participation.",
     "افهم المسؤولية المدنية والسلامة العامة والمشاركة المجتمعية الإيجابية.",
     "Comprenez la responsabilité civique, la sécurité publique et la participation communautaire positive."),
    ("S6", "society", 2, "all",
     "Confidence, Motivation, and Career Growth",
     "الثقة والتحفيز والنمو المهني",
     "Confiance, motivation et évolution de carrière",
     "Build self-confidence, resilience, and long-term professional goals.",
     "ابنِ الثقة بالنفس والمرونة والأهداف المهنية طويلة الأمد.",
     "Développez la confiance en soi, la résilience et des objectifs professionnels à long terme."),
]

# Wave-1 starter module skeleton — proves the schema (interactive scenario
# module + module quiz + course-level final questions). Real lesson/video
# content is authored through the admin course editor.
WAVE1_MODULES = [
    ("Welcome & Course Orientation", "ترحيب وتوجيه الدورة", "Bienvenue et orientation du cours",
     "video", 10, 1, False),
    ("Real-Life Scenario Challenge", "تحدي السيناريو الواقعي", "Défi de scénario réel",
     "text", 15, 2, True),
    ("Module Quiz & Recap", "اختبار الوحدة والمراجعة", "Quiz du module et récapitulatif",
     "quiz", 10, 3, False),
]

WAVE1_FINAL_QUESTIONS = [
    (
        "What is the most professional response when a customer is unhappy with the service?",
        "ما هو الرد الأكثر احترافية عندما يكون العميل غير راضٍ عن الخدمة؟",
        "Quelle est la réponse la plus professionnelle lorsqu'un client n'est pas satisfait du service ?",
        [
            {"id": "a", "text": "Listen calmly, apologize, and offer a solution",
             "ar": "استمع بهدوء واعتذر وقدم حلاً",
             "fr": "Écouter calmement, s'excuser et proposer une solution"},
            {"id": "b", "text": "Argue that the customer is wrong",
             "ar": "الجدال بأن العميل مخطئ",
             "fr": "Argumenter que le client a tort"},
            {"id": "c", "text": "End the conversation immediately",
             "ar": "إنهاء المحادثة فورًا",
             "fr": "Mettre fin immédiatement à la conversation"},
        ],
        "a",
        "Calm listening and a concrete solution de-escalate most service issues.",
    ),
    (
        "Before starting work, the safest habit is to:",
        "قبل بدء العمل، العادة الأكثر أمانًا هي:",
        "Avant de commencer le travail, l'habitude la plus sûre est de :",
        [
            {"id": "a", "text": "Skip checks to save time",
             "ar": "تخطي الفحوصات لتوفير الوقت",
             "fr": "Ignorer les contrôles pour gagner du temps"},
            {"id": "b", "text": "Do a quick daily safety and equipment check",
             "ar": "إجراء فحص سلامة ومعدات يومي سريع",
             "fr": "Effectuer un contrôle quotidien rapide de sécurité et d'équipement"},
            {"id": "c", "text": "Only check when something breaks",
             "ar": "الفحص فقط عند حدوث عطل",
             "fr": "Ne vérifier que lorsque quelque chose casse"},
        ],
        "b",
        "Daily preventive checks catch problems before they become hazards.",
    ),
    (
        "A message asks you to share your account password to receive a bonus. You should:",
        "تطلب منك رسالة مشاركة كلمة مرور حسابك للحصول على مكافأة. يجب عليك:",
        "Un message vous demande de partager votre mot de passe pour recevoir un bonus. Vous devriez :",
        [
            {"id": "a", "text": "Share it — bonuses require verification",
             "ar": "مشاركته — المكافآت تتطلب التحقق",
             "fr": "Le partager — les bonus nécessitent une vérification"},
            {"id": "b", "text": "Ignore it but keep the message secret",
             "ar": "تجاهلها مع إبقاء الرسالة سرية",
             "fr": "L'ignorer mais garder le message secret"},
            {"id": "c", "text": "Never share passwords; report it as a scam",
             "ar": "لا تشارك كلمات المرور أبدًا؛ أبلغ عنها كاحتيال",
             "fr": "Ne jamais partager les mots de passe ; le signaler comme une arnaque"},
        ],
        "c",
        "YALA never asks for your password. Report suspicious messages immediately.",
    ),
]


# ── Phase 3.5 expansion — wave 3 (SO1-8, L1-8, DI1-8, HR1-8, HE1-8) ──────
# These 40 courses stay DRAFT even under --publish: publication requires
# content review and QA first. Healthcare rows carry a credential notice —
# Academy completion certificates are NOT professional qualifications.
CATALOG_W3 = [
    # ── 7. Sociology & Social Sciences (SO1–SO8) ─────────────────────────
    ("SO1", "sociology", 3, "all",
     "Introduction to Sociology", "مدخل إلى علم الاجتماع", "Introduction à la sociologie",
     "Core concepts: society, socialization, institutions, and social interaction.",
     "المفاهيم الأساسية: المجتمع والتنشئة الاجتماعية والمؤسسات والتفاعل الاجتماعي.",
     "Concepts de base : société, socialisation, institutions et interaction sociale."),
    ("SO2", "sociology", 3, "all",
     "Social Psychology and Human Behavior", "علم النفس الاجتماعي والسلوك البشري", "Psychologie sociale et comportement humain",
     "How individuals think, feel, and act in social contexts and groups.",
     "كيف يفكر الأفراد ويشعرون ويتصرفون في السياقات والجماعات الاجتماعية.",
     "Comment les individus pensent, ressentent et agissent en contexte social."),
    ("SO3", "sociology", 3, "all",
     "Family, Culture, and Society", "الأسرة والثقافة والمجتمع", "Famille, culture et société",
     "Family structures, cultural norms, and their role in shaping society.",
     "بنية الأسرة والأعراف الثقافية ودورها في تشكيل المجتمع.",
     "Structures familiales, normes culturelles et leur rôle dans la société."),
    ("SO4", "sociology", 3, "all",
     "Social Inequality and Community Development", "اللامساواة الاجتماعية وتنمية المجتمع", "Inégalités sociales et développement communautaire",
     "Causes and effects of inequality; strategies for inclusive community development.",
     "أسباب اللامساواة وآثارها واستراتيجيات التنمية المجتمعية الشاملة.",
     "Causes et effets des inégalités ; stratégies de développement communautaire inclusif."),
    ("SO5", "sociology", 3, "all",
     "Gender, Diversity, and Social Inclusion", "النوع الاجتماعي والتنوع والإدماج الاجتماعي", "Genre, diversité et inclusion sociale",
     "Gender equality, diversity, and inclusion in Mauritanian and global contexts.",
     "المساواة بين الجنسين والتنوع والإدماج في السياقين الموريتاني والعالمي.",
     "Égalité des genres, diversité et inclusion aux niveaux mauritanien et mondial."),
    ("SO6", "sociology", 3, "all",
     "Sociology of Education", "سوسيولوجيا التعليم", "Sociologie de l'éducation",
     "How education systems shape opportunity, mobility, and social structure.",
     "كيف تشكل الأنظمة التعليمية الفرص والحراك الاجتماعي والبنية المجتمعية.",
     "Comment les systèmes éducatifs façonnent les opportunités et la mobilité sociale."),
    ("SO7", "sociology", 3, "all",
     "Social Research Methods", "منهجية البحث الاجتماعي", "Méthodes de recherche sociale",
     "Qualitative and quantitative methods for studying social phenomena.",
     "الأساليب النوعية والكمية لدراسة الظواهر الاجتماعية.",
     "Méthodes qualitatives et quantitatives pour étudier les phénomènes sociaux."),
    ("SO8", "sociology", 3, "all",
     "Migration, Urbanization, and Social Change", "الهجرة والتحضر والتغير الاجتماعي", "Migration, urbanisation et changement social",
     "Migration patterns, urban growth, and their impact on societies.",
     "أنماط الهجرة والنمو الحضري وأثرها على المجتمعات.",
     "Migrations, croissance urbaine et leur impact sur les sociétés."),
    # ── 8. Leadership & Public Administration (L1–L8) ────────────────────
    ("L1", "leadership", 3, "all",
     "Foundations of Leadership", "أسس القيادة", "Fondements du leadership",
     "Leadership principles, styles, and the qualities of effective leaders.",
     "مبادئ القيادة وأنماطها وصفات القادة الفاعلين.",
     "Principes, styles de leadership et qualités des leaders efficaces."),
    ("L2", "leadership", 3, "all",
     "Strategic Leadership and Decision-Making", "القيادة الاستراتيجية واتخاذ القرار", "Leadership stratégique et prise de décision",
     "Strategic thinking, planning, and sound decision-making frameworks.",
     "التفكير الاستراتيجي والتخطيط وأطر اتخاذ القرارات السليمة.",
     "Pensée stratégique, planification et cadres de décision."),
    ("L3", "leadership", 3, "all",
     "Public Administration and Governance", "الإدارة العامة والحكم الرشيد", "Administration publique et gouvernance",
     "Public sector management, institutions, and good governance practice.",
     "إدارة القطاع العام والمؤسسات وممارسات الحكم الرشيد.",
     "Gestion du secteur public, institutions et bonne gouvernance."),
    ("L4", "leadership", 3, "all",
     "Project Planning and Management", "تخطيط المشاريع وإدارتها", "Planification et gestion de projet",
     "Project lifecycle: initiation, planning, execution, monitoring, and closure.",
     "دورة حياة المشروع: البدء والتخطيط والتنفيذ والمتابعة والإغلاق.",
     "Cycle de vie du projet : initiation, planification, exécution, suivi, clôture."),
    ("L5", "leadership", 3, "all",
     "Organizational Leadership and Team Building", "القيادة التنظيمية وبناء الفريق", "Leadership organisationnel et cohésion d'équipe",
     "Building, motivating, and leading high-performing teams.",
     "بناء الفرق عالية الأداء وتحفيزها وقيادتها.",
     "Construire, motiver et diriger des équipes performantes."),
    ("L6", "leadership", 3, "all",
     "Professional Communication and Public Speaking", "التواصل المهني وفن الخطابة", "Communication professionnelle et prise de parole",
     "Clear professional writing, presentation, and public speaking skills.",
     "مهارات الكتابة المهنية والعرض والتحدث أمام الجمهور.",
     "Rédaction professionnelle, présentation et prise de parole en public."),
    ("L7", "leadership", 3, "all",
     "Ethics, Accountability, and Transparency", "الأخلاقيات والمساءلة والشفافية", "Éthique, responsabilité et transparence",
     "Ethical leadership, accountability mechanisms, and transparent governance.",
     "القيادة الأخلاقية وآليات المساءلة والحوكمة الشفافة.",
     "Leadership éthique, mécanismes de responsabilité et gouvernance transparente."),
    ("L8", "leadership", 3, "all",
     "Conflict Management and Negotiation", "إدارة النزاعات والتفاوض", "Gestion des conflits et négociation",
     "Resolving workplace conflicts and negotiating win-win outcomes.",
     "حل النزاعات في بيئة العمل والتفاوض للوصول إلى حلول مربحة للجميع.",
     "Résoudre les conflits et négocier des résultats gagnant-gagnant."),
    # ── 9. Diplomacy & International Relations (DI1–DI8) ─────────────────
    ("DI1", "diplomacy", 3, "all",
     "Introduction to Diplomacy", "مدخل إلى الدبلوماسية", "Introduction à la diplomatie",
     "History, functions, and practice of diplomacy in the modern world.",
     "تاريخ الدبلوماسية ووظائفها وممارستها في العالم الحديث.",
     "Histoire, fonctions et pratique de la diplomatie moderne."),
    ("DI2", "diplomacy", 3, "all",
     "International Relations and Global Politics", "العلاقات الدولية والسياسة العالمية", "Relations internationales et politique mondiale",
     "Theories of international relations and the structure of global politics.",
     "نظريات العلاقات الدولية وبنية السياسة العالمية.",
     "Théories des relations internationales et structure de la politique mondiale."),
    ("DI3", "diplomacy", 3, "all",
     "Diplomatic Protocol and Professional Etiquette", "البروتوكول الدبلوماسي وقواعد السلوك المهني", "Protocole diplomatique et étiquette professionnelle",
     "Official protocol, ceremonies, and professional conduct in diplomatic settings.",
     "البروتوكول الرسمي والمراسم والسلوك المهني في المحافل الدبلوماسية.",
     "Protocole officiel, cérémonies et conduite professionnelle en diplomatie."),
    ("DI4", "diplomacy", 3, "all",
     "International Negotiation and Mediation", "التفاوض والوساطة الدولية", "Négociation et médiation internationales",
     "Negotiation techniques and mediation processes in international disputes.",
     "تقنيات التفاوض وعمليات الوساطة في النزاعات الدولية.",
     "Techniques de négociation et processus de médiation dans les différends."),
    ("DI5", "diplomacy", 3, "all",
     "African Diplomacy and Regional Cooperation", "الدبلوماسية الإفريقية والتعاون الإقليمي", "Diplomatie africaine et coopération régionale",
     "The African Union, regional bodies, and cooperation frameworks in Africa.",
     "الاتحاد الإفريقي والهيئات الإقليمية وأطر التعاون في إفريقيا.",
     "Union africaine, organismes régionaux et cadres de coopération en Afrique."),
    ("DI6", "diplomacy", 3, "all",
     "United Nations and International Organizations", "الأمم المتحدة والمنظمات الدولية", "Nations unies et organisations internationales",
     "Structure, agencies, and role of the UN and international organizations.",
     "بنية الأمم المتحدة ووكالاتها ودور المنظمات الدولية.",
     "Structure, agences et rôle de l'ONU et des organisations internationales."),
    ("DI7", "diplomacy", 3, "all",
     "Foreign Policy and International Cooperation", "السياسة الخارجية والتعاون الدولي", "Politique étrangère et coopération internationale",
     "How states formulate foreign policy and build international partnerships.",
     "كيف تصوغ الدول سياساتها الخارجية وتبني الشراكات الدولية.",
     "Formulation de la politique étrangère et partenariats internationaux."),
    ("DI8", "diplomacy", 3, "all",
     "Peacebuilding and Conflict Resolution", "بناء السلام وحل النزاعات", "Consolidation de la paix et résolution des conflits",
     "Post-conflict reconstruction, reconciliation, and sustainable peacebuilding.",
     "إعادة الإعمار بعد النزاعات والمصالحة وبناء السلام المستدام.",
     "Reconstruction post-conflit, réconciliation et paix durable."),
    # ── 10. Human Rights & Humanitarian Studies (HR1–HR8) ────────────────
    ("HR1", "human_rights", 3, "all",
     "Introduction to Human Rights", "مدخل إلى حقوق الإنسان", "Introduction aux droits humains",
     "Foundations, principles, and history of international human rights.",
     "أسس حقوق الإنسان الدولية ومبادئها وتاريخها.",
     "Fondements, principes et histoire des droits humains internationaux."),
    ("HR2", "human_rights", 3, "all",
     "International Human Rights Law", "القانون الدولي لحقوق الإنسان", "Droit international des droits humains",
     "Treaties, mechanisms, and enforcement of international human rights law.",
     "معاهدات حقوق الإنسان الدولية وآلياتها وإنفاذها.",
     "Traités, mécanismes et application du droit international des droits humains."),
    ("HR3", "human_rights", 3, "all",
     "Women's Rights and Gender Equality", "حقوق المرأة والمساواة بين الجنسين", "Droits des femmes et égalité des genres",
     "Legal frameworks and practical strategies for gender equality.",
     "الأطر القانونية والاستراتيجيات العملية للمساواة بين الجنسين.",
     "Cadres juridiques et stratégies pratiques pour l'égalité des genres."),
    ("HR4", "human_rights", 3, "all",
     "Children's Rights and Protection", "حقوق الطفل وحمايته", "Droits et protection de l'enfant",
     "The Convention on the Rights of the Child and child protection practice.",
     "اتفاقية حقوق الطفل وممارسات حماية الطفولة.",
     "Convention relative aux droits de l'enfant et protection de l'enfance."),
    ("HR5", "human_rights", 3, "all",
     "Refugee Rights and Migration Protection", "حقوق اللاجئين وحماية المهاجرين", "Droits des réfugiés et protection des migrants",
     "International protection regimes for refugees, asylum seekers, and migrants.",
     "أنظمة الحماية الدولية للاجئين وطالبي اللجوء والمهاجرين.",
     "Régimes de protection des réfugiés, demandeurs d'asile et migrants."),
    ("HR6", "human_rights", 3, "all",
     "Humanitarian Assistance and Emergency Response", "المساعدة الإنسانية والاستجابة للطوارئ", "Aide humanitaire et réponse d'urgence",
     "Principles and coordination of humanitarian aid in emergencies.",
     "مبادئ العمل الإنساني وتنسيق المساعدة في حالات الطوارئ.",
     "Principes et coordination de l'aide humanitaire en situation d'urgence."),
    ("HR7", "human_rights", 3, "all",
     "International Humanitarian Law", "القانون الدولي الإنساني", "Droit international humanitaire",
     "The laws of armed conflict and protection of civilians and combatants.",
     "قوانين النزاعات المسلحة وحماية المدنيين والمقاتلين.",
     "Droit des conflits armés et protection des civils et des combattants."),
    ("HR8", "human_rights", 3, "all",
     "Human Rights Monitoring and Advocacy", "رصد حقوق الإنسان والمناصرة", "Surveillance des droits humains et plaidoyer",
     "Documentation, reporting, and advocacy techniques for human rights work.",
     "تقنيات التوثيق وإعداد التقارير والمناصرة في مجال حقوق الإنسان.",
     "Documentation, rapports et techniques de plaidoyer pour les droits humains."),
    # ── 11. Healthcare & Professional Caregiving (HE1–HE8) ───────────────
    ("HE1", "healthcare", 3, "all",
     "Introduction to Home Health Aide (HHA) Care", "مدخل إلى رعاية مساعد الصحة المنزلية", "Introduction aux soins à domicile (HHA)",
     "Foundations of safe, dignified home care: daily assistance and observation.",
     "أسس الرعاية المنزلية الآمنة والكريمة: المساعدة اليومية والمراقبة.",
     "Bases de soins à domicile sûrs et dignes : assistance et observation."),
    ("HE2", "healthcare", 3, "all",
     "Personal Care Aide (PCA) Foundations", "أساسيات مساعد الرعاية الشخصية", "Fondamentaux de l'assistant de soins personnels (PCA)",
     "Personal hygiene assistance, mobility support, and client dignity.",
     "المساعدة في النظافة الشخصية ودعم الحركة وكرامة المريض.",
     "Hygiène personnelle, aide à la mobilité et dignité du bénéficiaire."),
    ("HE3", "healthcare", 3, "all",
     "Certified Nursing Assistant (CNA) Exam Preparation", "الإعداد لامتحان مساعد التمريض المعتمد", "Préparation à l'examen d'aide-soignant certifié (CNA)",
     "Exam-focused review of CNA knowledge areas and practice questions.",
     "مراجعة مركزة لمجالات معرفة امتحان مساعد التمريض وأسئلة تدريبية.",
     "Révision ciblée des connaissances CNA et questions d'entraînement."),
    ("HE4", "healthcare", 3, "all",
     "Patient Safety and Infection Prevention", "سلامة المرضى والوقاية من العدوى", "Sécurité des patients et prévention des infections",
     "Hand hygiene, infection control, and safe care environments.",
     "نظافة اليدين ومكافحة العدوى وبيئات الرعاية الآمنة.",
     "Hygiène des mains, contrôle des infections et environnements de soins sûrs."),
    ("HE5", "healthcare", 3, "all",
     "Elderly Care and Support", "رعاية كبار السن ودعمهم", "Soins et soutien aux personnes âgées",
     "Respectful care for older adults: comfort, mobility, and wellbeing.",
     "رعاية محترمة لكبار السن: الراحة والحركة والرفاه.",
     "Soins respectueux des aînés : confort, mobilité et bien-être."),
    ("HE6", "healthcare", 3, "all",
     "Medical Terminology for Healthcare Workers", "المصطلحات الطبية للعاملين الصحيين", "Terminologie médicale pour les soignants",
     "Essential medical vocabulary for caregiving and healthcare settings.",
     "المفردات الطبية الأساسية لبيئات الرعاية الصحية.",
     "Vocabulaire médical essentiel pour les environnements de soins."),
    ("HE7", "healthcare", 3, "all",
     "Healthcare Communication, Ethics, and Patient Rights", "التواصل الصحي والأخلاقيات وحقوق المرضى", "Communication, éthique et droits des patients",
     "Professional communication, confidentiality, and patient rights in care.",
     "التواصل المهني والسرية وحقوق المرضى في الرعاية.",
     "Communication professionnelle, confidentialité et droits des patients."),
    ("HE8", "healthcare", 3, "all",
     "Basic First Aid and Emergency Awareness", "الإسعافات الأولية الأساسية والوعي بالطوارئ", "Premiers secours et sensibilisation aux urgences",
     "Recognizing emergencies and providing basic first aid until help arrives.",
     "التعرف على حالات الطوارئ وتقديم الإسعافات الأولية حتى وصول المساعدة.",
     "Reconnaître les urgences et prodiguer les premiers secours."),
]

# Healthcare completion certificates are NOT professional qualifications.
HEALTHCARE_CREDENTIAL_NOTICE = {
    "en": ("This YALA Academy completion certificate is educational preparation only. "
           "It is not an official professional healthcare qualification, license, or accreditation."),
    "ar": ("شهادة إتمام أكاديمية يالا هذه هي إعداد تعليمي فقط. "
           "وهي ليست مؤهلاً مهنياً صحياً رسمياً أو ترخيصاً أو اعتماداً."),
    "fr": ("Ce certificat de fin de formation de l'Académie YALA est une préparation "
           "éducative uniquement. Il ne constitue ni une qualification professionnelle "
           "de santé officielle, ni une licence, ni une accréditation."),
}


class Command(BaseCommand):
    help = "Seed the official 80-course YALA Academy catalog (Phases 3 + 3.5)."

    def add_arguments(self, parser):
        parser.add_argument(
            "--publish",
            action="store_true",
            help="Mark seeded courses as published (default keeps/creates draft).",
        )

    @transaction.atomic
    def handle(self, *args, **options):
        publish = options["publish"]
        created_courses = updated_courses = 0

        for code, category, wave, audience, t_en, t_ar, t_fr, d_en, d_ar, d_fr in CATALOG + CATALOG_W3:
            defaults = {
                "category": category,
                "launch_wave": wave,
                "audience": audience,
                "title": t_en,
                "description": d_en,
                "title_i18n": {"en": t_en, "ar": t_ar, "fr": t_fr},
                "description_i18n": {"en": d_en, "ar": d_ar, "fr": d_fr},
                "passing_score": 80,
                "exam_duration_minutes": 15 if wave == 1 else 20,
                "randomize_questions": True,
                "validity_months": 12,
            }
            if category == "healthcare":
                defaults["credential_notice_i18n"] = HEALTHCARE_CREDENTIAL_NOTICE
                # CEO decision: healthcare removed from the active catalog —
                # rows are preserved but always seeded as archived.
                defaults["status"] = "archived"
            elif publish and wave != 3:
                defaults["status"] = "published"
            course, created = Course.objects.update_or_create(
                catalog_code=code, defaults=defaults
            )
            created_courses += int(created)
            updated_courses += int(not created)

            if wave == 1:
                self._seed_wave1_content(course)

            # approved_languages is derived from ACTUAL per-language content
            # completeness — a course with no materials is approved in no
            # language, regardless of wave or publish status.
            from academy.services.content_audit import compute_approved_languages

            computed = compute_approved_languages(course)
            if computed != (course.approved_languages or []):
                course.approved_languages = computed
                course.save(update_fields=["approved_languages"])

        all_entries = CATALOG + CATALOG_W3
        self.stdout.write(
            self.style.SUCCESS(
                f"Catalog seeded: {created_courses} created, {updated_courses} updated "
                f"({sum(1 for c in all_entries if c[2] == 1)} launch-wave-1, "
                f"{sum(1 for c in all_entries if c[2] == 2)} wave-2, "
                f"{sum(1 for c in all_entries if c[2] == 3 and c[1] != 'healthcare')} "
                f"wave-3 draft-pending-QA, "
                f"{sum(1 for c in all_entries if c[1] == 'healthcare')} healthcare archived)."
            )
        )

    def _seed_wave1_content(self, course: Course) -> None:
        for i, (m_en, m_ar, m_fr, ctype, minutes, order, interactive) in enumerate(WAVE1_MODULES):
            CourseModule.objects.update_or_create(
                course=course,
                order=order,
                defaults={
                    "title": m_en,
                    "title_i18n": {"en": m_en, "ar": m_ar, "fr": m_fr},
                    "content_type": ctype,
                    "content": (
                        f"Starter module for {course.title}. Replace with produced lesson content."
                    ),
                    "content_i18n": {
                        "en": f"Starter module for {course.title}. Replace with produced lesson content.",
                        "ar": f"وحدة بداية لدورة «{course.title_i18n.get('ar', course.title)}». استبدل بمحتوى الدرس المنتج.",
                        "fr": f"Module de départ pour « {course.title_i18n.get('fr', course.title)} ». Remplacer par le contenu produit.",
                    },
                    "duration_minutes": minutes,
                    "is_interactive": interactive,
                },
            )
        for order, (q_en, q_ar, q_fr, options, correct, explanation) in enumerate(
            WAVE1_FINAL_QUESTIONS, start=1
        ):
            Question.objects.update_or_create(
                course=course,
                order=order,
                module=None,
                defaults={
                    "question_type": "single_choice",
                    "text": q_en,
                    "text_i18n": {"en": q_en, "ar": q_ar, "fr": q_fr},
                    "options": [{"id": o["id"], "text": o["text"]} for o in options],
                    "options_i18n": {
                        "ar": [{"id": o["id"], "text": o["ar"]} for o in options],
                        "fr": [{"id": o["id"], "text": o["fr"]} for o in options],
                    },
                    "correct_answer": correct,
                    "points": 1,
                    "explanation": explanation,
                },
            )
