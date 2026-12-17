"""Recruitment & onboarding: candidates, verification, interviews, CEO decision, registration.

A candidate is not an employee. The pipeline is deliberately human-driven:

    applied -> verified -> interview -> pending_ceo -> ceo_approved -> registered

Nothing here approves, scores or hires automatically. Registration creates the employee
record at the ``ceo_approved`` stage (the CEO already decided), so the existing
activation step and ID card issuance follow without a second approval round.
"""

from __future__ import annotations

from datetime import timedelta

from django.db import transaction
from django.db.models import Q
from django.shortcuts import get_object_or_404
from django.utils import timezone
from django.utils.dateparse import parse_date, parse_datetime
from rest_framework import status
from rest_framework.response import Response
from rest_framework.views import APIView

from employees.models import (
    ApprovalStage,
    CandidateApplication,
    CandidateInterview,
    EmployeeDocument,
    EmployeeIDCard,
    EmploymentContract,
    EmploymentStatus,
    StaffEmployee,
)
from employees.permissions import IsEmployeeAdministrator, IsHrManager, IsHrStaff
from employees.services.audit import log_employee_event
from employees.services.number_service import create_staff_employee

Stage = CandidateApplication.Stage
OPEN_STAGES = {Stage.APPLIED, Stage.VERIFIED, Stage.INTERVIEW, Stage.PENDING_CEO}
EDITABLE_FIELDS = (
    "full_name",
    "phone",
    "email",
    "position",
    "department",
    "office_city",
    "source",
    "notes",
)
OFFICE_CITIES = ("Nouakchott", "Nouadhibou")


def _text(value, limit):
    return str(value or "").strip()[:limit]


def _interview(row: CandidateInterview) -> dict:
    return {
        "id": row.id,
        "candidate_id": row.candidate_id,
        "candidate_reference": row.candidate.reference,
        "candidate_name": row.candidate.full_name,
        "scheduled_at": row.scheduled_at,
        "mode": row.mode,
        "location": row.location,
        "interviewer_name": row.interviewer_name,
        "status": row.status,
        "score": row.score,
        "recommendation": row.recommendation,
        "notes": row.notes,
        "completed_at": row.completed_at,
    }


def _candidate(row: CandidateApplication, *, with_interviews: bool = False) -> dict:
    data = {
        "id": row.id,
        "reference": row.reference,
        "full_name": row.full_name,
        "phone": row.phone,
        "email": row.email,
        "position": row.position,
        "department": row.department,
        "office_city": row.office_city,
        "source": row.source,
        "notes": row.notes,
        "applied_on": row.applied_on,
        "stage": row.stage,
        "identity_verified": row.identity_verified,
        "references_verified": row.references_verified,
        "qualifications_verified": row.qualifications_verified,
        "verification_notes": row.verification_notes,
        "verified_at": row.verified_at,
        "decision_note": row.decision_note,
        "decided_at": row.decided_at,
        "employee_number": row.employee.employee_number if row.employee_id else "",
        "interview_count": row.interviews.count(),
    }
    if with_interviews:
        data["interviews"] = [_interview(item) for item in row.interviews.all()]
    return data


def _log(request, event, candidate, summary, **details):
    log_employee_event(
        request,
        event=event,
        summary=summary,
        entity_id=candidate.reference,
        details=details,
    )


class CandidateListCreateView(APIView):
    permission_classes = [IsHrStaff]

    def get(self, request):
        params = request.query_params
        rows = CandidateApplication.objects.select_related("employee")
        stage = (params.get("stage") or "").strip()
        if stage in Stage.values:
            rows = rows.filter(stage=stage)
        search = (params.get("search") or "").strip()
        if search:
            rows = rows.filter(
                Q(full_name__icontains=search)
                | Q(position__icontains=search)
                | Q(department__icontains=search)
                | Q(phone__icontains=search)
                | Q(email__icontains=search)
            )
        counts = {value: 0 for value in Stage.values}
        for row in CandidateApplication.objects.values_list("stage", flat=True):
            counts[row] = counts.get(row, 0) + 1
        return Response(
            {"counts": counts, "results": [_candidate(row) for row in rows[:300]]}
        )

    def post(self, request):
        name = _text(request.data.get("full_name"), 200)
        if not name:
            return Response({"detail": "The candidate's full name is required."}, status=400)
        city = _text(request.data.get("office_city"), 60) or OFFICE_CITIES[0]
        if city not in OFFICE_CITIES:
            return Response({"detail": "Choose Nouakchott or Nouadhibou."}, status=400)
        email = _text(request.data.get("email"), 254)
        if email and "@" not in email:
            return Response({"detail": "Enter a valid email address."}, status=400)
        applied_on = parse_date(str(request.data.get("applied_on") or "")) or timezone.localdate()
        candidate = CandidateApplication.objects.create(
            full_name=name,
            phone=_text(request.data.get("phone"), 40),
            email=email,
            position=_text(request.data.get("position"), 120),
            department=_text(request.data.get("department"), 120),
            office_city=city,
            source=_text(request.data.get("source"), 80),
            notes=_text(request.data.get("notes"), 2000),
            applied_on=applied_on,
            created_by=request.user,
        )
        _log(request, "candidate.create", candidate, f"Recorded candidate {candidate.reference}")
        return Response(_candidate(candidate, with_interviews=True), status=status.HTTP_201_CREATED)


