"""HR contracts, documents, departments, payroll, and the approval workflow.

These views do not generate a CEO signature, invent salary figures, or send payments.
"""

from __future__ import annotations

from decimal import Decimal, InvalidOperation

from django.http import FileResponse
from django.shortcuts import get_object_or_404
from django.utils import timezone
from rest_framework import status
from rest_framework.response import Response
from rest_framework.views import APIView

from employees.models import (
    ApprovalStage,
    DepartmentOffice,
    EmployeeDocument,
    EmploymentContract,
    EmploymentStatus,
    PayrollEntry,
    PayrollPeriod,
    StaffEmployee,
)
from employees.permissions import IsEmployeeAdministrator, IsHrManager, IsHrStaff
from employees.services.audit import log_employee_event
from employees.services.document_storage import DocumentStorageError, open_document, store_document


def _employee(number):
    return get_object_or_404(StaffEmployee, employee_number=number)


def _money(value):
    if value is None or value == "":
        return None
    try:
        amount = Decimal(str(value))
    except (InvalidOperation, ValueError):
        return None
    if amount < 0:
        return None
    return amount.quantize(Decimal("0.01"))


class ApprovalActionView(APIView):
    permission_classes = [IsHrManager]

    def post(self, request, employee_number, action):
        employee = _employee(employee_number)
        if action == "hr-verify":
            if employee.approval_stage != ApprovalStage.PENDING_HR:
                return Response({"detail": "HR verification starts from a new registration."}, status=400)
            employee.approval_stage = ApprovalStage.PENDING_CEO
            employee.save(update_fields=["approval_stage", "updated_at"])
            log_employee_event(
                request,
                event="employee.hr_verify",
                summary=f"HR verified {employee.employee_number}",
                entity_id=employee.employee_number,
            )
        elif action == "reject":
            if employee.approval_stage not in {ApprovalStage.PENDING_HR, ApprovalStage.PENDING_CEO}:
                return Response({"detail": "Only a pending registration can be rejected."}, status=400)
            employee.approval_stage = ApprovalStage.REJECTED
            employee.employment_status = EmploymentStatus.INACTIVE
            employee.save(update_fields=["approval_stage", "employment_status", "updated_at"])
            log_employee_event(
                request,
                event="employee.ceo_reject",
                summary=f"Rejected registration {employee.employee_number}",
                entity_id=employee.employee_number,
            )
        elif action in {"ceo", "activate"}:
            admin = IsEmployeeAdministrator()
            if not admin.has_permission(request, self):
                return Response({"detail": "CEO approval is limited to an administrator."}, status=403)
            if action == "ceo":
                if employee.approval_stage != ApprovalStage.PENDING_CEO:
                    return Response({"detail": "CEO approval follows HR verification."}, status=400)
                employee.approval_stage = ApprovalStage.CEO_APPROVED
                employee.save(update_fields=["approval_stage", "updated_at"])
                log_employee_event(
                    request,
                    event="employee.ceo_approve",
                    summary=f"CEO approved {employee.employee_number}",
                    entity_id=employee.employee_number,
                )
            else:
                if employee.approval_stage != ApprovalStage.CEO_APPROVED:
                    return Response({"detail": "Activation follows CEO approval."}, status=400)
                employee.approval_stage = ApprovalStage.ACTIVE
                employee.employment_status = EmploymentStatus.ACTIVE
                employee.save(update_fields=["approval_stage", "employment_status", "updated_at"])
                log_employee_event(
                    request,
                    event="employee.activate",
                    summary=f"Activated {employee.employee_number}",
                    entity_id=employee.employee_number,
                )
        else:
            return Response({"detail": "Unknown approval action."}, status=404)
        return Response(
            {
                "employee_number": employee.employee_number,
                "approval_stage": employee.approval_stage,
                "employment_status": employee.employment_status,
            }
        )


