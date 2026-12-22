"""Complete professional letter content for every official template.

Every template provides a salutation, a multi-paragraph professional body and a
closing formula in English, French and Arabic. ``{recipient_name}`` inside a
greeting or body is replaced with the actual recipient at generation time;
``{city}`` is replaced with the selected city. Optional details that only the
administrator can supply stay between [square brackets] so the missing
information is clearly highlighted before issuance.
"""

from __future__ import annotations


def _l(en, fr, ar):
    return {"en": en, "fr": fr, "ar": ar}


GREETINGS = {
    "formal": _l(
        "Dear Sir or Madam,",
        "Madame, Monsieur,",
        "السيدات والسادة المحترمون،",
    ),
    "excellency": _l(
        "Your Excellency,",
        "Monsieur le Ministre,",
        "معالي الوزير المحترم،",
    ),
    "authority": _l(
        "Dear Sir or Madam,",
        "Monsieur le Président, Madame la Présidente,",
        "السيد الرئيس المحترم،",
    ),
    "person": _l(
        "Dear {recipient_name},",
        "Madame, Monsieur {recipient_name},",
        "السيد(ة) {recipient_name} المحترم(ة)،",
    ),
    "internal": _l(
        "Dear colleagues,",
        "Chers collègues,",
        "زملاؤنا الكرام،",
    ),
    "bank": _l(
        "Dear Sir or Madam,",
        "Madame, Monsieur,",
        "السيدات والسادة المحترمون،",
    ),
}


CLOSINGS = {
    "formal": _l(
        "Yours faithfully,",
        "Nous vous prions d'agréer, Madame, Monsieur, l'expression de nos salutations distinguées.",
        "وتفضلوا بقبول فائق الاحترام والتقدير.",
    ),
    "excellency": _l(
        "Please accept, Your Excellency, the assurances of our highest consideration.",
        "Veuillez agréer, Monsieur le Ministre, l'expression de notre très haute considération.",
        "وتفضلوا، معالي الوزير، بقبول أسمى عبارات التقدير والاحترام.",
    ),
    "internal": _l(
        "Best regards,",
        "Cordialement,",
        "مع خالص التحية،",
    ),
}


def _e(greeting, closing, en, fr, ar):
    return {"greeting": greeting, "closing": closing, "body": _l(en, fr, ar)}


