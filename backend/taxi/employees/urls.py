"""Employee Management URLs (staff-gated; mounted at the API root).

Every staff route resolves to ``StaffEmployeeViewSet``, whose per-action
permissions enforce the HR Staff / HR Manager / Administrator tiers.

Phase 11 adds exactly one non-staff route — ``verify/card/<uuid>/`` — which is
**disabled by default** and answers 404 until the owner explicitly activates
public QR verification (``PUBLIC_QR_VERIFICATION_ENABLED``).
"""

from django.urls import path
from rest_framework.routers import DefaultRouter

from employees.views import StaffEmployeeViewSet
from employees.views_attendance import (
    AttendanceExportView,
    AttendanceIssuesView,
    AttendanceStatusView,
    BreakEndView,
    BreakStartView,
    CeoAttendanceOverviewView,
    ClockInView,
    ClockOutNotificationsView,
    ClockOutView,
    CorrectionListCreateView,
    CorrectionReviewView,
    DailyDashboardView,
    FlagDeadlineView,
    HolidayView,
    LeaveDecisionView,
    LeaveView,
    MonthlyReportView,
    MyAttendanceView,
    OvertimeAuthorizationView,
    PolicyDashboardView,
    ShiftListView,
    WeeklyReportView,
    WorkScheduleView,
)
from employees.views_id_cards import (
    CeoIdCardSignatureView,
    IdCardBulkPdfView,
    IdCardDashboardView,
    IdCardRegisterView,
    IdCardVerifyView,
)
from employees.views_recruitment import (
    CandidateCloseView,
    CandidateDecisionView,
    CandidateDetailView,
    CandidateInterviewActionView,
    CandidateInterviewCreateView,
    CandidateListCreateView,
    CandidateRegisterView,
    CandidateSubmitView,
    CandidateVerifyView,
    InterviewListView,
    OnboardingView,
)
from employees.views_verification import verify_card_public
from employees.views_break_notifications import (
    BreakNotificationAckView,
    BreakNotificationPendingView,
    BreakNotificationRunView,
    BreakStatusView,
)
from employees.views_hr_records import (
    ApprovalActionView,
    ContractApproveView,
    ContractDocumentView,
    ContractListCreateView,
    DepartmentListCreateView,
    DocumentFileView,
    DocumentVerifyView,
    DocumentListCreateView,
    PayrollApproveView,
    PayrollEntryCreateView,
    PayrollPaymentView,
    PayrollPeriodListCreateView,
    PayrollRejectView,
    PayrollSubmitView,
    PaymentHistoryView,
    PayslipView,
)
from employees.views_hr import (
    AbsenceActionView,
    AbsenceView,
    DisciplineCaseActionView,
    DisciplineCaseView,
    EmployeeLinkageView,
    ExitPermissionActionView,
    ExitPermissionView,
    PerformanceReviewView,
    PerformanceTaskActionView,
    PerformanceTaskView,
    PolicyAcknowledgmentView,
    RecognitionView,
    TrainingActionView,
    TrainingView,
)
from employees.views_verification_api import (
    VerificationCeoOverviewView,
    VerificationMonitoringView,
    VerificationRecoveryView,
    VerificationResendView,
    VerificationRunView,
    VerificationStatusView,
    VerificationSubmitView,
)

router = DefaultRouter()
router.register(r"employees", StaffEmployeeViewSet, basename="employee")

