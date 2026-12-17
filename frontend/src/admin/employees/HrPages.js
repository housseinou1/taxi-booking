import React, { useCallback, useEffect, useMemo, useState } from "react";

import { AdminShellPage } from "../layouts/AdminShell";
import { usePermissions } from "../permissions/PermissionContext";
import {
  approveContract,
  approvePayrollPeriod,
  createContract,
  createDocument,
  createPayrollPeriod,
  deriveEmployeeTier,
  fetchContracts,
  fetchDepartments,
  fetchDocumentFile,
  fetchDocuments,
  fetchEmployees,
  fetchIdCardDashboard,
  fetchPayrollPeriods,
  postEmployeeApproval,
  saveDepartment,
  savePayrollEntry,
  uploadContractDocument,
  verifyDocument,
} from "./employeesApi";
import { createLeave, decideLeave, fetchDashboard, fetchLeave, LEAVE_TYPES } from "./attendanceApi";
import HrChrome, { useHrLang } from "./HrChrome";
import HrManagementCenter from "./HrManagementCenter";
import EmployeeRecognitionCenter from "./EmployeeRecognitionCenter";
import {
  Collapsible,
  CountTable,
  EmployeePicker,
  Field,
  Notice,
  PageHeader,
  Stat,
  Toolbar,
  countOrBlank,
  downloadCsv,
  useEmployeeOptions,
  useFilteredRows,
} from "./HrWidgets";

const EXPIRY_WINDOW_DAYS = 30;

function daysUntil(isoDate) {
  if (!isoDate) return null;
  const target = new Date(`${isoDate}T00:00:00`);
  if (Number.isNaN(target.getTime())) return null;
  const today = new Date(new Date().toDateString());
  return Math.round((target - today) / 86400000);
}

function errorText(err, t) {
  const detail = err?.response?.data?.detail;
  if (typeof detail === "string" && detail) return detail;
  if (err?.response?.status === 403) return t("notAuthorizedAction");
  return t("actionFailed");
}

function shell(pathname, titleKey, Body) {
  return function HrShellPage() {
    const { t } = useHrLang();
    return (
      <AdminShellPage pathname={pathname} title={t(titleKey)}>
        <HrChrome>
          <Body />
        </HrChrome>
      </AdminShellPage>
    );
  };
}