class CandidateDetailView(APIView):
    permission_classes = [IsHrStaff]

    def get(self, request, pk):
        candidate = get_object_or_404(CandidateApplication.objects.select_related("employee"), pk=pk)
        return Response(_candidate(candidate, with_interviews=True))

    def patch(self, request, pk):
        candidate = get_object_or_404(CandidateApplication, pk=pk)
        if candidate.stage not in OPEN_STAGES:
            return Response({"detail": "A closed application can no longer be edited."}, status=400)
        changed = []
        for field in EDITABLE_FIELDS:
            if field not in request.data:
                continue
            value = _text(request.data.get(field), 2000 if field == "notes" else 200)
            if field == "full_name" and not value:
                return Response({"detail": "The candidate's full name is required."}, status=400)
            if field == "office_city" and value not in OFFICE_CITIES:
                return Response({"detail": "Choose Nouakchott or Nouadhibou."}, status=400)
            if field == "email" and value and "@" not in value:
                return Response({"detail": "Enter a valid email address."}, status=400)
            setattr(candidate, field, value)
            changed.append(field)
        if changed:
            candidate.save()
            _log(request, "candidate.update", candidate, f"Updated candidate {candidate.reference}", fields=changed)
        return Response(_candidate(candidate, with_interviews=True))


class CandidateVerifyView(APIView):
    """Record the outcome of HR's checks. All three checks complete the verification."""

    permission_classes = [IsHrManager]

    def post(self, request, pk):
        candidate = get_object_or_404(CandidateApplication, pk=pk)
        if candidate.stage not in {Stage.APPLIED, Stage.VERIFIED}:
            return Response({"detail": "Verification applies to a new application."}, status=400)
        for field in ("identity_verified", "references_verified", "qualifications_verified"):
            if field in request.data:
                setattr(candidate, field, bool(request.data.get(field)))
        if "verification_notes" in request.data:
            candidate.verification_notes = _text(request.data.get("verification_notes"), 300)
        if candidate.verification_complete:
            candidate.stage = Stage.VERIFIED
            candidate.verified_at = timezone.now()
            candidate.verified_by = request.user
        else:
            candidate.stage = Stage.APPLIED
            candidate.verified_at = None
            candidate.verified_by = None
        candidate.save()
        _log(
            request,
            "candidate.verify",
            candidate,
            f"Recorded verification checks for {candidate.reference}",
            complete=candidate.verification_complete,
        )
        return Response(_candidate(candidate, with_interviews=True))


class CandidateInterviewCreateView(APIView):
    permission_classes = [IsHrStaff]

    def post(self, request, pk):
        candidate = get_object_or_404(CandidateApplication, pk=pk)
        if candidate.stage not in {Stage.VERIFIED, Stage.INTERVIEW}:
            return Response({"detail": "Interviews follow candidate verification."}, status=400)
        when = parse_datetime(str(request.data.get("scheduled_at") or ""))
        if when is None:
            return Response({"detail": "Choose the interview date and time."}, status=400)
        if timezone.is_naive(when):
            when = timezone.make_aware(when)
        mode = request.data.get("mode") or CandidateInterview.Mode.IN_PERSON
        if mode not in CandidateInterview.Mode.values:
            return Response({"detail": "Choose an interview type."}, status=400)
        interview = CandidateInterview.objects.create(
            candidate=candidate,
            scheduled_at=when,
            mode=mode,
            location=_text(request.data.get("location"), 160),
            interviewer_name=_text(request.data.get("interviewer_name"), 120),
            created_by=request.user,
        )
        if candidate.stage != Stage.INTERVIEW:
            candidate.stage = Stage.INTERVIEW
            candidate.save(update_fields=["stage", "updated_at"])
        _log(request, "candidate.interview", candidate, f"Scheduled interview for {candidate.reference}")
        return Response(_interview(interview), status=status.HTTP_201_CREATED)