# NOTE: the explicit paths below MUST be listed BEFORE ``router.urls``. The DRF router
# registers ``employees/<employee_number>/status/`` for the ``change_status`` action, which
# otherwise shadows ``employees/attendance/status/`` (with employee_number="attendance") and
# makes AttendanceStatusView unreachable over HTTP.
urlpatterns = [
    # Phase 11 — public ID-card QR verification. Registered but DISABLED by
    # default: while PUBLIC_QR_VERIFICATION_ENABLED is false this path answers
    # 404, so no public surface exists until the owner explicitly activates it.
    path("verify/card/<str:scanned>/", verify_card_public, name="verify-card-public"),
    path(
        "employees/id-cards/dashboard/",
        IdCardDashboardView.as_view(),
        name="employee-id-card-dashboard",
    ),
    path(
        "employees/id-cards/ceo-signature/",
        CeoIdCardSignatureView.as_view(),
        name="employee-ceo-id-card-signature",
    ),
    path("employees/id-cards/register/", IdCardRegisterView.as_view(), name="employee-id-card-register"),
    path("employees/id-cards/bulk-pdf/", IdCardBulkPdfView.as_view(), name="employee-id-card-bulk-pdf"),
    path("employees/id-cards/verify/", IdCardVerifyView.as_view(), name="employee-id-card-verify"),
    # ── Recruitment & onboarding ──────────────────────────────────────────────
    path("employees/recruitment/candidates/", CandidateListCreateView.as_view(), name="hr-candidates"),
    path("employees/recruitment/candidates/<int:pk>/", CandidateDetailView.as_view(), name="hr-candidate"),
    path(
        "employees/recruitment/candidates/<int:pk>/verify/",
        CandidateVerifyView.as_view(),
        name="hr-candidate-verify",
    ),
    path(
        "employees/recruitment/candidates/<int:pk>/interviews/",
        CandidateInterviewCreateView.as_view(),
        name="hr-candidate-interviews",
    ),
    path(
        "employees/recruitment/candidates/<int:pk>/submit/",
        CandidateSubmitView.as_view(),
        name="hr-candidate-submit",
    ),
    path(
        "employees/recruitment/candidates/<int:pk>/decision/",
        CandidateDecisionView.as_view(),
        name="hr-candidate-decision",
    ),
    path(
        "employees/recruitment/candidates/<int:pk>/register/",
        CandidateRegisterView.as_view(),
        name="hr-candidate-register",
    ),
    path(
        "employees/recruitment/candidates/<int:pk>/<str:action>/",
        CandidateCloseView.as_view(),
        name="hr-candidate-close",
    ),
    path("employees/recruitment/interviews/", InterviewListView.as_view(), name="hr-interviews"),
    path(
        "employees/recruitment/interviews/<int:pk>/<str:action>/",
        CandidateInterviewActionView.as_view(),
        name="hr-interview-action",
    ),
    path("employees/onboarding/", OnboardingView.as_view(), name="hr-onboarding"),
    # ── Employee attendance & time tracking (staff-gated; never public) ───────
    path("employees/attendance/clock-in/", ClockInView.as_view(), name="attendance-clock-in"),
    path("employees/attendance/clock-out/", ClockOutView.as_view(), name="attendance-clock-out"),
    path("employees/attendance/break/start/", BreakStartView.as_view(), name="attendance-break-start"),
    path("employees/attendance/break/end/", BreakEndView.as_view(), name="attendance-break-end"),
    path("employees/attendance/status/", AttendanceStatusView.as_view(), name="attendance-status"),
    path("employees/attendance/me/", MyAttendanceView.as_view(), name="attendance-me"),
    path("employees/attendance/daily/", DailyDashboardView.as_view(), name="attendance-daily"),
    path("employees/attendance/weekly/", WeeklyReportView.as_view(), name="attendance-weekly"),
    path("employees/attendance/monthly/", MonthlyReportView.as_view(), name="attendance-monthly"),
    path("employees/attendance/issues/", AttendanceIssuesView.as_view(), name="attendance-issues"),
    path("employees/attendance/shifts/", ShiftListView.as_view(), name="attendance-shifts"),
    path(
        "employees/attendance/corrections/",
        CorrectionListCreateView.as_view(),
        name="attendance-corrections",
    ),
    path(
        "employees/attendance/corrections/<int:pk>/<str:decision>/",
        CorrectionReviewView.as_view(),
        name="attendance-correction-review",
    ),
    path(
        "employees/attendance/ceo-overview/",
        CeoAttendanceOverviewView.as_view(),
        name="attendance-ceo-overview",
    ),
    # ── Work schedules, leave, holidays and exports ───────────────────────────
    path(
        "employees/attendance/work-schedules/",
        WorkScheduleView.as_view(),
        name="attendance-work-schedules",
    ),
    path("employees/attendance/leave/", LeaveView.as_view(), name="attendance-leave"),
    path(
        "employees/attendance/leave/<int:pk>/<str:decision>/",
        LeaveDecisionView.as_view(),
        name="attendance-leave-decision",
    ),
    path("employees/attendance/holidays/", HolidayView.as_view(), name="attendance-holidays"),
    path("employees/attendance/export/", AttendanceExportView.as_view(), name="attendance-export"),
    # ── Official policy endpoints (Founder/CEO) ───────────────────────────────
    path(
        "employees/attendance/notifications/",
        ClockOutNotificationsView.as_view(),
        name="attendance-notifications",
    ),
    path(
        "employees/attendance/policy-dashboard/",
        PolicyDashboardView.as_view(),
        name="attendance-policy-dashboard",
    ),
    path(
        "employees/attendance/flag-deadline/",
        FlagDeadlineView.as_view(),
        name="attendance-flag-deadline",
    ),
    path(
        "employees/attendance/records/<int:pk>/overtime/",
        OvertimeAuthorizationView.as_view(),
        name="attendance-overtime-authorization",
    ),
    # ── Automatic break notifications (Phase 2.3) ─────────────────────────────
    path(
        "employees/attendance/break-notifications/",
        BreakNotificationPendingView.as_view(),
        name="break-notifications",
    ),
    path(
        "employees/attendance/break-notifications/<int:pk>/ack/",
        BreakNotificationAckView.as_view(),
        name="break-notification-ack",
    ),
    path(
        "employees/attendance/break-notifications/run/",
        BreakNotificationRunView.as_view(),
        name="break-notifications-run",
    ),
    path(
        "employees/attendance/break-status/",
        BreakStatusView.as_view(),
        name="break-status",
    ),
    # ── Hourly employee verification (Phase 2.2) ──────────────────────────────
    path(
        "employees/verification/status/",
        VerificationStatusView.as_view(),
        name="verification-status",
    ),
    path(
        "employees/verification/submit/",
        VerificationSubmitView.as_view(),
        name="verification-submit",
    ),
    path(
        "employees/verification/resend/",
        VerificationResendView.as_view(),
        name="verification-resend",
    ),
    path(
        "employees/verification/recovery/",
        VerificationRecoveryView.as_view(),
        name="verification-recovery",
    ),
    path(
        "employees/verification/monitoring/",
        VerificationMonitoringView.as_view(),
        name="verification-monitoring",
    ),
    path(
        "employees/verification/ceo-overview/",
        VerificationCeoOverviewView.as_view(),
        name="verification-ceo-overview",
    ),
    path(
        "employees/verification/run/",
        VerificationRunView.as_view(),
        name="verification-run",
    ),
    # ── HR: exit permission + emergency absence (Phase 2.1) ──────────────────
    path(
        "employees/hr/exit-permissions/",
        ExitPermissionView.as_view(),
        name="hr-exit-permissions",
    ),
    path(
        "employees/hr/exit-permissions/<int:pk>/<str:action>/",
        ExitPermissionActionView.as_view(),
        name="hr-exit-permission-action",
    ),
    path(
        "employees/hr/exit-permissions/<str:action>/",
        ExitPermissionActionView.as_view(),
        name="hr-exit-permission-standalone-action",
    ),
    path("employees/hr/absences/", AbsenceView.as_view(), name="hr-absences"),
    path(
        "employees/hr/absences/<int:pk>/<str:action>/",
        AbsenceActionView.as_view(),
        name="hr-absence-action",
    ),
    # ── HR: discipline (Phase 3.4) ───────────────────────────────────────────
    path(
        "employees/hr/discipline/",
        DisciplineCaseView.as_view(),
        name="hr-discipline-cases",
    ),
    path(
        "employees/hr/discipline/<int:pk>/<str:action>/",
        DisciplineCaseActionView.as_view(),
        name="hr-discipline-case-action",
    ),
    # ── HR: performance (Phase 3.5) ──────────────────────────────────────────
    path(
        "employees/hr/performance/tasks/",
        PerformanceTaskView.as_view(),
        name="hr-performance-tasks",
    ),
    path(
        "employees/hr/performance/tasks/<int:pk>/<str:action>/",
        PerformanceTaskActionView.as_view(),
        name="hr-performance-task-action",
    ),
    path(
        "employees/hr/performance/reviews/",
        PerformanceReviewView.as_view(),
        name="hr-performance-reviews",
    ),
    # ── HR: training (Phase 3.6) ─────────────────────────────────────────────
    path("employees/hr/training/", TrainingView.as_view(), name="hr-training"),
    path(
        "employees/hr/training/<int:pk>/<str:action>/",
        TrainingActionView.as_view(),
        name="hr-training-action",
    ),
    # ── HR: recognition (Phase 3.7) ──────────────────────────────────────────
    path(
        "employees/hr/recognition/",
        RecognitionView.as_view(),
        name="hr-recognition",
    ),
    # ── HR: policy acknowledgment (Phase 3.8) ────────────────────────────────
    path(
        "employees/hr/policy-acknowledgments/",
        PolicyAcknowledgmentView.as_view(),
        name="hr-policy-acknowledgments",
    ),
    # ── Employee self-service linkage probe (prevents avoidable 403s) ────────
    path(
        "employees/me/linkage/",
        EmployeeLinkageView.as_view(),
        name="employee-me-linkage",
    ),
    path("employees/contracts/", ContractListCreateView.as_view(), name="hr-contracts"),
    path("employees/contracts/<int:pk>/document/", ContractDocumentView.as_view(), name="hr-contract-document"),
    path("employees/contracts/<int:pk>/approve/", ContractApproveView.as_view(), name="hr-contract-approve"),
    path("employees/documents/", DocumentListCreateView.as_view(), name="hr-documents"),
    path("employees/documents/<int:pk>/file/", DocumentFileView.as_view(), name="hr-document-file"),
    path("employees/documents/<int:pk>/verify/", DocumentVerifyView.as_view(), name="hr-document-verify"),
    path("employees/departments/", DepartmentListCreateView.as_view(), name="hr-departments"),
    path("employees/payroll/periods/", PayrollPeriodListCreateView.as_view(), name="hr-payroll-periods"),
    path("employees/payroll/periods/<int:pk>/entries/", PayrollEntryCreateView.as_view(), name="hr-payroll-entry"),
    path("employees/payroll/periods/<int:pk>/approve/", PayrollApproveView.as_view(), name="hr-payroll-approve"),
    path("employees/payroll/periods/<int:pk>/submit/", PayrollSubmitView.as_view(), name="hr-payroll-submit"),
    path("employees/payroll/periods/<int:pk>/reject/", PayrollRejectView.as_view(), name="hr-payroll-reject"),
    path(
        "employees/payroll/periods/<int:pk>/entries/<str:employee_number>/pay/",
        PayrollPaymentView.as_view(),
        name="hr-payroll-pay",
    ),
    path(
        "employees/payroll/periods/<int:pk>/entries/<str:employee_number>/payslip/",
        PayslipView.as_view(),
        name="hr-payslip",
    ),
    path("employees/payroll/payments/", PaymentHistoryView.as_view(), name="hr-payroll-payments"),
    path(
        "employees/<str:employee_number>/approval/<str:action>/",
        ApprovalActionView.as_view(),
        name="hr-approval-action",
    ),
] + router.urls
