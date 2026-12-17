import React, { useCallback, useEffect, useMemo, useState } from "react";

import { AdminShellPage } from "../layouts/AdminShell";
import { useToast } from "../components/library";
import { usePermissions } from "../permissions/PermissionContext";
import { deriveEmployeeTier, fetchEmployees } from "./employeesApi";
import EmployeeIdCardDashboard from "./EmployeeIdCardDashboard";
import HrChrome, { useHrLang } from "./HrChrome";
import { Collapsible, PageHeader, Toolbar, useFilteredRows } from "./HrWidgets";
import "./EmployeeIdCardDashboard.css";

function cardLabel(card, t) {
  if (!card) return t("noActiveCard");
  const expires = card.expires_at ? String(card.expires_at).slice(0, 10) : "—";
  return `${card.card_number} · ${t("expiresOn")} ${expires}`;
}

/** Searchable register: one row per employee, linking to that employee's card actions. */
function CardRegister() {
  const { t } = useHrLang();
  const [rows, setRows] = useState([]);
  const [query, setQuery] = useState("");
  const [cardFilter, setCardFilter] = useState("");
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    fetchEmployees({ page_size: 100 })
      .then((res) => {
        if (cancelled) return;
        const data = res.data || {};
        setRows(Array.isArray(data) ? data : data.results || []);
      })
      .catch(() => {
        if (!cancelled) setRows([]);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const searched = useFilteredRows(
    rows,
    (row) => `${row.employee_number} ${row.full_name} ${row.department || ""}`,
    query
  );
  const visible = searched.filter((row) => {
    if (cardFilter === "with") return Boolean(row.active_card);
    if (cardFilter === "without") return !row.active_card;
    return true;
  });

  return (
    <Collapsible title={t("cardRegister")}>
      <Toolbar>
        <input type="search" value={query} placeholder={t("search")} aria-label={t("search")} onChange={(e) => setQuery(e.target.value)} />
        <select value={cardFilter} aria-label={t("cardFilter")} onChange={(e) => setCardFilter(e.target.value)}>
          <option value="">{t("allEmployees")}</option>
          <option value="with">{t("withActiveCard")}</option>
          <option value="without">{t("withoutActiveCard")}</option>
        </select>
      </Toolbar>
      <div className="yala-hr__table-wrap">
        <table className="yala-hr__table">
          <thead>
            <tr>
              <th scope="col">{t("employeeNumber")}</th>
              <th scope="col">{t("fullName")}</th>
              <th scope="col">{t("department")}</th>
              <th scope="col">{t("cardColumn")}</th>
              <th scope="col" />
            </tr>
          </thead>
          <tbody>
            {loading ? <tr><td colSpan={5}>{t("loading")}</td></tr> : null}
            {!loading && visible.map((row) => (
              <tr key={row.employee_number}>
                <td>{row.employee_number}</td>
                <td>{row.full_name}</td>
                <td>{row.department || t("unassigned")}</td>
                <td>{cardLabel(row.active_card, t)}</td>
                <td>
                  <a className="yala-hr__btn yala-hr__btn--small" href={`/admin/employees?employee=${encodeURIComponent(row.employee_number)}`}>
                    {t("manageCard")}
                  </a>
                </td>
              </tr>
            ))}
            {!loading && visible.length === 0 ? <tr><td colSpan={5}>{t("empty")}</td></tr> : null}
          </tbody>
        </table>
      </div>
    </Collapsible>
  );
}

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
        <PageHeader title={t("hr-id-cards")} lead={t("idIntro")} />
        <Collapsible title={t("cardStatistics")}>
          <EmployeeIdCardDashboard
            canAdminister={tier.canAdminister}
            notify={notify}
            onOpenDirectory={() => {
              window.location.href = "/admin/employees?view=directory";
            }}
          />
        </Collapsible>
        <CardRegister />
        <p className="yala-hr__lead">{t("cardActionsNote")}</p>
      </HrChrome>
    </AdminShellPage>
  );
}