function useHrStats() {
  const [stats, setStats] = useState(null);
  const [attendance, setAttendance] = useState(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    const [cards, day] = await Promise.allSettled([fetchIdCardDashboard(), fetchDashboard()]);
    setStats(cards.status === "fulfilled" ? cards.value.data : null);
    setAttendance(day.status === "fulfilled" ? day.value.data : null);
    if (cards.status === "rejected" && day.status === "rejected") setError("load");
    setLoading(false);
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  return { stats, attendance, error, loading, load };
}

function useRegister(fetcher) {
  const [rows, setRows] = useState([]);
  const [denied, setDenied] = useState(false);
  const load = useCallback(async () => {
    try {
      const res = await fetcher();
      setRows(Array.isArray(res.data) ? res.data : []);
      setDenied(false);
    } catch (err) {
      setRows([]);
      setDenied(err?.response?.status === 403);
    }
  }, [fetcher]);
  useEffect(() => {
    load();
  }, [load]);
  return { rows, denied, load };
}

/* ───────────────────────────── HR Dashboard ───────────────────────────── */

function DashboardBody() {
  const { t } = useHrLang();
  const { stats, attendance, error, loading, load } = useHrStats();
  const blank = t("unavailable");

  if (loading) return <p>{t("loading")}</p>;
  if (error && !stats && !attendance) return <p>{t("loadError")}</p>;

  const alerts = [
    [t("pendingHr"), stats?.pending_hr_verification, "/admin/hr/recruitment"],
    [t("pendingCeo"), stats?.pending_ceo_approval, "/admin/hr/recruitment"],
    [t("pendingLeave"), stats?.leave_pending, "/admin/hr/leave"],
    [t("expiredCards"), stats?.expired_cards, "/admin/employees/id-cards"],
    [t("expiringCards"), stats?.cards_expiring_within_30_days, "/admin/employees/id-cards"],
    [t("expiringContracts"), stats?.contracts_expiring_within_30_days, "/admin/hr/contracts"],
    [t("documentsExpiry"), stats?.documents_expiring_within_30_days, "/admin/hr/documents"],
    [t("suspended"), stats?.suspended_employees, "/admin/employees"],
  ].filter(([, count]) => (count || 0) > 0);

  return (
    <>
      <PageHeader title={t("hr-dashboard")} lead={t("dashLead")}>
        <button type="button" className="yala-hr__btn yala-hr__btn--ghost" onClick={load}>
          {t("refresh")}
        </button>
      </PageHeader>

      <Collapsible title={t("workforce")}>
        <div className="yala-hr__grid">
          <Stat label={t("total")} value={countOrBlank(stats?.total_employees, blank)} />
          <Stat label={t("active")} value={countOrBlank(stats?.active_employees, blank)} />
          <Stat label={t("inactive")} value={countOrBlank(stats?.inactive_employees, blank)} />
          <Stat label={t("suspended")} value={countOrBlank(stats?.suspended_employees, blank)} alert={(stats?.suspended_employees || 0) > 0} />
          <Stat label={t("terminated")} value={countOrBlank(stats?.terminated_employees, blank)} />
        </div>
      </Collapsible>

      <Collapsible title={t("todayAttendance")}>
        <div className="yala-hr__grid">
          <Stat label={t("present")} value={countOrBlank(attendance?.clocked_in, blank)} />
          <Stat label={t("absent")} value={countOrBlank(attendance?.absent, blank)} alert={(attendance?.absent || 0) > 0} />
          <Stat label={t("onLeave")} value={countOrBlank(attendance?.on_approved_leave ?? attendance?.on_leave, blank)} />
        </div>
      </Collapsible>

      <Collapsible title={t("alerts")}>
        {alerts.length === 0 ? <p className="yala-hr__empty">{t("noAlerts")}</p> : (
          <ul className="yala-hr__alert-list">
            {alerts.map(([label, count, href]) => (
              <li key={label}>
                <span>{label}: <strong>{count}</strong></span>
                <a href={href}>{t("openPage")}</a>
              </li>
            ))}
          </ul>
        )}
      </Collapsible>

      <Collapsible title={t("activity")} defaultOpen={false}>
        {Array.isArray(stats?.recent_activity) && stats.recent_activity.length > 0 ? (
          <ul>
            {stats.recent_activity.map((row) => (
              <li key={`${row.created_at}-${row.entity_id}-${row.summary}`}>{row.summary}</li>
            ))}
          </ul>
        ) : <p className="yala-hr__empty">{t("noActivity")}</p>}
      </Collapsible>
    </>
  );
}

export const HrDashboardPage = shell("/admin/hr", "hr-dashboard", DashboardBody);

/* ───────────────────────── Departments & Positions ───────────────────────── */

const EMPTY_DEPARTMENT = { name: "", city: "", responsibilities: "", director_employee_number: "" };

function DepartmentsBody() {
  const { t } = useHrLang();
  const { stats, loading, error } = useHrStats();
  const { permissions } = usePermissions();
  const tier = useMemo(() => deriveEmployeeTier(permissions), [permissions]);
  const employees = useEmployeeOptions();
  const { rows: offices, load } = useRegister(fetchDepartments);
  const [form, setForm] = useState(EMPTY_DEPARTMENT);
  const [message, setMessage] = useState("");
  const [query, setQuery] = useState("");
  const visible = useFilteredRows(
    offices,
    (row) => `${row.name} ${row.city} ${row.director_name} ${row.responsibilities}`,
    query
  );

  async function onSave(event) {
    event.preventDefault();
    setMessage("");
    try {
      await saveDepartment(form);
      setForm(EMPTY_DEPARTMENT);
      load();
    } catch (err) {
      setMessage(errorText(err, t));
    }
  }

  if (loading) return <p>{t("loading")}</p>;
  if (error && !stats) return <p>{t("loadError")}</p>;
  return (
    <>
      <PageHeader title={t("hr-departments")} lead={t("leadershipNote")} />
      <Collapsible title={t("saveDepartment")}>
        <form className="yala-hr__form" onSubmit={onSave}>
          <Field id="dept-name" label={t("department")}>
            <input id="dept-name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} required />
          </Field>
          <Field id="dept-city" label={t("city")}>
            <input id="dept-city" value={form.city} onChange={(e) => setForm({ ...form, city: e.target.value })} />
          </Field>
          {tier.canAdminister ? (
            <EmployeePicker
              id="dept-director"
              label={t("director")}
              value={form.director_employee_number}
              onChange={(value) => setForm({ ...form, director_employee_number: value })}
              options={employees}
            />
          ) : null}
          <Field id="dept-resp" label={t("responsibilities")}>
            <textarea id="dept-resp" value={form.responsibilities} onChange={(e) => setForm({ ...form, responsibilities: e.target.value })} />
          </Field>
          <div className="yala-hr__actions">
            <button type="submit" className="yala-hr__btn">{t("save")}</button>
            <button type="button" className="yala-hr__btn yala-hr__btn--ghost" onClick={() => setForm(EMPTY_DEPARTMENT)}>{t("clear")}</button>
          </div>
        </form>
        <Notice tone="error">{message}</Notice>
      </Collapsible>

      <Collapsible title={t("hr-departments")}>
        <Toolbar>
          <input type="search" value={query} placeholder={t("search")} aria-label={t("search")} onChange={(e) => setQuery(e.target.value)} />
        </Toolbar>
        <div className="yala-hr__table-wrap">
          <table className="yala-hr__table">
            <thead>
              <tr>
                <th scope="col">{t("department")}</th>
                <th scope="col">{t("city")}</th>
                <th scope="col">{t("director")}</th>
                <th scope="col">{t("responsibilities")}</th>
                <th scope="col" />
              </tr>
            </thead>
            <tbody>
              {visible.map((office) => (
                <tr key={office.id}>
                  <td>{office.name}</td>
                  <td>{office.city || t("unassigned")}</td>
                  <td>{office.director_name || t("unassigned")}</td>
                  <td>{office.responsibilities || "—"}</td>
                  <td>
                    <button
                      type="button"
                      className="yala-hr__btn yala-hr__btn--ghost yala-hr__btn--small"
                      onClick={() => setForm({
                        name: office.name,
                        city: office.city || "",
                        responsibilities: office.responsibilities || "",
                        director_employee_number: office.director_employee_number || "",
                      })}
                    >
                      {t("edit")}
                    </button>
                  </td>
                </tr>
              ))}
              {visible.length === 0 ? <tr><td colSpan={5}>{t("empty")}</td></tr> : null}
            </tbody>
          </table>
        </div>
      </Collapsible>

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

export const HrDepartmentsPage = shell("/admin/hr/departments", "hr-departments", DepartmentsBody);

/* ───────────────────────────── Employment Contracts ───────────────────────────── */

const EMPTY_CONTRACT = { employee_number: "", reference: "", contract_type: "permanent", start_date: "", end_date: "" };

function contractState(row) {
  const left = daysUntil(row.end_date);
  if (row.status === "ended" || (left !== null && left < 0)) return "expired";
  if (row.status === "active" && left !== null && left <= EXPIRY_WINDOW_DAYS) return "expiring";
  return row.status;
}

function ContractsBody() {
  const { t } = useHrLang();
  const { permissions } = usePermissions();
  const tier = useMemo(() => deriveEmployeeTier(permissions), [permissions]);
  const employees = useEmployeeOptions();
  const { rows, denied, load } = useRegister(fetchContracts);
  const [form, setForm] = useState(EMPTY_CONTRACT);
  const [message, setMessage] = useState("");
  const [notice, setNotice] = useState("");
  const [query, setQuery] = useState("");
  const [stateFilter, setStateFilter] = useState("");

  const withState = useMemo(() => rows.map((row) => ({ ...row, state: contractState(row) })), [rows]);
  const searched = useFilteredRows(
    withState,
    (row) => `${row.reference} ${row.employee_number} ${row.employee_name} ${row.department} ${row.position}`,
    query
  );
  const visible = stateFilter ? searched.filter((row) => row.state === stateFilter) : searched;
  const count = (state) => withState.filter((row) => row.state === state).length;

  async function onSave(event) {
    event.preventDefault();
    setMessage("");
    try {
      await createContract(form);
      setForm(EMPTY_CONTRACT);
      load();
    } catch (err) {
      setMessage(errorText(err, t));
    }
  }

  async function act(action, successKey) {
    setMessage("");
    setNotice("");
    try {
      await action();
      setNotice(t(successKey));
      load();
    } catch (err) {
      setMessage(errorText(err, t));
    }
  }

  function renew(row) {
    setForm({
      employee_number: row.employee_number,
      reference: "",
      contract_type: row.contract_type,
      start_date: row.end_date || "",
      end_date: "",
    });
    document.getElementById("contract-reference")?.focus();
  }

  if (denied) return (<><PageHeader title={t("hr-contracts")} /><Notice tone="error">{t("notAuthorizedAction")}</Notice></>);
  return (
    <>
      <PageHeader title={t("hr-contracts")} lead={t("contractsNote")} />
      <div className="yala-hr__grid">
        <Stat label={t("contractsTotal")} value={rows.length} />
        <Stat label={t("contractsActive")} value={count("active")} />
        <Stat label={t("contractsDraft")} value={count("draft")} />
        <Stat label={t("contractsExpiring")} value={count("expiring")} alert={count("expiring") > 0} />
        <Stat label={t("contractsExpired")} value={count("expired")} alert={count("expired") > 0} />
      </div>

      <Collapsible title={t("recordContract")}>
        <form className="yala-hr__form" onSubmit={onSave}>
          <EmployeePicker id="contract-employee" label={t("employeeNumber")} value={form.employee_number} onChange={(value) => setForm({ ...form, employee_number: value })} options={employees} required />
          <Field id="contract-reference" label={t("reference")}>
            <input id="contract-reference" value={form.reference} onChange={(e) => setForm({ ...form, reference: e.target.value })} required />
          </Field>
          <Field id="contract-type" label={t("contractType")}>
            <select id="contract-type" value={form.contract_type} onChange={(e) => setForm({ ...form, contract_type: e.target.value })}>
              <option value="permanent">{t("permanent")}</option>
              <option value="fixed_term">{t("fixedTerm")}</option>
              <option value="internship">{t("internship")}</option>
            </select>
          </Field>
          <Field id="contract-start" label={t("startDate")}>
            <input id="contract-start" type="date" value={form.start_date} onChange={(e) => setForm({ ...form, start_date: e.target.value })} required />
          </Field>
          <Field id="contract-end" label={t("endDate")}>
            <input id="contract-end" type="date" value={form.end_date} onChange={(e) => setForm({ ...form, end_date: e.target.value })} />
          </Field>
          <div className="yala-hr__actions">
            <button type="submit" className="yala-hr__btn">{t("save")}</button>
          </div>
        </form>
        <Notice tone="error">{message}</Notice>
        <Notice>{notice}</Notice>
      </Collapsible>

      <Collapsible title={t("contractRegister")}>
        <Toolbar>
          <input type="search" value={query} placeholder={t("search")} aria-label={t("search")} onChange={(e) => setQuery(e.target.value)} />
          <select value={stateFilter} aria-label={t("status")} onChange={(e) => setStateFilter(e.target.value)}>
            <option value="">{t("allStatuses")}</option>
            <option value="draft">{t("contractsDraft")}</option>
            <option value="active">{t("contractsActive")}</option>
            <option value="expiring">{t("contractsExpiring")}</option>
            <option value="expired">{t("contractsExpired")}</option>
          </select>
        </Toolbar>
        <div className="yala-hr__table-wrap">
          <table className="yala-hr__table">
            <thead>
              <tr>
                <th scope="col">{t("reference")}</th>
                <th scope="col">{t("employeeNumber")}</th>
                <th scope="col">{t("contractType")}</th>
                <th scope="col">{t("endDate")}</th>
                <th scope="col">{t("status")}</th>
                <th scope="col" />
              </tr>
            </thead>
            <tbody>
              {visible.map((row) => (
                <tr key={row.id}>
                  <td>{row.reference}</td>
                  <td>{row.employee_name ? `${row.employee_number} — ${row.employee_name}` : row.employee_number}</td>
                  <td>{t(row.contract_type === "fixed_term" ? "fixedTerm" : row.contract_type)}</td>
                  <td>{row.end_date || "—"}</td>
                  <td>
                    <span className={`yala-hr__badge${row.state === "active" ? " yala-hr__badge--ok" : ""}${row.state === "expired" || row.state === "expiring" ? " yala-hr__badge--bad" : ""}`}>
                      {t(`contract_${row.state}`)}
                    </span>
                  </td>
                  <td className="yala-hr__row-actions">
                    {row.status === "draft" ? (
                      <label className="yala-hr__btn yala-hr__btn--ghost yala-hr__btn--small yala-hr__file">
                        {t(row.has_document ? "replaceFile" : "uploadSigned")}
                        <input
                          type="file"
                          accept="application/pdf,image/jpeg,image/png"
                          aria-label={`${t("uploadSigned")} ${row.reference}`}
                          onChange={(e) => {
                            const file = e.target.files?.[0];
                            if (file) act(() => uploadContractDocument(row.id, file), "fileSaved");
                          }}
                        />
                      </label>
                    ) : null}
                    {row.status === "draft" && row.has_document && tier.canAdminister ? (
                      <button type="button" className="yala-hr__btn yala-hr__btn--small" onClick={() => act(() => approveContract(row.id), "contractApproved")}>
                        {t("ceoApprove")}
                      </button>
                    ) : null}
                    <button type="button" className="yala-hr__btn yala-hr__btn--ghost yala-hr__btn--small" onClick={() => renew(row)}>
                      {t("renew")}
                    </button>
                  </td>
                </tr>
              ))}
              {visible.length === 0 ? <tr><td colSpan={6}>{t("empty")}</td></tr> : null}
            </tbody>
          </table>
        </div>
      </Collapsible>
    </>
  );
}

export const HrContractsPage = shell("/admin/hr/contracts", "hr-contracts", ContractsBody);

/* ───────────────────────────── Employee Documents ───────────────────────────── */

const EMPTY_DOCUMENT = { employee_number: "", category: "identity", title: "", expires_on: "" };
const CATEGORIES = ["identity", "employment", "qualification", "photograph", "signature"];

function DocumentsBody() {
  const { t } = useHrLang();
  const employees = useEmployeeOptions();
  const { rows, denied, load } = useRegister(fetchDocuments);
  const [form, setForm] = useState(EMPTY_DOCUMENT);
  const [file, setFile] = useState(null);
  const [message, setMessage] = useState("");
  const [notice, setNotice] = useState("");
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("");
  const [verification, setVerification] = useState("");

  const searched = useFilteredRows(
    rows,
    (row) => `${row.title} ${row.employee_number} ${row.employee_name}`,
    query
  );
  const visible = searched.filter(
    (row) => (!category || row.category === category) && (!verification || row.verification_status === verification)
  );
  const expiring = rows.filter((row) => {
    const left = daysUntil(row.expires_on);
    return left !== null && left <= EXPIRY_WINDOW_DAYS;
  }).length;

  async function onSave(event) {
    event.preventDefault();
    setMessage("");
    try {
      await createDocument(form, file);
      setForm(EMPTY_DOCUMENT);
      setFile(null);
      load();
    } catch (err) {
      setMessage(errorText(err, t));
    }
  }

  async function review(row, status) {
    setMessage("");
    setNotice("");
    try {
      await verifyDocument(row.id, status);
      setNotice(t(status === "verified" ? "documentVerified" : "documentRejected"));
      load();
    } catch (err) {
      setMessage(errorText(err, t));
    }
  }

  async function open(row) {
    setMessage("");
    try {
      const res = await fetchDocumentFile(row.id);
      const url = URL.createObjectURL(res.data);
      window.open(url, "_blank", "noopener");
      window.setTimeout(() => URL.revokeObjectURL(url), 60000);
    } catch (err) {
      setMessage(errorText(err, t));
    }
  }

  if (denied) return (<><PageHeader title={t("hr-documents")} /><Notice tone="error">{t("notAuthorizedAction")}</Notice></>);
  return (
    <>
      <PageHeader title={t("hr-documents")} lead={t("documentsBody")} />
      <div className="yala-hr__grid">
        <Stat label={t("documentsTotal")} value={rows.length} />
        <Stat label={t("docUnverified")} value={rows.filter((row) => row.verification_status === "unverified").length} />
        <Stat label={t("docVerified")} value={rows.filter((row) => row.verification_status === "verified").length} />
        <Stat label={t("documentsExpiry")} value={expiring} alert={expiring > 0} />
      </div>

      <Collapsible title={t("addDocument")}>
        <form className="yala-hr__form" onSubmit={onSave}>
          <EmployeePicker id="doc-employee" label={t("employeeNumber")} value={form.employee_number} onChange={(value) => setForm({ ...form, employee_number: value })} options={employees} required />
          <Field id="doc-category" label={t("category")}>
            <select id="doc-category" value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })}>
              {CATEGORIES.map((item) => <option key={item} value={item}>{t(item)}</option>)}
            </select>
          </Field>
          <Field id="doc-title" label={t("documentTitle")}>
            <input id="doc-title" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} required />
          </Field>
          <Field id="doc-expires" label={t("expiresOn")}>
            <input id="doc-expires" type="date" value={form.expires_on} onChange={(e) => setForm({ ...form, expires_on: e.target.value })} />
          </Field>
          <Field id="doc-file" label="PDF / JPEG / PNG">
            <input id="doc-file" type="file" accept="application/pdf,image/jpeg,image/png" onChange={(e) => setFile(e.target.files?.[0] || null)} />
          </Field>
          <div className="yala-hr__actions">
            <button type="submit" className="yala-hr__btn">{t("save")}</button>
          </div>
        </form>
      </Collapsible>
      <Notice tone="error">{message}</Notice>
      <Notice>{notice}</Notice>

      <Collapsible title={t("documentRegister")}>
        <Toolbar>
          <input type="search" value={query} placeholder={t("search")} aria-label={t("search")} onChange={(e) => setQuery(e.target.value)} />
          <select value={category} aria-label={t("category")} onChange={(e) => setCategory(e.target.value)}>
            <option value="">{t("allCategories")}</option>
            {CATEGORIES.map((item) => <option key={item} value={item}>{t(item)}</option>)}
          </select>
          <select value={verification} aria-label={t("status")} onChange={(e) => setVerification(e.target.value)}>
            <option value="">{t("allStatuses")}</option>
            <option value="unverified">{t("docUnverified")}</option>
            <option value="verified">{t("docVerified")}</option>
            <option value="rejected">{t("docRejected")}</option>
          </select>
        </Toolbar>
        <div className="yala-hr__table-wrap">
          <table className="yala-hr__table">
            <thead>
              <tr>
                <th scope="col">{t("documentTitle")}</th>
                <th scope="col">{t("employeeNumber")}</th>
                <th scope="col">{t("category")}</th>
                <th scope="col">{t("expiresOn")}</th>
                <th scope="col">{t("status")}</th>
                <th scope="col" />
              </tr>
            </thead>
            <tbody>
              {visible.map((row) => (
                <tr key={row.id}>
                  <td>{row.title}</td>
                  <td>{row.employee_name ? `${row.employee_number} — ${row.employee_name}` : row.employee_number}</td>
                  <td>{t(row.category)}</td>
                  <td>{row.expires_on || "—"}</td>
                  <td>
                    <span className={`yala-hr__badge${row.verification_status === "verified" ? " yala-hr__badge--ok" : ""}${row.verification_status === "rejected" ? " yala-hr__badge--bad" : ""}`}>
                      {t(`doc${row.verification_status.charAt(0).toUpperCase()}${row.verification_status.slice(1)}`)}
                    </span>
                  </td>
                  <td className="yala-hr__row-actions">
                    {row.has_file ? (
                      <>
                        <button type="button" className="yala-hr__btn yala-hr__btn--ghost yala-hr__btn--small" onClick={() => open(row)}>{t("openFile")}</button>
                        <button type="button" className="yala-hr__btn yala-hr__btn--small" onClick={() => review(row, "verified")}>{t("verify")}</button>
                        <button type="button" className="yala-hr__btn yala-hr__btn--danger yala-hr__btn--small" onClick={() => review(row, "rejected")}>{t("reject")}</button>
                      </>
                    ) : null}
                  </td>
                </tr>
              ))}
              {visible.length === 0 ? <tr><td colSpan={6}>{t("empty")}</td></tr> : null}
            </tbody>
          </table>
        </div>
      </Collapsible>
    </>
  );
}

