"""Official administrative letter templates.

Each template is available in English, French and Arabic. Official city names,
identification codes and the company legal name stay unchanged.
"""

from __future__ import annotations

CATEGORIES = [
    (
        "administration",
        {"en": "General Administration", "fr": "Administration générale", "ar": "الإدارة العامة"},
        "ADM",
    ),
    (
        "hr",
        {"en": "Human Resources", "fr": "Ressources humaines", "ar": "الموارد البشرية"},
        "HR",
    ),
    (
        "finance",
        {
            "en": "Banking and Financial Administration",
            "fr": "Administration bancaire et financière",
            "ar": "الإدارة المصرفية والمالية",
        },
        "FIN",
    ),
    (
        "government",
        {
            "en": "Government and Institutional Correspondence",
            "fr": "Correspondance gouvernementale et institutionnelle",
            "ar": "المراسلات الحكومية والمؤسسية",
        },
        "ADM",
    ),
    (
        "operations",
        {"en": "Operations Management", "fr": "Gestion des opérations", "ar": "إدارة العمليات"},
        "OPS",
    ),
    (
        "custom",
        {"en": "Custom Documents", "fr": "Documents personnalisés", "ar": "مستندات مخصصة"},
        "ADM",
    ),
]

CATEGORY_PREFIX = {key: prefix for key, _labels, prefix in CATEGORIES}


# Internal records can be issued without NIF / company registration.
# Official external, banking, tax, licensing and third-party certificates require both numbers.
INTERNAL_TEMPLATES_WITHOUT_IDENTIFIERS = {
    "internal_memorandum",
    "meeting_minutes",
    "operational_instruction",
    "incident_report",
}


def _tpl(key, category, names, subjects, bodies):
    return {
        "key": key,
        "category": category,
        "prefix": CATEGORY_PREFIX[category],
        "names": names,
        "subjects": subjects,
        "bodies": bodies,
        "ceo_required": category in {"finance", "government", "operations"}
        or key
        in {
            "power_of_attorney",
            "delegation_of_authority",
            "termination_letter",
            "city_manager_appointment",
        },
        "requires_company_identifiers": key not in INTERNAL_TEMPLATES_WITHOUT_IDENTIFIERS,
    }


def _body(en, fr, ar):
    return {"en": en, "fr": fr, "ar": ar}