class ContractListCreateView(APIView):
    # Contracts are confidential personnel records: HR Manager tier and above only.
    permission_classes = [IsHrManager]

    def get(self, request):
        rows = EmploymentContract.objects.select_related("employee").all()[:200]
        log_employee_event(
            request,
            event="contract.access",
            summary="Opened the employment contract register",
        )
        return Response([_contract(row) for row in rows])

    def post(self, request):
        if not IsHrManager().has_permission(request, self):
            return Response({"detail": "HR manager permission is required."}, status=403)
        employee = _employee(request.data.get("employee_number"))
        reference = str(request.data.get("reference") or "").strip()
        if not reference or EmploymentContract.objects.filter(reference=reference).exists():
            return Response({"detail": "A unique contract reference is required."}, status=400)
        contract_type = request.data.get("contract_type")
        if contract_type not in EmploymentContract.ContractType.values:
            return Response({"detail": "Choose a contract type."}, status=400)
        start_date = request.data.get("start_date")
        if not start_date:
            return Response({"detail": "A start date is required."}, status=400)
        contract = EmploymentContract.objects.create(
            employee=employee,
            reference=reference,
            contract_type=contract_type,
            start_date=start_date,
            end_date=request.data.get("end_date") or None,
            status=EmploymentContract.Status.DRAFT,
        )
        log_employee_event(
            request,
            event="contract.create",
            summary=f"Recorded contract {contract.reference}",
            entity_id=employee.employee_number,
            details={"reference": contract.reference},
        )
        return Response(_contract(contract), status=status.HTTP_201_CREATED)


class ContractDocumentView(APIView):
    permission_classes = [IsHrManager]

    def post(self, request, pk):
        contract = get_object_or_404(EmploymentContract, pk=pk)
        upload = request.FILES.get("document")
        if upload is None:
            return Response({"detail": "Attach the contract document."}, status=400)
        try:
            contract.document_key = store_document(upload)
        except DocumentStorageError as exc:
            return Response({"detail": str(exc)}, status=400)
        contract.save(update_fields=["document_key", "updated_at"])
        log_employee_event(
            request,
            event="contract.upload",
            summary=f"Stored contract document {contract.reference}",
            entity_id=contract.employee.employee_number,
            details={"reference": contract.reference},
        )
        return Response(_contract(contract))


class ContractApproveView(APIView):
    """Mark a contract approved. This does not create or apply a signature."""

    permission_classes = [IsEmployeeAdministrator]

    def post(self, request, pk):
        contract = get_object_or_404(EmploymentContract, pk=pk)
        if contract.status != EmploymentContract.Status.DRAFT:
            return Response({"detail": "Only a draft contract can be approved."}, status=400)
        if not contract.document_key:
            return Response({"detail": "Upload the signed contract before approval."}, status=400)
        contract.status = EmploymentContract.Status.ACTIVE
        contract.approved_at = timezone.now()
        contract.approved_by = request.user
        contract.save(update_fields=["status", "approved_at", "approved_by", "updated_at"])
        log_employee_event(
            request,
            event="contract.approve",
            summary=f"Approved uploaded contract {contract.reference}",
            entity_id=contract.employee.employee_number,
            details={"reference": contract.reference},
        )
        return Response(_contract(contract))


class DocumentListCreateView(APIView):
    # Personnel documents include identity papers: HR Manager tier and above only.
    permission_classes = [IsHrManager]

    def get(self, request):
        rows = EmployeeDocument.objects.select_related("employee").all()[:200]
        return Response([_document(row) for row in rows])

    def post(self, request):
        if not IsHrManager().has_permission(request, self):
            return Response({"detail": "HR manager permission is required."}, status=403)
        employee = _employee(request.data.get("employee_number"))
        category = request.data.get("category")
        title = str(request.data.get("title") or "").strip()
        if category not in EmployeeDocument.Category.values or not title:
            return Response({"detail": "A document category and title are required."}, status=400)
        upload = request.FILES.get("document")
        key = ""
        if upload is not None:
            try:
                key = store_document(upload)
            except DocumentStorageError as exc:
                return Response({"detail": str(exc)}, status=400)
        document = EmployeeDocument.objects.create(
            employee=employee,
            category=category,
            title=title,
            issue_date=request.data.get("issue_date") or None,
            expires_on=request.data.get("expires_on") or None,
            storage_key=key,
            uploaded_by=request.user,
        )
        log_employee_event(
            request,
            event="document.upload",
            summary=f"Recorded document {document.title}",
            entity_type="document",
            entity_id=employee.employee_number,
            details={"category": document.category},
        )
        return Response(_document(document), status=status.HTTP_201_CREATED)