export const HrDocumentsPage = shell("/admin/hr/documents", "hr-documents", DocumentsBody);

/* ───────────────────────────────── Payroll ───────────────────────────────── */

const EMPTY_ENTRY = { periodId: "", employee_number: "", basic_salary_mru: "", allowances_mru: "", bonuses_mru: "", deductions_mru: "" };

function PayrollBody() {
  const { t } = useHrLang();
  const { permissions } = usePermissions();
  const tier = useMemo(() => deriveEmployeeTier(permissions), [permissions]);
  const employees = useEmployeeOptions();
  const { rows: periods, denied, load } = useRegister(fetchPayrollPeriods);
  const [period, setPeriod] = useState({ label: "", starts_on: "", ends_on: "" });
  const [entry, setEntry] = useState(EMPTY_ENTRY);
  const [message, setMessage] = useState("");
  const [notice, setNotice] = useState("");
  const [query, setQuery] = useState("");

  async function run(action, successKey) {
    setMessage("");
    setNotice("");
    try {
      await action();
      if (successKey) setNotice(t(successKey));
      load();
      return true;
    } catch (err) {
      setMessage(errorText(err, t));
      return false;
    }
  }

  async function onPeriod(event) {
    event.preventDefault();
    if (await run(() => createPayrollPeriod(period), "periodSaved")) {
      setPeriod({ label: "", starts_on: "", ends_on: "" });
    }
  }

  async function onEntry(event) {
    event.preventDefault();
    if (await run(() => savePayrollEntry(entry.periodId, entry), "entrySaved")) {
      setEntry({ ...EMPTY_ENTRY, periodId: entry.periodId });
    }
  }

  const shown = useFilteredRows(
    periods,
    (row) => `${row.label} ${(row.entries || []).map((item) => `${item.employee_number} ${item.employee_name}`).join(" ")}`,
    query
  );

  if (denied) return (<><PageHeader title={t("hr-payroll")} /><Notice tone="error">{t("notAuthorizedAction")}</Notice></>);
  return (
    <>
      <PageHeader title={t("hr-payroll")} lead={t("payrollNote")} />
      <Notice>{t("noPayment")}</Notice>
      <div className="yala-hr__grid">
        <Stat label={t("payrollPeriods")} value={periods.length} />
        <Stat label={t("payrollOpen")} value={periods.filter((row) => row.status === "open").length} />
        <Stat label={t("payrollApproved")} value={periods.filter((row) => row.status === "ceo_approved").length} />
      </div>

      <Collapsible title={t("openPeriod")}>
        <form className="yala-hr__form" onSubmit={onPeriod}>
          <Field id="pay-label" label={t("periodLabel")}>
            <input id="pay-label" value={period.label} onChange={(e) => setPeriod({ ...period, label: e.target.value })} required />
          </Field>
          <Field id="pay-start" label={t("startDate")}>
            <input id="pay-start" type="date" value={period.starts_on} onChange={(e) => setPeriod({ ...period, starts_on: e.target.value })} required />
          </Field>
          <Field id="pay-end" label={t("endDate")}>
            <input id="pay-end" type="date" value={period.ends_on} onChange={(e) => setPeriod({ ...period, ends_on: e.target.value })} required />
          </Field>
          <div className="yala-hr__actions"><button type="submit" className="yala-hr__btn">{t("save")}</button></div>
        </form>
      </Collapsible>

      <Collapsible title={t("recordFigures")}>
        <form className="yala-hr__form" onSubmit={onEntry}>
          <Field id="pay-period" label={t("periodLabel")}>
            <select id="pay-period" value={entry.periodId} onChange={(e) => setEntry({ ...entry, periodId: e.target.value })} required>
              <option value="" />
              {periods.filter((row) => row.status === "open").map((row) => <option key={row.id} value={row.id}>{row.label}</option>)}
            </select>
          </Field>
          <EmployeePicker id="pay-employee" label={t("employeeNumber")} value={entry.employee_number} onChange={(value) => setEntry({ ...entry, employee_number: value })} options={employees} required />
          <Field id="pay-basic" label={t("basic")}><input id="pay-basic" inputMode="decimal" value={entry.basic_salary_mru} onChange={(e) => setEntry({ ...entry, basic_salary_mru: e.target.value })} /></Field>
          <Field id="pay-allow" label={t("allowances")}><input id="pay-allow" inputMode="decimal" value={entry.allowances_mru} onChange={(e) => setEntry({ ...entry, allowances_mru: e.target.value })} /></Field>
          <Field id="pay-bonus" label={t("bonuses")}><input id="pay-bonus" inputMode="decimal" value={entry.bonuses_mru} onChange={(e) => setEntry({ ...entry, bonuses_mru: e.target.value })} /></Field>
          <Field id="pay-deduct" label={t("deductions")}><input id="pay-deduct" inputMode="decimal" value={entry.deductions_mru} onChange={(e) => setEntry({ ...entry, deductions_mru: e.target.value })} /></Field>
          <div className="yala-hr__actions"><button type="submit" className="yala-hr__btn">{t("save")}</button></div>
        </form>
      </Collapsible>
      <Notice tone="error">{message}</Notice>
      <Notice>{notice}</Notice>

      <Toolbar>
        <input type="search" value={query} placeholder={t("search")} aria-label={t("search")} onChange={(e) => setQuery(e.target.value)} />
      </Toolbar>
      {shown.map((row) => (
        <Collapsible key={row.id} title={`${row.label} — ${t(`payroll_${row.status}`)}`} defaultOpen={row.status === "open"}>
          <p className="yala-hr__empty">{t("noPayment")}</p>
          <div className="yala-hr__table-wrap">
            <table className="yala-hr__table">
              <thead><tr><th scope="col">{t("employeeNumber")}</th><th scope="col">{t("gross")}</th><th scope="col">{t("net")}</th></tr></thead>
              <tbody>
                {(row.entries || []).map((item) => (
                  <tr key={item.employee_number}>
                    <td>{item.employee_name ? `${item.employee_number} — ${item.employee_name}` : item.employee_number}</td>
                    <td>{item.gross_salary_mru ?? "—"}</td>
                    <td>{item.net_salary_mru ?? "—"}</td>
                  </tr>
                ))}
                {(row.entries || []).length === 0 ? <tr><td colSpan={3}>{t("empty")}</td></tr> : null}
              </tbody>
            </table>
          </div>
          {row.status === "open" && tier.canAdminister ? (
            <div className="yala-hr__actions">
              <button type="button" className="yala-hr__btn" onClick={() => run(() => approvePayrollPeriod(row.id), "periodApproved")}>{t("ceoApprove")}</button>
            </div>
          ) : null}
        </Collapsible>
      ))}
    </>
  );
}

