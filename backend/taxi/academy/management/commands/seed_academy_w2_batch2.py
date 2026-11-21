"""Second wave-2 content batch — authored en+fr materials (Arabic optional).

Packs: D5, D9, C4, C5, R3. Same idempotent upsert logic as
seed_academy_w2_content. Run ``academy_content_audit --sync`` afterwards.
"""

from django.core.management.base import BaseCommand

from academy.models import Course, CourseModule, Question


def _pack(code, modules, quizzes, exams):
    return {"code": code, "modules": modules, "quizzes": quizzes, "exams": exams}


def _mod(order, minutes, title_en, title_fr, body_en, body_fr, interactive=False):
    return {
        "order": order,
        "duration_minutes": minutes,
        "interactive": interactive,
        "title": {"en": title_en, "fr": title_fr},
        "content": {"en": body_en, "fr": body_fr},
    }


def _q(module_order, order, text_en, text_fr, correct, expl_en, expl_fr):
    return {
        "module_order": module_order,
        "order": order,
        "type": "tf",
        "text": {"en": text_en, "fr": text_fr},
        "correct": correct,
        "explanation": {"en": expl_en, "fr": expl_fr},
    }


def _exam(order, text_en, text_fr, correct, expl_en, expl_fr):
    return {
        "order": order,
        "type": "tf",
        "text": {"en": text_en, "fr": text_fr},
        "correct": correct,
        "explanation": {"en": expl_en, "fr": expl_fr},
    }