class CandidateInterviewActionView(APIView):
    permission_classes = [IsHrStaff]

    def post(self, request, pk, action):
        interview = get_object_or_404(CandidateInterview.objects.select_related("candidate"), pk=pk)
        if interview.status != CandidateInterview.Status.SCHEDULED:
            return Response({"detail": "Only a scheduled interview can be updated."}, status=400)
        if action == "complete":
            try:
                score = int(request.data.get("score"))
            except (TypeError, ValueError):
                return Response({"detail": "Enter a score from 1 to 5."}, status=400)
            if not 1 <= score <= 5:
                return Response({"detail": "Enter a score from 1 to 5."}, status=400)
            recommendation = request.data.get("recommendation")
            if recommendation not in CandidateInterview.Recommendation.values:
                return Response({"detail": "Choose a recommendation."}, status=400)
            interview.status = CandidateInterview.Status.COMPLETED
            interview.score = score
            interview.recommendation = recommendation
            interview.notes = _text(request.data.get("notes"), 2000)
            interview.completed_at = timezone.now()
        elif action == "cancel":
            interview.status = CandidateInterview.Status.CANCELLED
        elif action == "no-show":
            interview.status = CandidateInterview.Status.NO_SHOW
        else:
            return Response({"detail": "Unknown interview action."}, status=404)
        interview.save()
        _log(
            request,
            "candidate.interview",
            interview.candidate,
            f"Interview {interview.status} for {interview.candidate.reference}",
            status=interview.status,
        )
        return Response(_interview(interview))


class InterviewListView(APIView):
    permission_classes = [IsHrStaff]

    def get(self, request):
        rows = CandidateInterview.objects.select_related("candidate")
        wanted = (request.query_params.get("status") or "").strip()
        if wanted in CandidateInterview.Status.values:
            rows = rows.filter(status=wanted)
        return Response([_interview(row) for row in rows.order_by("-scheduled_at")[:200]])


class CandidateSubmitView(APIView):
    """HR submits a candidate to the CEO, only after a completed interview recommends hiring."""

    permission_classes = [IsHrManager]

    def post(self, request, pk):
        candidate = get_object_or_404(CandidateApplication, pk=pk)
        if candidate.stage != Stage.INTERVIEW:
            return Response({"detail": "Only a candidate at the interview stage can be submitted."}, status=400)
        if not candidate.interviews.filter(
            status=CandidateInterview.Status.COMPLETED,
            recommendation=CandidateInterview.Recommendation.HIRE,
        ).exists():
            return Response(
                {"detail": "Submit after a completed interview that recommends hiring."}, status=400
            )
        candidate.stage = Stage.PENDING_CEO
        candidate.save(update_fields=["stage", "updated_at"])
        _log(request, "candidate.submit", candidate, f"Submitted {candidate.reference} for CEO approval")
        return Response(_candidate(candidate, with_interviews=True))


class CandidateDecisionView(APIView):
    """CEO approval or rejection. Administrator tier only; HR cannot approve its own hires."""

    permission_classes = [IsEmployeeAdministrator]

    def post(self, request, pk):
        candidate = get_object_or_404(CandidateApplication, pk=pk)
        if candidate.stage != Stage.PENDING_CEO:
            return Response({"detail": "Only a candidate pending CEO approval can be decided."}, status=400)
        decision = request.data.get("decision")
        if decision not in {"approve", "reject"}:
            return Response({"detail": "Choose approve or reject."}, status=400)
        candidate.stage = Stage.CEO_APPROVED if decision == "approve" else Stage.REJECTED
        candidate.decision_note = _text(request.data.get("note"), 300)
        candidate.decided_at = timezone.now()
        candidate.decided_by = request.user
        candidate.save()
        _log(
            request,
            "candidate.ceo_decision",
            candidate,
            f"CEO {'approved' if decision == 'approve' else 'rejected'} candidate {candidate.reference}",
            decision=decision,
        )
        return Response(_candidate(candidate, with_interviews=True))