export const HrPayrollPage = shell("/admin/hr/payroll", "hr-payroll", PayrollBody);

/* ───────────────────────────────── Recruitment ───────────────────────────────── */

const STAGES = ["pending_hr", "pending_ceo", "ceo_approved", "rejected"];

function RecruitmentBody() {
  const { t } = useHrLang();
  const { permissions } = usePermissions();
  const tier = useMemo(() => deriveEmployeeTier(permissions), [permissions]);
  const { stats, load: reloadStats } = useHrStats();
  const [stage, setStage] = useState("pending_hr");
  const [rows, setRows] = useState([]);
  const [query, setQuery] = useState("");
  const [message, setMessage] = useState("");
  const [notice, setNotice] = useState("");
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetchEmployees({ approval_stage: stage, page_size: 100 });
      const data = res.data || {};
      setRows(Array.isArray(data) ? data : data.results || []);
      setMessage("");
    } catch (err) {
      setRows([]);
      setMessage(errorText(err, t));
    } finally {
      setLoading(false);
    }
    // t is recreated each render; the stage is the only real input.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stage]);

  useEffect(() => {
    load();
  }, [load]);

  const visible = useFilteredRows(rows, (row) => `${row.employee_number} ${row.full_name} ${row.department} ${row.job_title}`, query);
  const pipeline = stats?.hiring_pipeline || {};

  async function decide(row, action, successKey) {
    setMessage("");
    setNotice("");
    try {
      await postEmployeeApproval(row.employee_number, action);
      setNotice(`${row.employee_number}: ${t(successKey)}`);
      load();
      reloadStats();
    } catch (err) {
      setMessage(errorText(err, t));
    }
  }

  return (
    <>
      <PageHeader title={t("hr-recruitment")} lead={t("recruitmentLead")}>
        <a className="yala-hr__btn" href="/admin/employees?view=register">{t("newApplication")}</a>
      </PageHeader>
      <div className="yala-hr__grid">
        {STAGES.map((key) => (
          <Stat key={key} label={t(`stage_${key}`)} value={countOrBlank(pipeline[key], t("unavailable"))} alert={key === "rejected" && (pipeline[key] || 0) > 0} />
        ))}
      </div>
      <Notice>{t("pendingCeoNote")}</Notice>

      <Collapsible title={t("decisions")}>
        <Toolbar>
          <select value={stage} aria-label={t("stage")} onChange={(e) => setStage(e.target.value)}>
            {STAGES.map((key) => <option key={key} value={key}>{t(`stage_${key}`)}</option>)}
          </select>
          <input type="search" value={query} placeholder={t("search")} aria-label={t("search")} onChange={(e) => setQuery(e.target.value)} />
        </Toolbar>
        <Notice tone="error">{message}</Notice>
        <Notice>{notice}</Notice>
        <div className="yala-hr__table-wrap">
          <table className="yala-hr__table">
            <thead>
              <tr>
                <th scope="col">{t("employeeNumber")}</th>
                <th scope="col">{t("fullName")}</th>
                <th scope="col">{t("department")}</th>
                <th scope="col">{t("jobTitle")}</th>
                <th scope="col">{t("stage")}</th>
                <th scope="col" />
              </tr>
            </thead>
            <tbody>
              {loading ? <tr><td colSpan={6}>{t("loading")}</td></tr> : null}
              {!loading && visible.map((row) => (
                <tr key={row.employee_number}>
                  <td>{row.employee_number}</td>
                  <td>{row.full_name}</td>
                  <td>{row.department || t("unassigned")}</td>
                  <td>{row.job_title || t("unassigned")}</td>
                  <td><span className="yala-hr__badge">{t(`stage_${row.approval_stage}`)}</span></td>
                  <td className="yala-hr__row-actions">
                    {row.approval_stage === "pending_hr" && tier.canManage ? (
                      <button type="button" className="yala-hr__btn yala-hr__btn--small" onClick={() => decide(row, "hr-verify", "hrVerified")}>{t("hrVerify")}</button>
                    ) : null}
                    {row.approval_stage === "pending_ceo" && tier.canAdminister ? (
                      <button type="button" className="yala-hr__btn yala-hr__btn--small" onClick={() => decide(row, "ceo", "ceoApproved")}>{t("ceoApprove")}</button>
                    ) : null}
                    {row.approval_stage === "ceo_approved" && tier.canAdminister ? (
                      <button type="button" className="yala-hr__btn yala-hr__btn--small" onClick={() => decide(row, "activate", "activated")}>{t("activate")}</button>
                    ) : null}
                    {(row.approval_stage === "pending_hr" || row.approval_stage === "pending_ceo") && tier.canManage ? (
                      <button type="button" className="yala-hr__btn yala-hr__btn--danger yala-hr__btn--small" onClick={() => decide(row, "reject", "rejectedMsg")}>{t("reject")}</button>
                    ) : null}
                  </td>
                </tr>
              ))}
              {!loading && visible.length === 0 ? <tr><td colSpan={6}>{t("empty")}</td></tr> : null}
            </tbody>
          </table>
        </div>
      </Collapsible>
    </>
  );
}

