import React, { useCallback, useEffect, useMemo, useState } from "react";

import { AdminShellPage } from "../layouts/AdminShell";
import { useToast } from "../components/library";
import { usePermissions } from "../permissions/PermissionContext";
import { deriveEmployeeTier } from "./employeesApi";
import EmployeeDirectory from "./EmployeeDirectory";
import EmployeeProfile from "./EmployeeProfile";
import EmployeeRecognitionCenter from "./EmployeeRecognitionCenter";
import HrManagementCenter from "./HrManagementCenter";
import { DepartmentsBody } from "./HrPages";
import { HrTabs, PageHeader } from "./HrWidgets";
import "../beta/BetaDashboard.css";
import "./EmployeeManagementCenter.css";
import HrChrome, { useHrLang } from "./HrChrome";

/**
 * Employee Management — the people themselves:
 *   Directory | Departments & Positions | Performance ▾ (Evaluations, Training, Recognition, Certificates)
 *   | Conduct ▾ (Discipline, Policy)
 * Profiles and employee status management open from the directory. Hiring lives in Recruitment &
 * Onboarding; contracts, documents and ID cards live in Employee Records & Identification. Old
 * ?view= links to those pages are forwarded, so every function has exactly one home.
 */
const VIEWS = ["directory", "departments", "performance", "training", "recognition", "certificates", "discipline", "policy"];
const FORWARDS = {
  register: "/admin/hr/recruitment?tab=onboarding",
  registration: "/admin/hr/recruitment?tab=onboarding",
  recruitment: "/admin/hr/recruitment",
  contracts: "/admin/hr/records?tab=contracts",
  documents: "/admin/hr/records?tab=documents",
};
const TITLES = {
  performance: "hrTab_performance",
  training: "hrTab_training",
  recognition: "hrTab_recognition",
};
const PANEL_VIEWS = ["directory", "discipline", "policy"];

function viewFromLocation() {
  return (new URLSearchParams(window.location.search).get("view") || "").toLowerCase();
}

function forwardTarget() {
  return FORWARDS[viewFromLocation()] || "";
}

function initialTabFromLocation() {
  const view = viewFromLocation();
  return VIEWS.includes(view) ? view : "directory";
}

function EmployeeManagementCenterInner() {
  const [tab, setTab] = useState(initialTabFromLocation);
  const forward = forwardTarget();

  useEffect(() => {
    if (forward) window.location.replace(forward);
  }, [forward]);

  useEffect(() => {
    const sync = () => setTab(initialTabFromLocation());
    window.addEventListener("popstate", sync);
    return () => window.removeEventListener("popstate", sync);
  }, []);

  // /admin/employees?employee=NUMBER opens that employee's profile.
  const [selectedEmployeeNumber, setSelectedEmployeeNumber] = useState(
    () => new URLSearchParams(window.location.search).get("employee") || null
  );
  // Bump to force the directory to reload after a mutation (edit, status change).
  const [directoryReloadKey, setDirectoryReloadKey] = useState(0);

  const { permissions } = usePermissions();
  const toast = useToast();
  const { t } = useHrLang();

  const tier = useMemo(() => deriveEmployeeTier(permissions), [permissions]);

  const notify = useCallback(
    (toneOrEntry, message) => {
      if (typeof toneOrEntry === "object") {
        toast.push(toneOrEntry);
      } else {
        toast.push({ tone: toneOrEntry, message });
      }
    },
    [toast]
  );

  const selectTab = useCallback((nextTab) => {
    setTab(nextTab);
    try {
      const url = new URL(window.location.href);
      url.searchParams.set("view", nextTab);
      window.history.replaceState({}, "", url.pathname + url.search);
    } catch {
      // ignore history errors in non-browser contexts
    }
  }, []);

  const openProfile = useCallback((employeeNumber) => {
    setSelectedEmployeeNumber(employeeNumber);
  }, []);

  const closeProfile = useCallback(() => {
    setSelectedEmployeeNumber(null);
    setTab("directory");
    setDirectoryReloadKey((key) => key + 1);
  }, []);

  if (forward) return null;

  if (selectedEmployeeNumber) {
    return (
      <HrChrome>
        <div className="beta emp-center">
          <EmployeeProfile
            employeeNumber={selectedEmployeeNumber}
            canManage={tier.canManage}
            canAdminister={tier.canAdminister}
            canViewDob={tier.viewDob}
            notify={notify}
            onBack={closeProfile}
          />
        </div>
      </HrChrome>
    );
  }

  const entries = [
    { id: "directory", label: t("hr-directory") },
    { id: "departments", label: t("hr-departments") },
    {
      key: "performance",
      label: t("menu_performance"),
      items: ["performance", "training", "recognition", "certificates"].map((id) => ({
        id,
        label: t(id === "certificates" ? "hrTab_certificates" : TITLES[id]),
      })),
    },
    {
      key: "conduct",
      label: t("menu_conduct"),
      items: [
        { id: "discipline", label: t("hrTab_discipline") },
        { id: "policy", label: t("hrTab_policy") },
      ],
    },
  ];

  return (
    <HrChrome>
      <HrTabs label={t("hr-employees")} entries={entries} active={tab} onChange={selectTab} />

      {PANEL_VIEWS.includes(tab) ? (
        <div className="beta emp-center">
          {tab === "directory" ? (
            <EmployeeDirectory
              reloadKey={directoryReloadKey}
              notify={notify}
              onSelectEmployee={openProfile}
            />
          ) : null}
          {tab === "discipline" || tab === "policy" ? (
            <HrManagementCenter key={tab} tabs={[tab]} embedded />
          ) : null}
        </div>
      ) : null}

      {tab === "departments" ? <DepartmentsBody /> : null}
      {TITLES[tab] ? (
        <>
          <PageHeader title={t(TITLES[tab])} lead={t("performanceLead")} />
          <HrManagementCenter key={tab} tabs={[tab]} embedded />
        </>
      ) : null}
      {tab === "certificates" ? <EmployeeRecognitionCenter /> : null}
    </HrChrome>
  );
}

export default function EmployeeManagementCenter() {
  const { t } = useHrLang();
  return (
    <AdminShellPage pathname="/admin/employees" title={t("hr-employees")}>
      <EmployeeManagementCenterInner />
    </AdminShellPage>
  );
}
