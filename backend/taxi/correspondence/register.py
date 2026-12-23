"""Centralized HR correspondence register — the 19 document categories.

The register is a *classification layer* on top of the existing correspondence
module: every document keeps its catalog (category, subcategory) and is ALSO
classified into exactly one register category. No second document system — the
register only reads and labels `CorrespondenceDocument` rows.
"""

from __future__ import annotations


def _s(en, fr, ar):
    return {"en": en, "fr": fr, "ar": ar}


# The 19 official register categories (key + trilingual labels), in the exact
# order requested by the Direction des Ressources Humaines.
REGISTER_CATEGORIES = [
    ("nominations", _s("Appointments and Assignments", "Nominations et affectations", "التعيينات والتكليفات")),
    ("recruitment", _s("Recruitment and Hiring", "Recrutement et embauche", "التوظيف والاستقطاب")),
    ("contracts", _s("Employment Contracts", "Contrats de travail", "عقود العمل")),
    ("attestations", _s("Attestations and Certificates", "Attestations et certificats", "الإفادات والشهادات")),
    ("promotions_mutations", _s("Promotions and Transfers", "Promotions et mutations", "الترقيات والتحويلات")),
    ("authorizations", _s("Authorizations and Powers of Attorney", "Autorisations et procurations", "التفويضات والتوكيلات")),
    ("leave", _s("Leave and Absences", "Congés et absences", "الإجازات والغيابات")),
    ("mission_orders", _s("Mission Orders", "Ordres de mission", "أوامر المهمة")),
    ("training", _s("Professional Training", "Formation professionnelle", "التكوين المهني")),
    ("payroll", _s("Remuneration and Salary Attestations", "Rémunération et attestations de salaire", "الأجور وإفادات الراتب")),
    ("discipline", _s("Warnings and Discipline", "Avertissements et discipline", "الإنذارات والانضباط")),
    ("admin_notifications", _s("Administrative Notifications", "Notifications administratives", "الإشعارات الإدارية")),
    ("end_of_contract", _s("End of Contract and Resignation", "Fin de contrat et démission", "نهاية العقد والاستقالة")),
    ("general_admin", _s("General Administration", "Administration générale", "الإدارة العامة")),
    ("direction_generale", _s("Executive Management", "Direction Générale", "المديرية العامة")),
    ("banking_finance", _s("Banking and Financial Correspondence", "Correspondance bancaire et financière", "المراسلات المصرفية والمالية")),
    ("institutional", _s("Institutional Correspondence", "Correspondance institutionnelle", "المراسلات المؤسسية")),
    ("partnerships", _s("Partnerships and Business Relations", "Partenariats et relations commerciales", "الشراكات والعلاقات التجارية")),
    ("archives", _s("Documentary Archives", "Archives documentaires", "الأرشيف الوثائقي")),
]

REGISTER_CATEGORY_LABELS = {key: labels for key, labels in REGISTER_CATEGORIES}
REGISTER_CATEGORY_KEYS = set(REGISTER_CATEGORY_LABELS)

# Categories whose content is restricted even when indexed in the register —
# banking/financial and executive documents stay behind the confidential /
# approval-tier permissions (CanViewCorrespondence + can_view_confidential).
RESTRICTED_REGISTER_CATEGORIES = {"banking_finance", "direction_generale"}

