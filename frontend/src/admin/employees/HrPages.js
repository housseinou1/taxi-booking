import React, { useCallback, useEffect, useState } from "react";

import { AdminShellPage } from "../layouts/AdminShell";
import {
  createContract,
  createDocument,
  createPayrollPeriod,
  fetchContracts,
  fetchDepartments,
  fetchDocuments,
  fetchIdCardDashboard,
  fetchPayrollPeriods,
  saveDepartment,
  savePayrollEntry,
} from "./employeesApi";
import { fetchDashboard } from "./attendanceApi";
import HrChrome, { useHrLang } from "./HrChrome";

function countOrBlank(value, unavailable) {
  if (value === 0 || typeof value === "number") return value;
  return unavailable;
}

function Stat({ label, value, alert = false }) {
  return (
    <article className={`yala-hr__card${alert ? " yala-hr__card--alert" : ""}`}>
      <strong>{value}</strong>
      <span>{label}</span>
    </article>
  );
}

function CountTable({ title, rows, nameKey, nameLabel, countLabel, blankName, emptyMessage }) {
  const items = Array.isArray(rows) ? rows : [];
  const max = items.reduce((highest, row) => Math.max(highest, Number(row.count) || 0), 0);
  return (
    <section className="yala-hr__section">
      <h2>{title}</h2>
      {items.length === 0 ? <p>{emptyMessage}</p> : null}
      {items.length > 0 ? (
        <table className="yala-hr__table">
          <thead>
            <tr>
              <th scope="col">{nameLabel}</th>
              <th scope="col">{countLabel}</th>
              <th scope="col" aria-hidden="true" />
            </tr>
          </thead>
          <tbody>
            {items.map((row) => {
              const name = row[nameKey] || "";
              const count = Number(row.count) || 0;
              const width = max > 0 ? Math.round((count / max) * 100) : 0;
              return (
                <tr key={name || "unassigned"}>
                  <td>{name || blankName}</td>
                  <td>{count}</td>
                  <td>
                    <div className="yala-hr__bar">
                      <span style={{ width: `${width}%` }} />
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      ) : null}
    </section>
  );
}

function useHrStats() {
  const [stats, setStats] = useState(null);
  const [attendance, setAttendance] = useState(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    const [cards, day] = await Promise.allSettled([
      fetchIdCardDashboard(),
      fetchDashboard(),
    ]);
    if (cards.status === "fulfilled") setStats(cards.value.data);
    else setStats(null);
    if (day.status === "fulfilled") setAttendance(day.value.data);
    else setAttendance(null);
    if (cards.status === "rejected" && day.status === "rejected") {
      setError("load");
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  return { stats, attendance, error, loading, load };
}

function DashboardBody() {
  const { t } = useHrLang();
  const { stats, attendance, error, loading, load } = useHrStats();
  const blank = t("unavailable");

  if (loading) return <p>{t("loading")}</p>;
  if (error && !stats && !attendance) return <p>{t("loadError")}</p>;

  const alerts = [];
  if ((stats?.expired_cards || 0) > 0) alerts.push(`${t("expiredCards")}: ${stats.expired_cards}`);
  if ((stats?.cards_expiring_within_30_days || 0) > 0) {
    alerts.push(`${t("expiringCards")}: ${stats.cards_expiring_within_30_days}`);
  }
  if ((stats?.suspended_employees || 0) > 0) alerts.push(`${t("suspended")}: ${stats.suspended_employees}`);
  if ((stats?.pending_hr_verification || 0) > 0) {
    alerts.push(`${t("pendingHr")}: ${stats.pending_hr_verification}`);
  }

  return (
    <>
      <header>
        <h1 className="yala-hr__title">{t("hr-dashboard")}</h1>
      </header>
      <div className="yala-hr__grid">
        <Stat label={t("total")} value={countOrBlank(stats?.total_employees, blank)} />
        <Stat label={t("active")} value={countOrBlank(stats?.active_employees, blank)} />
        <Stat label={t("inactive")} value={countOrBlank(stats?.inactive_employees, blank)} />
        <Stat label={t("suspended")} value={countOrBlank(stats?.suspended_employees, blank)} alert={(stats?.suspended_employees || 0) > 0} />
        <Stat label={t("pendingHr")} value={countOrBlank(stats?.pending_hr_verification, blank)} />
        <Stat label={t("pendingCeo")} value={countOrBlank(stats?.pending_ceo_approval, blank)} />
        <Stat label={t("present")} value={countOrBlank(attendance?.clocked_in, blank)} />
        <Stat label={t("absent")} value={countOrBlank(attendance?.absent, blank)} alert={(attendance?.absent || 0) > 0} />
        <Stat label={t("onLeave")} value={countOrBlank(attendance?.on_approved_leave ?? attendance?.on_leave, blank)} />
        <Stat label={t("expiringCards")} value={countOrBlank(stats?.cards_expiring_within_30_days, blank)} alert={(stats?.cards_expiring_within_30_days || 0) > 0} />
        <Stat label={t("expiredCards")} value={countOrBlank(stats?.expired_cards, blank)} alert={(stats?.expired_cards || 0) > 0} />
        <Stat label={t("documentsExpiry")} value={countOrBlank(stats?.documents_expiring_within_30_days, blank)} alert={(stats?.documents_expiring_within_30_days || 0) > 0} />
        <Stat label={t("expiringContracts")} value={countOrBlank(stats?.contracts_expiring_within_30_days, blank)} alert={(stats?.contracts_expiring_within_30_days || 0) > 0} />
      </div>
      <p className="yala-hr__lead">{t("pendingCeoNote")}</p>
      <p className="yala-hr__lead">{t("documentsNote")}</p>
      <CountTable
        title={t("byDepartment")}
        rows={stats?.by_department}
        nameKey="department"
        nameLabel={t("department")}
        countLabel={t("employees")}
        blankName={t("unassigned")}
        emptyMessage={t("empty")}
      />
      <CountTable
        title={t("byCity")}
        rows={stats?.by_city}
        nameKey="office_city"
        nameLabel={t("city")}
        countLabel={t("employees")}
        blankName={t("unassigned")}
        emptyMessage={t("empty")}
      />
      <section className="yala-hr__section">
        <h2>{t("alerts")}</h2>
        {alerts.length === 0 ? <p>{t("noAlerts")}</p> : (
          <ul>
            {alerts.map((item) => <li key={item}>{item}</li>)}
          </ul>
        )}
      </section>
      <section className="yala-hr__section">
        <h2>{t("activity")}</h2>
        {Array.isArray(stats?.recent_activity) && stats.recent_activity.length > 0 ? (
          <ul>
            {stats.recent_activity.map((row) => (
              <li key={`${row.created_at}-${row.entity_id}`}>{row.summary}</li>
            ))}
          </ul>
        ) : <p>{t("noAlerts")}</p>}
      </section>
      <div className="yala-hr__actions">
        <button type="button" className="yala-hr__btn" onClick={load}>{t("refresh")}</button>
      </div>
    </>
  );
}

function shell(pathname, titleKey, body) {
  return function HrShellPage() {
    const { t } = useHrLang();
    return (
      <AdminShellPage pathname={pathname} title={t(titleKey)}>
        <HrChrome>{body}</HrChrome>
      </AdminShellPage>
    );
  };
}

export const HrDashboardPage = shell("/admin/hr", "hr-dashboard", <DashboardBody />);

function DepartmentsBody() {
  const { t } = useHrLang();
  const { stats, loading, error } = useHrStats();
  const [offices, setOffices] = useState([]);
  const [form, setForm] = useState({ name: "", city: "", responsibilities: "", director_employee_number: "" });
  const [message, setMessage] = useState("");

  useEffect(() => {
    fetchDepartments().then((res) => setOffices(res.data || [])).catch(() => setOffices([]));
  }, []);

  async function onSave(event) {
    event.preventDefault();
    setMessage("");
    try {
      await saveDepartment(form);
      const res = await fetchDepartments();
      setOffices(res.data || []);
      setForm({ name: "", city: "", responsibilities: "", director_employee_number: "" });
    } catch (err) {
      setMessage(err?.response?.data?.detail || t("loadError"));
    }
  }

  if (loading) return <p>{t("loading")}</p>;
  if (error && !stats) return <p>{t("loadError")}</p>;
  return (
    <>
      <h1 className="yala-hr__title">{t("hr-departments")}</h1>
      <p className="yala-hr__lead">{t("leadershipNote")}</p>
      <form className="yala-hr__section" onSubmit={onSave}>
        <label>{t("department")}<input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} required /></label>
        <label>{t("city")}<input value={form.city} onChange={(e) => setForm({ ...form, city: e.target.value })} /></label>
        <label>{t("director")}<input value={form.director_employee_number} onChange={(e) => setForm({ ...form, director_employee_number: e.target.value })} /></label>
        <label>{t("responsibilities")}<textarea value={form.responsibilities} onChange={(e) => setForm({ ...form, responsibilities: e.target.value })} /></label>
        <button type="submit" className="yala-hr__btn">{t("save")}</button>
        {message ? <p>{message}</p> : null}
      </form>
      <table className="yala-hr__table">
        <thead><tr><th>{t("department")}</th><th>{t("city")}</th><th>{t("director")}</th></tr></thead>
        <tbody>
          {offices.map((office) => (
            <tr key={office.id}>
              <td>{office.name}</td>
              <td>{office.city || t("unassigned")}</td>
              <td>{office.director_name || t("unassigned")}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <CountTable
        title={t("byDepartment")}
        rows={stats?.by_department}
        nameKey="department"
        nameLabel={t("department")}
        countLabel={t("employees")}
        blankName={t("unassigned")}
        emptyMessage={t("empty")}
      />
      <CountTable
        title={t("positions")}
        rows={(stats?.by_position || []).map((row) => ({ position: row.job_title, count: row.count }))}
        nameKey="position"
        nameLabel={t("position")}
        countLabel={t("employees")}
        blankName={t("unassigned")}
        emptyMessage={t("empty")}
      />
    </>
  );
}

export const HrDepartmentsPage = shell("/admin/hr/departments", "hr-departments", <DepartmentsBody />);

function ContractsBody() {
  const { t } = useHrLang();
  const [rows, setRows] = useState([]);
  const [form, setForm] = useState({ employee_number: "", reference: "", contract_type: "permanent", start_date: "", end_date: "" });
  const [message, setMessage] = useState("");
  const load = useCallback(() => fetchContracts().then((res) => setRows(res.data || [])).catch(() => setRows([])), []);
  useEffect(() => { load(); }, [load]);
  async function onSave(event) {
    event.preventDefault();
    setMessage("");
    try {
      await createContract(form);
      setForm({ employee_number: "", reference: "", contract_type: "permanent", start_date: "", end_date: "" });
      load();
    } catch (err) {
      setMessage(err?.response?.data?.detail || t("loadError"));
    }
  }
  return (
    <>
      <h1 className="yala-hr__title">{t("hr-contracts")}</h1>
      <p className="yala-hr__lead">{t("contractsNote")}</p>
      <form className="yala-hr__section" onSubmit={onSave}>
        <label>{t("employeeNumber")}<input value={form.employee_number} onChange={(e) => setForm({ ...form, employee_number: e.target.value })} required /></label>
        <label>{t("reference")}<input value={form.reference} onChange={(e) => setForm({ ...form, reference: e.target.value })} required /></label>
        <label>{t("contractType")}
          <select value={form.contract_type} onChange={(e) => setForm({ ...form, contract_type: e.target.value })}>
            <option value="permanent">{t("permanent")}</option>
            <option value="fixed_term">{t("fixedTerm")}</option>
            <option value="internship">{t("internship")}</option>
          </select>
        </label>
        <label>{t("startDate")}<input type="date" value={form.start_date} onChange={(e) => setForm({ ...form, start_date: e.target.value })} required /></label>
        <label>{t("endDate")}<input type="date" value={form.end_date} onChange={(e) => setForm({ ...form, end_date: e.target.value })} /></label>
        <button type="submit" className="yala-hr__btn">{t("save")}</button>
        {message ? <p>{message}</p> : null}
      </form>
      <table className="yala-hr__table">
        <thead><tr><th>{t("reference")}</th><th>{t("employeeNumber")}</th><th>{t("status")}</th><th>{t("endDate")}</th></tr></thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.id}><td>{row.reference}</td><td>{row.employee_number}</td><td>{row.status}</td><td>{row.end_date || "—"}</td></tr>
          ))}
        </tbody>
      </table>
    </>
  );
}

function DocumentsBody() {
  const { t } = useHrLang();
  const [rows, setRows] = useState([]);
  const [form, setForm] = useState({ employee_number: "", category: "identity", title: "", expires_on: "" });
  const [file, setFile] = useState(null);
  const [message, setMessage] = useState("");
  const load = useCallback(() => fetchDocuments().then((res) => setRows(res.data || [])).catch(() => setRows([])), []);
  useEffect(() => { load(); }, [load]);
  async function onSave(event) {
    event.preventDefault();
    setMessage("");
    try {
      await createDocument(form, file);
      setForm({ employee_number: "", category: "identity", title: "", expires_on: "" });
      setFile(null);
      load();
    } catch (err) {
      setMessage(err?.response?.data?.detail || t("loadError"));
    }
  }
  return (
    <>
      <h1 className="yala-hr__title">{t("hr-documents")}</h1>
      <p className="yala-hr__lead">{t("documentsNote")}</p>
      <form className="yala-hr__section" onSubmit={onSave}>
        <label>{t("employeeNumber")}<input value={form.employee_number} onChange={(e) => setForm({ ...form, employee_number: e.target.value })} required /></label>
        <label>{t("category")}
          <select value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })}>
            <option value="identity">{t("identity")}</option>
            <option value="employment">{t("employment")}</option>
            <option value="qualification">{t("qualification")}</option>
            <option value="photograph">{t("photograph")}</option>
            <option value="signature">{t("signature")}</option>
          </select>
        </label>
        <label>{t("documentTitle")}<input value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} required /></label>
        <label>{t("expiresOn")}<input type="date" value={form.expires_on} onChange={(e) => setForm({ ...form, expires_on: e.target.value })} /></label>
        <label>PDF / JPEG / PNG<input type="file" accept="application/pdf,image/jpeg,image/png" onChange={(e) => setFile(e.target.files?.[0] || null)} /></label>
        <button type="submit" className="yala-hr__btn">{t("save")}</button>
        {message ? <p>{message}</p> : null}
      </form>
      <table className="yala-hr__table">
        <thead><tr><th>{t("documentTitle")}</th><th>{t("employeeNumber")}</th><th>{t("expiresOn")}</th><th>{t("status")}</th></tr></thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.id}><td>{row.title}</td><td>{row.employee_number}</td><td>{row.expires_on || "—"}</td><td>{row.verification_status}</td></tr>
          ))}
        </tbody>
      </table>
    </>
  );
}

