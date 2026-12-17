import React from "react";

import { AdminShellPage } from "../layouts/AdminShell";
import AttendanceManagementCenter from "./AttendanceManagementCenter";
import BreakNotificationCenter from "./BreakNotificationCenter";
import EmployeeRecognitionCenter from "./EmployeeRecognitionCenter";
import HrChrome, { useHrLang } from "./HrChrome";
import HrManagementCenter from "./HrManagementCenter";
import {
  DashboardBody,
  DepartmentsBody,
  HrPayrollPage,
  LeaveBody,
  ReportsBody,
} from "./HrPages";
import { HrTabs, PageHeader, readUrlTab, useUrlTab } from "./HrWidgets";
import VerificationCenter from "./VerificationCenter";

/**
 * The six Human Resources sections. Related work lives in tabs and dropdown menus inside
 * one page instead of separate pages, and every tab is rendered by exactly one component:
 *
 *   1. HR Dashboard             /admin/hr                  Overview | Reports
 *   2. Employee Management      /admin/employees           (EmployeeManagementCenter)
 *   3. Employee ID Cards        /admin/employees/id-cards  (EmployeeIdCardsPage)
 *   4. Organization & Performance /admin/hr/organization   Departments | Performance menu
 *   5. Attendance & Leave       /admin/attendance          Attendance | Leave menu | Monitoring menu
 *   6. Payroll Management       /admin/hr/payroll
 */

function SectionPage({ pathname, titleKey, children }) {
  const { t } = useHrLang();
  return (
    <AdminShellPage pathname={pathname} title={t(titleKey)}>
      <HrChrome>{children}</HrChrome>
    </AdminShellPage>
  );
}

/* ───────────────────────────── 1. HR Dashboard ───────────────────────────── */

const DASHBOARD_TABS = ["overview", "reports"];

export function HrDashboardPage() {
  const { t } = useHrLang();
  const [tab, setTab] = useUrlTab("tab", DASHBOARD_TABS, "overview");
  const entries = [
    { id: "overview", label: t("tabOverview") },
    { id: "reports", label: t("hr-reports") },
  ];
  return (
    <SectionPage pathname="/admin/hr" titleKey="hr-dashboard">
      <HrTabs label={t("hr-dashboard")} entries={entries} active={tab} onChange={setTab} />
      {tab === "reports" ? <ReportsBody /> : <DashboardBody />}
    </SectionPage>
  );
}

/* ─────────────────────── 4. Organization & Performance ─────────────────────── */

const ORGANIZATION_TABS = ["departments", "performance", "training", "recognition", "certificates"];
const ORGANIZATION_LABELS = {
  departments: "hr-departments",
  performance: "hrTab_performance",
  training: "hrTab_training",
  recognition: "hrTab_recognition",
  certificates: "hrTab_certificates",
};

export function HrOrganizationPage() {
  const { t } = useHrLang();
  const [tab, setTab] = useUrlTab("tab", ORGANIZATION_TABS, "departments");
  const entries = [
    { id: "departments", label: t("hr-departments") },
    {
      key: "performance",
      label: t("menu_performance"),
      items: ["performance", "training", "recognition", "certificates"].map((id) => ({
        id,
        label: t(ORGANIZATION_LABELS[id]),
      })),
    },
  ];
  return (
    <SectionPage pathname="/admin/hr/organization" titleKey="hr-organization">
      <HrTabs label={t("hr-organization")} entries={entries} active={tab} onChange={setTab} />
      {tab === "departments" ? <DepartmentsBody /> : null}
      {tab === "performance" || tab === "training" || tab === "recognition" ? (
        <>
          <PageHeader title={t(ORGANIZATION_LABELS[tab])} lead={t("performanceLead")} />
          <HrManagementCenter key={tab} tabs={[tab]} embedded />
        </>
      ) : null}
      {tab === "certificates" ? <EmployeeRecognitionCenter /> : null}
    </SectionPage>
  );
}

/* ───────────────────────────── 5. Attendance & Leave ───────────────────────────── */

const ATTENDANCE_SECTIONS = ["attendance", "leave", "exit", "verification", "notices"];
// Older links used ?tab= for these; they now open the matching tab of this page.
const LEGACY_TABS = ["leave", "verification", "notices"];

function initialAttendanceSection() {
  const requested = readUrlTab("section", ATTENDANCE_SECTIONS, "");
  if (requested) return requested;
  return readUrlTab("tab", LEGACY_TABS, "attendance");
}

export function HrAttendanceLeavePage() {
  const { t } = useHrLang();
  const [section, select] = useUrlTab("section", ATTENDANCE_SECTIONS, "attendance", initialAttendanceSection());

  const choose = (id) => {
    // Drop an old ?tab=leave|verification|notices so it cannot redirect after the switch.
    try {
      const url = new URL(window.location.href);
      if (LEGACY_TABS.includes(url.searchParams.get("tab"))) {
        url.searchParams.delete("tab");
        window.history.replaceState({}, "", url.pathname + url.search);
      }
    } catch {
      // Not in a browser; nothing to clean.
    }
    select(id);
  };

  const entries = [
    { id: "attendance", label: t("attendanceOnly") },
    {
      key: "leave",
      label: t("menu_leave"),
      items: [
        { id: "leave", label: t("hr-leave") },
        { id: "exit", label: t("exitAndAbsence") },
      ],
    },
    {
      key: "monitoring",
      label: t("menu_monitoring"),
      items: [
        { id: "verification", label: t("hr-verification") },
        { id: "notices", label: t("hr-break-notices") },
      ],
    },
  ];

  return (
    <SectionPage pathname="/admin/attendance" titleKey="hr-attendance">
      <HrTabs label={t("hr-attendance")} entries={entries} active={section} onChange={choose} />
      {section === "attendance" ? <AttendanceManagementCenter /> : null}
      {section === "leave" ? <LeaveBody /> : null}
      {section === "exit" ? (
        <>
          <PageHeader title={t("exitAndAbsence")} lead={t("exitAbsenceLead")} />
          <HrManagementCenter tabs={["exit", "absence"]} embedded />
        </>
      ) : null}
      {section === "verification" ? <VerificationCenter /> : null}
      {section === "notices" ? <BreakNotificationCenter /> : null}
    </SectionPage>
  );
}

/* ───────────────────────────── 6. Payroll Management ───────────────────────────── */

export { HrPayrollPage };
