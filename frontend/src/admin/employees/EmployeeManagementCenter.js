import React, { useCallback, useEffect, useMemo, useState } from "react";

import { AdminShellPage } from "../layouts/AdminShell";
import { useToast } from "../components/library";
import { usePermissions } from "../permissions/PermissionContext";
import { deriveEmployeeTier } from "./employeesApi";
import EmployeeDirectory from "./EmployeeDirectory";
import EmployeeRegistrationForm from "./EmployeeRegistrationForm";
import EmployeeProfile from "./EmployeeProfile";
import HrManagementCenter from "./HrManagementCenter";
import "../beta/BetaDashboard.css";
import "./EmployeeManagementCenter.css";
import HrChrome, { useHrLang } from "./HrChrome";

const TABS = [
  { id: "directory", labelKey: "hr-directory" },
  { id: "register", labelKey: "hr-register" },
  { id: "discipline", labelKey: "hrTab_discipline" },
  { id: "policy", labelKey: "hrTab_policy" },
];

function initialTabFromLocation() {
  const params = new URLSearchParams(window.location.search);
  const view = (params.get("view") || "").toLowerCase();
  if (view === "register" || view === "registration") return "register";
  if (view === "discipline" || view === "policy") return view;
  return "directory";
}

function titleKeyForTab(tab) {
  if (tab === "register") return "hr-register";
  return "hr-employees";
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

  return (
    <HrChrome>
    <div className="beta emp-center">
      <h1 className="yala-hr__title">{t(titleKeyForTab(tab))}</h1>
      <div className="emp-tabs" role="tablist" aria-label={t("hr-employees")}>
        {TABS.map((item) => (
          <button
            key={item.id}
            type="button"
            role="tab"
            aria-selected={tab === item.id}
            className={`emp-tab ${tab === item.id ? "emp-tab--active" : ""}`.trim()}
            onClick={() => selectTab(item.id)}
          >
            {t(item.labelKey)}
          </button>
        ))}
      </div>

      {tab === "directory" ? (
        <EmployeeDirectory
          reloadKey={directoryReloadKey}
          notify={notify}
          onSelectEmployee={openProfile}
        />
      ) : null}

      {tab === "register" ? (
        <EmployeeRegistrationForm
          notify={notify}
          onRegistered={openProfile}
        />
      ) : null}

      {tab === "discipline" || tab === "policy" ? (
        <HrManagementCenter key={tab} tabs={[tab]} embedded />
      ) : null}
    </div>
    </HrChrome>
  );
}

export default function EmployeeManagementCenter() {
  const { t } = useHrLang();
  const titleKey = titleKeyForTab(initialTabFromLocation());
  return (
    <AdminShellPage pathname="/admin/employees" title={t(titleKey)}>
      <EmployeeManagementCenterInner />
    </AdminShellPage>
  );
}