class CandidateCloseView(APIView):
    """Reject (HR Manager) or withdraw (HR Staff) an application that is still open."""

    def get_permissions(self):
        return [IsHrManager()] if self.kwargs.get("action") == "reject" else [IsHrStaff()]

    def post(self, request, pk, action):
        if action not in {"reject", "withdraw"}:
            return Response({"detail": "Unknown candidate action."}, status=404)
        candidate = get_object_or_404(CandidateApplication, pk=pk)
        if candidate.stage not in OPEN_STAGES:
            return Response({"detail": "This application is already closed."}, status=400)
        if action == "reject" and candidate.stage == Stage.PENDING_CEO:
            return Response({"detail": "The CEO decides a candidate that is pending approval."}, status=400)
        candidate.stage = Stage.REJECTED if action == "reject" else Stage.WITHDRAWN
        candidate.decision_note = _text(request.data.get("note"), 300)
        candidate.save()
        for item in candidate.interviews.filter(status=CandidateInterview.Status.SCHEDULED):
            item.status = CandidateInterview.Status.CANCELLED
            item.save(update_fields=["status"])
        _log(request, "candidate.withdraw", candidate, f"Closed {candidate.reference} as {candidate.stage}")
        return Response(_candidate(candidate, with_interviews=True))


class CandidateRegisterView(APIView):
    """Create the employee record for a CEO-approved candidate (HR Manager)."""

    permission_classes = [IsHrManager]

    @transaction.atomic
    def post(self, request, pk):
        candidate = get_object_or_404(
            CandidateApplication.objects.select_for_update(), pk=pk
        )
        if candidate.stage != Stage.CEO_APPROVED or candidate.employee_id:
            return Response({"detail": "Register a candidate after CEO approval."}, status=400)
        department = _text(request.data.get("department"), 120) or candidate.department
        job_title = _text(request.data.get("job_title"), 120) or candidate.position
        fields = {
            "full_name": candidate.full_name,
            "department": department,
            "job_title": job_title,
            "office_city": candidate.office_city,
            "approval_stage": ApprovalStage.CEO_APPROVED,
            "employment_status": EmploymentStatus.INACTIVE,
        }
        start = parse_date(str(request.data.get("employment_start_date") or ""))
        if start:
            fields["employment_start_date"] = start
        dob = parse_date(str(request.data.get("date_of_birth") or ""))
        if dob:
            fields["date_of_birth"] = dob
        employee = create_staff_employee(**fields)
        candidate.employee = employee
        candidate.stage = Stage.REGISTERED
        candidate.save()
        _log(
            request,
            "candidate.register",
            candidate,
            f"Registered {candidate.reference} as employee {employee.employee_number}",
            employee_number=employee.employee_number,
        )
        return Response(_candidate(candidate, with_interviews=True), status=status.HTTP_201_CREATED)


class OnboardingView(APIView):
    """Onboarding checklist per employee, computed from real records only."""

    permission_classes = [IsHrStaff]

    def get(self, request):
        cutoff = timezone.now() - timedelta(days=90)
        employees = (
            StaffEmployee.objects.filter(
                Q(approval_stage__in=[ApprovalStage.PENDING_HR, ApprovalStage.PENDING_CEO, ApprovalStage.CEO_APPROVED])
                | Q(created_at__gte=cutoff, approval_stage=ApprovalStage.ACTIVE)
            )
            .order_by("-created_at")[:150]
        )
        rows = []
        for employee in employees:
            has_contract = EmploymentContract.objects.filter(
                employee=employee, status=EmploymentContract.Status.ACTIVE
            ).exists()
            identity_verified = EmployeeDocument.objects.filter(
                employee=employee,
                category=EmployeeDocument.Category.IDENTITY,
                verification_status=EmployeeDocument.Verification.VERIFIED,
            ).exists()
            checklist = {
                "photo": bool(employee.photo_key),
                "signature": bool(employee.signature_key and employee.signature_consent_confirmed),
                "identity_document": identity_verified,
                "contract": has_contract,
                "id_card": EmployeeIDCard.objects.filter(employee=employee, status="valid").exists(),
            }
            rows.append(
                {
                    "employee_number": employee.employee_number,
                    "full_name": employee.full_name,
                    "department": employee.department,
                    "job_title": employee.job_title,
                    "approval_stage": employee.approval_stage,
                    "employment_status": employee.employment_status,
                    "checklist": checklist,
                    "complete": all(checklist.values()),
                }
            )
        log_employee_event(
            request,
            event="employee.onboarding_access",
            summary="Opened the onboarding checklist",
            details={"rows": len(rows)},
        )
        return Response(rows)