class DocumentVerifyView(APIView):
    """Record the outcome of an HR document check. Never alters the stored file."""

    permission_classes = [IsHrManager]

    def post(self, request, pk):
        document = get_object_or_404(EmployeeDocument, pk=pk)
        outcome = str(request.data.get("status") or "").strip()
        allowed = {
            EmployeeDocument.Verification.VERIFIED,
            EmployeeDocument.Verification.REJECTED,
        }
        if outcome not in allowed:
            return Response({"detail": "Choose verified or rejected."}, status=400)
        if not document.storage_key:
            return Response({"detail": "Attach the document file before verification."}, status=400)
        document.verification_status = outcome
        document.save(update_fields=["verification_status"])
        log_employee_event(
            request,
            event="document.verify",
            summary=f"Marked document {document.title} as {outcome}",
            entity_type="document",
            entity_id=document.employee.employee_number,
            details={"category": document.category, "status": outcome},
        )
        return Response(_document(document))


class DocumentFileView(APIView):
    permission_classes = [IsHrManager]

    def get(self, request, pk):
        document = get_object_or_404(EmployeeDocument, pk=pk)
        try:
            path = open_document(document.storage_key)
        except DocumentStorageError:
            return Response({"detail": "The document file is not available."}, status=404)
        log_employee_event(
            request,
            event="document.access",
            summary=f"Opened document {document.title}",
            entity_type="document",
            entity_id=document.employee.employee_number,
        )
        return FileResponse(path.open("rb"), as_attachment=True, filename=path.name)


class DepartmentListCreateView(APIView):
    permission_classes = [IsHrStaff]

    def get(self, request):
        rows = DepartmentOffice.objects.select_related("director").all()
        return Response([_department(row) for row in rows])

    def post(self, request):
        if not IsHrManager().has_permission(request, self):
            return Response({"detail": "HR manager permission is required."}, status=403)
        name = str(request.data.get("name") or "").strip()
        city = str(request.data.get("city") or "").strip()
        if not name:
            return Response({"detail": "A department name is required."}, status=400)
        director = None
        director_number = str(request.data.get("director_employee_number") or "").strip()
        if director_number:
            if not IsEmployeeAdministrator().has_permission(request, self):
                return Response({"detail": "Only an administrator can name a department director."}, status=403)
            director = _employee(director_number)
        office, _created = DepartmentOffice.objects.get_or_create(
            name=name,
            city=city,
            defaults={"responsibilities": str(request.data.get("responsibilities") or "")},
        )
        if director is not None:
            office.director = director
        if "responsibilities" in request.data:
            office.responsibilities = str(request.data.get("responsibilities") or "")
        office.save()
        log_employee_event(
            request,
            event="department.save",
            summary=f"Saved department {office.name}",
            entity_id=(office.director.employee_number if office.director_id else office.name)[:64],
        )
        return Response(_department(office), status=status.HTTP_201_CREATED)


class PayrollPeriodListCreateView(APIView):
    permission_classes = [IsHrManager]

    def get(self, request):
        periods = PayrollPeriod.objects.all()[:50]
        log_employee_event(
            request,
            event="payroll.access",
            summary="Opened payroll records",
        )
        return Response([_period(row) for row in periods])

    def post(self, request):
        label = str(request.data.get("label") or "").strip()
        starts_on = request.data.get("starts_on")
        ends_on = request.data.get("ends_on")
        if not label or not starts_on or not ends_on:
            return Response({"detail": "A label and both dates are required."}, status=400)
        period = PayrollPeriod.objects.create(label=label, starts_on=starts_on, ends_on=ends_on)
        log_employee_event(
            request,
            event="payroll.period_create",
            summary=f"Opened payroll period {period.label}",
            entity_id=period.label,
        )
        return Response(_period(period), status=status.HTTP_201_CREATED)


