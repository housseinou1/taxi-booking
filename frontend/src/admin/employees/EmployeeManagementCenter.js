import React, { useCallback, useEffect, useMemo, useState } from "react";

import { AdminShellPage } from "../layouts/AdminShell";
import { useToast } from "../components/library";
import { usePermissions } from "../permissions/PermissionContext";
import { deriveEmployeeTier } from "./employeesApi";
import EmployeeDirectory from "./EmployeeDirectory";
import EmployeeRegistrationForm from "./EmployeeRegistrationForm";
import EmployeeProfile from "./EmployeeProfile";
import HrManagementCenter from "./HrManagementCenter";
import { ContractsBody, DocumentsBody, RecruitmentBody } from "./HrPages";
import { HrTabs } from "./HrWidgets";
import "../beta/BetaDashboard.css";
import "./EmployeeManagementCenter.css";
import HrChrome, { useHrLang } from "./HrChrome";

/**
 * Employee Management — one page for people, hiring and records:
 *   Directory | Registration | Hiring ▾ (Recruitment, Contracts) | Records ▾ (Documents, Discipline, Policy)
 * Each tab is owned by exactly one component; nothing here is repeated on another HR page.
 */
const VIEWS = ["directory", "register", "recruitment", "contracts", "documents", "discipline", "policy"];

function initialTabFromLocation() {
  const params = new URLSearchParams(window.location.search);
  const view = (params.get("view") || "").toLowerCase();
  if (view === "registration") return "register";
  return VIEWS.includes(view) ? view : "directory";
}

function EmployeeManagementCenterInner() {
  const [tab, setTab] = useState(initialTabFromLocation);

  useEffect(() => {
    const sync = () => setTab(initialTabFromLocation());
    window.addEventListener("popstate", sync);
    return () => window.removeEventListener("popstate", sync);
  }, []);

  // /admin/employees?employee=NUMBER opens that employee (used by ID Cards -> Manage card).
  const [selectedEmployeeNumber, setSelectedEmployeeNumber] = useState(
    () => new URLSearchParams(window.location.search).get("employee") || null
  );
  // Bump to force the directory to reload after a mutation (register/edit).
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
    { id: "register", label: t("hr-register") },
    {
      key: "hiring",
      label: t("menu_hiring"),
      items: [
        { id: "recruitment", label: t("hr-recruitment") },
        { id: "contracts", label: t("hr-contracts") },
      ],
    },
    {
      key: "records",
      label: t("menu_records"),
      items: [
        { id: "documents", label: t("hr-documents") },
        { id: "discipline", label: t("hrTab_discipline") },
        { id: "policy", label: t("hrTab_policy") },
      ],
    },
  ];

  // Directory, registration and the HR centres keep the existing "beta" panel styling;
  // hiring and records pages use the HR green panel directly.
  const inPanel = tab === "directory" || tab === "register" || tab === "discipline" || tab === "policy";

  return (
    <HrChrome>
      <HrTabs label={t("hr-employees")} entries={entries} active={tab} onChange={selectTab} />

      {inPanel ? (
        <div className="beta emp-center">
          {tab === "directory" ? (
            <EmployeeDirectory
              reloadKey={directoryReloadKey}
              notify={notify}
              onSelectEmployee={openProfile}
            />
          ) : null}
          {tab === "register" ? (
            <EmployeeRegistrationForm notify={notify} onRegistered={openProfile} />
          ) : null}
          {tab === "discipline" || tab === "policy" ? (
            <HrManagementCenter key={tab} tabs={[tab]} embedded />
          ) : null}
        </div>
      ) : null}

      {tab === "recruitment" ? <RecruitmentBody /> : null}
      {tab === "contracts" ? <ContractsBody /> : null}
      {tab === "documents" ? <DocumentsBody /> : null}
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