# (catalog category, subcategory) -> register category. Every existing
# subcategory maps to exactly one of the 19 register categories.
SUBCATEGORY_TO_REGISTER = {
    # administration
    ("administration", "correspondance_officielle"): "general_admin",
    ("administration", "notes_circulaires"): "admin_notifications",
    ("administration", "reunions_pv"): "general_admin",
    ("administration", "autorisations_procurations"): "authorizations",
    ("administration", "missions_administratives"): "mission_orders",
    # governance
    ("governance", "decisions_dg"): "direction_generale",
    ("governance", "nominations_delegations"): "nominations",
    ("governance", "decisions_strategiques"): "direction_generale",
    ("governance", "rapports_activite"): "direction_generale",
    ("governance", "decisions_associe_unique"): "direction_generale",
    # finance & tax
    ("finance", "comptes_bancaires"): "banking_finance",
    ("finance", "financements_credits"): "banking_finance",
    ("finance", "virements_paiements"): "banking_finance",
    ("finance", "attestations_bancaires"): "banking_finance",
    ("finance", "reclamations_bancaires"): "banking_finance",
    ("tax", "correspondance_fiscale"): "banking_finance",
    ("tax", "attestations_fiscales"): "banking_finance",
    ("tax", "facturation"): "banking_finance",
    ("tax", "reglements_remboursements"): "banking_finance",
    ("tax", "rapports_comptables"): "banking_finance",
    # hr
    ("hr", "recrutement"): "recruitment",
    ("hr", "contrats_nominations"): "contracts",
    ("hr", "attestations_certificats"): "attestations",
    ("hr", "conges_absences"): "leave",
    ("hr", "formation_professionnelle"): "training",
    ("hr", "promotions_mutations"): "promotions_mutations",
    ("hr", "remuneration_attestations"): "payroll",
    ("hr", "discipline"): "discipline",
    ("hr", "fin_contrat"): "end_of_contract",
    # government / institutional
    ("government", "ministeres"): "institutional",
    ("government", "wilayas_moughataas"): "institutional",
    ("government", "municipalites"): "institutional",
    ("government", "autorites_regulation"): "institutional",
    ("government", "agrements_autorisations"): "institutional",
    ("government", "relations_institutionnelles"): "institutional",
    # cities
    ("cities", "autorisations_operationnelles"): "authorizations",
    ("cities", "correspondance_municipale"): "institutional",
    ("cities", "affectations_administratives"): "nominations",
    ("cities", "rapports_locaux"): "institutional",
    ("cities", "coordination_territoriale"): "institutional",
    # drivers
    ("drivers", "inscription_activation"): "recruitment",
    ("drivers", "attestations_collaboration"): "attestations",
    ("drivers", "documents_autorisations"): "authorizations",
    ("drivers", "formation_recompenses"): "training",
    ("drivers", "changements_ville"): "general_admin",
    ("drivers", "avertissements_suspensions"): "discipline",
    ("drivers", "fin_collaboration"): "end_of_contract",
    # riders
    ("riders", "inscription_confirmation"): "general_admin",
    ("riders", "assistance_clientele"): "general_admin",
    ("riders", "reclamations"): "general_admin",
    ("riders", "remboursements"): "general_admin",
    ("riders", "notifications_securite"): "admin_notifications",
    ("riders", "gestion_comptes"): "general_admin",
    # delivery
    ("delivery", "inscription_livreurs"): "recruitment",
    ("delivery", "attestations_collaboration"): "attestations",
    ("delivery", "confirmation_livraison"): "general_admin",
    ("delivery", "reclamations_incidents"): "general_admin",
    ("delivery", "remboursements"): "general_admin",
    ("delivery", "formation_recompenses"): "training",
    ("delivery", "gestion_comptes"): "general_admin",
    # ambassadors
    ("ambassadors", "nominations"): "nominations",
    ("ambassadors", "missions_representation"): "mission_orders",
    ("ambassadors", "attestations"): "attestations",
    ("ambassadors", "objectifs_recompenses"): "general_admin",
    ("ambassadors", "renouvellement"): "contracts",
    ("ambassadors", "fin_collaboration"): "end_of_contract",
    # partnerships & suppliers
    ("partnerships", "propositions_commerciales"): "partnerships",
    ("partnerships", "lettres_intention"): "partnerships",
    ("partnerships", "demandes_partenariat"): "partnerships",
    ("partnerships", "negociations"): "partnerships",
    ("partnerships", "conventions_partenariat"): "partnerships",
    ("partnerships", "sponsoring"): "partnerships",
    ("partnerships", "renouvellement_resiliation"): "partnerships",
    ("suppliers", "demandes_devis"): "partnerships",
    ("suppliers", "commandes"): "partnerships",
    ("suppliers", "achats"): "partnerships",
    ("suppliers", "reception_marchandises"): "partnerships",
    ("suppliers", "reclamations_fournisseurs"): "partnerships",
    ("suppliers", "maintenance_interventions"): "partnerships",
    # legal
    ("legal", "procurations_specifiques"): "authorizations",
    ("legal", "engagements"): "contracts",
    ("legal", "notifications_formelles"): "admin_notifications",
    ("legal", "reclamations_officielles"): "general_admin",
    ("legal", "confidentialite"): "general_admin",
    ("legal", "conformite_administrative"): "general_admin",
    # security
    ("security", "rapports_incident"): "general_admin",
    ("security", "autorisations_acces"): "authorizations",
    ("security", "notifications_securite"): "admin_notifications",
    ("security", "protection_donnees"): "general_admin",
    ("security", "actions_correctives"): "general_admin",
    ("security", "confidentialite"): "general_admin",
    # communications
    ("communications", "communiques_presse"): "general_admin",
    ("communications", "invitations_officielles"): "general_admin",
    ("communications", "annonces_institutionnelles"): "institutional",
    ("communications", "relations_mediatiques"): "general_admin",
    ("communications", "felicitations"): "general_admin",
    ("communications", "remerciements"): "general_admin",
    ("communications", "condoleances"): "general_admin",
    # archives
    ("archives", "bordereaux_transmission"): "archives",
    ("archives", "accuses_reception"): "archives",
    ("archives", "demandes_consultation"): "archives",
    ("archives", "attestations_remise"): "archives",
    ("archives", "notifications_archivage"): "archives",
    ("archives", "rapports_documentaires"): "archives",
}