export const HrRecruitmentPage = shell("/admin/hr/recruitment", "hr-recruitment", RecruitmentBody);

/* ───────────────────────────── Leave Management ───────────────────────────── */

const EMPTY_LEAVE = { employee_number: "", leave_type: "annual", start_date: "", end_date: "", reason: "", status: "approved" };

function overlapDays(row, year) {
  const start = new Date(`${row.start_date}T00:00:00`);
  const end = new Date(`${row.end_date}T00:00:00`);
  const from = new Date(year, 0, 1);
  const to = new Date(year, 11, 31);
  const a = start > from ? start : from;
  const b = end < to ? end : to;
  if (b < a) return 0;
  return Math.round((b - a) / 86400000) + 1;
}

function LeaveBody() {
  const { t } = useHrLang();
  const { permissions } = usePermissions();
  const tier = useMemo(() => deriveEmployeeTier(permissions), [permissions]);
  const employees = useEmployeeOptions();
  const [rows, setRows] = useState([]);
  const [form, setForm] = useState(EMPTY_LEAVE);
  const [message, setMessage] = useState("");
  const [notice, setNotice] = useState("");
  const [query, setQuery] = useState("");
  const [typeFilter, setTypeFilter] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const year = new Date().getFullYear();

  const load = useCallback(async () => {
    try {
      const res = await fetchLeave({});
      setRows(res.data?.leave || []);
    } catch (err) {
      setRows([]);
      setMessage(errorText(err, t));
    }
    // t is recreated each render; loading depends on nothing else.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const searched = useFilteredRows(rows, (row) => `${row.employee_number} ${row.employee_name} ${row.reason || ""}`, query);
  const visible = searched.filter((row) => (!typeFilter || row.leave_type === typeFilter) && (!statusFilter || row.status === statusFilter));
  const today = new Date().toISOString().slice(0, 10);
  const onLeaveNow = rows.filter((row) => row.status === "approved" && row.start_date <= today && row.end_date >= today).length;
  const pending = rows.filter((row) => row.status === "pending").length;

  const taken = useMemo(() => {
    const totals = new Map();
    rows.filter((row) => row.status === "approved").forEach((row) => {
      const days = overlapDays(row, year);
      if (!days) return;
      const key = `${row.employee_number}|${row.leave_type}`;
      const current = totals.get(key) || { employee: `${row.employee_number} — ${row.employee_name}`, type: row.leave_type, days: 0 };
      current.days += days;
      totals.set(key, current);
    });
    return Array.from(totals.values()).sort((a, b) => b.days - a.days);
  }, [rows, year]);

  async function run(action, successKey) {
    setMessage("");
    setNotice("");
    try {
      await action();
      setNotice(t(successKey));
      load();
      return true;
    } catch (err) {
      setMessage(errorText(err, t));
      return false;
    }
  }

  async function onSave(event) {
    event.preventDefault();
    if (await run(() => createLeave(form), form.status === "pending" ? "leaveRequested" : "leaveRecorded")) {
      setForm(EMPTY_LEAVE);
    }
  }

  return (
    <>
      <PageHeader title={t("hr-leave")} lead={t("leaveLead")} />
      <div className="yala-hr__grid">
        <Stat label={t("onLeave")} value={onLeaveNow} />
        <Stat label={t("pendingLeave")} value={pending} alert={pending > 0} />
        <Stat label={t("leaveRecords")} value={rows.length} />
      </div>

      {tier.canManage ? (
        <Collapsible title={t("recordLeave")}>
          <form className="yala-hr__form" onSubmit={onSave}>
            <EmployeePicker id="leave-employee" label={t("employeeNumber")} value={form.employee_number} onChange={(value) => setForm({ ...form, employee_number: value })} options={employees} required />
            <Field id="leave-type" label={t("leaveType")}>
              <select id="leave-type" value={form.leave_type} onChange={(e) => setForm({ ...form, leave_type: e.target.value })}>
                {LEAVE_TYPES.map((item) => <option key={item.value} value={item.value}>{t(item.label)}</option>)}
              </select>
            </Field>
            <Field id="leave-from" label={t("startDate")}>
              <input id="leave-from" type="date" value={form.start_date} onChange={(e) => setForm({ ...form, start_date: e.target.value })} required />
            </Field>
            <Field id="leave-to" label={t("endDate")}>
              <input id="leave-to" type="date" value={form.end_date} onChange={(e) => setForm({ ...form, end_date: e.target.value })} />
            </Field>
            <Field id="leave-status" label={t("status")}>
              <select id="leave-status" value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value })}>
                <option value="approved">{t("leave_approved")}</option>
                <option value="pending">{t("leave_pending")}</option>
              </select>
            </Field>
            <Field id="leave-reason" label={t("reason")}>
              <input id="leave-reason" value={form.reason} onChange={(e) => setForm({ ...form, reason: e.target.value })} />
            </Field>
            <div className="yala-hr__actions"><button type="submit" className="yala-hr__btn">{t("save")}</button></div>
          </form>
        </Collapsible>
      ) : null}
      <Notice tone="error">{message}</Notice>
      <Notice>{notice}</Notice>

      <Collapsible title={t("leaveRequests")}>
        <Toolbar>
          <input type="search" value={query} placeholder={t("search")} aria-label={t("search")} onChange={(e) => setQuery(e.target.value)} />
          <select value={typeFilter} aria-label={t("leaveType")} onChange={(e) => setTypeFilter(e.target.value)}>
            <option value="">{t("allTypes")}</option>
            {LEAVE_TYPES.map((item) => <option key={item.value} value={item.value}>{t(item.label)}</option>)}
          </select>
          <select value={statusFilter} aria-label={t("status")} onChange={(e) => setStatusFilter(e.target.value)}>
            <option value="">{t("allStatuses")}</option>
            <option value="pending">{t("leave_pending")}</option>
            <option value="approved">{t("leave_approved")}</option>
            <option value="rejected">{t("leave_rejected")}</option>
          </select>
        </Toolbar>
        <div className="yala-hr__table-wrap">
          <table className="yala-hr__table">
            <thead>
              <tr>
                <th scope="col">{t("employeeNumber")}</th>
                <th scope="col">{t("leaveType")}</th>
                <th scope="col">{t("period")}</th>
                <th scope="col">{t("status")}</th>
                <th scope="col" />
              </tr>
            </thead>
            <tbody>
              {visible.map((row) => (
                <tr key={row.id}>
                  <td>{row.employee_name} ({row.employee_number})</td>
                  <td>{t(LEAVE_TYPES.find((item) => item.value === row.leave_type)?.label || "otherLeave")}</td>
                  <td>{row.start_date} → {row.end_date}</td>
                  <td><span className={`yala-hr__badge${row.status === "approved" ? " yala-hr__badge--ok" : ""}${row.status === "rejected" ? " yala-hr__badge--bad" : ""}`}>{t(`leave_${row.status}`)}</span></td>
                  <td className="yala-hr__row-actions">
                    {row.status === "pending" && tier.canManage ? (
                      <>
                        <button type="button" className="yala-hr__btn yala-hr__btn--small" onClick={() => run(() => decideLeave(row.id, "approve"), "leaveApproved")}>{t("approve")}</button>
                        <button type="button" className="yala-hr__btn yala-hr__btn--danger yala-hr__btn--small" onClick={() => run(() => decideLeave(row.id, "reject"), "leaveRejected")}>{t("reject")}</button>
                      </>
                    ) : null}
                  </td>
                </tr>
              ))}
              {visible.length === 0 ? <tr><td colSpan={5}>{t("noLeave")}</td></tr> : null}
            </tbody>
          </table>
        </div>
      </Collapsible>

      <Collapsible title={`${t("leaveTaken")} ${year}`} defaultOpen={false}>
        <p className="yala-hr__empty">{t("leaveTakenNote")}</p>
        <div className="yala-hr__table-wrap">
          <table className="yala-hr__table">
            <thead><tr><th scope="col">{t("employeeNumber")}</th><th scope="col">{t("leaveType")}</th><th scope="col">{t("days")}</th></tr></thead>
            <tbody>
              {taken.map((row) => (
                <tr key={`${row.employee}-${row.type}`}>
                  <td>{row.employee}</td>
                  <td>{t(LEAVE_TYPES.find((item) => item.value === row.type)?.label || "otherLeave")}</td>
                  <td>{row.days}</td>
                </tr>
              ))}
              {taken.length === 0 ? <tr><td colSpan={3}>{t("noLeave")}</td></tr> : null}
            </tbody>
          </table>
        </div>
      </Collapsible>

      <Collapsible title={t("exitAndAbsence")} defaultOpen={false}>
        <HrManagementCenter tabs={["exit", "absence"]} embedded />
      </Collapsible>
    </>
  );
}

