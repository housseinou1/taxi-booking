import React, { useCallback, useMemo } from "react";

import { AdminShellPage } from "../layouts/AdminShell";
import { useToast } from "../components/library";
import { usePermissions } from "../permissions/PermissionContext";
import { deriveEmployeeTier } from "./employeesApi";
import EmployeeIdCardDashboard from "./EmployeeIdCardDashboard";
import HrChrome, { useHrLang } from "./HrChrome";
import "./EmployeeIdCardDashboard.css";

export default function EmployeeIdCardsPage() {
  const { t } = useHrLang();
  const { permissions } = usePermissions();
  const toast = useToast();
  const tier = useMemo(() => deriveEmployeeTier(permissions), [permissions]);
  const notify = useCallback(
    (toneOrEntry, message) => {
      if (typeof toneOrEntry === "object") toast.push(toneOrEntry);
      else toast.push({ tone: toneOrEntry, message });
    },
    [toast]
  );

  return (
    <AdminShellPage pathname="/admin/employees/id-cards" title={t("hr-id-cards")}>
      <HrChrome>
        <h1 className="yala-hr__title">{t("hr-id-cards")}</h1>
        <p className="yala-hr__lead">{t("idIntro")}</p>
        <p className="yala-hr__lead">{t("signatureNote")}</p>
        <p className="yala-hr__lead">{t("cardActionsNote")}</p>
        <EmployeeIdCardDashboard
          canAdminister={tier.canAdminister}
          notify={notify}
          onOpenDirectory={() => {
            window.location.href = "/admin/employees?view=directory";
          }}
        />
      </HrChrome>
    </AdminShellPage>
  );
}