TEMPLATES = [
    _tpl(
        "official_administrative_letter",
        "administration",
        _body("Official administrative letter", "Lettre administrative officielle", "رسالة إدارية رسمية"),
        _body("Official administrative correspondence", "Correspondance administrative officielle", "مراسلة إدارية رسمية"),
        _body(
            "We hereby address this official administrative letter regarding the matter indicated above.",
            "Nous vous adressons la présente lettre administrative officielle concernant l'objet indiqué ci-dessus.",
            "نتقدم بهذه الرسالة الإدارية الرسمية بشأن الموضوع المشار إليه أعلاه.",
        ),
    ),
    _tpl("request_letter", "administration", _body("Request letter", "Lettre de demande", "رسالة طلب"), _body("Formal request", "Demande formelle", "طلب رسمي"), _body("We respectfully submit the following request.", "Nous soumettons respectueusement la demande suivante.", "نتقدم باحترام بالطلب التالي.")),
    _tpl("invitation_letter", "administration", _body("Invitation letter", "Lettre d'invitation", "رسالة دعوة"), _body("Official invitation", "Invitation officielle", "دعوة رسمية"), _body("We have the honour to invite you to the event described below.", "Nous avons l'honneur de vous inviter à l'événement décrit ci-dessous.", "يشرفنا دعوتكم إلى الحدث الموضح أدناه.")),
    _tpl("authorization_letter", "administration", _body("Authorization letter", "Lettre d'autorisation", "رسالة تفويض"), _body("Authorization", "Autorisation", "تفويض"), _body("This letter confirms the authorization described herein.", "La présente lettre confirme l'autorisation décrite ci-après.", "تؤكد هذه الرسالة التفويض الموضح أدناه.")),
    _tpl("power_of_attorney", "administration", _body("Power of attorney", "Procuration", "توكيل"), _body("Power of attorney", "Procuration", "توكيل"), _body("The company hereby grants the powers described in this instrument.", "La société confère par les présentes les pouvoirs décrits dans cet acte.", "تمنح الشركة بموجب هذه الوثيقة الصلاحيات الموضحة فيها.")),
    _tpl("official_notification", "administration", _body("Official notification", "Notification officielle", "إشعار رسمي"), _body("Official notification", "Notification officielle", "إشعار رسمي"), _body("Please take official notice of the following.", "Veuillez prendre officiellement connaissance de ce qui suit.", "يرجى الإحاطة رسمياً بما يلي.")),
    _tpl("internal_memorandum", "administration", _body("Internal memorandum", "Note interne", "مذكرة داخلية"), _body("Internal memorandum", "Note de service", "مذكرة داخلية"), _body("This internal memorandum is issued for the information and action of the addressees.", "La présente note interne est émise pour information et suite à donner.", "تصدر هذه المذكرة الداخلية لإحاطة المعنيين واتخاذ اللازم.")),
    _tpl("administrative_circular", "administration", _body("Administrative circular", "Circulaire administrative", "تعميم إداري"), _body("Administrative circular", "Circulaire administrative", "تعميم إداري"), _body("This circular sets out the administrative instruction below.", "La présente circulaire énonce l'instruction administrative ci-dessous.", "يحدد هذا التعميم التعليمات الإدارية التالية.")),
    _tpl("official_announcement", "administration", _body("Official announcement", "Annonce officielle", "إعلان رسمي"), _body("Official announcement", "Annonce officielle", "إعلان رسمي"), _body("The company announces the following.", "La société annonce ce qui suit.", "تعلن الشركة ما يلي.")),
    _tpl("meeting_invitation", "administration", _body("Meeting invitation", "Invitation à une réunion", "دعوة لاجتماع"), _body("Meeting invitation", "Invitation à une réunion", "دعوة لاجتماع"), _body("You are invited to attend the meeting described below.", "Vous êtes invité à la réunion décrite ci-dessous.", "أنتم مدعوون لحضور الاجتماع الموضح أدناه.")),
    _tpl("meeting_minutes", "administration", _body("Meeting minutes", "Procès-verbal de réunion", "محضر اجتماع"), _body("Meeting minutes", "Procès-verbal", "محضر اجتماع"), _body("The following minutes record the proceedings of the meeting.", "Le présent procès-verbal consigne le déroulement de la réunion.", "يسجل هذا المحضر وقائع الاجتماع.")),
    _tpl("appointment_letter", "administration", _body("Appointment letter", "Lettre de nomination", "رسالة تعيين"), _body("Appointment", "Nomination", "تعيين"), _body("The company hereby confirms the appointment described below.", "La société confirme par la présente la nomination décrite ci-dessous.", "تؤكد الشركة بموجب هذه الرسالة التعيين الموضح أدناه.")),
    _tpl("delegation_of_authority", "administration", _body("Delegation of authority", "Délégation de pouvoir", "تفويض صلاحيات"), _body("Delegation of authority", "Délégation de pouvoir", "تفويض صلاحيات"), _body("Authority is hereby delegated as specified in this letter.", "Le pouvoir est délégué conformément à la présente lettre.", "تُفوَّض الصلاحيات وفقاً لما ورد في هذه الرسالة.")),
    _tpl("mission_order", "administration", _body("Mission order", "Ordre de mission", "أمر مهمة"), _body("Mission order", "Ordre de mission", "أمر مهمة"), _body("The bearer is authorized to carry out the mission described below.", "Le porteur est autorisé à effectuer la mission décrite ci-dessous.", "يُرخَّص لحامل هذا الأمر بتنفيذ المهمة الموضحة أدناه.")),
    _tpl("certificate_attestation", "administration", _body("Certificate and attestation", "Certificat et attestation", "شهادة وإفادة"), _body("Certificate / attestation", "Certificat / attestation", "شهادة / إفادة"), _body("The company certifies the facts stated in this document.", "La société atteste les faits énoncés dans le présent document.", "تشهد الشركة بالوقائع الواردة في هذه الوثيقة.")),
    _tpl("complaint_letter", "administration", _body("Complaint letter", "Lettre de réclamation", "رسالة شكوى"), _body("Formal complaint", "Réclamation formelle", "شكوى رسمية"), _body("We submit the following formal complaint.", "Nous déposons la réclamation formelle suivante.", "نتقدم بالشكوى الرسمية التالية.")),
    _tpl("response_to_correspondence", "administration", _body("Response to correspondence", "Réponse à une correspondance", "رد على مراسلة"), _body("Response to your correspondence", "Réponse à votre correspondance", "رد على مراسلتكم"), _body("We acknowledge your correspondence and respond as follows.", "Nous accusons réception de votre correspondance et y répondons comme suit.", "نؤكد استلام مراسلتكم ونرد عليها كما يلي.")),
    _tpl("acknowledgment_of_receipt", "administration", _body("Acknowledgment of receipt", "Accusé de réception", "إشعار بالاستلام"), _body("Acknowledgment of receipt", "Accusé de réception", "إشعار بالاستلام"), _body("We acknowledge receipt of the correspondence or documents listed below.", "Nous accusons réception de la correspondance ou des documents indiqués ci-dessous.", "نؤكد استلام المراسلة أو الوثائق المذكورة أدناه.")),
    _tpl("partnership_proposal", "administration", _body("Partnership proposal", "Proposition de partenariat", "اقتراح شراكة"), _body("Partnership proposal", "Proposition de partenariat", "اقتراح شراكة"), _body("We present the following partnership proposal.", "Nous présentons la proposition de partenariat suivante.", "نقدم اقتراح الشراكة التالي.")),
    _tpl("employment_certificate", "hr", _body("Employment certificate", "Certificat de travail", "شهادة عمل"), _body("Employment certificate", "Certificat de travail", "شهادة عمل"), _body("This certifies the employment status of the person named herein.", "Le présent certificat atteste la situation d'emploi de la personne nommée.", "تشهد هذه الوثيقة بوضع العمل للشخص المذكور.")),
    _tpl("work_certificate", "hr", _body("Work certificate", "Attestation de travail", "شهادة عمل"), _body("Work certificate", "Attestation de travail", "شهادة عمل"), _body("This work certificate is issued upon request.", "La présente attestation de travail est délivrée à la demande de l'intéressé.", "تصدر شهادة العمل هذه بناءً على الطلب.")),
    _tpl("salary_certificate", "hr", _body("Salary certificate", "Attestation de salaire", "شهادة راتب"), _body("Salary certificate", "Attestation de salaire", "شهادة راتب"), _body("This certificate confirms the salary information authorized for disclosure.", "La présente attestation confirme les informations salariales autorisées à être communiquées.", "تؤكد هذه الشهادة معلومات الراتب المصرح بالإفصاح عنها.")),
    _tpl("employment_offer", "hr", _body("Employment offer", "Offre d'emploi", "عرض عمل"), _body("Employment offer", "Offre d'emploi", "عرض عمل"), _body("We are pleased to offer employment under the terms set out below.", "Nous avons le plaisir de vous proposer un emploi aux conditions ci-dessous.", "يسعدنا أن نعرض عليكم العمل وفق الشروط الواردة أدناه.")),
    _tpl("employment_contract", "hr", _body("Employment contract", "Contrat de travail", "عقد عمل"), _body("Employment contract", "Contrat de travail", "عقد عمل"), _body("This employment contract records the agreed terms of engagement.", "Le présent contrat de travail consigne les conditions d'engagement convenues.", "يسجل عقد العمل هذا شروط التوظيف المتفق عليها.")),
    _tpl("recruitment_acceptance", "hr", _body("Recruitment acceptance letter", "Lettre d'acceptation de recrutement", "رسالة قبول توظيف"), _body("Recruitment acceptance", "Acceptation de recrutement", "قبول التوظيف"), _body("We are pleased to confirm acceptance of the candidacy.", "Nous avons le plaisir de confirmer l'acceptation de la candidature.", "يسعدنا تأكيد قبول الترشيح.")),
    _tpl("recruitment_rejection", "hr", _body("Recruitment rejection letter", "Lettre de refus de candidature", "رسالة رفض توظيف"), _body("Recruitment decision", "Décision de recrutement", "قرار التوظيف"), _body("After careful review, we regret to inform you of the following decision.", "Après examen, nous avons le regret de vous informer de la décision suivante.", "بعد المراجعة، نأسف لإبلاغكم بالقرار التالي.")),
    _tpl("promotion_letter", "hr", _body("Promotion letter", "Lettre de promotion", "رسالة ترقية"), _body("Promotion", "Promotion", "ترقية"), _body("The company confirms the promotion described below.", "La société confirme la promotion décrite ci-dessous.", "تؤكد الشركة الترقية الموضحة أدناه.")),
    _tpl("transfer_letter", "hr", _body("Transfer letter", "Lettre de mutation", "رسالة نقل"), _body("Transfer", "Mutation", "نقل"), _body("The company confirms the transfer described below.", "La société confirme la mutation décrite ci-dessous.", "تؤكد الشركة النقل الموضح أدناه.")),
    _tpl("leave_approval", "hr", _body("Leave approval letter", "Lettre d'approbation de congé", "رسالة الموافقة على الإجازة"), _body("Leave approval", "Approbation de congé", "الموافقة على الإجازة"), _body("The requested leave is approved as specified below.", "Le congé demandé est approuvé selon les modalités ci-dessous.", "تمت الموافقة على الإجازة المطلوبة وفق ما يلي.")),
    _tpl("warning_letter", "hr", _body("Warning letter", "Lettre d'avertissement", "رسالة إنذار"), _body("Warning", "Avertissement", "إنذار"), _body("This letter constitutes a formal warning.", "La présente lettre constitue un avertissement formel.", "تشكل هذه الرسالة إنذاراً رسمياً.")),
    _tpl("disciplinary_notice", "hr", _body("Disciplinary notice", "Notification disciplinaire", "إشعار تأديبي"), _body("Disciplinary notice", "Notification disciplinaire", "إشعار تأديبي"), _body("This disciplinary notice is issued in accordance with company procedure.", "La présente notification disciplinaire est émise conformément à la procédure de la société.", "يصدر هذا الإشعار التأديبي وفقاً لإجراءات الشركة.")),
    _tpl("suspension_letter", "hr", _body("Suspension letter", "Lettre de suspension", "رسالة إيقاف"), _body("Suspension", "Suspension", "إيقاف"), _body("The company notifies the suspension described below.", "La société notifie la suspension décrite ci-dessous.", "تخطر الشركة بالإيقاف الموضح أدناه.")),
    _tpl("termination_letter", "hr", _body("Termination letter", "Lettre de licenciement", "رسالة إنهاء خدمة"), _body("Termination of employment", "Fin de contrat", "إنهاء الخدمة"), _body("The company notifies the termination of employment described below.", "La société notifie la fin de contrat décrite ci-dessous.", "تخطر الشركة بإنهاء الخدمة الموضح أدناه.")),
    _tpl("resignation_acknowledgment", "hr", _body("Resignation acknowledgment", "Accusé de réception de démission", "إشعار باستلام الاستقالة"), _body("Acknowledgment of resignation", "Accusé de réception de démission", "إشعار باستلام الاستقالة"), _body("We acknowledge receipt of the resignation letter.", "Nous accusons réception de la lettre de démission.", "نؤكد استلام رسالة الاستقالة.")),
    _tpl("training_certificate", "hr", _body("Training certificate", "Certificat de formation", "شهادة تدريب"), _body("Training certificate", "Certificat de formation", "شهادة تدريب"), _body("This certifies successful completion of the training described below.", "Le présent certificat atteste la réussite de la formation décrite ci-dessous.", "تشهد هذه الوثيقة بإتمام التدريب الموضح أدناه.")),
    _tpl("internship_certificate", "hr", _body("Internship certificate", "Certificat de stage", "شهادة تدريب عملي"), _body("Internship certificate", "Certificat de stage", "شهادة تدريب عملي"), _body("This certifies the internship completed with the company.", "Le présent certificat atteste le stage effectué au sein de la société.", "تشهد هذه الوثيقة بالتدريب العملي المنجز لدى الشركة.")),
    _tpl("experience_certificate", "hr", _body("Experience certificate", "Certificat d'expérience", "شهادة خبرة"), _body("Experience certificate", "Certificat d'expérience", "شهادة خبرة"), _body("This certifies the professional experience described below.", "Le présent certificat atteste l'expérience professionnelle décrite ci-dessous.", "تشهد هذه الوثيقة بالخبرة المهنية الموضحة أدناه.")),
    _tpl("letter_of_recommendation", "hr", _body("Letter of recommendation", "Lettre de recommandation", "رسالة توصية"), _body("Letter of recommendation", "Lettre de recommandation", "رسالة توصية"), _body("We recommend the person named herein as described below.", "Nous recommandons la personne nommée selon les éléments ci-dessous.", "نوصي بالشخص المذكور وفق ما يلي.")),
    _tpl("bank_account_opening", "finance", _body("Business bank account opening request", "Demande d'ouverture de compte bancaire", "طلب فتح حساب مصرفي"), _body("Request to open a business bank account", "Demande d'ouverture de compte professionnel", "طلب فتح حساب مصرفي للأعمال"), _body("We request the opening of a business bank account under the details below.", "Nous sollicitons l'ouverture d'un compte bancaire professionnel selon les éléments ci-dessous.", "نطلب فتح حساب مصرفي للأعمال وفق البيانات أدناه.")),
    _tpl("banking_authorization", "finance", _body("Banking authorization letter", "Lettre d'autorisation bancaire", "رسالة تفويض مصرفي"), _body("Banking authorization", "Autorisation bancaire", "تفويض مصرفي"), _body("This letter authorizes the banking operations described below.", "La présente lettre autorise les opérations bancaires décrites ci-dessous.", "تفوّض هذه الرسالة العمليات المصرفية الموضحة أدناه.")),
    _tpl("payment_confirmation", "finance", _body("Payment confirmation letter", "Lettre de confirmation de paiement", "رسالة تأكيد دفع"), _body("Payment confirmation", "Confirmation de paiement", "تأكيد الدفع"), _body("We confirm the payment described below.", "Nous confirmons le paiement décrit ci-dessous.", "نؤكد الدفع الموضح أدناه.")),
    _tpl("payment_request", "finance", _body("Payment request letter", "Lettre de demande de paiement", "رسالة طلب دفع"), _body("Payment request", "Demande de paiement", "طلب دفع"), _body("We request settlement of the amount described below.", "Nous demandons le règlement du montant décrit ci-dessous.", "نطلب تسوية المبلغ الموضح أدناه.")),
    _tpl("financial_acknowledgment", "finance", _body("Financial acknowledgment", "Accusé de réception financier", "إقرار مالي"), _body("Financial acknowledgment", "Accusé de réception financier", "إقرار مالي"), _body("We acknowledge the financial document or payment described below.", "Nous accusons réception du document ou du paiement décrit ci-dessous.", "نؤكد استلام الوثيقة أو الدفعة الموضحة أدناه.")),
    _tpl("bank_transfer_request", "finance", _body("Bank transfer request", "Demande de virement bancaire", "طلب تحويل مصرفي"), _body("Bank transfer request", "Demande de virement", "طلب تحويل مصرفي"), _body("Please execute the bank transfer described below.", "Veuillez exécuter le virement décrit ci-dessous.", "يرجى تنفيذ التحويل المصرفي الموضح أدناه.")),
    _tpl("supplier_payment", "finance", _body("Supplier payment correspondence", "Correspondance de paiement fournisseur", "مراسلة دفع مورد"), _body("Supplier payment", "Paiement fournisseur", "دفع مورد"), _body("This correspondence concerns the supplier payment described below.", "La présente correspondance concerne le paiement fournisseur décrit ci-dessous.", "تتعلق هذه المراسلة بدفع المورد الموضح أدناه.")),
    _tpl("banking_services_request", "finance", _body("Request for banking services", "Demande de services bancaires", "طلب خدمات مصرفية"), _body("Request for banking services", "Demande de services bancaires", "طلب خدمات مصرفية"), _body("We request the banking services described below.", "Nous sollicitons les services bancaires décrits ci-dessous.", "نطلب الخدمات المصرفية الموضحة أدناه.")),
    _tpl("letter_to_ministries", "government", _body("Letter to ministries", "Lettre aux ministères", "رسالة إلى الوزارات"), _body("Official letter to a ministry", "Lettre officielle à un ministère", "رسالة رسمية إلى وزارة"), _body("We have the honour to address the ministry regarding the matter below.", "Nous avons l'honneur de saisir le ministère au sujet de l'affaire ci-dessous.", "يشرفنا مخاطبة الوزارة بشأن الموضوع أدناه.")),
    _tpl("letter_to_municipalities", "government", _body("Letter to municipalities", "Lettre aux municipalités", "رسالة إلى البلديات"), _body("Official letter to a municipality", "Lettre officielle à une municipalité", "رسالة رسمية إلى بلدية"), _body("We address the municipality regarding the matter below.", "Nous saisissons la municipalité au sujet de l'affaire ci-dessous.", "نخاتب البلدية بشأن الموضوع أدناه.")),
    _tpl("letter_to_authorities", "government", _body("Letter to government authorities", "Lettre aux autorités", "رسالة إلى السلطات"), _body("Official letter to a government authority", "Lettre officielle à une autorité", "رسالة رسمية إلى سلطة حكومية"), _body("We address the competent authority regarding the matter below.", "Nous saisissons l'autorité compétente au sujet de l'affaire ci-dessous.", "نخاتب السلطة المختصة بشأن الموضوع أدناه.")),
    _tpl("admin_authorization_request", "government", _body("Administrative authorization request", "Demande d'autorisation administrative", "طلب ترخيص إداري"), _body("Request for administrative authorization", "Demande d'autorisation administrative", "طلب ترخيص إداري"), _body("We request the administrative authorization described below.", "Nous sollicitons l'autorisation administrative décrite ci-dessous.", "نطلب الترخيص الإداري الموضح أدناه.")),
    _tpl("business_license_request", "government", _body("Business license request", "Demande de licence d'exploitation", "طلب رخصة أعمال"), _body("Business license request", "Demande de licence", "طلب رخصة أعمال"), _body("We request issuance or renewal of the business license described below.", "Nous sollicitons la délivrance ou le renouvellement de la licence décrite ci-dessous.", "نطلب إصدار أو تجديد رخصة الأعمال الموضحة أدناه.")),
    _tpl("official_partnership_request", "government", _body("Official partnership request", "Demande officielle de partenariat", "طلب شراكة رسمي"), _body("Official partnership request", "Demande officielle de partenariat", "طلب شراكة رسمي"), _body("We submit an official partnership request as described below.", "Nous soumettons une demande officielle de partenariat selon les éléments ci-dessous.", "نتقدم بطلب شراكة رسمي وفق ما يلي.")),
    _tpl("tax_correspondence", "government", _body("Tax administration correspondence", "Correspondance avec l'administration fiscale", "مراسلة الإدارة الضريبية"), _body("Tax administration correspondence", "Correspondance fiscale", "مراسلة ضريبية"), _body("We address the tax administration regarding the matter below.", "Nous saisissons l'administration fiscale au sujet de l'affaire ci-dessous.", "نخاتب الإدارة الضريبية بشأن الموضوع أدناه.")),
    _tpl("regulatory_correspondence", "government", _body("Regulatory correspondence", "Correspondance réglementaire", "مراسلة تنظيمية"), _body("Regulatory correspondence", "Correspondance réglementaire", "مراسلة تنظيمية"), _body("This regulatory correspondence concerns the matter described below.", "La présente correspondance réglementaire concerne l'affaire décrite ci-dessous.", "تتعلق هذه المراسلة التنظيمية بالموضوع الموضح أدناه.")),
    _tpl("city_manager_appointment", "operations", _body("City manager appointment letter", "Lettre de nomination d'un responsable de ville", "رسالة تعيين مدير مدينة"), _body("Appointment of a city manager", "Nomination d'un responsable de ville", "تعيين مدير مدينة"), _body("The company appoints the city manager named herein for the city indicated.", "La société nomme le responsable de ville désigné pour la ville indiquée.", "تعيّن الشركة مدير المدينة المذكور للمدينة المحددة.")),
    _tpl("driver_authorization", "operations", _body("Driver authorization letter", "Lettre d'autorisation de chauffeur", "رسالة ترخيص سائق"), _body("Driver authorization", "Autorisation de chauffeur", "ترخيص سائق"), _body("This letter authorizes the driver named herein under the conditions below.", "La présente lettre autorise le chauffeur nommé aux conditions ci-dessous.", "ترخّص هذه الرسالة للسائق المذكور وفق الشروط أدناه.")),
    _tpl("courier_authorization", "operations", _body("Courier authorization letter", "Lettre d'autorisation de coursier", "رسالة ترخيص موصل"), _body("Courier authorization", "Autorisation de coursier", "ترخيص موصل"), _body("This letter authorizes the courier named herein under the conditions below.", "La présente lettre autorise le coursier nommé aux conditions ci-dessous.", "ترخّص هذه الرسالة للموصل المذكور وفق الشروط أدناه.")),
    _tpl("ambassador_appointment", "operations", _body("Ambassador appointment letter", "Lettre de nomination d'ambassadeur", "رسالة تعيين سفير"), _body("Ambassador appointment", "Nomination d'ambassadeur", "تعيين سفير"), _body("The company appoints the ambassador named herein.", "La société nomme l'ambassadeur désigné.", "تعيّن الشركة السفير المذكور.")),
    _tpl("service_activation_notice", "operations", _body("Service activation notice", "Avis d'activation de service", "إشعار تفعيل خدمة"), _body("Service activation notice", "Avis d'activation de service", "إشعار تفعيل خدمة"), _body("This notice confirms activation of the service described below.", "Le présent avis confirme l'activation du service décrit ci-dessous.", "يؤكد هذا الإشعار تفعيل الخدمة الموضحة أدناه.")),
    _tpl("compliance_notification", "operations", _body("Compliance notification", "Notification de conformité", "إشعار امتثال"), _body("Compliance notification", "Notification de conformité", "إشعار امتثال"), _body("Please take notice of the compliance requirement described below.", "Veuillez prendre connaissance de l'exigence de conformité décrite ci-dessous.", "يرجى الإحاطة بمتطلب الامتثال الموضح أدناه.")),
    _tpl("operational_instruction", "operations", _body("Operational instruction", "Instruction opérationnelle", "تعليمات تشغيلية"), _body("Operational instruction", "Instruction opérationnelle", "تعليمات تشغيلية"), _body("The following operational instruction is issued for immediate application.", "L'instruction opérationnelle suivante est émise pour application immédiate.", "تصدر التعليمات التشغيلية التالية للتطبيق الفوري.")),
    _tpl("partnership_agreement", "operations", _body("Partnership agreement", "Accord de partenariat", "اتفاقية شراكة"), _body("Partnership agreement", "Accord de partenariat", "اتفاقية شراكة"), _body("This partnership agreement records the terms agreed by the parties.", "Le présent accord de partenariat consigne les conditions convenues entre les parties.", "تسجل اتفاقية الشراكة هذه الشروط المتفق عليها بين الطرفين.")),
    _tpl("service_agreement", "operations", _body("Service agreement", "Contrat de prestation", "اتفاقية خدمة"), _body("Service agreement", "Contrat de prestation", "اتفاقية خدمة"), _body("This service agreement records the services and conditions described below.", "Le présent contrat de prestation consigne les services et conditions décrits ci-dessous.", "تسجل اتفاقية الخدمة هذه الخدمات والشروط الموضحة أدناه.")),
    _tpl("incident_report", "operations", _body("Incident report", "Rapport d'incident", "تقرير حادث"), _body("Incident report", "Rapport d'incident", "تقرير حادث"), _body("This incident report records the facts established below.", "Le présent rapport d'incident consigne les faits établis ci-dessous.", "يسجل تقرير الحادث هذا الوقائع المثبتة أدناه.")),
]


def template_by_key(key: str) -> dict | None:
    for item in TEMPLATES:
        if item["key"] == key:
            return item
    return None


def catalog_payload(language: str = "en") -> dict:
    from correspondence.catalog_content import compose

    code = (language or "en").lower()[:2]
    if code not in {"en", "fr", "ar"}:
        code = "en"
    templates = []
    for item in TEMPLATES:
        composed = compose(item["key"], code) or {}
        templates.append(
            {
                "key": item["key"],
                "category": item["category"],
                "prefix": item["prefix"],
                "name": item["names"][code],
                "subject": item["subjects"][code],
                "body": composed.get("body") or item["bodies"][code],
                "greeting": composed.get("greeting", ""),
                "closing": composed.get("closing", ""),
                "ceo_required": item["ceo_required"],
                "requires_company_identifiers": item["requires_company_identifiers"],
                "names": item["names"],
            }
        )
    return {
        "categories": [
            {
                "key": key,
                "label": labels.get(code) or labels["en"],
                "labels": labels,
                "prefix": prefix,
            }
            for key, labels, prefix in CATEGORIES
        ],
        "templates": templates,
    }
