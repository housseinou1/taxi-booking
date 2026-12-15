import React, { useCallback, useEffect, useState } from "react";
import { InlineError, TableSkeleton } from "../components/library";
import { fetchIdCardDashboard } from "./employeesApi";
import CeoIdCardSignaturePanel from "./CeoIdCardSignaturePanel";
import { useHrLang } from "./HrChrome";
import "./EmployeeIdCardDashboard.css";

const KPI_ORDER = [
  { key: "total_cards_issued", label: "cardsIssued" },
  { key: "active_cards", label: "cardsActive" },
  { key: "employees_without_active_card", label: "cardsMissing" },
  { key: "lost_cards", label: "cardsLost" },
  { key: "expired_cards", label: "expiredCards" },
  { key: "cards_expiring_within_30_days", label: "expiringCards" },
  { key: "deactivated_cards", label: "cardsSuspended" },
  { key: "revoked_cards", label: "cardsRevoked" },
  { key: "replaced_cards", label: "cardsReplaced" },
];

export default function EmployeeIdCardDashboard({ canAdminister, notify, onOpenDirectory }) {
  const { t } = useHrLang();
  const [stats, setStats] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const res = await fetchIdCardDashboard();
      setStats(res.data);
    } catch (err) {
      setError(err?.response?.data?.detail || t("loadError"));
    } finally {
      setLoading(false);
    }
  }, [t]);

  useEffect(() => {
    load();
  }, [load]);

  if (loading) {
    return <TableSkeleton rows={4} />;
  }

  if (error) {
    return <InlineError message={error} onRetry={load} />;
  }

  return (
    <div className="emp-id-dash emp-id-dash--cards">
      <div className="emp-id-dash__kpis" role="list">
        {KPI_ORDER.map((item) => (
          <div key={item.key} className="emp-id-dash__kpi" role="listitem">
            <span className="emp-id-dash__kpi-value">{stats?.[item.key] ?? "—"}</span>
            <span className="emp-id-dash__kpi-label">{t(item.label)}</span>
          </div>
        ))}
      </div>

      <div className="emp-id-dash__actions">
        <button type="button" className="emp-id-dash__btn" onClick={onOpenDirectory}>
          {t("openDirectory")}
        </button>
        <button type="button" className="emp-id-dash__btn emp-id-dash__btn--ghost" onClick={load}>
          {t("refresh")}
        </button>
      </div>

      {Array.isArray(stats?.by_department) && stats.by_department.length > 0 ? (
        <div className="emp-id-dash__dept">
          <h2 className="emp-id-dash__section-title">{t("byDepartment")}</h2>
          <table className="emp-id-dash__table">
            <thead>
              <tr>
                <th scope="col">{t("department")}</th>
                <th scope="col">{t("employees")}</th>
              </tr>
            </thead>
            <tbody>
              {stats.by_department.map((row) => (
                <tr key={row.department || "—"}>
                  <td>{row.department || t("unassigned")}</td>
                  <td>{row.count}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}

      {canAdminister ? <CeoIdCardSignaturePanel notify={notify} /> : null}
    </div>
  );
}
