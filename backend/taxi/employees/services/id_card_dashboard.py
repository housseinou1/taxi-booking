"""Employee ID card management dashboard — read-only aggregates for HR."""

from __future__ import annotations

from datetime import timedelta

from django.db.models import Count, Exists, OuterRef, Q
from django.utils import timezone

from employees.models import (
    ApprovalStage,
    AttendanceRecord,
    CandidateApplication,
    CandidateInterview,
    CardStatus,
    EmployeeDocument,
    EmployeeIDCard,
    EmploymentContract,
    EmploymentStatus,
    LeaveRecord,
    PayrollPeriod,
    StaffEmployee,
)
from security.models import AuditLog


def _active_valid_card_subquery():
    now = timezone.now()
    return EmployeeIDCard.objects.filter(
        employee_id=OuterRef("pk"),
        status=CardStatus.VALID,
    ).filter(Q(expires_at__isnull=True) | Q(expires_at__gt=now))


def build_id_card_dashboard() -> dict:
    """Counts from verified HR records only — no fabricated metrics."""
    employees = StaffEmployee.objects.all()
    cards = EmployeeIDCard.objects.select_related("employee")
    now = timezone.now()

    has_active = _active_valid_card_subquery()
    with_active = employees.filter(Exists(has_active)).count()
    total_employees = employees.count()

    active_cards = cards.filter(status=CardStatus.VALID).filter(
        Q(expires_at__isnull=True) | Q(expires_at__gt=now)
    )
    expired_cards = cards.filter(
        Q(status=CardStatus.EXPIRED)
        | Q(status=CardStatus.VALID, expires_at__lte=now)
    )

    today = now.date()
    soon = today + timedelta(days=30)
    expiring_documents = EmployeeDocument.objects.filter(
        expires_on__gte=today, expires_on__lte=soon
    ).count()
    expiring_contracts = EmploymentContract.objects.filter(
        status=EmploymentContract.Status.ACTIVE,
        end_date__gte=today,
        end_date__lte=soon,
    ).count()
    recent_activity = [
        {
            "summary": row.summary,
            "created_at": row.created_at.isoformat(),
            "entity_id": row.entity_id,
        }
        for row in AuditLog.objects.filter(entity_type__in=["employee", "id_card", "document"])
        .order_by("-created_at")[:12]
    ]

    return {
        "generated_at": now.isoformat(),
        "total_employees": total_employees,
        "employees_with_active_card": with_active,
        "employees_without_active_card": max(total_employees - with_active, 0),
        "pending_hr_verification": employees.filter(
            approval_stage=ApprovalStage.PENDING_HR
        ).count(),
        "pending_ceo_approval": employees.filter(
            approval_stage=ApprovalStage.PENDING_CEO
        ).count(),
        "total_cards_issued": cards.count(),
        "active_cards": active_cards.count(),
        "expired_cards": expired_cards.count(),
        "suspended_cards": cards.filter(status=CardStatus.SUSPENDED).count(),
        "damaged_cards": cards.filter(status=CardStatus.DAMAGED).count(),
        "lost_cards": cards.filter(status=CardStatus.LOST).count(),
        "replacement_requests": cards.filter(status=CardStatus.REPLACED).count(),
        "revoked_cards": cards.filter(status=CardStatus.REVOKED).count(),
        "replaced_cards": cards.filter(status=CardStatus.REPLACED).count(),
        "deactivated_cards": cards.filter(status=CardStatus.DEACTIVATED).count(),
        "by_department": list(
            employees.values("department")
            .annotate(count=Count("id"))
            .order_by("-count")[:20]
        ),
        "by_position": list(
            employees.values("job_title")
            .annotate(count=Count("id"))
            .order_by("-count")[:40]
        ),
        "by_city": list(
            employees.values("office_city")
            .annotate(count=Count("id"))
            .order_by("-count")
        ),
        "active_employees": employees.filter(employment_status=EmploymentStatus.ACTIVE).count(),
        "inactive_employees": employees.filter(employment_status=EmploymentStatus.INACTIVE).count(),
        "suspended_employees": employees.filter(
            employment_status=EmploymentStatus.SUSPENDED
        ).count(),
        "terminated_employees": employees.filter(
            employment_status=EmploymentStatus.TERMINATED
        ).count(),
        "with_start_date": employees.exclude(employment_start_date__isnull=True).count(),
        "without_start_date": employees.filter(employment_start_date__isnull=True).count(),
        "missing_photo": employees.filter(photo_key="").count(),
        "missing_signature": employees.filter(
            Q(signature_key="") | Q(signature_consent_confirmed=False)
        ).count(),
        "cards_expiring_within_30_days": cards.filter(
            status=CardStatus.VALID,
            expires_at__gt=now,
            expires_at__lte=now + timedelta(days=30),
        ).count(),
        "documents_expiring_within_30_days": expiring_documents,
        "contracts_expiring_within_30_days": expiring_contracts,
        "attendance_today": {
            "present": AttendanceRecord.objects.filter(
                work_date=today, status=AttendanceRecord.Status.PRESENT
            ).count(),
            "late": AttendanceRecord.objects.filter(
                work_date=today, status=AttendanceRecord.Status.LATE
            ).count(),
            "absent": AttendanceRecord.objects.filter(
                work_date=today, status=AttendanceRecord.Status.ABSENT
            ).count(),
            "on_leave": AttendanceRecord.objects.filter(
                work_date=today, status=AttendanceRecord.Status.ON_LEAVE
            ).count(),
        },
        "leave_pending": LeaveRecord.objects.filter(status=LeaveRecord.Status.PENDING).count(),
        "hiring_pipeline": {
            stage: employees.filter(approval_stage=stage).count()
            for stage in (
                ApprovalStage.PENDING_HR,
                ApprovalStage.PENDING_CEO,
                ApprovalStage.CEO_APPROVED,
                ApprovalStage.REJECTED,
            )
        },
        "employment_document_expiry_tracked": True,
        "pending_approvals": {
            "employees_hr_verification": employees.filter(
                approval_stage=ApprovalStage.PENDING_HR
            ).count(),
            "employees_ceo_approval": employees.filter(
                approval_stage=ApprovalStage.PENDING_CEO
            ).count(),
            "employees_awaiting_activation": employees.filter(
                approval_stage=ApprovalStage.CEO_APPROVED
            ).count(),
            "candidates_to_verify": CandidateApplication.objects.filter(
                stage=CandidateApplication.Stage.APPLIED
            ).count(),
            "candidates_ceo_decision": CandidateApplication.objects.filter(
                stage=CandidateApplication.Stage.PENDING_CEO
            ).count(),
            "candidates_to_register": CandidateApplication.objects.filter(
                stage=CandidateApplication.Stage.CEO_APPROVED
            ).count(),
            "interviews_scheduled": CandidateInterview.objects.filter(
                status=CandidateInterview.Status.SCHEDULED
            ).count(),
            "leave_requests": LeaveRecord.objects.filter(status=LeaveRecord.Status.PENDING).count(),
            "contracts_awaiting_approval": EmploymentContract.objects.filter(
                status=EmploymentContract.Status.DRAFT
            )
            .exclude(document_key="")
            .count(),
            "documents_unverified": EmployeeDocument.objects.filter(
                verification_status=EmployeeDocument.Verification.UNVERIFIED
            )
            .exclude(storage_key="")
            .count(),
            "payroll_awaiting_ceo": PayrollPeriod.objects.filter(
                status=PayrollPeriod.Status.PENDING_CEO
            ).count(),
        },
        "recent_activity": recent_activity,
    }
