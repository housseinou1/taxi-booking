import React from "react";

import { AdminShellPage } from "../layouts/AdminShell";
import AttendanceManagementCenter from "./AttendanceManagementCenter";
import BreakNotificationCenter from "./BreakNotificationCenter";
import HrChrome, { useHrLang } from "./HrChrome";
import HrCorrespondence from "./HrCorrespondence";
import HrManagementCenter from "./HrManagementCenter";
import { DashboardBody, LeaveBody, ReportsBody } from "./HrPages";
import HrPayrollPage from "./HrPayroll";
import HrRecordsPage from "./HrRecords";
import HrRecruitmentPage from "./HrRecruitment";
import { HrTabs, PageHeader, readUrlTab, useUrlTab } from "./HrWidgets";
import VerificationCenter from "./VerificationCenter";

/**
 * The six Human Resources sections. Related work lives in tabs and dropdown menus inside
 * one page instead of separate pages, and every tab is rendered by exactly one component:
 *
 *   1. HR Dashboard                       /admin/hr               Overview | Reports
 *   2. Employee Management                /admin/employees        (EmployeeManagementCenter)
 *   3. Recruitment & Onboarding           /admin/hr/recruitment   (HrRecruitment)
 *   4. Employee Records & Identification  /admin/hr/records       (HrRecords)
 *   5. Attendance & Leave Management      /admin/attendance       Attendance | Leave menu | Monitoring menu
 *   6. Payroll Management                 /admin/hr/payroll       (HrPayroll)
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

/* ─────────────────────── 5. Attendance & Leave Management ─────────────────────── */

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

/* ───────────── 7. Correspondence & Documents (central document register) ───────────── */

export function HrCorrespondencePage() {
  return (
    <SectionPage pathname="/admin/hr/correspondence" titleKey="hr-correspondence">
      <HrCorrespondence />
    </SectionPage>
  );
}

/* The other three sections have their own modules; they are re-exported so App.js has one import. */

export { HrPayrollPage, HrRecordsPage, HrRecruitmentPage };