class PayrollEntryCreateView(APIView):
    permission_classes = [IsHrManager]

    def post(self, request, pk):
        period = get_object_or_404(PayrollPeriod, pk=pk)
        if period.status != PayrollPeriod.Status.OPEN:
            return Response({"detail": "This payroll period is no longer open."}, status=400)
        employee = _employee(request.data.get("employee_number"))
        basic = _money(request.data.get("basic_salary_mru"))
        allowances = _money(request.data.get("allowances_mru"))
        bonuses = _money(request.data.get("bonuses_mru"))
        deductions = _money(request.data.get("deductions_mru"))
        parts = (basic, allowances, bonuses, deductions)
        gross = net = None
        if all(part is not None for part in parts):
            gross = basic + allowances + bonuses
            if deductions > gross:
                return Response({"detail": "Deductions cannot exceed the gross salary."}, status=400)
            net = gross - deductions
        entry, _created = PayrollEntry.objects.update_or_create(
            period=period,
            employee=employee,
            defaults={
                "basic_salary_mru": basic,
                "allowances_mru": allowances,
                "bonuses_mru": bonuses,
                "deductions_mru": deductions,
                "gross_salary_mru": gross,
                "net_salary_mru": net,
            },
        )
        log_employee_event(
            request,
            event="payroll.entry",
            summary=f"Recorded payroll figures for {employee.employee_number}",
            entity_id=employee.employee_number,
            details={"period": period.label},
        )
        return Response(_entry(entry), status=status.HTTP_201_CREATED)


class PayrollApproveView(APIView):
    """CEO approval of a payroll period. No payment provider is called."""

    permission_classes = [IsEmployeeAdministrator]

    def post(self, request, pk):
        period = get_object_or_404(PayrollPeriod, pk=pk)
        if period.status != PayrollPeriod.Status.OPEN:
            return Response({"detail": "Only an open payroll period can be approved."}, status=400)
        if not period.entries.exclude(net_salary_mru__isnull=True).exists():
            return Response({"detail": "Enter authorized salary figures before approval."}, status=400)
        period.status = PayrollPeriod.Status.CEO_APPROVED
        period.approved_at = timezone.now()
        period.approved_by = request.user
        period.save(update_fields=["status", "approved_at", "approved_by"])
        log_employee_event(
            request,
            event="payroll.ceo_approve",
            summary=f"CEO approved payroll period {period.label}",
            entity_id=period.label,
        )
        return Response(_period(period))


def _contract(row: EmploymentContract) -> dict:
    return {
        "id": row.id,
        "reference": row.reference,
        "employee_number": row.employee.employee_number,
        "employee_name": row.employee.full_name,
        "department": row.employee.department,
        "position": row.employee.job_title,
        "contract_type": row.contract_type,
        "start_date": row.start_date,
        "end_date": row.end_date,
        "status": row.status,
        "has_document": bool(row.document_key),
        "approved_at": row.approved_at,
    }


def _document(row: EmployeeDocument) -> dict:
    return {
        "id": row.id,
        "employee_number": row.employee.employee_number,
        "employee_name": row.employee.full_name,
        "category": row.category,
        "title": row.title,
        "issue_date": row.issue_date,
        "expires_on": row.expires_on,
        "verification_status": row.verification_status,
        "has_file": bool(row.storage_key),
    }


def _department(row: DepartmentOffice) -> dict:
    return {
        "id": row.id,
        "name": row.name,
        "city": row.city,
        "responsibilities": row.responsibilities,
        "director_employee_number": row.director.employee_number if row.director_id else "",
        "director_name": row.director.full_name if row.director_id else "",
    }


def _period(row: PayrollPeriod) -> dict:
    return {
        "id": row.id,
        "label": row.label,
        "starts_on": row.starts_on,
        "ends_on": row.ends_on,
        "status": row.status,
        "entries": [_entry(entry) for entry in row.entries.select_related("employee")],
        "payment_sent": False,
    }


def _entry(row: PayrollEntry) -> dict:
    return {
        "employee_number": row.employee.employee_number,
        "employee_name": row.employee.full_name,
        "basic_salary_mru": row.basic_salary_mru,
        "allowances_mru": row.allowances_mru,
        "bonuses_mru": row.bonuses_mru,
        "deductions_mru": row.deductions_mru,
        "gross_salary_mru": row.gross_salary_mru,
        "net_salary_mru": row.net_salary_mru,
    }