export const HrLeavePage = shell("/admin/hr/leave", "hr-leave", LeaveBody);

/* ───────────────────────────── Performance Management ───────────────────────────── */

function PerformanceBody() {
  const { t } = useHrLang();
  return (
    <>
      <PageHeader title={t("hr-performance")} lead={t("performanceLead")} />
      <HrManagementCenter tabs={["performance", "training", "recognition"]} embedded />
      <Collapsible title={t("hr-recognition")} defaultOpen={false}>
        <EmployeeRecognitionCenter />
      </Collapsible>
    </>
  );
}

export const HrPerformancePage = shell("/admin/hr/performance", "hr-performance", PerformanceBody);

/* ───────────────────────────────── HR Reports ───────────────────────────────── */

async function fetchAllEmployees() {
  const all = [];
  for (let page = 1; page <= 20; page += 1) {
    // eslint-disable-next-line no-await-in-loop
    const res = await fetchEmployees({ page, page_size: 100 });
    const data = res.data || {};
    const batch = Array.isArray(data) ? data : data.results || [];
    all.push(...batch);
    if (batch.length < 100 || !data.next) break;
  }
  return all;
}

function ReportsBody() {
  const { t } = useHrLang();
  const { stats, attendance, loading, error } = useHrStats();
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState("");

  async function download(key, build) {
    setMessage("");
    setBusy(key);
    try {
      await build();
    } catch (err) {
      setMessage(errorText(err, t));
    } finally {
      setBusy("");
    }
  }

  const stamp = new Date().toISOString().slice(0, 10);
  const reports = [
    {
      key: "employees",
      label: t("reportEmployees"),
      run: async () => downloadCsv(`yala-employees-${stamp}.csv`, [
        { label: t("employeeNumber"), value: (row) => row.employee_number },
        { label: t("fullName"), value: (row) => row.full_name },
        { label: t("department"), value: (row) => row.department },
        { label: t("jobTitle"), value: (row) => row.job_title },
        { label: t("status"), value: (row) => row.employment_status },
        { label: t("startDate"), value: (row) => row.employment_start_date },
      ], await fetchAllEmployees()),
    },
    {
      key: "contracts",
      label: t("reportContracts"),
      run: async () => downloadCsv(`yala-contracts-${stamp}.csv`, [
        { label: t("reference"), value: (row) => row.reference },
        { label: t("employeeNumber"), value: (row) => row.employee_number },
        { label: t("contractType"), value: (row) => row.contract_type },
        { label: t("startDate"), value: (row) => row.start_date },
        { label: t("endDate"), value: (row) => row.end_date },
        { label: t("status"), value: (row) => row.status },
      ], (await fetchContracts()).data || []),
    },
    {
      key: "documents",
      label: t("reportDocuments"),
      run: async () => downloadCsv(`yala-documents-${stamp}.csv`, [
        { label: t("documentTitle"), value: (row) => row.title },
        { label: t("employeeNumber"), value: (row) => row.employee_number },
        { label: t("category"), value: (row) => row.category },
        { label: t("expiresOn"), value: (row) => row.expires_on },
        { label: t("status"), value: (row) => row.verification_status },
      ], (await fetchDocuments()).data || []),
    },
    {
      key: "departments",
      label: t("reportDepartments"),
      run: async () => downloadCsv(`yala-departments-${stamp}.csv`, [
        { label: t("department"), value: (row) => row.name },
        { label: t("city"), value: (row) => row.city },
        { label: t("director"), value: (row) => row.director_name },
      ], (await fetchDepartments()).data || []),
    },
  ];

  if (loading) return <p>{t("loading")}</p>;
  if (error && !stats && !attendance) return <p>{t("loadError")}</p>;
  return (
    <>
      <PageHeader title={t("hr-reports")} lead={t("reportsNote")} />
      <Collapsible title={t("downloadReports")}>
        <div className="yala-hr__actions">
          {reports.map((report) => (
            <button key={report.key} type="button" className="yala-hr__btn" disabled={busy === report.key} onClick={() => download(report.key, report.run)}>
              {busy === report.key ? t("preparing") : report.label}
            </button>
          ))}
          <a className="yala-hr__btn yala-hr__btn--ghost" href="/admin/attendance?tab=exports">{t("reportAttendance")}</a>
        </div>
        <p className="yala-hr__empty">{t("payrollNotExported")}</p>
        <Notice tone="error">{message}</Notice>
      </Collapsible>
      <Collapsible title={t("workforceSnapshot")}>
        <div className="yala-hr__grid">
          <Stat label={t("total")} value={countOrBlank(stats?.total_employees, t("unavailable"))} />
          <Stat label={t("withStart")} value={countOrBlank(stats?.with_start_date, t("unavailable"))} />
          <Stat label={t("withoutStart")} value={countOrBlank(stats?.without_start_date, t("unavailable"))} />
          <Stat label={t("present")} value={countOrBlank(attendance?.clocked_in, t("unavailable"))} />
        </div>
      </Collapsible>
      <CountTable
        title={t("byCity")}
        rows={stats?.by_city}
        nameKey="office_city"
        nameLabel={t("city")}
        countLabel={t("employees")}
        blankName={t("unassigned")}
        emptyMessage={t("empty")}
      />
    </>
  );
}

export const HrReportsPage = shell("/admin/hr/reports", "hr-reports", ReportsBody);