# fmt: off
CONTENT = {
    # ── General Administration ────────────────────────────────────────────────
    "official_administrative_letter": _e(
        "formal", "formal",
        "We hereby address this official administrative letter to {recipient_name} regarding the matter indicated in the subject line.\n\nYALA TECHNOLOGIES – MAURITANIA SUARL wishes to formally communicate the following: [state the purpose and details of the correspondence].\n\nWe remain at your disposal for any additional information or supporting documents you may require, and we thank you in advance for your attention to this matter.",
        "Nous vous adressons la présente lettre administrative officielle concernant l'objet mentionné ci-dessus.\n\nYALA TECHNOLOGIES – MAURITANIA SUARL souhaite vous communiquer officiellement ce qui suit : [préciser l'objet et les détails de la correspondance].\n\nNous restons à votre disposition pour toute information complémentaire ou pièce justificative, et nous vous remercions par avance de l'attention portée à cette affaire.",
        "نتقدم إليكم بهذه الرسالة الإدارية الرسمية بشأن الموضوع المشار إليه أعلاه.\n\nترغب شركة يالا تكنولوجيز – موريتانيا في إبلاغكم رسمياً بما يلي: [اذكر الغرض وتفاصيل المراسلة].\n\nنبقى رهن إشارتكم لأي معلومات إضافية أو مستندات داعمة، ونشكركم سلفاً على اهتمامكم بهذا الموضوع.",
    ),
    "request_letter": _e(
        "formal", "formal",
        "We respectfully submit the following request to {recipient_name}: [describe the request precisely].\n\nThis request is submitted in the framework of the activities of YALA TECHNOLOGIES – MAURITANIA SUARL in {city}. The supporting documents relating to this request are attached to this letter.\n\nWe would be grateful for a favourable examination of our request and remain available for any further information.",
        "Nous soumettons respectueusement la demande suivante : [décrire précisément la demande].\n\nCette demande s'inscrit dans le cadre des activités de YALA TECHNOLOGIES – MAURITANIA SUARL à {city}. Les pièces justificatives relatives à cette demande sont jointes à la présente lettre.\n\nNous vous saurions gré d'un examen favorable de notre demande et restons à votre disposition pour tout complément d'information.",
        "نتقدم باحترام بالطلب التالي: [صف الطلب بدقة].\n\nيأتي هذا الطلب في إطار أنشطة شركة يالا تكنولوجيز – موريتانيا في {city}. وترفق بهذه الرسالة المستندات الداعمة المتعلقة بهذا الطلب.\n\nسنكون ممتنين لدراسة طلبنا بعناية، ونبقى رهن إشارتكم لأي معلومات إضافية.",
    ),
    "invitation_letter": _e(
        "formal", "formal",
        "We have the honour to invite {recipient_name} to the following event organized by YALA TECHNOLOGIES – MAURITANIA SUARL: [event name, date, time and venue].\n\nYour presence would be a great honour for us and would contribute to the success of this event. [Add any programme details, dress code or confirmation instructions.]\n\nWe kindly ask you to confirm your attendance at your earliest convenience.",
        "Nous avons l'honneur d'inviter {recipient_name} à l'événement suivant organisé par YALA TECHNOLOGIES – MAURITANIA SUARL : [nom de l'événement, date, heure et lieu].\n\nVotre présence nous honorerait et contribuerait au succès de cet événement. [Ajouter le programme, la tenue souhaitée ou les modalités de confirmation.]\n\nNous vous prions de bien vouloir confirmer votre participation dans les meilleurs délais.",
        "يشرفنا دعوتكم إلى الفعالية التالية التي تنظمها شركة يالا تكنولوجيز – موريتانيا: [اسم الفعالية والتاريخ والوقت والمكان].\n\nإن حضوركم سيشرفنا كثيراً وسيسهم في نجاح هذه الفعالية. [أضف تفاصيل البرنامج أو تعليمات التأكيد.]\n\nنرجو منكم تأكيد حضوركم في أقرب وقت ممكن.",
    ),
    "authorization_letter": _e(
        "formal", "formal",
        "This letter confirms that YALA TECHNOLOGIES – MAURITANIA SUARL authorizes {recipient_name} to act on its behalf for the following purpose: [describe precisely the authorized action, scope and validity period].\n\nThis authorization is valid from the date of issuance until [end date or condition], unless revoked in writing. The bearer may be required to present this letter together with a valid identity document.\n\nWe thank the authorities and partners concerned for their assistance.",
        "La présente lettre confirme que YALA TECHNOLOGIES – MAURITANIA SUARL autorise {recipient_name} à agir en son nom pour l'objet suivant : [décrire précisément l'action autorisée, son étendue et sa durée de validité].\n\nCette autorisation est valable à compter de sa date d'émission jusqu'au [date de fin ou condition], sauf révocation écrite. Le porteur pourra être tenu de présenter cette lettre accompagnée d'une pièce d'identité en cours de validité.\n\nNous remercions les autorités et partenaires concernés de leur collaboration.",
        "تؤكد هذه الرسالة أن شركة يالا تكنولوجيز – موريتانيا تفوّض {recipient_name} للتصرف نيابة عنها في الغرض التالي: [صف بدقة الإجراء المفوّض ونطاقه ومدة صلاحيته].\n\nيسري هذا التفويض من تاريخ صدوره حتى [تاريخ الانتهاء أو الشرط]، ما لم يتم إلغاؤه كتابياً. وقد يُطلب من حامله تقديم هذه الرسالة مع وثيقة هوية سارية.\n\nنشكر السلطات والشركاء المعنيين على تعاونهم.",
    ),
    "power_of_attorney": _e(
        "formal", "formal",
        "By this instrument, YALA TECHNOLOGIES – MAURITANIA SUARL, represented by its Founder and Chief Executive Officer, grants full power of attorney to {recipient_name} to represent the company for the following acts: [list precisely the powers granted and their limits].\n\nThis power of attorney is granted for a period of [duration] and takes effect from the date of signature. All acts performed by the attorney within the limits of this instrument shall be deemed performed by the company itself.\n\nThis document has been issued under the authority of the Chief Executive Officer.",
        "Par le présent acte, YALA TECHNOLOGIES – MAURITANIA SUARL, représentée par son Fondateur et Directeur Général, donne procuration à {recipient_name} pour représenter la société dans les actes suivants : [énumérer précisément les pouvoirs conférés et leurs limites].\n\nCette procuration est consentie pour une durée de [durée] et prend effet à la date de signature. Tous les actes accomplis par le mandataire dans les limites du présent acte seront réputés accomplis par la société elle-même.\n\nLe présent document est délivré sous l'autorité du Directeur Général.",
        "بموجب هذه الوثيقة، تمنح شركة يالا تكنولوجيز – موريتانيا، ممثلة بمؤسسها ومديرها العام، توكيلاً كاملاً إلى {recipient_name} لتمثيل الشركة في الأعمال التالية: [عدّد بدقة الصلاحيات الممنوحة وحدودها].\n\nيُمنح هذا التوكيل لمدة [المدة] ويسري من تاريخ التوقيع. وتعتبر جميع التصرفات التي يجريها الوكيل في حدود هذه الوثيقة كأنها صادرة عن الشركة نفسها.\n\nصدرت هذه الوثيقة بسلطة المدير العام.",
    ),
    "official_notification": _e(
        "formal", "formal",
        "Please take official notice of the following: [state the decision, change or fact being notified, with its effective date].\n\nThis notification is issued by YALA TECHNOLOGIES – MAURITANIA SUARL and takes effect on the date indicated above, unless otherwise stated.\n\nWe remain available for any clarification you may require.",
        "Veuillez prendre officiellement connaissance de ce qui suit : [indiquer la décision, le changement ou le fait notifié, avec sa date d'effet].\n\nLa présente notification est émise par YALA TECHNOLOGIES – MAURITANIA SUARL et prend effet à la date indiquée ci-dessus, sauf mention contraire.\n\nNous restons à votre disposition pour toute précision complémentaire.",
        "يرجى الإحاطة رسمياً بما يلي: [اذكر القرار أو التغيير أو الواقعة المُبلَّغة مع تاريخ سريانها].\n\nيصدر هذا الإشعار من شركة يالا تكنولوجيز – موريتانيا ويسري من التاريخ المشار إليه أعلاه ما لم يُذكر خلاف ذلك.\n\nنبقى رهن إشارتكم لأي توضيحات إضافية.",
    ),
    "internal_memorandum": _e(
        "internal", "internal",
        "This internal memorandum is issued for the information and action of all concerned departments.\n\n[Describe the instruction, decision or information to be communicated internally.]\n\nAll staff concerned are requested to take note of this memorandum and apply its contents from the date of issue. The responsible department remains available for any clarification.",
        "La présente note interne est émise pour information et suite à donner à tous les services concernés.\n\n[Décrire l'instruction, la décision ou l'information à communiquer en interne.]\n\nTout le personnel concerné est prié de prendre connaissance de la présente note et d'en appliquer le contenu à compter de sa date d'émission. Le service responsable reste disponible pour toute précision.",
        "تصدر هذه المذكرة الداخلية لإحاطة جميع المصالح المعنية واتخاذ اللازم.\n\n[صف التعليمات أو القرار أو المعلومات المراد إبلاغها داخلياً.]\n\nيُطلب من جميع الموظفين المعنيين الاطلاع على هذه المذكرة وتطبيق مضمونها من تاريخ صدورها. ويبقى القسم المسؤول رهن الإشارة لأي توضيح.",
    ),
    "administrative_circular": _e(
        "internal", "internal",
        "This administrative circular sets out the following instruction applicable to all staff and departments of YALA TECHNOLOGIES – MAURITANIA SUARL: [state the instruction or rule clearly].\n\nThis instruction takes effect from the date of issue and supersedes any contrary previous communication on the same subject.\n\nDepartment heads are responsible for ensuring its distribution and application within their teams.",
        "La présente circulaire énonce l'instruction suivante applicable à l'ensemble du personnel et des services de YALA TECHNOLOGIES – MAURITANIA SUARL : [énoncer clairement l'instruction ou la règle].\n\nCette instruction prend effet à la date d'émission et annule et remplace toute communication antérieure contraire sur le même sujet.\n\nLes chefs de service sont chargés d'assurer sa diffusion et son application au sein de leurs équipes.",
        "يحدد هذا التعميم الإداري التعليمات التالية المطبقة على جميع موظفي وأقسام شركة يالا تكنولوجيز – موريتانيا: [اذكر التعليمات أو القاعدة بوضوح].\n\nتسري هذه التعليمات من تاريخ الصدور وتلغي أي مراسلة سابقة مخالفة في الموضوع نفسه.\n\nيتحمل رؤساء الأقسام مسؤولية توزيعها وتطبيقها داخل فرقهم.",
    ),
    "official_announcement": _e(
        "formal", "formal",
        "YALA TECHNOLOGIES – MAURITANIA SUARL announces the following: [state the announcement clearly, with dates and details].\n\nThis announcement is made for the attention of {recipient_name} and all parties concerned.\n\nFor further information, please contact the company through its official channels.",
        "YALA TECHNOLOGIES – MAURITANIA SUARL annonce ce qui suit : [indiquer clairement l'annonce, avec dates et détails].\n\nLa présente annonce est faite à l'attention de {recipient_name} et de toutes les parties concernées.\n\nPour toute information complémentaire, veuillez contacter la société par ses canaux officiels.",
        "تعلن شركة يالا تكنولوجيز – موريتانيا ما يلي: [اذكر الإعلان بوضوح مع التواريخ والتفاصيل].\n\nيُوجَّه هذا الإعلان إلى {recipient_name} وجميع الجهات المعنية.\n\nلمزيد من المعلومات، يرجى التواصل مع الشركة عبر قنواتها الرسمية.",
    ),
    "meeting_invitation": _e(
        "formal", "formal",
        "You are invited to attend a meeting convened by YALA TECHNOLOGIES – MAURITANIA SUARL on the following terms: [date, time, venue and agenda].\n\nThe purpose of this meeting is to discuss [subject of the meeting]. Your participation is important for the decisions to be taken.\n\nPlease confirm your attendance and do not hesitate to contact us for any practical arrangements.",
        "Vous êtes invité à participer à une réunion convoquée par YALA TECHNOLOGIES – MAURITANIA SUARL selon les modalités suivantes : [date, heure, lieu et ordre du jour].\n\nCette réunion a pour objet de discuter de [sujet de la réunion]. Votre participation est importante pour les décisions à prendre.\n\nNous vous prions de confirmer votre présence et de ne pas hésiter à nous contacter pour toute disposition pratique.",
        "أنتم مدعوون لحضور اجتماع تدعو إليه شركة يالا تكنولوجيز – موريتانيا وفق ما يلي: [التاريخ والوقت والمكان وجدول الأعمال].\n\nيهدف هذا الاجتماع إلى مناقشة [موضوع الاجتماع]. ومشاركتكم مهمة للقرارات التي ستُتخذ.\n\nيرجى تأكيد حضوركم وعدم التردد في التواصل معنا لأي ترتيبات عملية.",
    ),
    "meeting_minutes": _e(
        "internal", "internal",
        "The following minutes record the proceedings of the meeting held on [date] at [venue], chaired by [chairperson] and attended by [list of participants].\n\nAgenda items discussed: [list topics]. Decisions taken: [list decisions with responsible persons and deadlines].\n\nThese minutes are distributed to all participants and concerned departments for execution and follow-up.",
        "Le présent procès-verbal consigne le déroulement de la réunion tenue le [date] à [lieu], présidée par [président de séance] en présence de [liste des participants].\n\nPoints à l'ordre du jour : [liste des sujets]. Décisions arrêtées : [liste des décisions avec responsables et échéances].\n\nLe présent procès-verbal est distribué à tous les participants et services concernés pour exécution et suivi.",
        "يسجل هذا المحضر وقائع الاجتماع المنعقد بتاريخ [التاريخ] في [المكان]، برئاسة [رئيس الجلسة] وبحضور [قائمة الحاضرين].\n\nبنود جدول الأعمال: [قائمة المواضيع]. القرارات المتخذة: [قائمة القرارات مع المسؤولين والمواعيد].\n\nيوزع هذا المحضر على جميع المشاركين والأقسام المعنية للتنفيذ والمتابعة.",
    ),
    "appointment_letter": _e(
        "person", "formal",
        "We are pleased to confirm the appointment of {recipient_name} to the position of [position title] within YALA TECHNOLOGIES – MAURITANIA SUARL, effective [start date].\n\nIn this capacity, you will be responsible for [main responsibilities]. Your appointment reflects the confidence the company places in your skills and commitment.\n\nPlease report to your supervisor on the effective date and contact the Human Resources department to complete the administrative formalities.",
        "Nous avons le plaisir de confirmer la nomination de {recipient_name} au poste de [intitulé du poste] au sein de YALA TECHNOLOGIES – MAURITANIA SUARL, à compter du [date d'effet].\n\nÀ ce titre, vous serez chargé de [principales responsabilités]. Votre nomination traduit la confiance que la société accorde à vos compétences et à votre engagement.\n\nNous vous prions de vous présenter à votre supérieur hiérarchique à la date d'effet et de contacter le service des Ressources Humaines pour les formalités administratives.",
        "يسعدنا تأكيد تعيين {recipient_name} في منصب [المسمى الوظيفي] لدى شركة يالا تكنولوجيز – موريتانيا، اعتباراً من [تاريخ السريان].\n\nوبهذه الصفة ستتولى [المسؤوليات الرئيسية]. ويعكس تعيينك ثقة الشركة بكفاءتك والتزامك.\n\nيرجى مراجعة مشرفك المباشر في تاريخ السريان والتواصل مع قسم الموارد البشرية لاستكمال الإجراءات الإدارية.",
    ),
    "delegation_of_authority": _e(
        "formal", "formal",
        "Authority is hereby delegated by YALA TECHNOLOGIES – MAURITANIA SUARL to {recipient_name}, in his/her capacity as [position], to perform the following acts on behalf of the company: [list delegated powers and their limits].\n\nThis delegation is valid for the period from [start date] to [end date] and may be revoked at any time by written notice. Acts performed outside this delegation require the prior written approval of the Chief Executive Officer.\n\nThe delegate shall report on the use of this delegation to the General Management.",
        "Le pouvoir est délégué par les présentes par YALA TECHNOLOGIES – MAURITANIA SUARL à {recipient_name}, en sa qualité de [fonction], pour accomplir les actes suivants au nom de la société : [liste des pouvoirs délégués et leurs limites].\n\nCette délégation est valable pour la période du [date de début] au [date de fin] et peut être révoquée à tout moment par notification écrite. Les actes accomplis hors du champ de cette délégation requièrent l'approbation écrite préalable du Directeur Général.\n\nLe délégataire rendra compte à la Direction Générale de l'usage de cette délégation.",
        "تُفوَّض بموجب هذه الرسالة شركة يالا تكنولوجيز – موريتانيا الصلاحيات إلى {recipient_name} بصفته [الوظيفة] لإنجاز الأعمال التالية باسم الشركة: [قائمة الصلاحيات المفوضة وحدودها].\n\nيسري هذا التفويض للفترة من [تاريخ البدء] إلى [تاريخ الانتهاء] ويمكن إلغاؤه في أي وقت بإشعار كتابي. وتتطلب الأعمال خارج نطاق هذا التفويض موافقة كتابية مسبقة من المدير العام.\n\nيقدم المفوَّض تقريراً إلى الإدارة العامة عن استخدام هذا التفويض.",
    ),
    "mission_order": _e(
        "formal", "formal",
        "The bearer of this order, {recipient_name}, is authorized to carry out the following mission on behalf of YALA TECHNOLOGIES – MAURITANIA SUARL: [describe the mission, destination and duration].\n\nThis mission order is valid from [start date] to [end date]. All expenses incurred within the framework of this mission will be settled according to company procedures.\n\nWe thank the authorities and partners concerned for their assistance to the bearer.",
        "Le porteur du présent ordre, {recipient_name}, est autorisé à effectuer la mission suivante pour le compte de YALA TECHNOLOGIES – MAURITANIA SUARL : [décrire la mission, la destination et la durée].\n\nLe présent ordre de mission est valable du [date de début] au [date de fin]. Tous les frais engagés dans le cadre de cette mission seront réglés selon les procédures de la société.\n\nNous remercions les autorités et partenaires concernés de l'assistance qu'ils voudront bien apporter au porteur.",
        "يُرخَّص لحامل هذا الأمر، {recipient_name}، بتنفيذ المهمة التالية لصالح شركة يالا تكنولوجيز – موريتانيا: [صف المهمة والوجهة والمدة].\n\nيسري أمر المهمة هذا من [تاريخ البدء] إلى [تاريخ الانتهاء]. وتُسوَّى جميع النفقات المتكبدة في إطار هذه المهمة وفق إجراءات الشركة.\n\nنشكر السلطات والشركاء المعنيين على ما سيقدمونه لحامله من تسهيلات.",
    ),
    "certificate_attestation": _e(
        "formal", "formal",
        "YALA TECHNOLOGIES – MAURITANIA SUARL certifies that {recipient_name} [state the certified fact: position, period, activity or situation attested].\n\nThis attestation is issued at the request of the interested party for use as evidence before the competent authorities and organizations. It is valid for the purposes for which it is issued and may be verified through the company's official channels.\n\nIssued in {city}, under the responsibility of the General Management.",
        "YALA TECHNOLOGIES – MAURITANIA SUARL atteste que {recipient_name} [indiquer le fait attesté : fonction, période, activité ou situation certifiée].\n\nLa présente attestation est délivrée à la demande de l'intéressé pour servir et valoir ce que de droit auprès des autorités et organismes compétents. Elle peut être vérifiée par les canaux officiels de la société.\n\nDélivrée à {city}, sous la responsabilité de la Direction Générale.",
        "تشهد شركة يالا تكنولوجيز – موريتانيا بأن {recipient_name} [اذكر الواقعة الموثقة: الوظيفة أو الفترة أو النشاط أو الحالة].\n\nصدرت هذه الإفادة بناءً على طلب المعني لاستخدامها كدليل لدى الجهات والهيئات المختصة، ويمكن التحقق منها عبر القنوات الرسمية للشركة.\n\nصدرت في {city} تحت مسؤولية الإدارة العامة.",
    ),
    "complaint_letter": _e(
        "formal", "formal",
        "We hereby submit the following formal complaint: [describe the facts, dates and parties concerned precisely].\n\nThese facts have caused [describe the prejudice or inconvenience]. We request that you examine this complaint and take the appropriate measures within the shortest possible delay.\n\nWe remain available to provide any additional information or supporting documents.",
        "Nous déposons par la présente la réclamation formelle suivante : [décrire précisément les faits, dates et parties concernées].\n\nCes faits ont causé [décrire le préjudice ou le désagrément]. Nous vous demandons d'examiner cette réclamation et de prendre les mesures appropriées dans les meilleurs délais.\n\nNous restons à votre disposition pour tout complément d'information ou pièce justificative.",
        "نتقدم بموجب هذه الرسالة بالشكوى الرسمية التالية: [صف الوقائع والتواريخ والأطراف المعنية بدقة].\n\nوقد تسببت هذه الوقائع في [صف الضرر أو الإزعاج]. ونطلب منكم دراسة هذه الشكوى واتخاذ الإجراءات المناسبة في أقرب وقت ممكن.\n\nنبقى رهن إشارتكم لأي معلومات أو مستندات إضافية.",
    ),
    "response_to_correspondence": _e(
        "formal", "formal",
        "We acknowledge receipt of your correspondence reference [reference of the incoming letter] dated [date], concerning [subject].\n\nIn response, we wish to inform you of the following: [provide the response, decision or requested information].\n\nWe remain at your disposal for any further clarification and thank you for your continued collaboration.",
        "Nous accusons réception de votre correspondance référencée [référence du courrier entrant] en date du [date], concernant [objet].\n\nEn réponse, nous souhaitons vous informer de ce qui suit : [apporter la réponse, la décision ou les informations demandées].\n\nNous restons à votre disposition pour toute précision complémentaire et vous remercions de votre collaboration.",
        "نؤكد استلام مراسلتكم المرقمة [رقم المراسلة الواردة] بتاريخ [التاريخ] والمتعلقة بـ[الموضوع].\n\nوفي الرد، نود إبلاغكم بما يلي: [قدّم الرد أو القرار أو المعلومات المطلوبة].\n\nنبقى رهن إشارتكم لأي توضيحات إضافية ونشكركم على تعاونكم المستمر.",
    ),
    "acknowledgment_of_receipt": _e(
        "formal", "formal",
        "We acknowledge receipt of the following correspondence/documents from {recipient_name}: [list the documents received with their references and dates].\n\nThese items will be processed according to our procedures, and a response will be communicated to you within the applicable delays.\n\nThis acknowledgment is issued for your records.",
        "Nous accusons réception de la correspondance/des documents suivants de {recipient_name} : [énumérer les documents reçus avec leurs références et dates].\n\nCes éléments seront traités selon nos procédures, et une réponse vous sera communiquée dans les délais applicables.\n\nLe présent accusé est délivré pour vos archives.",
        "نؤكد استلام المراسلة/الوثائق التالية من {recipient_name}: [عدّد الوثائق المستلمة مع أرقامها وتواريخها].\n\nستتم معالجة هذه العناصر وفق إجراءاتنا، وسيُبلَّغكم بالرد خلال المواعيد المطبقة.\n\nصدر إشعار الاستلام هذا لسجلاتكم.",
    ),
    "partnership_proposal": _e(
        "formal", "formal",
        "We are pleased to present to {recipient_name} the following partnership proposal: [describe the proposed partnership, its objectives and expected benefits for both parties].\n\nYALA TECHNOLOGIES – MAURITANIA SUARL, a technology company operating in Mauritania, believes that this collaboration would create significant mutual value.\n\nWe would welcome the opportunity to discuss this proposal with you at your earliest convenience and remain available for a meeting or further documentation.",
        "Nous avons le plaisir de présenter à {recipient_name} la proposition de partenariat suivante : [décrire le partenariat proposé, ses objectifs et les bénéfices attendus pour les deux parties].\n\nYALA TECHNOLOGIES – MAURITANIA SUARL, société technologique opérant en Mauritanie, est convaincue que cette collaboration créerait une valeur mutuelle significative.\n\nNous serions heureux de discuter de cette proposition avec vous dans les meilleurs délais et restons disponibles pour une réunion ou toute documentation complémentaire.",
        "يسعدنا أن نقدم إلى {recipient_name} اقتراح الشراكة التالي: [صف الشراكة المقترحة وأهدافها والفوائد المتوقعة للطرفين].\n\nإن شركة يالا تكنولوجيز – موريتانيا، وهي شركة تقنية تعمل في موريتانيا، على قناعة بأن هذا التعاون سيخلق قيمة مشتركة كبيرة.\n\nيسعدنا مناقشة هذا الاقتراح معكم في أقرب وقت ونبقى رهن إشارتكم لاجتماع أو وثائق إضافية.",
    ),
    # ── Human Resources ───────────────────────────────────────────────────────
    "employment_certificate": _e(
        "formal", "formal",
        "This certifies that {recipient_name} is employed by YALA TECHNOLOGIES – MAURITANIA SUARL in the position of [job title], since [start date], under a [contract type] contract.\n\nThis certificate is issued at the request of the interested party to serve as evidence before any authority or organization requiring it.\n\nIssued in {city} on the date shown above.",
        "Le présent certificat atteste que {recipient_name} est employé(e) par YALA TECHNOLOGIES – MAURITANIA SUARL au poste de [intitulé du poste], depuis le [date d'embauche], dans le cadre d'un contrat [type de contrat].\n\nCe certificat est délivré à la demande de l'intéressé(e) pour servir et valoir ce que de droit auprès de toute autorité ou organisme qui en ferait la demande.\n\nDélivré à {city} à la date indiquée ci-dessus.",
        "تشهد هذه الوثيقة بأن {recipient_name} يعمل لدى شركة يالا تكنولوجيز – موريتانيا في منصب [المسمى الوظيفي] منذ [تاريخ التوظيف] بموجب عقد [نوع العقد].\n\nصدرت هذه الشهادة بناءً على طلب المعني(ة) لتقديمها كدليل لدى أي جهة أو هيئة تطلبها.\n\nصدرت في {city} في التاريخ المبين أعلاه.",
    ),
    "work_certificate": _e(
        "formal", "formal",
        "The undersigned, YALA TECHNOLOGIES – MAURITANIA SUARL, certifies that {recipient_name} works within the company as [job title] in the [department] department, since [start date].\n\nDuring this period, the interested party has fulfilled his/her duties with professionalism. This attestation is issued at his/her request for the purposes for which it is required.\n\nFor verification, please contact the company through its official channels.",
        "Le soussigné, YALA TECHNOLOGIES – MAURITANIA SUARL, atteste que {recipient_name} travaille au sein de la société en qualité de [intitulé du poste] au service [département], depuis le [date d'embauche].\n\nDurant cette période, l'intéressé(e) s'est acquitté(e) de ses fonctions avec professionnalisme. La présente attestation lui est délivrée à sa demande pour les usages pour lesquels elle est requise.\n\nPour toute vérification, veuillez contacter la société par ses canaux officiels.",
        "يشهد الموقع أدناه، شركة يالا تكنولوجيز – موريتانيا، بأن {recipient_name} يعمل لدى الشركة بصفة [المسمى الوظيفي] في قسم [القسم] منذ [تاريخ التوظيف].\n\nوخلال هذه الفترة، أدى المعني(ة) مهامه(ا) بمهنية. وقد صدرت هذه الشهادة بناءً على طلبه(ا) للأغراض المطلوبة.\n\nللتحقق، يرجى التواصل مع الشركة عبر قنواتها الرسمية.",
    ),
    "salary_certificate": _e(
        "formal", "formal",
        "This certificate confirms that {recipient_name} is employed by YALA TECHNOLOGIES – MAURITANIA SUARL as [job title] and receives a monthly gross salary of [amount] MRU, together with the following allowances where applicable: [allowances].\n\nThis certificate is issued solely for the purpose declared by the interested party: [declared purpose, e.g. banking, visa, housing]. The salary information disclosed has been authorized by the interested party and the company.\n\nIssued in {city} under the responsibility of the General Management.",
        "La présente attestation confirme que {recipient_name} est employé(e) par YALA TECHNOLOGIES – MAURITANIA SUARL en qualité de [intitulé du poste] et perçoit un salaire mensuel brut de [montant] MRU, ainsi que les indemnités suivantes le cas échéant : [indemnités].\n\nCette attestation est délivrée exclusivement pour l'usage déclaré par l'intéressé(e) : [usage déclaré, ex. bancaire, visa, logement]. Les informations salariales communiquées ont été autorisées par l'intéressé(e) et la société.\n\nDélivrée à {city} sous la responsabilité de la Direction Générale.",
        "تؤكد هذه الشهادة أن {recipient_name} يعمل لدى شركة يالا تكنولوجيز – موريتانيا بصفة [المسمى الوظيفي] ويتقاضى راتباً شهرياً إجمالياً قدره [المبلغ] أوقية، إضافة إلى البدلات التالية عند الاقتضاء: [البدلات].\n\nصدرت هذه الشهادة حصراً للغرض الذي صرح به المعني(ة): [الغرض المصرح، مثل: مصرفي أو تأشيرة أو سكن]. وقد تم الإفصاح عن معلومات الراتب بتصريح من المعني(ة) والشركة.\n\nصدرت في {city} تحت مسؤولية الإدارة العامة.",
    ),
    "employment_offer": _e(
        "person", "formal",
        "We are pleased to offer you the position of [job title] within YALA TECHNOLOGIES – MAURITANIA SUARL, [department] department, based in {city}.\n\nThe principal terms of this offer are as follows: starting date [start date]; contract type [type]; remuneration [amount and benefits]; working hours and conditions as per company regulations.\n\nThis offer remains valid until [expiry date]. Kindly confirm your acceptance in writing; upon acceptance, the employment contract and onboarding formalities will be prepared.",
        "Nous avons le plaisir de vous proposer le poste de [intitulé du poste] au sein de YALA TECHNOLOGIES – MAURITANIA SUARL, service [département], basé à {city}.\n\nLes conditions principales de cette offre sont les suivantes : date de prise de fonction [date] ; type de contrat [type] ; rémunération [montant et avantages] ; horaires et conditions selon la réglementation de la société.\n\nCette offre reste valable jusqu'au [date d'expiration]. Nous vous prions de confirmer votre acceptation par écrit ; le contrat de travail et les formalités d'intégration seront ensuite préparés.",
        "يسعدنا أن نعرض عليكم منصب [المسمى الوظيفي] لدى شركة يالا تكنولوجيز – موريتانيا، قسم [القسم]، في {city}.\n\nالشروط الرئيسية لهذا العرض هي كما يلي: تاريخ المباشرة [التاريخ]؛ نوع العقد [النوع]؛ الأجر [المبلغ والمزايا]؛ ساعات وشروط العمل وفق لوائح الشركة.\n\nيسري هذا العرض حتى [تاريخ الانتهاء]. يرجى تأكيد قبولكم كتابياً؛ وعند القبول سيتم إعداد عقد العمل وإجراءات الالتحاق.",
    ),
    "employment_contract": _e(
        "formal", "formal",
        "This employment contract records the agreed terms of engagement between YALA TECHNOLOGIES – MAURITANIA SUARL and {recipient_name}.\n\nPosition: [job title]; Department: [department]; Start date: [start date]; Contract type: [type]; Probation period: [duration]; Remuneration: [amount]; Working hours and applicable regulations: as per the company's internal rules and Mauritanian labour law.\n\nBoth parties acknowledge having read and accepted the terms of this contract. Signed in two original copies in {city}.",
        "Le présent contrat de travail consigne les conditions d'engagement convenues entre YALA TECHNOLOGIES – MAURITANIA SUARL et {recipient_name}.\n\nPoste : [intitulé du poste] ; Service : [département] ; Date de prise de fonction : [date] ; Type de contrat : [type] ; Période d'essai : [durée] ; Rémunération : [montant] ; Horaires et règles applicables : selon le règlement intérieur de la société et le droit du travail mauritanien.\n\nLes deux parties reconnaissent avoir lu et accepté les termes du présent contrat. Signé en deux exemplaires originaux à {city}.",
        "يسجل عقد العمل هذا شروط التوظيف المتفق عليها بين شركة يالا تكنولوجيز – موريتانيا و{recipient_name}.\n\nالمنصب: [المسمى الوظيفي]؛ القسم: [القسم]؛ تاريخ المباشرة: [التاريخ]؛ نوع العقد: [النوع]؛ فترة التجربة: [المدة]؛ الأجر: [المبلغ]؛ ساعات العمل واللوائح المطبقة: وفق النظام الداخلي للشركة وقانون العمل الموريتاني.\n\nيقر الطرفان بأنهما اطلعا على شروط هذا العقد وقبلاها. حُرر في نسختين أصليتين في {city}.",
    ),
    "recruitment_acceptance": _e(
        "person", "formal",
        "Following the recruitment process for the position of [job title], we are pleased to confirm that your candidacy has been accepted by YALA TECHNOLOGIES – MAURITANIA SUARL.\n\nYou will receive, under separate cover, your employment contract specifying the terms of your engagement. Please contact the Human Resources department to arrange your start date and complete the required formalities.\n\nWe welcome you to the company and look forward to your contribution.",
        "À la suite du processus de recrutement pour le poste de [intitulé du poste], nous avons le plaisir de confirmer que votre candidature a été retenue par YALA TECHNOLOGIES – MAURITANIA SUARL.\n\nVous recevrez, sous pli séparé, votre contrat de travail précisant les conditions de votre engagement. Nous vous prions de contacter le service des Ressources Humaines pour convenir de votre date de prise de fonction et accomplir les formalités requises.\n\nNous vous souhaitons la bienvenue dans la société et comptons sur votre contribution.",
        "عقب عملية التوظيف لمنصب [المسمى الوظيفي]، يسعدنا تأكيد قبول ترشيحكم لدى شركة يالا تكنولوجيز – موريتانيا.\n\nستتلقون في رسالة منفصلة عقد العمل الخاص بكم موضحاً شروط التوظيف. يرجى التواصل مع قسم الموارد البشرية لتحديد تاريخ المباشرة واستكمال الإجراءات المطلوبة.\n\nنرحب بكم في الشركة ونتطلع إلى إسهامكم.",
    ),
    "recruitment_rejection": _e(
        "person", "formal",
        "Thank you for your application for the position of [job title] and for the interest you have shown in YALA TECHNOLOGIES – MAURITANIA SUARL.\n\nAfter careful review of all applications, we regret to inform you that your candidacy has not been selected for this position. This decision does not reflect any judgment on your professional qualities; the volume and profiles of applications received required a difficult selection.\n\nWe will keep your application on file and will not hesitate to contact you should a suitable opportunity arise.",
        "Nous vous remercions de votre candidature au poste de [intitulé du poste] ainsi que de l'intérêt que vous avez porté à YALA TECHNOLOGIES – MAURITANIA SUARL.\n\nAprès examen attentif de l'ensemble des candidatures, nous avons le regret de vous informer que votre candidature n'a pas été retenue pour ce poste. Cette décision ne préjuge en rien de vos qualités professionnelles ; le nombre et les profils des candidatures reçues ont nécessité une sélection difficile.\n\nNous conserverons votre candidature dans nos fichiers et n'hésiterons pas à vous recontacter si une opportunité adaptée se présente.",
        "نشكركم على تقديمكم لمنصب [المسمى الوظيفي] وعلى اهتمامكم بشركة يالا تكنولوجيز – موريتانيا.\n\nبعد دراسة دقيقة لجميع الطلبات، نأسف لإبلاغكم بأن ترشيحكم لم يقع عليه الاختيار لهذا المنصب. ولا يعكس هذا القرار أي حكم على كفاءتكم المهنية؛ فقد تطلب حجم ونوعية الطلبات المستلمة اختياراً صعباً.\n\nسنحتفظ بطلبكم في ملفاتنا ولن نتردد في التواصل معكم عند توفر فرصة مناسبة.",
    ),
    "promotion_letter": _e(
        "person", "formal",
        "We are pleased to inform you that, in recognition of your performance and commitment, YALA TECHNOLOGIES – MAURITANIA SUARL has decided to promote you to the position of [new job title], effective [effective date].\n\nYour new responsibilities will include [main new responsibilities]. The corresponding adjustments to your conditions of employment will be communicated by the Human Resources department.\n\nWe congratulate you on this promotion, which reflects the confidence the company places in you.",
        "Nous avons le plaisir de vous informer que, en reconnaissance de votre performance et de votre engagement, YALA TECHNOLOGIES – MAURITANIA SUARL a décidé de vous promouvoir au poste de [nouvel intitulé], à compter du [date d'effet].\n\nVos nouvelles responsabilités comprendront [principales nouvelles responsabilités]. Les ajustements correspondants de vos conditions d'emploi vous seront communiqués par le service des Ressources Humaines.\n\nNous vous félicitons de cette promotion qui traduit la confiance que la société place en vous.",
        "يسعدنا إبلاغكم بأنه تقديراً لأدائكم والتزامكم، قررت شركة يالا تكنولوجيز – موريتانيا ترقيتكم إلى منصب [المسمى الوظيفي الجديد] اعتباراً من [تاريخ السريان].\n\nستشمل مسؤولياتكم الجديدة [المسؤوليات الجديدة الرئيسية]. وسيُبلَّغكم قسم الموارد البشرية بالتعديلات المقابلة على شروط عملكم.\n\nنهنئكم بهذه الترقية التي تعكس ثقة الشركة بكم.",
    ),
    "transfer_letter": _e(
        "person", "formal",
        "We hereby inform you of your transfer to the [new department / city] unit of YALA TECHNOLOGIES – MAURITANIA SUARL, in the position of [job title], effective [effective date].\n\nThis transfer responds to the operational needs of the company in {city}. You will report to [new supervisor] and your conditions of employment remain as per your contract unless otherwise communicated.\n\nWe count on your continued professionalism in this new assignment.",
        "Nous vous informons par la présente de votre mutation au service [nouveau service / ville] de YALA TECHNOLOGIES – MAURITANIA SUARL, au poste de [intitulé du poste], à compter du [date d'effet].\n\nCette mutation répond aux besoins opérationnels de la société à {city}. Vous relèverez de [nouveau supérieur] et vos conditions d'emploi demeurent celles de votre contrat, sauf communication contraire.\n\nNous comptons sur votre professionnalisme dans cette nouvelle affectation.",
        "نبلغكم بموجب هذه الرسالة بنقلكم إلى وحدة [القسم / المدينة الجديدة] بشركة يالا تكنولوجيز – موريتانيا في منصب [المسمى الوظيفي] اعتباراً من [تاريخ السريان].\n\nيستجيب هذا النقل لاحتياجات الشركة التشغيلية في {city}. وستتبعون [المشرف الجديد] وتبقى شروط عملكم وفق عقدكم ما لم يُبلَّغ بخلاف ذلك.\n\nنعوّل على مهنيتكم المتواصلة في هذه المهمة الجديدة.",
    ),
    "leave_approval": _e(
        "person", "internal",
        "We acknowledge receipt of your leave request and hereby confirm that your leave is approved for the period from [start date] to [end date], for a total of [number] working days.\n\nYou are expected to resume your duties on [return date]. Please ensure the handover of your pending files to [designated colleague] before your departure.\n\nWe wish you a pleasant rest period.",
        "Nous accusons réception de votre demande de congé et vous confirmons par la présente que votre congé est approuvé pour la période du [date de début] au [date de fin], soit [nombre] jours ouvrables.\n\nVous êtes attendu(e) à la reprise de vos fonctions le [date de reprise]. Nous vous prions d'assurer la transmission de vos dossiers en cours à [collègue désigné] avant votre départ.\n\nNous vous souhaitons un agréable repos.",
        "نؤكد استلام طلب إجازتكم ونقر بموجب هذه الرسالة الموافقة على إجازتكم للفترة من [تاريخ البدء] إلى [تاريخ الانتهاء] بإجمالي [عدد] أيام عمل.\n\nيُتوقع استئنافكم لمهامكم في [تاريخ العودة]. يرجى تسليم ملفاتكم الجارية إلى [الزميل المعين] قبل مغادرتكم.\n\nنتمنى لكم إجازة سعيدة.",
    ),
    "warning_letter": _e(
        "person", "formal",
        "This letter constitutes a formal warning addressed to you by YALA TECHNOLOGIES – MAURITANIA SUARL.\n\nIt has been established that [describe precisely the facts, dates and rule violated]. Such conduct is contrary to the company's internal regulations and cannot be repeated.\n\nYou are required to correct the situation immediately. Any recurrence may lead to further disciplinary measures in accordance with the applicable procedures. This warning is recorded in your personnel file.",
        "La présente lettre constitue un avertissement formel qui vous est adressé par YALA TECHNOLOGIES – MAURITANIA SUARL.\n\nIl a été établi que [décrire précisément les faits, dates et règle enfreinte]. Un tel comportement est contraire au règlement intérieur de la société et ne saurait se renouveler.\n\nVous êtes tenu(e) de corriger la situation immédiatement. Toute récidive pourra entraîner des mesures disciplinaires supplémentaires conformément aux procédures applicables. Le présent avertissement est consigné à votre dossier du personnel.",
        "تشكل هذه الرسالة إنذاراً رسمياً موجهاً إليكم من شركة يالا تكنولوجيز – موريتانيا.\n\nوقد ثبت أن [صف بدقة الوقائع والتواريخ والقاعدة المخالفة]. ويخالف هذا السلوك النظام الداخلي للشركة ولا يجوز تكراره.\n\nيُطلب منكم تصحيح الوضع فوراً. وقد يؤدي أي تكرار إلى إجراءات تأديبية إضافية وفق الإجراءات المعمول بها. ويُحفظ هذا الإنذار في ملفكم الوظيفي.",
    ),
    "disciplinary_notice": _e(
        "person", "formal",
        "This disciplinary notice is issued in accordance with the disciplinary procedure of YALA TECHNOLOGIES – MAURITANIA SUARL.\n\nIt concerns the following facts: [describe precisely the facts, dates and rule violated]. You are hereby notified of the disciplinary measure decided against you: [state the measure decided].\n\nYou have the right to present your observations in writing within [delay] days from the receipt of this notice. The measure is recorded in your personnel file.",
        "La présente notification disciplinaire est émise conformément à la procédure disciplinaire de YALA TECHNOLOGIES – MAURITANIA SUARL.\n\nElle concerne les faits suivants : [décrire précisément les faits, dates et règle enfreinte]. Il vous est notifié la mesure disciplinaire arrêtée à votre encontre : [indiquer la mesure décidée].\n\nVous disposez du droit de présenter vos observations par écrit dans un délai de [délai] jours à compter de la réception de la présente. La mesure est consignée à votre dossier du personnel.",
        "يصدر هذا الإشعار التأديبي وفقاً للإجراءات التأديبية المعمول بها في شركة يالا تكنولوجيز – موريتانيا.\n\nويتعلق بالوقائع التالية: [صف بدقة الوقائع والتواريخ والقاعدة المخالفة]. ويُبلَّغكم بالإجراء التأديبي المقرر بحقكم: [اذكر الإجراء المقرر].\n\nيحق لكم تقديم ملاحظاتكم كتابياً خلال [المدة] يوماً من استلام هذا الإشعار. ويُحفظ الإجراء في ملفكم الوظيفي.",
    ),
    "suspension_letter": _e(
        "person", "formal",
        "We hereby notify you of your suspension from your duties as [job title] within YALA TECHNOLOGIES – MAURITANIA SUARL, effective [effective date], for a duration of [duration].\n\nThis measure is taken following [state the reason, in accordance with company procedure]. During the suspension period, you are required to [conditions: return company property, remain reachable, etc.].\n\nYou will be informed in writing of the decision taken at the end of this period.",
        "Nous vous notifions par la présente votre suspension de vos fonctions de [intitulé du poste] au sein de YALA TECHNOLOGIES – MAURITANIA SUARL, à compter du [date d'effet], pour une durée de [durée].\n\nCette mesure est prise à la suite de [indiquer le motif, conformément à la procédure de la société]. Pendant la période de suspension, vous êtes tenu(e) de [conditions : restitution des biens de la société, joignabilité, etc.].\n\nVous serez informé(e) par écrit de la décision arrêtée à l'issue de cette période.",
        "نخطركم بموجب هذه الرسالة بإيقافكم عن مهامكم كـ[المسمى الوظيفي] لدى شركة يالا تكنولوجيز – موريتانيا اعتباراً من [تاريخ السريان] لمدة [المدة].\n\nاتُّخذ هذا الإجراء عقب [اذكر السبب وفقاً لإجراءات الشركة]. وخلال فترة الإيقاف يُطلب منكم [الشروط: تسليم ممتلكات الشركة والبقاء متاحاً للتواصل...].\n\nسيتم إبلاغكم كتابياً بالقرار المتخذ في نهاية هذه الفترة.",
    ),
    "termination_letter": _e(
        "person", "formal",
        "We hereby notify you of the termination of your employment contract with YALA TECHNOLOGIES – MAURITANIA SUARL, in your capacity as [job title], effective [effective date].\n\nThis decision is taken for the following reason: [state the reason in accordance with applicable law and procedure]. The notice period and any related indemnities will be settled in accordance with your contract and Mauritanian labour law.\n\nYou are requested to return all company property and documents before your departure. The Human Resources department will communicate the details of your final settlement.",
        "Nous vous notifions par la présente la résiliation de votre contrat de travail avec YALA TECHNOLOGIES – MAURITANIA SUARL, en votre qualité de [intitulé du poste], à compter du [date d'effet].\n\nCette décision est prise pour le motif suivant : [indiquer le motif conformément au droit et à la procédure applicables]. Le préavis et les indemnités éventuelles seront réglés conformément à votre contrat et au droit du travail mauritanien.\n\nVous êtes prié(e) de restituer l'ensemble des biens et documents de la société avant votre départ. Le service des Ressources Humaines vous communiquera le détail de votre solde de tout compte.",
        "نخطركم بموجب هذه الرسالة بإنهاء عقد عملكم مع شركة يالا تكنولوجيز – موريتانيا بصفتكم [المسمى الوظيفي] اعتباراً من [تاريخ السريان].\n\nاتُّخذ هذا القرار للسبب التالي: [اذكر السبب وفقاً للقانون والإجراءات المعمول بها]. وسيتم تسوية فترة الإشعار والتعويضات المترتبة وفق عقدكم وقانون العمل الموريتاني.\n\nيُطلب منكم إعادة جميع ممتلكات ووثائق الشركة قبل مغادرتكم. وسيبلغكم قسم الموارد البشرية بتفاصيل التسوية النهائية.",
    ),
    "resignation_acknowledgment": _e(
        "person", "formal",
        "We acknowledge receipt of your resignation letter dated [date of resignation], in your capacity as [job title] within YALA TECHNOLOGIES – MAURITANIA SUARL.\n\nYour resignation is recorded with effect from [effective date]. You are requested to complete the handover of your files and company property before your departure; the Human Resources department will prepare your final settlement and work certificate.\n\nWe thank you for your contribution to the company and wish you success in your future endeavours.",
        "Nous accusons réception de votre lettre de démission en date du [date de la démission], en votre qualité de [intitulé du poste] au sein de YALA TECHNOLOGIES – MAURITANIA SUARL.\n\nVotre démission est enregistrée avec effet au [date d'effet]. Vous êtes prié(e) d'assurer la transmission de vos dossiers et des biens de la société avant votre départ ; le service des Ressources Humaines préparera votre solde de tout compte et votre certificat de travail.\n\nNous vous remercions de votre contribution à la société et vous souhaitons plein succès dans vos projets futurs.",
        "نؤكد استلام رسالة استقالتكم بتاريخ [تاريخ الاستقالة] بصفتكم [المسمى الوظيفي] لدى شركة يالا تكنولوجيز – موريتانيا.\n\nسُجِّلت استقالتكم بسريان من [تاريخ السريان]. ويُطلب منكم إتمام تسليم ملفاتكم وممتلكات الشركة قبل المغادرة؛ وسيُعدُّ قسم الموارد البشرية تسويتكم النهائية وشهادة العمل.\n\nنشكركم على إسهامكم في الشركة ونتمنى لكم النجاح في مساعيكم القادمة.",
    ),
    "training_certificate": _e(
        "formal", "formal",
        "This certifies that {recipient_name} has successfully completed the training programme [training title] organized by / followed under the responsibility of YALA TECHNOLOGIES – MAURITANIA SUARL, from [start date] to [end date], for a total duration of [duration].\n\nThe programme covered the following modules: [list modules or skills]. The participant demonstrated satisfactory performance and met all completion requirements.\n\nThis certificate is issued for the purposes for which it is required and may be verified through the company's official channels.",
        "Le présent certificat atteste que {recipient_name} a suivi avec succès le programme de formation [intitulé de la formation] organisé par / suivi sous la responsabilité de YALA TECHNOLOGIES – MAURITANIA SUARL, du [date de début] au [date de fin], soit une durée totale de [durée].\n\nLe programme a couvert les modules suivants : [liste des modules ou compétences]. Le(la) participant(e) a démontré un niveau satisfaisant et rempli l'ensemble des conditions de validation.\n\nCe certificat est délivré pour les usages pour lesquels il est requis et peut être vérifié par les canaux officiels de la société.",
        "تشهد هذه الوثيقة بأن {recipient_name} أتم بنجاح البرنامج التدريبي [اسم التدريب] المنظم من / تحت مسؤولية شركة يالا تكنولوجيز – موريتانيا من [تاريخ البدء] إلى [تاريخ الانتهاء] بمدة إجمالية قدرها [المدة].\n\nغطى البرنامج الوحدات التالية: [قائمة الوحدات أو المهارات]. وأظهر المتدرب(ة) أداءً مرضياً واستوفى جميع متطلبات الإتمام.\n\nصدرت هذه الشهادة للأغراض المطلوبة ويمكن التحقق منها عبر القنوات الرسمية للشركة.",
    ),
    "internship_certificate": _e(
        "formal", "formal",
        "This certifies that {recipient_name} has completed an internship within YALA TECHNOLOGIES – MAURITANIA SUARL, in the [department] department, from [start date] to [end date].\n\nDuring this period, the intern participated in [main activities or projects] and demonstrated [qualities observed].\n\nThis certificate is issued at the intern's request for academic and professional purposes.",
        "Le présent certificat atteste que {recipient_name} a effectué un stage au sein de YALA TECHNOLOGIES – MAURITANIA SUARL, au service [département], du [date de début] au [date de fin].\n\nDurant cette période, le(la) stagiaire a participé à [activités ou projets principaux] et a démontré [qualités observées].\n\nCe certificat est délivré à la demande du(de la) stagiaire pour des usages académiques et professionnels.",
        "تشهد هذه الوثيقة بأن {recipient_name} أنجز تدريباً عملياً لدى شركة يالا تكنولوجيز – موريتانيا في قسم [القسم] من [تاريخ البدء] إلى [تاريخ الانتهاء].\n\nوخلال هذه الفترة، شارك المتدرب(ة) في [الأنشطة أو المشاريع الرئيسية] وأظهر [الصفات الملحوظة].\n\nصدرت هذه الشهادة بناءً على طلب المتدرب(ة) لأغراض أكاديمية ومهنية.",
    ),
    "experience_certificate": _e(
        "formal", "formal",
        "This certifies that {recipient_name} was employed by YALA TECHNOLOGIES – MAURITANIA SUARL as [job title] in the [department] department, from [start date] to [end date].\n\nIn the course of his/her duties, the interested party was responsible for [main responsibilities and achievements]. We confirm the professional experience thereby acquired.\n\nThis certificate is issued at the request of the interested party for his/her professional use.",
        "Le présent certificat atteste que {recipient_name} a été employé(e) par YALA TECHNOLOGIES – MAURITANIA SUARL en qualité de [intitulé du poste] au service [département], du [date de début] au [date de fin].\n\nDans l'exercice de ses fonctions, l'intéressé(e) a été chargé(e) de [principales responsabilités et réalisations]. Nous confirmons l'expérience professionnelle ainsi acquise.\n\nCe certificat est délivré à la demande de l'intéressé(e) pour son usage professionnel.",
        "تشهد هذه الوثيقة بأن {recipient_name} عمل لدى شركة يالا تكنولوجيز – موريتانيا بصفة [المسمى الوظيفي] في قسم [القسم] من [تاريخ البدء] إلى [تاريخ الانتهاء].\n\nوفي أثناء ممارسته(ا) لمهامه(ا)، كان مسؤولاً عن [المسؤوليات والإنجازات الرئيسية]. ونؤكد الخبرة المهنية المكتسبة بذلك.\n\nصدرت هذه الشهادة بناءً على طلب المعني(ة) لاستخدامها مهنياً.",
    ),
    "letter_of_recommendation": _e(
        "formal", "formal",
        "We hereby recommend {recipient_name}, who served at YALA TECHNOLOGIES – MAURITANIA SUARL as [job title] from [start date] to [end date].\n\nDuring this period, he/she demonstrated [professional qualities, skills and achievements]. His/her conduct and work were entirely satisfactory.\n\nWe recommend him/her without reservation for the position or opportunity under consideration and remain available for any further information.",
        "Nous recommandons par la présente {recipient_name}, qui a exercé au sein de YALA TECHNOLOGIES – MAURITANIA SUARL les fonctions de [intitulé du poste] du [date de début] au [date de fin].\n\nDurant cette période, il/elle a démontré [qualités professionnelles, compétences et réalisations]. Son comportement et son travail ont été entièrement satisfaisants.\n\nNous le/la recommandons sans réserve pour le poste ou l'opportunité considérée et restons disponibles pour toute information complémentaire.",
        "نوصي بموجب هذه الرسالة بـ{recipient_name} الذي عمل لدى شركة يالا تكنولوجيز – موريتانيا بصفة [المسمى الوظيفي] من [تاريخ البدء] إلى [تاريخ الانتهاء].\n\nوخلال هذه الفترة، أظهر [الصفات والمهارات والإنجازات المهنية]. وكان سلوكه وأداؤه مرضيين تماماً.\n\nنوصي به دون تحفظ للمنصب أو الفرصة المطروحة ونبقى رهن الإشارة لأي معلومات إضافية.",
    ),
    # ── Banking & Financial Administration ────────────────────────────────────
    "bank_account_opening": _e(
        "bank", "formal",
        "We hereby request the opening of a business bank account in the name of YALA TECHNOLOGIES – MAURITANIA SUARL with your institution.\n\nAccount details requested: [account type, currency, services]. Authorized signatories: [list of authorized persons and powers].\n\nThe documents required for this request (articles of association, legal representative identification, company registration) are attached. We remain available for any additional information or formalities.",
        "Nous sollicitons par la présente l'ouverture d'un compte bancaire professionnel au nom de YALA TECHNOLOGIES – MAURITANIA SUARL auprès de votre établissement.\n\nCaractéristiques du compte souhaité : [type de compte, devise, services]. Signataires autorisés : [liste des personnes autorisées et pouvoirs].\n\nLes documents requis pour cette demande (statuts, pièce d'identité du représentant légal, immatriculation de la société) sont joints. Nous restons à votre disposition pour tout complément d'information ou formalité.",
        "نطلب بموجب هذه الرسالة فتح حساب مصرفي للأعمال باسم شركة يالا تكنولوجيز – موريتانيا لدى مؤسستكم.\n\nتفاصيل الحساب المطلوب: [نوع الحساب والعملة والخدمات]. المفوَّضون بالتوقيع: [قائمة الأشخاص المفوضين وصلاحياتهم].\n\nترفق بهذا الطلب الوثائق المطلوبة (النظام الأساسي وهوية الممثل القانوني وتسجيل الشركة). ونبقى رهن إشارتكم لأي معلومات أو إجراءات إضافية.",
    ),
    "banking_authorization": _e(
        "bank", "formal",
        "This letter authorizes {recipient_name}, [capacity/ID], to carry out the following banking operations on the account of YALA TECHNOLOGIES – MAURITANIA SUARL held with your institution: [account number]: [list authorized operations and limits].\n\nThis authorization is valid from [start date] to [end date] unless revoked in writing by the company.\n\nWe thank you for applying the usual verification procedures and remain available for any confirmation.",
        "La présente lettre autorise {recipient_name}, [qualité/pièce d'identité], à effectuer les opérations bancaires suivantes sur le compte de YALA TECHNOLOGIES – MAURITANIA SUARL tenu auprès de votre établissement : [numéro de compte] : [liste des opérations autorisées et limites].\n\nCette autorisation est valable du [date de début] au [date de fin], sauf révocation écrite par la société.\n\nNous vous remercions d'appliquer les procédures de vérification habituelles et restons disponibles pour toute confirmation.",
        "تفوّض هذه الرسالة {recipient_name}، [الصفة/وثيقة الهوية]، بإجراء العمليات المصرفية التالية على حساب شركة يالا تكنولوجيز – موريتانيا لدى مؤسستكم: [رقم الحساب]: [قائمة العمليات المفوضة وحدودها].\n\nيسري هذا التفويض من [تاريخ البدء] إلى [تاريخ الانتهاء] ما لم تُلغِه الشركة كتابياً.\n\nنشكركم على تطبيق إجراءات التحقق المعتادة ونبقى رهن الإشارة لأي تأكيد.",
    ),
    "payment_confirmation": _e(
        "formal", "formal",
        "We confirm that payment of the amount of [amount] MRU has been made by YALA TECHNOLOGIES – MAURITANIA SUARL in favour of {recipient_name}, on [payment date], by [payment method and reference].\n\nThis payment relates to [invoice number / contract / purpose].\n\nKindly acknowledge receipt and confirm the settlement of the corresponding obligation.",
        "Nous confirmons que le paiement d'un montant de [montant] MRU a été effectué par YALA TECHNOLOGIES – MAURITANIA SUARL en faveur de {recipient_name}, le [date de paiement], par [mode de paiement et référence].\n\nCe paiement se rapporte à [numéro de facture / contrat / objet].\n\nNous vous prions de bien vouloir en accuser réception et confirmer l'extinction de l'obligation correspondante.",
        "نؤكد أن شركة يالا تكنولوجيز – موريتانيا سددت مبلغاً قدره [المبلغ] أوقية لصالح {recipient_name} بتاريخ [تاريخ الدفع] عن طريق [طريقة الدفع ورقمه].\n\nيتعلق هذا الدفع بـ[رقم الفاتورة / العقد / الغرض].\n\nيرجى تأكيد الاستلام وتسوية الالتزام المقابل.",
    ),
    "payment_request": _e(
        "formal", "formal",
        "We request settlement of the amount of [amount] MRU due to YALA TECHNOLOGIES – MAURITANIA SUARL by {recipient_name}, relating to [invoice number / contract / purpose], falling due on [due date].\n\nPayment may be made by [accepted payment methods and account details].\n\nWe trust you will proceed with settlement within the agreed terms and remain available for any information needed.",
        "Nous demandons le règlement d'un montant de [montant] MRU dû à YALA TECHNOLOGIES – MAURITANIA SUARL par {recipient_name}, relatif à [numéro de facture / contrat / objet], arrivant à échéance le [date d'échéance].\n\nLe règlement peut être effectué par [modes de paiement acceptés et coordonnées du compte].\n\nNous comptons sur votre règlement dans les délais convenus et restons à votre disposition pour toute information nécessaire.",
        "نطلب تسوية مبلغ قدره [المبلغ] أوقية مستحق لشركة يالا تكنولوجيز – موريتانيا على {recipient_name}، المتعلق بـ[رقم الفاتورة / العقد / الغرض] والمستحق في [تاريخ الاستحقاق].\n\nيمكن الدفع عن طريق [طرق الدفع المقبولة وبيانات الحساب].\n\nنثق بقيامكم بالتسوية ضمن المواعيد المتفق عليها ونبقى رهن إشارتكم لأي معلومات لازمة.",
    ),
    "financial_acknowledgment": _e(
        "formal", "formal",
        "We acknowledge receipt of the financial document/payment described below from {recipient_name}: [describe document or payment received — reference, date, amount].\n\nThis item will be processed in accordance with our financial procedures; where it relates to an obligation of the company, it will be recorded accordingly.\n\nThis acknowledgment is issued for your records.",
        "Nous accusons réception du document/de la payment financier(ère) décrit(e) ci-dessous de la part de {recipient_name} : [décrire le document ou paiement reçu — référence, date, montant].\n\nCet élément sera traité conformément à nos procédures financières ; s'il se rapporte à une obligation de la société, il sera enregistré en conséquence.\n\nLe présent accusé est délivré pour vos archives.",
        "نؤكد استلام الوثيقة/الدفعة المالية الموصوفة أدناه من {recipient_name}: [صف الوثيقة أو الدفعة المستلمة — الرقم والتاريخ والمبلغ].\n\nستتم معالجة هذا العنصر وفق إجراءاتنا المالية؛ وإذا كان يتعلق بالتزام على الشركة فسيُسجَّل تبعاً لذلك.\n\nصدر هذا الإقرار لسجلاتكم.",
    ),
    "bank_transfer_request": _e(
        "bank", "formal",
        "Please execute a bank transfer from the account of YALA TECHNOLOGIES – MAURITANIA SUARL, account number [account number], held with your institution, under the following details:\n\nBeneficiary: {recipient_name}; Beneficiary bank and account: [bank and account/IBAN]; Amount: [amount] MRU; Reference/purpose: [transfer purpose]; Execution date: [date].\n\nThe required signatures authorizing this transfer are affixed to this letter.",
        "Nous vous prions de bien vouloir exécuter un virement bancaire à partir du compte de YALA TECHNOLOGIES – MAURITANIA SUARL, numéro de compte [numéro de compte], tenu auprès de votre établissement, selon les éléments suivants :\n\nBénéficiaire : {recipient_name} ; Banque et compte du bénéficiaire : [banque et compte/IBAN] ; Montant : [montant] MRU ; Référence/motif : [motif du virement] ; Date d'exécution : [date].\n\nLes signatures requises autorisant ce virement sont apposées à la présente lettre.",
        "يرجى تنفيذ تحويل مصرفي من حساب شركة يالا تكنولوجيز – موريتانيا، رقم الحساب [رقم الحساب]، لدى مؤسستكم وفق البيانات التالية:\n\nالمستفيد: {recipient_name}؛ مصرف وحساب المستفيد: [المصرف والحساب/آيبان]؛ المبلغ: [المبلغ] أوقية؛ المرجع/الغرض: [غرض التحويل]؛ تاريخ التنفيذ: [التاريخ].\n\nوقد أُلحقت بهذه الرسالة التوقيعات المطلوبة المخوِّلة لهذا التحويل.",
    ),
    "supplier_payment": _e(
        "formal", "formal",
        "This correspondence concerns the settlement of amounts due to {recipient_name} as supplier of YALA TECHNOLOGIES – MAURITANIA SUARL.\n\nThe following invoices/amounts are concerned: [list invoices, amounts and due dates]. Payment will be executed by [payment method] on or before [payment date].\n\nWe thank you for your services and remain available to reconcile any outstanding items.",
        "La présente correspondance concerne le règlement des sommes dues à {recipient_name} en sa qualité de fournisseur de YALA TECHNOLOGIES – MAURITANIA SUARL.\n\nLes factures/montants suivants sont concernés : [liste des factures, montants et échéances]. Le règlement sera exécuté par [mode de paiement] au plus tard le [date de paiement].\n\nNous vous remercions de vos prestations et restons disponibles pour rapprocher tout solde restant.",
        "تتعلق هذه المراسلة بتسوية المبالغ المستحقة لـ{recipient_name} بصفته مورداً لشركة يالا تكنولوجيز – موريتانيا.\n\nالفواتير/المبالغ المعنية هي: [قائمة الفواتير والمبالغ ومواعيد الاستحقاق]. وسيُنفَّذ الدفع عن طريق [طريقة الدفع] في موعد أقصاه [تاريخ الدفع].\n\nنشكركم على خدماتكم ونبقى متاحين لتسوية أي أرصدة متبقية.",
    ),
    "banking_services_request": _e(
        "bank", "formal",
        "We request the following banking services for the account of YALA TECHNOLOGIES – MAURITANIA SUARL held with your institution, account number [account number]: [describe the services requested — cards, online banking, statements, guarantees, etc.].\n\nThe documents and authorizations required are attached. We remain available to complete any additional formalities.",
        "Nous sollicitons les services bancaires suivants pour le compte de YALA TECHNOLOGIES – MAURITANIA SUARL tenu auprès de votre établissement, numéro de compte [numéro de compte] : [décrire les services demandés — cartes, banque en ligne, relevés, garanties, etc.].\n\nLes documents et autorisations requis sont joints. Nous restons à votre disposition pour accomplir toute formalité complémentaire.",
        "نطلب الخدمات المصرفية التالية لحساب شركة يالا تكنولوجيز – موريتانيا لدى مؤسستكم، رقم الحساب [رقم الحساب]: [صف الخدمات المطلوبة — بطاقات أو مصرف إلكتروني أو كشوفات أو ضمانات...].\n\nترفق الوثائق والتفويضات المطلوبة. ونبقى رهن إشارتكم لاستكمال أي إجراءات إضافية.",
    ),
    # ── Government & Institutional ────────────────────────────────────────────
    "letter_to_ministries": _e(
        "excellency", "excellency",
        "We have the honour to address your Ministry, on behalf of YALA TECHNOLOGIES – MAURITANIA SUARL, regarding the following matter: [state the subject precisely].\n\n[Provide the context, the request or the information to be communicated to the Ministry, with the relevant references and supporting documents attached.]\n\nWe remain at the disposal of your services for any additional information and thank you in advance for the attention you will kindly give to this matter.",
        "Nous avons l'honneur de saisir votre Ministère, au nom de YALA TECHNOLOGIES – MAURITANIA SUARL, au sujet de l'affaire suivante : [indiquer précisément l'objet].\n\n[Exposer le contexte, la demande ou l'information à communiquer au Ministère, avec les références utiles et les pièces jointes.]\n\nNous restons à la disposition de vos services pour tout complément d'information et vous remercions par avance de l'attention que vous voudrez bien accorder à cette affaire.",
        "يشرفنا مخاطبة وزارتكم الموقرة، باسم شركة يالا تكنولوجيز – موريتانيا، بشأن الموضوع التالي: [اذكر الموضوع بدقة].\n\n[اعرض السياق أو الطلب أو المعلومات المراد إبلاغها للوزارة مع المراجع المفيدة والمرفقات.]\n\nنبقى رهن إشارة مصالحكم لأي معلومات إضافية ونشكركم سلفاً على الاهتمام الذي ستولونه لهذا الموضوع.",
    ),
    "letter_to_municipalities": _e(
        "authority", "excellency",
        "We address the municipality of {city}, on behalf of YALA TECHNOLOGIES – MAURITANIA SUARL, regarding the following matter: [state the subject precisely — authorization, activity, facility, event].\n\n[Provide the context and the request or information to be communicated to the municipality, with the relevant references.]\n\nWe remain available for any site visit, meeting or additional documentation and thank the municipality for its collaboration.",
        "Nous saisissons la municipalité de {city}, au nom de YALA TECHNOLOGIES – MAURITANIA SUARL, au sujet de l'affaire suivante : [indiquer précisément l'objet — autorisation, activité, installation, événement].\n\n[Exposer le contexte et la demande ou l'information à communiquer à la municipalité, avec les références utiles.]\n\nNous restons disponibles pour toute visite, réunion ou documentation complémentaire et remercions la municipalité de sa collaboration.",
        "نخاطب بلدية {city} الموقرة، باسم شركة يالا تكنولوجيز – موريتانيا، بشأن الموضوع التالي: [اذكر الموضوع بدقة — ترخيص أو نشاط أو منشأة أو فعالية].\n\n[اعرض السياق والطلب أو المعلومات المراد إبلاغها للبلدية مع المراجع المفيدة.]\n\nنبقى متاحين لأي زيارة ميدانية أو اجتماع أو وثائق إضافية ونشكر البلدية على تعاونها.",
    ),
    "letter_to_authorities": _e(
        "authority", "excellency",
        "We address the competent authority, on behalf of YALA TECHNOLOGIES – MAURITANIA SUARL, regarding the following matter: [state the subject precisely].\n\n[Provide the context, the request or the information to be communicated, with the relevant references and supporting documents attached.]\n\nWe remain at the disposal of your services and thank you in advance for your attention.",
        "Nous saisissons l'autorité compétente, au nom de YALA TECHNOLOGIES – MAURITANIA SUARL, au sujet de l'affaire suivante : [indiquer précisément l'objet].\n\n[Exposer le contexte, la demande ou l'information à communiquer, avec les références utiles et les pièces jointes.]\n\nNous restons à la disposition de vos services et vous remercions par avance de votre attention.",
        "نخاطب السلطة المختصة، باسم شركة يالا تكنولوجيز – موريتانيا، بشأن الموضوع التالي: [اذكر الموضوع بدقة].\n\n[اعرض السياق أو الطلب أو المعلومات المراد إبلاغها مع المراجع المفيدة والمرفقات.]\n\nنبقى رهن إشارة مصالحكم ونشكركم سلفاً على اهتمامكم.",
    ),
    "admin_authorization_request": _e(
        "authority", "excellency",
        "We hereby submit a request for administrative authorization to {recipient_name} on behalf of YALA TECHNOLOGIES – MAURITANIA SUARL, concerning: [describe precisely the authorization requested — activity, location, duration].\n\nThe documents supporting this request are attached: [list documents].\n\nWe undertake to comply with all applicable regulations and remain available for any additional information or inspection.",
        "Nous soumettons par la présente une demande d'autorisation administrative à {recipient_name} au nom de YALA TECHNOLOGIES – MAURITANIA SUARL, concernant : [décrire précisément l'autorisation demandée — activité, lieu, durée].\n\nLes pièces justificatives accompagnant cette demande sont jointes : [liste des documents].\n\nNous nous engageons à respecter l'ensemble de la réglementation applicable et restons disponibles pour toute information complémentaire ou inspection.",
        "نتقدم بموجب هذه الرسالة بطلب ترخيص إداري إلى {recipient_name} باسم شركة يالا تكنولوجيز – موريتانيا، بشأن: [صف بدقة الترخيص المطلوب — النشاط والمكان والمدة].\n\nترفق المستندات الداعمة لهذا الطلب: [قائمة الوثائق].\n\nنتعهد بالامتثال لجميع اللوائح المعمول بها ونبقى متاحين لأي معلومات إضافية أو تفتيش.",
    ),
    "business_license_request": _e(
        "authority", "excellency",
        "We request the issuance/renewal of the business license of YALA TECHNOLOGIES – MAURITANIA SUARL for the activity of [describe activity] at the following premises: [address], in {city}.\n\nCompany details: legal name YALA TECHNOLOGIES – MAURITANIA SUARL; legal representative Housseinou Sakho, Founder and CEO; [registration reference where required]. The documents required for this application are attached.\n\nWe thank the competent services for examining our application and remain available for any additional information.",
        "Nous sollicitons la délivrance/le renouvellement de la licence d'exploitation de YALA TECHNOLOGIES – MAURITANIA SUARL pour l'activité de [décrire l'activité] au local situé : [adresse], à {city}.\n\nCoordonnées de la société : dénomination sociale YALA TECHNOLOGIES – MAURITANIA SUARL ; représentant légal Housseinou Sakho, Fondateur et Directeur Général ; [référence d'immatriculation si requise]. Les documents requis pour cette demande sont joints.\n\nNous remercions les services compétents d'examiner notre demande et restons disponibles pour tout complément d'information.",
        "نطلب إصدار/تجديد رخصة أعمال شركة يالا تكنولوجيز – موريتانيا لنشاط [صف النشاط] في المقر الواقع في: [العنوان]، بمدينة {city}.\n\nبيانات الشركة: الاسم القانوني يالا تكنولوجيز – موريتانيا؛ الممثل القانوني حسين ساخو، المؤسس والمدير العام؛ [مرجع التسجيل عند الحاجة]. وترفق الوثائق المطلوبة لهذا الطلب.\n\nنشكر المصالح المختصة على دراسة طلبنا ونبقى متاحين لأي معلومات إضافية.",
    ),
    "official_partnership_request": _e(
        "excellency", "excellency",
        "We have the honour to submit an official partnership request to {recipient_name} on behalf of YALA TECHNOLOGIES – MAURITANIA SUARL.\n\nThe proposed partnership concerns: [describe the partnership, its objectives, the expected contribution of each party and its public interest].\n\nWe would welcome a meeting with your services to present this proposal in detail and remain available for any additional documentation.",
        "Nous avons l'honneur de soumettre une demande officielle de partenariat à {recipient_name} au nom de YALA TECHNOLOGIES – MAURITANIA SUARL.\n\nLe partenariat proposé concerne : [décrire le partenariat, ses objectifs, la contribution attendue de chaque partie et son intérêt public].\n\nNous serions honorés d'une réunion avec vos services pour présenter cette proposition en détail et restons disponibles pour toute documentation complémentaire.",
        "يشرفنا أن نتقدم بطلب شراكة رسمي إلى {recipient_name} باسم شركة يالا تكنولوجيز – موريتانيا.\n\nتتعلق الشراكة المقترحة بـ: [صف الشراكة وأهدافها وإسهام كل طرف وفائدتها العامة].\n\nيسعدنا عقد اجتماع مع مصالحكم لعرض هذا الاقتراح بالتفصيل ونبقى متاحين لأي وثائق إضافية.",
    ),
    "tax_correspondence": _e(
        "authority", "excellency",
        "We address the tax administration, on behalf of YALA TECHNOLOGIES – MAURITANIA SUARL, regarding the following matter: [state precisely the tax subject — declaration, assessment, rectification, clearance certificate].\n\n[Provide the relevant details, periods, amounts and references. The supporting documents are attached.]\n\nWe undertake to provide any additional information required and thank the administration for its assistance.",
        "Nous saisissons l'administration fiscale, au nom de YALA TECHNOLOGIES – MAURITANIA SUARL, au sujet de l'affaire suivante : [indiquer précisément l'objet fiscal — déclaration, imposition, rectification, quitus fiscal].\n\n[Fournir les détails pertinents, périodes, montants et références. Les pièces justificatives sont jointes.]\n\nNous nous engageons à fournir toute information complémentaire requise et remercions l'administration de son assistance.",
        "نخاطب الإدارة الضريبية، باسم شركة يالا تكنولوجيز – موريتانيا، بشأن الموضوع التالي: [اذكر بدقة الموضوع الضريبي — تصريح أو فرض أو تصحيح أو براءة ذمة].\n\n[قدّم التفاصيل ذات الصلة والفترات والمبالغ والمراجع. وترفق المستندات الداعمة.]\n\nنتعهد بتقديم أي معلومات إضافية مطلوبة ونشكر الإدارة على مساعدتها.",
    ),
    "regulatory_correspondence": _e(
        "authority", "excellency",
        "This regulatory correspondence is addressed to {recipient_name} on behalf of YALA TECHNOLOGIES – MAURITANIA SUARL and concerns: [describe the regulatory matter — compliance, filing, report, authorization regime].\n\n[Provide the details, regulatory references and documents attached.]\n\nWe confirm our commitment to full compliance with the applicable regulations and remain available for any clarification.",
        "La présente correspondance réglementaire est adressée à {recipient_name} au nom de YALA TECHNOLOGIES – MAURITANIA SUARL et concerne : [décrire l'affaire réglementaire — conformité, dépôt, rapport, régime d'autorisation].\n\n[Fournir les détails, références réglementaires et documents joints.]\n\nNous confirmons notre engagement au respect intégral de la réglementation applicable et restons disponibles pour toute précision.",
        "تُوجَّه هذه المراسلة التنظيمية إلى {recipient_name} باسم شركة يالا تكنولوجيز – موريتانيا وتتعلق بـ: [صف الشأن التنظيمي — امتثال أو إيداع أو تقرير أو نظام تراخيص].\n\n[قدّم التفاصيل والمراجع التنظيمية والوثائق المرفقة.]\n\nنؤكد التزامنا بالامتثال الكامل للوائح المعمول بها ونبقى متاحين لأي توضيح.",
    ),
    # ── Operations ────────────────────────────────────────────────────────────
    "city_manager_appointment": _e(
        "person", "formal",
        "We are pleased to confirm the appointment of {recipient_name} as City Manager of YALA TECHNOLOGIES – MAURITANIA SUARL for the city of {city}, effective [effective date].\n\nIn this capacity, you are responsible for the company's operations in your city: management of drivers and couriers, service quality, local partnerships and compliance with company procedures. You report to the Operations Management.\n\nThis appointment is issued under the authority of the Chief Executive Officer.",
        "Nous avons le plaisir de confirmer la nomination de {recipient_name} au poste de Responsable de ville de YALA TECHNOLOGIES – MAURITANIA SUARL pour la ville de {city}, à compter du [date d'effet].\n\nÀ ce titre, vous êtes responsable des opérations de la société dans votre ville : gestion des chauffeurs et coursiers, qualité de service, partenariats locaux et respect des procédures de la société. Vous relevez de la Direction des Opérations.\n\nLa présente nomination est délivrée sous l'autorité du Directeur Général.",
        "يسعدنا تأكيد تعيين {recipient_name} مديراً لمدينة {city} لدى شركة يالا تكنولوجيز – موريتانيا اعتباراً من [تاريخ السريان].\n\nوبهذه الصفة، تكونون مسؤولين عن عمليات الشركة في مدينتكم: إدارة السائقين والموصلين وجودة الخدمة والشراكات المحلية والامتثال لإجراءات الشركة. وتتبعون إدارة العمليات.\n\nصدر هذا التعيين بسلطة المدير العام.",
    ),
    "driver_authorization": _e(
        "formal", "formal",
        "This letter authorizes {recipient_name}, registered driver of YALA TECHNOLOGIES – MAURITANIA SUARL, driver reference [driver code], to operate the transport service on behalf of the company in {city}.\n\nThis authorization is conditional upon the validity of the driver's documents, compliance with the service rules and applicable traffic regulations, and the maintenance of the required insurance coverage.\n\nThe bearer may present this letter to the competent authorities upon request.",
        "La présente lettre autorise {recipient_name}, chauffeur inscrit de YALA TECHNOLOGIES – MAURITANIA SUARL, référence chauffeur [code chauffeur], à exploiter le service de transport pour le compte de la société à {city}.\n\nCette autorisation est conditionnée par la validité des documents du chauffeur, le respect des règles du service et de la réglementation routière applicable, ainsi que le maintien de la couverture d'assurance requise.\n\nLe porteur peut présenter cette lettre aux autorités compétentes sur leur demande.",
        "ترخّص هذه الرسالة لـ{recipient_name}، السائق المسجل لدى شركة يالا تكنولوجيز – موريتانيا برقم السائق [رمز السائق]، بتشغيل خدمة النقل باسم الشركة في {city}.\n\nويشترط هذا الترخيص سريان وثائق السائق والامتثال لقواعد الخدمة ولوائح المرور المعمول بها والحفاظ على التغطية التأمينية المطلوبة.\n\nيمكن لحاملها تقديم هذه الرسالة إلى السلطات المختصة عند الطلب.",
    ),
    "courier_authorization": _e(
        "formal", "formal",
        "This letter authorizes {recipient_name}, registered courier of YALA TECHNOLOGIES – MAURITANIA SUARL, courier reference [courier code], to carry out delivery services on behalf of the company in {city}.\n\nThis authorization is conditional upon the validity of the courier's documents, compliance with the delivery service rules and applicable regulations.\n\nThe bearer may present this letter to the competent authorities upon request.",
        "La présente lettre autorise {recipient_name}, coursier inscrit de YALA TECHNOLOGIES – MAURITANIA SUARL, référence coursier [code coursier], à effectuer des prestations de livraison pour le compte de la société à {city}.\n\nCette autorisation est conditionnée par la validité des documents du coursier et le respect des règles du service de livraison et de la réglementation applicable.\n\nLe porteur peut présenter cette lettre aux autorités compétentes sur leur demande.",
        "ترخّص هذه الرسالة لـ{recipient_name}، الموصل المسجل لدى شركة يالا تكنولوجيز – موريتانيا برقم الموصل [رمز الموصل]، بأداء خدمات التوصيل باسم الشركة في {city}.\n\nويشترط هذا الترخيص سريان وثائق الموصل والامتثال لقواعد خدمة التوصيل واللوائح المعمول بها.\n\nيمكن لحاملها تقديم هذه الرسالة إلى السلطات المختصة عند الطلب.",
    ),
    "ambassador_appointment": _e(
        "person", "formal",
        "We are pleased to confirm the appointment of {recipient_name} as Ambassador of YALA TECHNOLOGIES – MAURITANIA SUARL, effective [effective date].\n\nAs Ambassador, you represent the company within your community: promotion of the service, support of partner recruitment and relay of the company's communications, in accordance with the ambassador programme rules.\n\nThis appointment is issued under the authority of the General Management.",
        "Nous avons le plaisir de confirmer la nomination de {recipient_name} au poste d'Ambassadeur de YALA TECHNOLOGIES – MAURITANIA SUARL, à compter du [date d'effet].\n\nEn qualité d'Ambassadeur, vous représentez la société au sein de votre communauté : promotion du service, appui au recrutement des partenaires et relais des communications de la société, conformément aux règles du programme d'ambassadeurs.\n\nLa présente nomination est délivrée sous l'autorité de la Direction Générale.",
        "يسعدنا تأكيد تعيين {recipient_name} سفيراً لشركة يالا تكنولوجيز – موريتانيا اعتباراً من [تاريخ السريان].\n\nوبصفكم سفيراً، تمثلون الشركة في مجتمعكم: الترويج للخدمة ودعم توظيف الشركاء ونقل اتصالات الشركة وفقاً لقواعد برنامج السفراء.\n\nصدر هذا التعيين بسلطة الإدارة العامة.",
    ),
    "service_activation_notice": _e(
        "formal", "formal",
        "This notice confirms the activation of the following service by YALA TECHNOLOGIES – MAURITANIA SUARL for {recipient_name}: [describe the service activated, scope and effective date].\n\nTerms of use and applicable conditions are those agreed in [contract/reference].\n\nFor any question regarding this service, please contact our support services.",
        "Le présent avis confirme l'activation du service suivant par YALA TECHNOLOGIES – MAURITANIA SUARL pour {recipient_name} : [décrire le service activé, son étendue et sa date d'effet].\n\nLes conditions d'utilisation et les modalités applicables sont celles convenues dans [contrat/référence].\n\nPour toute question relative à ce service, veuillez contacter nos services d'assistance.",
        "يؤكد هذا الإشعار تفعيل الخدمة التالية من شركة يالا تكنولوجيز – موريتانيا لصالح {recipient_name}: [صف الخدمة المفعلة ونطاقها وتاريخ سريانها].\n\nوشروط الاستخدام والأحكام المطبقة هي المتفق عليها في [العقد/المرجع].\n\nلأي استفسار بخصوص هذه الخدمة، يرجى التواصل مع خدمات الدعم لدينا.",
    ),
    "compliance_notification": _e(
        "formal", "formal",
        "Please take notice of the following compliance requirement issued by YALA TECHNOLOGIES – MAURITANIA SUARL to {recipient_name}: [state precisely the requirement, the applicable rule and the compliance deadline].\n\nFailure to comply within the stated deadline may result in [consequences — suspension of service, contractual measures].\n\nWe remain available to assist you in meeting this requirement.",
        "Veuillez prendre connaissance de l'exigence de conformité suivante adressée par YALA TECHNOLOGIES – MAURITANIA SUARL à {recipient_name} : [indiquer précisément l'exigence, la règle applicable et le délai de mise en conformité].\n\nLe non-respect dans le délai indiqué peut entraîner [conséquences — suspension de service, mesures contractuelles].\n\nNous restons à votre disposition pour vous accompagner dans la mise en conformité.",
        "يرجى الإحاطة بمتطلب الامتثال التالي الصادر من شركة يالا تكنولوجيز – موريتانيا إلى {recipient_name}: [اذكر بدقة المتطلب والقاعدة المطبقة ومهلة الامتثال].\n\nقد يؤدي عدم الامتثال خلال المهلة المحددة إلى [العواقب — تعليق الخدمة أو إجراءات تعاقدية].\n\nنبقى رهن إشارتكم لمساعدتكم في تحقيق هذا المتطلب.",
    ),
    "operational_instruction": _e(
        "internal", "internal",
        "The following operational instruction is issued by YALA TECHNOLOGIES – MAURITANIA SUARL for immediate application by all concerned staff: [state the instruction clearly — procedure, target, schedule].\n\nThis instruction applies to [scope: departments, cities, roles concerned] from the date of issue until further notice.\n\nSupervisors are responsible for verifying application and reporting any difficulty to the Operations Management.",
        "L'instruction opérationnelle suivante est émise par YALA TECHNOLOGIES – MAURITANIA SUARL pour application immédiate par l'ensemble du personnel concerné : [énoncer clairement l'instruction — procédure, objectif, calendrier].\n\nCette instruction s'applique à [périmètre : services, villes, fonctions concernés] à compter de sa date d'émission jusqu'à nouvel ordre.\n\nLes superviseurs sont chargés de vérifier l'application et de signaler toute difficulté à la Direction des Opérations.",
        "تصدر التعليمات التشغيلية التالية من شركة يالا تكنولوجيز – موريتانيا للتطبيق الفوري من جميع الموظفين المعنيين: [اذكر التعليمات بوضوح — الإجراء والهدف والجدول الزمني].\n\nتسري هذه التعليمات على [النطاق: الأقسام والمدن والأدوار المعنية] من تاريخ الصدور حتى إشعار آخر.\n\nيتحمل المشرفون مسؤولية التحقق من التطبيق وإبلاغ إدارة العمليات بأي صعوبة.",
    ),
    "partnership_agreement": _e(
        "formal", "formal",
        "This partnership agreement records the terms agreed between YALA TECHNOLOGIES – MAURITANIA SUARL and {recipient_name}.\n\nPurpose and scope: [objectives of the partnership]. Commitments of each party: [obligations]. Duration: [duration and renewal conditions]. Financial terms: [sharing/compensation arrangements]. Confidentiality and termination: [conditions].\n\nSigned in two original copies in {city}, each party acknowledging one original.",
        "Le présent accord de partenariat consigne les conditions convenues entre YALA TECHNOLOGIES – MAURITANIA SUARL et {recipient_name}.\n\nObjet et champ : [objectifs du partenariat]. Engagements de chaque partie : [obligations]. Durée : [durée et conditions de renouvellement]. Modalités financières : [modalités de partage/rémunération]. Confidentialité et résiliation : [conditions].\n\nSigné en deux exemplaires originaux à {city}, chaque partie en reconnaissant un original.",
        "تسجل اتفاقية الشراكة هذه الشروط المتفق عليها بين شركة يالا تكنولوجيز – موريتانيا و{recipient_name}.\n\nالغرض والنطاق: [أهداف الشراكة]. التزامات كل طرف: [الالتزامات]. المدة: [المدة وشروط التجديد]. الشروط المالية: [ترتيبات التقاسم/التعويض]. السرية والإنهاء: [الشروط].\n\nحُررت في نسختين أصليتين في {city}، ويقر كل طرف بنسخة أصلية.",
    ),
    "service_agreement": _e(
        "formal", "formal",
        "This service agreement records the services and conditions agreed between YALA TECHNOLOGIES – MAURITANIA SUARL and {recipient_name}.\n\nServices covered: [describe the services]. Service levels and schedules: [SLA/planning]. Remuneration and invoicing: [amounts, terms, methods]. Duration and termination: [duration, notice and conditions].\n\nSigned in two original copies in {city}.",
        "Le présent contrat de prestation consigne les services et conditions convenus entre YALA TECHNOLOGIES – MAURITANIA SUARL et {recipient_name}.\n\nPrestations couvertes : [décrire les services]. Niveaux de service et plannings : [SLA/planification]. Rémunération et facturation : [montants, modalités, méthodes]. Durée et résiliation : [durée, préavis et conditions].\n\nSigné en deux exemplaires originaux à {city}.",
        "تسجل اتفاقية الخدمة هذه الخدمات والشروط المتفق عليها بين شركة يالا تكنولوجيز – موريتانيا و{recipient_name}.\n\nالخدمات المشمولة: [صف الخدمات]. مستويات الخدمة والجداول: [اتفاقيات مستوى الخدمة/التخطيط]. الأجر والفوترة: [المبالغ والشروط والطرق]. المدة والإنهاء: [المدة والإشعار والشروط].\n\nحُررت في نسختين أصليتين في {city}.",
    ),
    "incident_report": _e(
        "internal", "internal",
        "This incident report records the facts established concerning the incident that occurred on [date] at [location], reported by [reporter].\n\nDescription of facts: [describe precisely what happened, persons and property involved]. Immediate measures taken: [actions]. Analysis and recommendations: [cause and preventive measures].\n\nThis report is transmitted to the management and concerned departments for follow-up.",
        "Le présent rapport d'incident consigne les faits établis concernant l'incident survenu le [date] à [lieu], signalé par [déclarant].\n\nDescription des faits : [décrire précisément ce qui s'est passé, personnes et biens impliqués]. Mesures immédiates prises : [actions]. Analyse et recommandations : [cause et mesures préventives].\n\nLe présent rapport est transmis à la direction et aux services concernés pour suivi.",
        "يسجل تقرير الحادث هذا الوقائع المثبتة المتعلقة بالحادث الواقع في [التاريخ] بـ[المكان]، والمبلَّغ عنه من [المُبلِّغ].\n\nوصف الوقائع: [صف بدقة ما حدث والأشخاص والممتلكات المعنية]. الإجراءات الفورية المتخذة: [الإجراءات]. التحليل والتوصيات: [السبب والإجراءات الوقائية].\n\nيُحال هذا التقرير إلى الإدارة والأقسام المعنية للمتابعة.",
    ),
}
# fmt: on