CONTENT_PACKS = [
    _pack(
        "D5",
        modules=[
            _mod(
                1, 12,
                "Working smarter: peak hours and positioning",
                "Travailler mieux : heures de pointe et positionnement",
                "Earnings grow when you are where riders need you. In Nouakchott, demand "
                "peaks around morning commutes, midday market hours and evening returns. "
                "Position near markets, offices, schools and busy junctions — not inside "
                "idle clusters of other drivers. Accept rides steadily instead of waiting "
                "for one perfect trip; several short consecutive trips often beat one long "
                "wait. Track your own numbers: trips per hour, fuel cost per trip, and your "
                "busiest zones. Review weekly and adjust where you position yourself.",
                "Les revenus augmentent quand vous êtes là où les clients ont besoin de "
                "vous. À Nouakchott, la demande culmine aux trajets du matin, au marché de "
                "midi et aux retours du soir. Positionnez-vous près des marchés, bureaux, "
                "écoles et carrefours fréquentés — pas au milieu des groupes de chauffeurs "
                "inactifs. Enchaînez les courses plutôt que d'attendre le trajet parfait : "
                "plusieurs courtes courses valent souvent mieux qu'une longue attente. "
                "Suivez vos chiffres : courses par heure, coût carburant par course, zones "
                "rentables. Analysez chaque semaine et ajustez votre positionnement.",
            ),
            _mod(
                2, 10,
                "Fuel, maintenance and the true cost per kilometre",
                "Carburant, entretien et le vrai coût au kilomètre",
                "A trip only earns if the fare exceeds its real cost. Scenario: a distant "
                "ride request across the city during heavy traffic. Before accepting, "
                "estimate fuel burn — slow traffic roughly doubles consumption — plus wear "
                "on tyres and brakes. Keep a simple notebook: daily fuel, maintenance set "
                "aside as a fixed amount per trip, phone data, platform deductions. "
                "Scenario: two offers — one long trip at a low fare, or three short trips "
                "nearby. The informed driver compares total profit, not the biggest fare. "
                "Drivers who know their true cost per kilometre keep more of what they earn.",
                "Une course ne rapporte que si le tarif dépasse son coût réel. Scénario : "
                "une course lointaine en plein embouteillage. Avant d'accepter, estimez la "
                "consommation — la circulation lente la double environ — plus l'usure des "
                "pneus et des freins. Tenez un carnet : carburant quotidien, provision "
                "d'entretien par course, données mobile, commissions. Scénario : deux "
                "offres — une longue course à bas tarif ou trois courtes courses proches. "
                "Le chauffeur avisé compare le profit total, pas le plus gros tarif. Qui "
                "connaît son vrai coût au kilomètre garde davantage de ses gains.",
                interactive=True,
            ),
        ],
        quizzes=[
            _q(1, 1,
               "Positioning inside a cluster of idle drivers usually increases trip requests.",
               "Se placer au milieu d'un groupe de chauffeurs inactifs augmente les demandes.",
               "false",
               "Idle clusters mean more competition — position near demand instead.",
               "Les groupes inactifs signifient plus de concurrence — placez-vous près de la demande."),
            _q(2, 2,
               "Slow traffic roughly doubles fuel consumption compared with free-flowing driving.",
               "La circulation lente double environ la consommation de carburant.",
               "true",
               "Stop-and-go driving burns fuel covering little distance — factor it into distant requests.",
               "Le stop-and-go consomme pour peu de distance — comptez-le dans les courses lointaines."),
        ],
        exams=[
            _exam(1,
                  "Several short consecutive trips often earn more than waiting for one perfect long trip.",
                  "Plusieurs courtes courses enchaînées rapportent souvent plus qu'attendre le trajet parfait.",
                  "true",
                  "Idle waiting earns nothing — steady trips compound across the day.",
                  "Attendre ne rapporte rien — les courses enchaînées s'accumulent dans la journée."),
            _exam(2,
                  "The biggest fare is always the most profitable trip.",
                  "Le plus gros tarif est toujours la course la plus rentable.",
                  "false",
                  "Profit equals fare minus fuel, wear and time.",
                  "Le profit égale le tarif moins le carburant, l'usure et le temps."),
            _exam(3,
                  "In Nouakchott, demand typically peaks around morning commutes, midday market hours and evening returns.",
                  "À Nouakchott, la demande culmine aux trajets du matin, au marché de midi et aux retours du soir.",
                  "true",
                  "Working peak windows puts you where riders already are.",
                  "Travailler les heures de pointe vous place là où les clients sont."),
            _exam(4,
                  "Tracking trips per hour and fuel per trip helps you choose better positions.",
                  "Suivre les courses par heure et le carburant par course aide à choisir de meilleures positions.",
                  "true",
                  "Numbers reveal which zones and hours actually pay.",
                  "Les chiffres révèlent quelles zones et heures paient vraiment."),
            _exam(5,
                  "Maintenance should be budgeted as a fixed amount set aside from every trip.",
                  "L'entretien doit être budgété comme une somme fixe mise de côté à chaque course.",
                  "true",
                  "Setting aside per trip prevents one repair from wiping out a week's earnings.",
                  "Provisionner à chaque course évite qu'une réparation efface une semaine de gains."),
            _exam(6,
                  "Reviewing your weekly numbers is a waste of driving time.",
                  "Analyser ses chiffres hebdomadaires fait perdre du temps de conduite.",
                  "false",
                  "Weekly review shows what to repeat and what to change — it raises future earnings.",
                  "L'analyse hebdomadaire montre quoi répéter et quoi changer — elle augmente les gains."),
        ],
    ),
    _pack(
        "D9",
        modules=[
            _mod(
                1, 11,
                "Professional ethics on every trip",
                "L'éthique professionnelle à chaque course",
                "Passengers trust you with their safety, their belongings and their "
                "personal information. Professional ethics means: honest fares — never "
                "inflate, never take the long way to charge more; courtesy — greet "
                "passengers, help with bags, respect their pace; reliability — accept only "
                "rides you can actually complete; discretion — passenger conversations, "
                "destinations and phone numbers are private. A driver with strong ethics "
                "earns repeat customers, five-star ratings and fewer disputes. One "
                "dishonest trip can end a driving career.",
                "Les passagers vous confient leur sécurité, leurs affaires et leurs "
                "informations personnelles. L'éthique professionnelle, c'est : des tarifs "
                "honnêtes — jamais gonflés, jamais de détour pour facturer plus ; la "
                "courtoisie — saluer, aider avec les bagages ; la fiabilité — n'acceptez "
                "que les courses que vous pouvez accomplir ; la discrétion — "
                "conversations, destinations et numéros restent privés. Un chauffeur "
                "éthique gagne des clients réguliers et cinq étoiles. Une seule course "
                "malhonnête peut mettre fin à une carrière.",
            ),
            _mod(
                2, 10,
                "Passenger privacy and data protection",
                "Vie privée des passagers et protection des données",
                "You see where people live, work and travel — treat that knowledge as "
                "confidential. Never share a passenger's name, phone number, address or "
                "trip history with anyone, including friends asking 'who was in your "
                "car'. Never photograph passengers or their documents. Scenario: a rider "
                "leaves a phone in your car — contact them through the app and return it "
                "unopened; do not browse its contents. Scenario: someone offers money for "
                "a regular customer's home address — refuse and report it. Privacy "
                "breaches destroy trust and may have legal consequences.",
                "Vous voyez où les gens vivent, travaillent et se déplacent — traitez ces "
                "informations comme confidentielles. Ne partagez jamais le nom, le numéro, "
                "l'adresse ou l'historique d'un passager, même avec des amis qui demandent "
                "« qui était dans ta voiture ». Ne photographiez jamais passagers ou "
                "documents. Scénario : un client oublie son téléphone — contactez-le via "
                "l'application et restituez-le fermé ; n'en copiez rien. Scénario : on "
                "propose de l'argent contre l'adresse d'une cliente régulière — refusez et "
                "signalez. Une atteinte à la vie privée détruit la confiance et peut avoir "
                "des conséquences légales.",
                interactive=True,
            ),
        ],
        quizzes=[
            _q(1, 1,
               "Taking a longer route to charge a higher fare is acceptable if the passenger does not notice.",
               "Prendre un itinéraire plus long pour facturer plus est acceptable si le passager ne s'en rend pas compte.",
               "false",
               "Inflating fares through detours is dishonest and violates platform rules.",
               "Gonfler le tarif par un détour est malhonnête et enfreint les règles."),
            _q(2, 2,
               "A passenger's home address and phone number must be treated as confidential.",
               "L'adresse et le numéro de téléphone d'un passager doivent rester confidentiels.",
               "true",
               "Personal data belongs to the passenger — sharing it is a privacy breach.",
               "Les données personnelles appartiennent au passager — les partager est une violation."),
        ],
        exams=[
            _exam(1,
                  "Professional ethics includes honest fares, courtesy, reliability and discretion.",
                  "L'éthique professionnelle inclut tarifs honnêtes, courtoisie, fiabilité et discrétion.",
                  "true",
                  "These four behaviours build trust and repeat business.",
                  "Ces quatre comportements créent la confiance et la fidélité."),
            _exam(2,
                  "It is acceptable to tell a friend which passenger was in your car earlier.",
                  "On peut dire à un ami quel passager était dans la voiture plus tôt.",
                  "false",
                  "Trip details are confidential — sharing them breaches passenger privacy.",
                  "Les trajets sont confidentiels — les partager viole la vie privée."),
            _exam(3,
                  "If a passenger leaves a phone behind, you may browse it to identify the owner.",
                  "Si un passager oublie son téléphone, on peut le parcourir pour identifier le propriétaire.",
                  "false",
                  "Never open a device — return it through the app unopened.",
                  "N'ouvrez jamais un appareil — restituez-le via l'application sans l'ouvrir."),
            _exam(4,
                  "Selling a customer's home address to a third party is a serious violation to refuse and report.",
                  "Vendre l'adresse d'un client à un tiers est une violation grave à refuser et signaler.",
                  "true",
                  "Address disclosure endangers the customer — refuse and report immediately.",
                  "Divulguer une adresse met le client en danger — refusez et signalez."),
            _exam(5,
                  "Accepting a ride you cannot complete shows reliability.",
                  "Accepter une course qu'on ne peut pas accomplir montre de la fiabilité.",
                  "false",
                  "Reliability means only accepting what you can actually deliver.",
                  "La fiabilité, c'est n'accepter que ce qu'on peut réellement faire."),
            _exam(6,
                  "One dishonest trip can permanently damage a driving career.",
                  "Une seule course malhonnête peut endommager durablement une carrière.",
                  "true",
                  "Trust takes months to build and one incident to destroy.",
                  "La confiance se construit en des mois et se détruit en un incident."),
        ],
    ),
    _pack(
        "C4",
        modules=[
            _mod(
                1, 11,
                "Communicating with customers before and during delivery",
                "Communiquer avec le client avant et pendant la livraison",
                "Good communication prevents most delivery problems. When you accept a "
                "delivery, confirm the address details — Nouakchott neighbourhoods often "
                "share similar names, so ask for a landmark: a pharmacy, a school, a "
                "mosque. Call before arriving so the customer is ready; it shortens "
                "waiting time and protects packages. If delayed by traffic or a "
                "checkpoint, message the customer early — silence creates complaints. At "
                "handover, confirm the recipient's name, hand over the package carefully, "
                "and thank the customer. If nobody answers, follow the platform's "
                "failed-delivery steps instead of leaving the parcel outside.",
                "Une bonne communication évite la plupart des problèmes. En acceptant une "
                "course, confirmez l'adresse — les quartiers de Nouakchott portent souvent "
                "des noms similaires, demandez un repère : une pharmacie, une école, une "
                "mosquée. Appelez avant d'arriver pour que le client soit prêt ; cela "
                "réduit l'attente et protège le colis. En cas de retard, prévenez tôt — "
                "le silence crée des plaintes. À la remise, confirmez le nom du "
                "destinataire, remettez le colis soigneusement et remerciez. Sans "
                "réponse, suivez la procédure d'échec de livraison au lieu d'abandonner "
                "le colis dehors.",
            ),
            _mod(
                2, 10,
                "Handling difficult deliveries professionally",
                "Gérer les livraisons difficiles avec professionnalisme",
                "Scenario: the address is wrong and the customer is unreachable. Stay "
                "calm — call twice, wait the required time, then report a failed "
                "delivery in the app instead of improvising. Scenario: the customer "
                "claims the package is damaged. Do not argue — photograph the package as "
                "delivered, report through the app, and let the dispute process decide. "
                "Scenario: a recipient demands you open the parcel before paying. Parcels "
                "stay sealed — explain the policy politely and follow the delivery steps. "
                "Never abandon a package, never hand it to an unverified person, and "
                "never let frustration reach the customer.",
                "Scénario : l'adresse est fausse et le client injoignable. Restez calme — "
                "appelez deux fois, attendez le délai requis, puis signalez un échec de "
                "livraison dans l'application au lieu d'improviser. Scénario : le client "
                "dit que le colis est endommagé. Ne discutez pas — photographiez le colis "
                "remis, signalez dans l'application et laissez la procédure trancher. "
                "Scénario : un destinataire exige l'ouverture du colis avant paiement. "
                "Les colis restent scellés — expliquez la règle poliment et suivez la "
                "procédure. N'abandonnez jamais un colis, ne le remettez pas à une "
                "personne non vérifiée, et ne laissez pas la frustration atteindre le "
                "client.",
                interactive=True,
            ),
        ],
        quizzes=[
            _q(1, 1,
               "Asking for a landmark helps when neighbourhood addresses are similar.",
               "Demander un repère aide quand les adresses des quartiers se ressemblent.",
               "true",
               "A landmark removes ambiguity faster than a street name alone.",
               "Un repère lève l'ambiguïté plus vite qu'un nom de rue seul."),
            _q(2, 2,
               "If the recipient insists, you should open the parcel to prove its contents.",
               "Si le destinataire insiste, il faut ouvrir le colis pour prouver son contenu.",
               "false",
               "Parcels stay sealed — opening one breaks the delivery policy.",
               "Les colis restent scellés — les ouvrir enfreint la règle."),
        ],
        exams=[
            _exam(1,
                  "Calling the customer before arriving shortens waiting time and protects the package.",
                  "Appeler le client avant d'arriver réduit l'attente et protège le colis.",
                  "true",
                  "A ready recipient means a faster, safer handover.",
                  "Un destinataire prêt signifie une remise plus rapide et sûre."),
            _exam(2,
                  "If delayed, it is better to stay silent than to worry the customer.",
                  "En cas de retard, mieux vaut rester silencieux qu'inquiéter le client.",
                  "false",
                  "Early warning prevents complaints — silence guarantees them.",
                  "Prévenir tôt évite les plaintes — le silence les garantit."),
            _exam(3,
                  "Leaving the parcel outside the door is an acceptable alternative when nobody answers.",
                  "Laisser le colis devant la porte est acceptable quand personne ne répond.",
                  "false",
                  "Follow the failed-delivery steps — an unattended parcel is a lost parcel.",
                  "Suivez la procédure d'échec — un colis sans surveillance est un colis perdu."),
            _exam(4,
                  "When a customer reports a damaged package, photographing and reporting through the app is the correct response.",
                  "Quand un client signale un colis abîmé, photographier et signaler dans l'application est la bonne réaction.",
                  "true",
                  "Evidence plus the dispute process protects both you and the customer.",
                  "La preuve et la procédure de litige vous protègent, vous et le client."),
            _exam(5,
                  "Handing a parcel to any person who opens the door is fine if they seem friendly.",
                  "Remettre le colis à quiconque ouvre la porte convient s'il semble aimable.",
                  "false",
                  "Confirm the recipient's name — appearance proves nothing.",
                  "Confirmez le nom du destinataire — l'apparence ne prouve rien."),
            _exam(6,
                  "Nouakchott neighbourhoods can share similar names, so address confirmation matters.",
                  "Les quartiers de Nouakchott peuvent avoir des noms proches, d'où l'importance de confirmer l'adresse.",
                  "true",
                  "Confirming the address and a landmark prevents wrong-zone trips.",
                  "Confirmer l'adresse et un repère évite les trajets vers le mauvais quartier."),
        ],
    ),
    _pack(
        "C5",
        modules=[
            _mod(
                1, 11,
                "Recognizing delivery fraud",
                "Reconnaître la fraude à la livraison",
                "Fraud targets couriers because you carry goods and cash. Common patterns: "
                "a fake customer orders a delivery to a remote spot, then a 'colleague' "
                "calls claiming the order changed; a buyer pays with a doctored "
                "mobile-money screenshot instead of a real confirmation; someone asks you "
                "to pay a 'release fee' to deliver a valuable parcel. Rules that protect "
                "you: never release a parcel without the verified delivery steps; confirm "
                "payment inside the official app, never from a screenshot the customer "
                "shows you; the platform never asks couriers for money or codes by phone. "
                "When something feels wrong, stop and report through the app.",
                "La fraude cible les coursiers car ils transportent marchandises et "
                "argent. Schémas fréquents : un faux client commande vers un lieu isolé "
                "puis un « collègue » appelle pour modifier la commande ; un acheteur "
                "paie avec une capture falsifiée au lieu d'une vraie confirmation ; on "
                "vous demande une « taxe de déblocage » pour un colis de valeur. Règles "
                "de protection : ne remettez jamais un colis sans la procédure vérifiée ; "
                "confirmez le paiement dans l'application officielle, jamais sur une "
                "capture du client ; la plateforme ne demande jamais d'argent ni de code "
                "par téléphone. En cas de doute, arrêtez et signalez.",
            ),
            _mod(
                2, 10,
                "Digital payments: verification before handover",
                "Paiements numériques : vérifier avant de remettre",
                "Scenario: the buyer shows a payment screenshot on their phone. It proves "
                "nothing — screenshots are edited in minutes. Check your own app for a "
                "confirmed transaction with the correct amount and reference. Scenario: "
                "payment 'pending'. Wait for confirmation or decline the handover; once "
                "the parcel leaves your hands, the dispute is yours. For cash-on-"
                "delivery, count the money in front of the customer and keep collected "
                "cash separate so a single incident cannot take the day's earnings. "
                "Scenario: someone offers a big tip to skip app verification — that is "
                "how theft works. The rule is always the same: no verified payment, no "
                "handover.",
                "Scénario : l'acheteur montre une capture de paiement sur son téléphone. "
                "Elle ne prouve rien — les captures se modifient en minutes. Vérifiez "
                "votre application : transaction confirmée, montant et référence "
                "corrects. Scénario : paiement « en attente ». Attendez la confirmation "
                "ou refusez la remise ; une fois le colis parti, le litige est pour "
                "vous. En paiement à la livraison, comptez l'argent devant le client et "
                "gardez les espèces séparées pour qu'un incident n'emporte pas la "
                "journée. Scénario : on offre un gros pourboire pour sauter la "
                "vérification — c'est ainsi que fonctionne le vol. La règle est toujours "
                "la même : pas de paiement vérifié, pas de remise.",
                interactive=True,
            ),
        ],
        quizzes=[
            _q(1, 1,
               "The platform may call couriers to request a release fee for valuable parcels.",
               "La plateforme peut appeler les coursiers pour demander une taxe de déblocage.",
               "false",
               "The platform never asks couriers for money by phone — that call is fraud.",
               "La plateforme ne demande jamais d'argent par téléphone — cet appel est une fraude."),
            _q(2, 2,
               "A payment screenshot shown by the buyer is reliable proof of payment.",
               "Une capture d'écran de paiement montrée par l'acheteur est une preuve fiable.",
               "false",
               "Only the confirmed transaction in your own app proves payment.",
               "Seule la transaction confirmée dans votre application prouve le paiement."),
        ],
        exams=[
            _exam(1,
                  "Payment must be verified inside the official app before any parcel handover.",
                  "Le paiement doit être vérifié dans l'application officielle avant toute remise.",
                  "true",
                  "No verified payment, no handover — screenshots prove nothing.",
                  "Pas de paiement vérifié, pas de remise — les captures ne prouvent rien."),
            _exam(2,
                  "A request to pay a 'release fee' to deliver a parcel is a known fraud pattern.",
                  "Une demande de « taxe de déblocage » pour livrer un colis est une fraude connue.",
                  "true",
                  "Legitimate deliveries never require the courier to pay first.",
                  "Une livraison légitime n'exige jamais que le coursier paie d'abord."),
            _exam(3,
                  "Cash collected on delivery should be kept mixed with personal money for simplicity.",
                  "L'argent collecté à la livraison doit être mélangé avec l'argent personnel.",
                  "false",
                  "Separating cash limits losses and keeps the books honest.",
                  "Séparer l'argent limite les pertes et garde les comptes propres."),
            _exam(4,
                  "If a delivery detail feels wrong, stopping and reporting through the app is the professional response.",
                  "Si un détail de livraison semble suspect, s'arrêter et signaler dans l'application est la bonne réaction.",
                  "true",
                  "Reporting early protects you, the customer and the platform.",
                  "Signaler tôt vous protège, vous, le client et la plateforme."),
            _exam(5,
                  "A last-minute call changing the delivery spot to a remote area should be treated with suspicion.",
                  "Un appel de dernière minute changeant le lieu de livraison vers une zone isolée doit éveiller la méfiance.",
                  "true",
                  "Remote-location changes are a classic robbery setup — verify in the app first.",
                  "Les changements vers un lieu isolé sont un piège classique — vérifiez d'abord."),
            _exam(6,
                  "Counting cash in front of the customer prevents disputes about short payment.",
                  "Compter l'argent devant le client évite les litiges sur le montant.",
                  "true",
                  "Both parties see the same count — no later disagreement.",
                  "Les deux parties voient le même compte — pas de désaccord ensuite."),
        ],
    ),
    _pack(
        "R3",
        modules=[
            _mod(
                1, 10,
                "Protecting your payments",
                "Protéger vos paiements",
                "Your ride payment should only ever move through the app or a method "
                "shown on your receipt. Never pay a driver or a 'helper' in advance for a "
                "ride the app has not confirmed. Mobile-money PIN codes are private — no "
                "driver, agent or caller needs your PIN; anyone asking for it is "
                "attempting theft. After paying digitally, check the in-app receipt: "
                "correct amount, correct driver name, correct trip. If charged twice or "
                "the wrong amount, report it through the app immediately with the "
                "receipt — disputes are resolved from records, not memory.",
                "Le paiement de votre course ne doit passer que par l'application ou un "
                "moyen figurant sur votre reçu. Ne payez jamais un chauffeur ou un "
                "« intermédiaire » à l'avance pour une course non confirmée. Votre code "
                "PIN mobile-money est privé — aucun chauffeur, agent ou appelant n'en a "
                "besoin ; quiconque le demande tente un vol. Après un paiement "
                "numérique, vérifiez le reçu dans l'application : montant, nom du "
                "chauffeur et trajet corrects. En cas de double débit ou de mauvais "
                "montant, signalez-le immédiatement avec le reçu — les litiges se "
                "résolvent sur les enregistrements, pas de mémoire.",
            ),
            _mod(
                2, 9,
                "Guarding your personal information",
                "Protéger vos informations personnelles",
                "Your account holds your name, phone, trips and payment details. Never "
                "share your password or login code — support will never ask for them. "
                "Scenario: a message claims your account will be blocked unless you reply "
                "with a code — that is phishing; report it. Lock your phone screen and "
                "avoid saving payment PINs in notes. When a driver cancels and asks you "
                "to book 'off-app' for a better price, decline — off-app trips have no "
                "record, no support and no protection. Keep your app updated; older "
                "versions miss security fixes.",
                "Votre compte contient nom, téléphone, trajets et données de paiement. Ne "
                "partagez jamais votre mot de passe ni votre code de connexion — le "
                "support ne les demande jamais. Scénario : un message prétend que votre "
                "compte sera bloqué sans renvoi d'un code — c'est du phishing ; "
                "signalez-le. Verrouillez votre écran et n'enregistrez pas vos PIN dans "
                "vos notes. Si un chauffeur annule et propose une course « hors "
                "application » moins chère, refusez — ces trajets n'ont ni trace, ni "
                "support, ni protection. Maintenez l'application à jour ; les anciennes "
                "versions manquent les correctifs de sécurité.",
                interactive=True,
            ),
        ],
        quizzes=[
            _q(1, 1,
               "A driver may legitimately ask for your mobile-money PIN to process a fare.",
               "Un chauffeur peut légitimement demander votre code PIN mobile-money.",
               "false",
               "Nobody ever needs your PIN — anyone asking is attempting theft.",
               "Personne n'a besoin de votre PIN — quiconque le demande tente un vol."),
            _q(2, 2,
               "Off-app trips arranged directly with a driver keep the same protections as in-app trips.",
               "Les trajets hors application gardent les mêmes protections que dans l'application.",
               "false",
               "Off-app trips have no record and no support — decline them.",
               "Les trajets hors application n'ont ni trace ni support — refusez-les."),
        ],
        exams=[
            _exam(1,
                  "Your PIN code should never be shared with drivers, agents or callers.",
                  "Votre code PIN ne doit jamais être partagé avec un chauffeur, un agent ou un appelant.",
                  "true",
                  "PINs are for your eyes only — sharing one hands over your money.",
                  "Le PIN est pour vous seul — le partager revient à donner votre argent."),
            _exam(2,
                  "Paying a driver in advance for an unconfirmed ride is safe as long as they promise to come.",
                  "Payer un chauffeur à l'avance pour une course non confirmée est sûr s'il promet de venir.",
                  "false",
                  "Advance payment without an app record leaves no proof if they never arrive.",
                  "Un paiement anticipé sans trace ne laisse aucune preuve s'il ne vient pas."),
            _exam(3,
                  "After paying digitally, checking the in-app receipt confirms the amount and driver.",
                  "Après un paiement numérique, vérifier le reçu confirme le montant et le chauffeur.",
                  "true",
                  "The receipt is your evidence for any later dispute.",
                  "Le reçu est votre preuve en cas de litige."),
            _exam(4,
                  "A message threatening to block your account unless you send a code is phishing.",
                  "Un message menaçant de bloquer votre compte sans renvoi d'un code est du phishing.",
                  "true",
                  "Support never asks for codes — report the message instead of replying.",
                  "Le support ne demande jamais de code — signalez le message."),
            _exam(5,
                  "Keeping the app updated ensures you receive the latest security fixes.",
                  "Maintenir l'application à jour garantit les derniers correctifs de sécurité.",
                  "true",
                  "Updates close vulnerabilities that scammers exploit.",
                  "Les mises à jour ferment les failles exploitées par les fraudeurs."),
            _exam(6,
                  "Payment disputes are resolved from app records and receipts, not from memory.",
                  "Les litiges de paiement se résolvent sur les enregistrements, pas de mémoire.",
                  "true",
                  "Receipts and records decide disputes — keep them.",
                  "Reçus et enregistrements tranchent les litiges — conservez-les."),
        ],
    ),
]


class Command(BaseCommand):
    help = "Seed wave-2 content batch 2 (D5, D9, C4, C5, R3) — en+fr."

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
                f"{len(pack['quizzes'])} quizzes, {len(pack['exams'])} exam questions."
            )