function PayrollBody() {
  const { t } = useHrLang();
  const [periods, setPeriods] = useState([]);
  const [period, setPeriod] = useState({ label: "", starts_on: "", ends_on: "" });
  const [entry, setEntry] = useState({ periodId: "", employee_number: "", basic_salary_mru: "", allowances_mru: "", bonuses_mru: "", deductions_mru: "" });
  const [message, setMessage] = useState("");
  const load = useCallback(() => fetchPayrollPeriods().then((res) => setPeriods(res.data || [])).catch(() => setPeriods([])), []);
  useEffect(() => { load(); }, [load]);
  async function onPeriod(event) {
    event.preventDefault();
    setMessage("");
    try {
      await createPayrollPeriod(period);
      setPeriod({ label: "", starts_on: "", ends_on: "" });
      load();
    } catch (err) {
      setMessage(err?.response?.data?.detail || t("loadError"));
    }
  }
  async function onEntry(event) {
    event.preventDefault();
    setMessage("");
    try {
      await savePayrollEntry(entry.periodId, entry);
      load();
    } catch (err) {
      setMessage(err?.response?.data?.detail || t("loadError"));
    }
  }
  return (
    <>
      <h1 className="yala-hr__title">{t("hr-payroll")}</h1>
      <p className="yala-hr__lead">{t("payrollNote")}</p>
      <p className="yala-hr__lead">{t("noPayment")}</p>
      <form className="yala-hr__section" onSubmit={onPeriod}>
        <label>{t("periodLabel")}<input value={period.label} onChange={(e) => setPeriod({ ...period, label: e.target.value })} required /></label>
        <label>{t("startDate")}<input type="date" value={period.starts_on} onChange={(e) => setPeriod({ ...period, starts_on: e.target.value })} required /></label>
        <label>{t("endDate")}<input type="date" value={period.ends_on} onChange={(e) => setPeriod({ ...period, ends_on: e.target.value })} required /></label>
        <button type="submit" className="yala-hr__btn">{t("save")}</button>
      </form>
      <form className="yala-hr__section" onSubmit={onEntry}>
        <label>{t("periodLabel")}
          <select value={entry.periodId} onChange={(e) => setEntry({ ...entry, periodId: e.target.value })} required>
            <option value="" />
            {periods.map((row) => <option key={row.id} value={row.id}>{row.label}</option>)}
          </select>
        </label>
        <label>{t("employeeNumber")}<input value={entry.employee_number} onChange={(e) => setEntry({ ...entry, employee_number: e.target.value })} required /></label>
        <label>{t("basic")}<input value={entry.basic_salary_mru} onChange={(e) => setEntry({ ...entry, basic_salary_mru: e.target.value })} /></label>
        <label>{t("allowances")}<input value={entry.allowances_mru} onChange={(e) => setEntry({ ...entry, allowances_mru: e.target.value })} /></label>
        <label>{t("bonuses")}<input value={entry.bonuses_mru} onChange={(e) => setEntry({ ...entry, bonuses_mru: e.target.value })} /></label>
        <label>{t("deductions")}<input value={entry.deductions_mru} onChange={(e) => setEntry({ ...entry, deductions_mru: e.target.value })} /></label>
        <button type="submit" className="yala-hr__btn">{t("save")}</button>
        {message ? <p>{message}</p> : null}
      </form>
      {periods.map((row) => (
        <section key={row.id} className="yala-hr__section">
          <h2>{row.label} — {row.status}</h2>
          <p>{t("noPayment")}</p>
          <table className="yala-hr__table">
            <thead><tr><th>{t("employeeNumber")}</th><th>{t("gross")}</th><th>{t("net")}</th></tr></thead>
            <tbody>
              {(row.entries || []).map((item) => (
                <tr key={item.employee_number}>
                  <td>{item.employee_number}</td>
                  <td>{item.gross_salary_mru ?? "—"}</td>
                  <td>{item.net_salary_mru ?? "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      ))}
    </>
  );
}

export const HrContractsPage = shell("/admin/hr/contracts", "hr-contracts", <ContractsBody />);
export const HrDocumentsPage = shell("/admin/hr/documents", "hr-documents", <DocumentsBody />);
export const HrPayrollPage = shell("/admin/hr/payroll", "hr-payroll", <PayrollBody />);

function ReportsBody() {
  const { t } = useHrLang();
  const { stats, attendance, loading, error } = useHrStats();
  if (loading) return <p>{t("loading")}</p>;
  if (error && !stats && !attendance) return <p>{t("loadError")}</p>;
  return (
    <>
      <h1 className="yala-hr__title">{t("reportsTitle")}</h1>
      <p className="yala-hr__lead">{t("reportsNote")}</p>
      <div className="yala-hr__grid">
        <Stat label={t("present")} value={countOrBlank(attendance?.clocked_in, t("unavailable"))} />
        <Stat label={t("absent")} value={countOrBlank(attendance?.absent, t("unavailable"))} />
        <Stat label={t("onLeave")} value={countOrBlank(attendance?.on_approved_leave ?? attendance?.on_leave, t("unavailable"))} />
      </div>
      <CountTable
        title={t("byDepartment")}
        rows={stats?.by_department}
        nameKey="department"
        nameLabel={t("department")}
        countLabel={t("employees")}
        blankName={t("unassigned")}
        emptyMessage={t("empty")}
      />
      <p><a href="/admin/attendance?tab=exports">{t("hr-reports")}</a></p>
    </>
  );
}

export const HrReportsPage = shell("/admin/hr/reports", "hr-reports", <ReportsBody />);