GENERIC_BODY = _l(
    "We hereby address this letter concerning the matter stated in the subject line above.\n\n[Describe precisely the purpose, references, dates and details of this correspondence.]\n\nYALA TECHNOLOGIES – MAURITANIA SUARL remains at your disposal for any additional information or supporting documents you may require, and thanks you in advance for your attention to this matter.",
    "Nous vous adressons la présente lettre concernant l'objet mentionné ci-dessus.\n\n[Décrire précisément l'objet, les références, les dates et les détails de la présente correspondance.]\n\nYALA TECHNOLOGIES – MAURITANIA SUARL reste à votre disposition pour toute information complémentaire ou pièce justificative, et vous remercie par avance de l'attention portée à cette affaire.",
    "نتقدم إليكم بهذه الرسالة بشأن الموضوع المشار إليه أعلاه.\n\n[صف بدقة الغرض والمراجع والتواريخ وتفاصيل هذه المراسلة.]\n\nتبقى شركة يالا تكنولوجيز – موريتانيا رهن إشارتكم لأي معلومات إضافية أو مستندات داعمة، وتشكركم سلفاً على اهتمامكم بهذا الموضوع.",
)


def content_for(key: str) -> dict | None:
    """Return the full content entry (greeting key, closing key, bodies) for a template."""
    return CONTENT.get(key)


def compose(key: str, language: str) -> dict | None:
    """Resolve greeting/body/closing for a template in a given language."""
    code = (language or "en").lower()[:2]
    if code not in {"en", "fr", "ar"}:
        code = "en"
    entry = CONTENT.get(key)
    if not entry:
        # Newer catalogue templates without a bespoke CONTENT entry still get a
        # complete professional letter: formal salutation, structured body with
        # an explicit fill-in instruction, formal closing.
        return {
            "greeting": GREETINGS["formal"][code],
            "body": GENERIC_BODY[code],
            "closing": CLOSINGS["formal"][code],
        }
    return {
        "greeting": GREETINGS[entry["greeting"]][code],
        "body": entry["body"][code],
        "closing": CLOSINGS[entry["closing"]][code],
    }