# Fallback when a document has no matching subcategory (custom templates,
# imported documents). Every catalog category still lands in the register.
CATEGORY_TO_REGISTER = {
    "administration": "general_admin",
    "governance": "direction_generale",
    "finance": "banking_finance",
    "tax": "banking_finance",
    "hr": "general_admin",
    "government": "institutional",
    "cities": "institutional",
    "drivers": "general_admin",
    "riders": "general_admin",
    "delivery": "general_admin",
    "ambassadors": "general_admin",
    "partnerships": "partnerships",
    "suppliers": "partnerships",
    "legal": "general_admin",
    "security": "general_admin",
    "communications": "general_admin",
    "archives": "archives",
}


def resolve_register_category(category: str, subcategory: str = "") -> str:
    """Best register category for a catalog (category, subcategory) pair."""
    category = str(category or "").strip()
    subcategory = str(subcategory or "").strip()
    hit = SUBCATEGORY_TO_REGISTER.get((category, subcategory))
    if hit:
        return hit
    return CATEGORY_TO_REGISTER.get(category, "")


def document_subcategory(document) -> str:
    """Resolve a document's catalog subcategory via its template key.

    Built-in templates live in `catalog.TEMPLATES`; custom templates live in
    the `CorrespondenceTemplate` table. Both carry a subcategory slug.
    """
    key = getattr(document, "template_key", "") or ""
    if not key:
        return ""
    from correspondence.catalog import template_by_key

    builtin = template_by_key(key)
    if builtin:
        return builtin.get("subcategory") or ""
    from correspondence.models import CorrespondenceTemplate

    row = (
        CorrespondenceTemplate.objects.filter(key=key)
        .values_list("subcategory", flat=True)
        .first()
    )
    return row or ""


def derive_register_category(document) -> str:
    return resolve_register_category(document.category, document_subcategory(document))


def register_categories_payload(language: str = "en", counts: dict | None = None) -> list[dict]:
    counts = counts or {}
    return [
        {
            "key": key,
            "label": labels.get(language) or labels["en"],
            "restricted": key in RESTRICTED_REGISTER_CATEGORIES,
            "count": counts.get(key, 0),
        }
        for key, labels in REGISTER_CATEGORIES
    ]


def sync_employee_links(document, actor=None) -> list:
    """Attach the document to the StaffEmployee record it was issued for.

    `recipient_kind == "employee"` + `recipient_record_id` already identify the
    employee (set by `recipients.sanitize_recipient_link` at creation); this
    materializes the link so the employee profile can list the document. Never
    creates employee records — existing StaffEmployee rows only.
    """
    if getattr(document, "recipient_kind", "") != "employee":
        return []
    record_id = str(getattr(document, "recipient_record_id", "") or "").strip()
    if not record_id:
        return []
    try:
        pk = int(record_id)
    except (TypeError, ValueError):
        return []
    try:
        from employees.models import StaffEmployee

        employee = StaffEmployee.objects.filter(pk=pk).first()
    except Exception:
        return []
    if employee is None:
        return []
    from correspondence.models import DocumentEmployeeLink

    link, _created = DocumentEmployeeLink.objects.get_or_create(
        document=document,
        employee=employee,
        defaults={"linked_by": actor},
    )
    return [link]
