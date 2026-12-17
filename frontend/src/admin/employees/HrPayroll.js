import React, { useCallback, useEffect, useMemo, useState } from "react";

import { AdminShellPage } from "../layouts/AdminShell";
import { usePermissions } from "../permissions/PermissionContext";
import {
  approvePayrollPeriod,
  createPayrollPeriod,
  deriveEmployeeTier,
  fetchPaymentHistory,
  fetchPayrollPeriods,
  fetchPayslipPdf,
  recordPayrollPayment,
  rejectPayrollPeriod,
  savePayrollEntry,
  submitPayrollPeriod,
} from "./employeesApi";
import HrChrome, { useHrLang } from "./HrChrome";
import {
  Badge,
  Collapsible,
  EmployeePicker,
  Field,
  HrTabs,
  Notice,
  PageHeader,
  Stat,
  Toolbar,
  openBlob,
  saveBlob,
  useAction,
  useEmployeeOptions,
  useFilteredRows,
  useUrlTab,
} from "./HrWidgets";

/**
 * Payroll Management — salary figures, payslips, payment records and approvals.
 *
 *   open -> (HR submits) pending_ceo -> (CEO approves) ceo_approved -> paid
 *
 * The CEO can return a period to HR with a written reason. Recording a payment only notes that an
 * external payment was made; this system never sends money. Every step is audited, salary
 * figures are visible to HR Manager tier and above only, and payslips exist only after approval.
 */

const TABS = ["salary", "payslips", "history", "approvals"];
const METHODS = ["bank_transfer", "cash", "mobile_money", "other"];
const EMPTY_PERIOD = { label: "", starts_on: "", ends_on: "" };
const EMPTY_ENTRY = { periodId: "", employee_number: "", basic_salary_mru: "", allowances_mru: "", bonuses_mru: "", deductions_mru: "" };

function periodTone(status) {
  if (status === "paid" || status === "ceo_approved") return "ok";
  return status === "pending_ceo" ? "warn" : "";
}

function usePeriods() {
  const [periods, setPeriods] = useState([]);
  const [denied, setDenied] = useState(false);
  const [loading, setLoading] = useState(true);
  const load = useCallback(async () => {
    try {
      const res = await fetchPayrollPeriods();
      setPeriods(Array.isArray(res.data) ? res.data : []);
      setDenied(false);
    } catch (err) {
      setPeriods([]);
      setDenied(err?.response?.status === 403);
    } finally {
      setLoading(false);
    }
  }, []);
  useEffect(() => {
    load();
  }, [load]);
  return { periods, denied, loading, load };
}

function Feedback({ action }) {
  return (
    <>
      <Notice tone="error">{action.message}</Notice>
      <Notice>{action.notice}</Notice>
    </>
  );
}

function entryName(item) {
  return item.employee_name ? `${item.employee_number} — ${item.employee_name}` : item.employee_number;
}

/* ───────────────────────── Salary, bonuses, allowances, deductions ───────────────────────── */

function SalaryTab({ data }) {
  const { t } = useHrLang();
  const employees = useEmployeeOptions();
  const [period, setPeriod] = useState(EMPTY_PERIOD);
  const [entry, setEntry] = useState(EMPTY_ENTRY);
  const [query, setQuery] = useState("");
  const action = useAction(data.load, t);
  const open = data.periods.filter((row) => row.status === "open");
  const shown = useFilteredRows(
    data.periods,
    (row) => `${row.label} ${(row.entries || []).map((item) => `${item.employee_number} ${item.employee_name}`).join(" ")}`,
    query
  );
  const setE = (field) => (event) => setEntry({ ...entry, [field]: event.target.value });

  async function onPeriod(event) {
    event.preventDefault();
    if (await action.run(() => createPayrollPeriod(period), "periodSaved")) setPeriod(EMPTY_PERIOD);
  }

  async function onEntry(event) {
    event.preventDefault();
    if (await action.run(() => savePayrollEntry(entry.periodId, entry), "entrySaved")) {
      setEntry({ ...EMPTY_ENTRY, periodId: entry.periodId });
    }
  }

  return (
    <>
      <PageHeader title={t("tabSalary")} lead={t("payrollNote")} />
      <Notice>{t("noPayment")}</Notice>
      <div className="yala-hr__grid">
        <Stat label={t("payrollPeriods")} value={data.periods.length} />
        <Stat label={t("payrollOpen")} value={open.length} />
        <Stat label={t("payrollAwaitingCeo")} value={data.periods.filter((row) => row.status === "pending_ceo").length} />
        <Stat label={t("payrollApproved")} value={data.periods.filter((row) => row.status === "ceo_approved" || row.status === "paid").length} />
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
            <select id="pay-period" value={entry.periodId} onChange={setE("periodId")} required>
              <option value="" />
              {open.map((row) => <option key={row.id} value={row.id}>{row.label}</option>)}
            </select>
          </Field>
          <EmployeePicker id="pay-employee" label={t("employeeNumber")} value={entry.employee_number} onChange={(value) => setEntry({ ...entry, employee_number: value })} options={employees} required />
          <Field id="pay-basic" label={t("basic")}><input id="pay-basic" inputMode="decimal" value={entry.basic_salary_mru} onChange={setE("basic_salary_mru")} /></Field>
          <Field id="pay-allow" label={t("allowances")}><input id="pay-allow" inputMode="decimal" value={entry.allowances_mru} onChange={setE("allowances_mru")} /></Field>
          <Field id="pay-bonus" label={t("bonuses")}><input id="pay-bonus" inputMode="decimal" value={entry.bonuses_mru} onChange={setE("bonuses_mru")} /></Field>
          <Field id="pay-deduct" label={t("deductions")}><input id="pay-deduct" inputMode="decimal" value={entry.deductions_mru} onChange={setE("deductions_mru")} /></Field>
          <div className="yala-hr__actions"><button type="submit" className="yala-hr__btn">{t("save")}</button></div>
        </form>
      </Collapsible>
      <Feedback action={action} />

      <Toolbar>
        <input type="search" value={query} placeholder={t("search")} aria-label={t("search")} onChange={(e) => setQuery(e.target.value)} />
      </Toolbar>
      {shown.map((row) => (
        <Collapsible key={row.id} title={`${row.label} — ${t(`payroll_${row.status}`)}`} defaultOpen={row.status === "open"}>
          <div className="yala-hr__table-wrap">
            <table className="yala-hr__table">
              <thead>
                <tr>
                  <th scope="col">{t("employeeNumber")}</th>
                  <th scope="col">{t("basic")}</th>
                  <th scope="col">{t("allowances")}</th>
                  <th scope="col">{t("bonuses")}</th>
                  <th scope="col">{t("deductions")}</th>
                  <th scope="col">{t("gross")}</th>
                  <th scope="col">{t("net")}</th>
                </tr>
              </thead>
              <tbody>
                {(row.entries || []).map((item) => (
                  <tr key={item.employee_number}>
                    <td>{entryName(item)}</td>
                    <td>{item.basic_salary_mru ?? "—"}</td>
                    <td>{item.allowances_mru ?? "—"}</td>
                    <td>{item.bonuses_mru ?? "—"}</td>
                    <td>{item.deductions_mru ?? "—"}</td>
                    <td>{item.gross_salary_mru ?? "—"}</td>
                    <td>{item.net_salary_mru ?? "—"}</td>
                  </tr>
                ))}
                {(row.entries || []).length === 0 ? <tr><td colSpan={7}>{t("empty")}</td></tr> : null}
              </tbody>
            </table>
          </div>
        </Collapsible>
      ))}
    </>
  );
}

/* ───────────────────────────── Payslips ───────────────────────────── */

function PayslipsTab({ data }) {
  const { t } = useHrLang();
  const [query, setQuery] = useState("");
  const [busy, setBusy] = useState("");
  const action = useAction(null, t);
  const approved = data.periods.filter((row) => row.status === "ceo_approved" || row.status === "paid");
  const rows = approved.flatMap((period) => (period.entries || []).map((item) => ({ ...item, period })));
  const visible = useFilteredRows(rows, (row) => `${row.period.label} ${row.employee_number} ${row.employee_name}`, query);

  async function output(row, mode) {
    const key = `${row.period.id}-${row.employee_number}-${mode}`;
    setBusy(key);
    await action.run(async () => {
      const res = await fetchPayslipPdf(row.period.id, row.employee_number);
      if (mode === "print") openBlob(res.data);
      else saveBlob(res.data, `payslip-${row.employee_number}-${row.period.starts_on}.pdf`);
    });
    setBusy("");
  }

  return (
    <>
      <PageHeader title={t("tabPayslips")} lead={t("payslipsLead")} />
      <Feedback action={action} />
      <Collapsible title={t("payslipRegister")}>
        <Toolbar>
          <input type="search" value={query} placeholder={t("search")} aria-label={t("search")} onChange={(e) => setQuery(e.target.value)} />
        </Toolbar>
        <div className="yala-hr__table-wrap">
          <table className="yala-hr__table">
            <thead>
              <tr>
                <th scope="col">{t("periodLabel")}</th>
                <th scope="col">{t("employeeNumber")}</th>
                <th scope="col">{t("net")}</th>
                <th scope="col">{t("paymentStatus")}</th>
                <th scope="col" />
              </tr>
            </thead>
            <tbody>
              {visible.map((row) => (
                <tr key={`${row.period.id}-${row.employee_number}`}>
                  <td>{row.period.label}</td>
                  <td>{entryName(row)}</td>
                  <td>{row.net_salary_mru ?? "—"}</td>
                  <td><Badge tone={row.paid_at ? "ok" : ""}>{t(row.paid_at ? "paid" : "notPaid")}</Badge></td>
                  <td className="yala-hr__row-actions">
                    <button type="button" className="yala-hr__btn yala-hr__btn--small" disabled={Boolean(busy)} onClick={() => output(row, "download")}>
                      {busy === `${row.period.id}-${row.employee_number}-download` ? t("preparing") : t("downloadPayslip")}
                    </button>
                    <button type="button" className="yala-hr__btn yala-hr__btn--ghost yala-hr__btn--small" disabled={Boolean(busy)} onClick={() => output(row, "print")}>
                      {t("printPayslip")}
                    </button>
                  </td>
                </tr>
              ))}
              {visible.length === 0 ? <tr><td colSpan={5}>{t("noPayslips")}</td></tr> : null}
            </tbody>
          </table>
        </div>
      </Collapsible>
    </>
  );
}

/* ───────────────────────────── Payment history ───────────────────────────── */

function HistoryTab() {
  const { t } = useHrLang();
  const [rows, setRows] = useState([]);
  const [denied, setDenied] = useState(false);
  const [query, setQuery] = useState("");
  const [search, setSearch] = useState("");

  useEffect(() => {
    let cancelled = false;
    fetchPaymentHistory(search ? { search } : {})
      .then((res) => {
        if (cancelled) return;
        setRows(Array.isArray(res.data) ? res.data : []);
        setDenied(false);
      })
      .catch((err) => {
        if (cancelled) return;
        setRows([]);
        setDenied(err?.response?.status === 403);
      });
    return () => {
      cancelled = true;
    };
  }, [search]);

  const visible = useFilteredRows(rows, (row) => `${row.period_label} ${row.employee_number} ${row.employee_name} ${row.payment_reference}`, query);

  return (
    <>
      <PageHeader title={t("tabHistory")} lead={t("historyLead")} />
      {denied ? <Notice tone="error">{t("notAuthorizedAction")}</Notice> : null}
      <Collapsible title={t("paymentRecords")}>
        <Toolbar>
          <input type="search" value={query} placeholder={t("search")} aria-label={t("search")} onChange={(e) => setQuery(e.target.value)} />
          <form onSubmit={(event) => { event.preventDefault(); setSearch(query); }}>
            <button type="submit" className="yala-hr__btn yala-hr__btn--ghost yala-hr__btn--small">{t("searchRecords")}</button>
          </form>
        </Toolbar>
        <div className="yala-hr__table-wrap">
          <table className="yala-hr__table">
            <thead>
              <tr>
                <th scope="col">{t("periodLabel")}</th>
                <th scope="col">{t("employeeNumber")}</th>
                <th scope="col">{t("net")}</th>
                <th scope="col">{t("paidOn")}</th>
                <th scope="col">{t("paymentMethod")}</th>
                <th scope="col">{t("paymentReference")}</th>
              </tr>
            </thead>
            <tbody>
              {visible.map((row) => (
                <tr key={`${row.period_id}-${row.employee_number}`}>
                  <td>{row.period_label}</td>
                  <td>{entryName(row)}</td>
                  <td>{row.net_salary_mru}</td>
                  <td>{row.paid_at ? String(row.paid_at).slice(0, 10) : "—"}</td>
                  <td>{row.payment_method ? t(`method_${row.payment_method}`) : "—"}</td>
                  <td>{row.payment_reference || "—"}</td>
                </tr>
              ))}
              {visible.length === 0 ? <tr><td colSpan={6}>{t("noPayments")}</td></tr> : null}
            </tbody>
          </table>
        </div>
      </Collapsible>
    </>
  );
}

/* ───────────────────────────── Approvals and payments ───────────────────────────── */

function PaymentRow({ period, item, onPay }) {
  const { t } = useHrLang();
  const today = new Date().toISOString().slice(0, 10);
  const [form, setForm] = useState({ method: "bank_transfer", paid_on: today, reference: "" });
  if (item.paid_at) {
    return (
      <tr>
        <td>{entryName(item)}</td>
        <td>{item.net_salary_mru}</td>
        <td colSpan={2}><Badge tone="ok">{t("paid")}</Badge> {String(item.paid_at).slice(0, 10)} · {t(`method_${item.payment_method}`)}</td>
        <td>{item.payment_reference || "—"}</td>
      </tr>
    );
  }
  return (
    <tr>
      <td>{entryName(item)}</td>
      <td>{item.net_salary_mru}</td>
      <td>
        <select aria-label={`${t("paymentMethod")} ${item.employee_number}`} value={form.method} onChange={(e) => setForm({ ...form, method: e.target.value })}>
          {METHODS.map((key) => <option key={key} value={key}>{t(`method_${key}`)}</option>)}
        </select>
      </td>
      <td><input type="date" max={today} aria-label={`${t("paidOn")} ${item.employee_number}`} value={form.paid_on} onChange={(e) => setForm({ ...form, paid_on: e.target.value })} /></td>
      <td>
        <input aria-label={`${t("paymentReference")} ${item.employee_number}`} value={form.reference} onChange={(e) => setForm({ ...form, reference: e.target.value })} />
        <button type="button" className="yala-hr__btn yala-hr__btn--small" onClick={() => onPay(period, item, form)}>{t("recordPayment")}</button>
      </td>
    </tr>
  );
}

function ApprovalsTab({ data }) {
  const { t } = useHrLang();
  const { permissions } = usePermissions();
  const tier = useMemo(() => deriveEmployeeTier(permissions), [permissions]);
  const action = useAction(data.load, t);
  const [notes, setNotes] = useState({});
  const ready = data.periods.filter((row) => row.status === "open" && (row.entries || []).length > 0);
  const pending = data.periods.filter((row) => row.status === "pending_ceo");
  const approved = data.periods.filter((row) => row.status === "ceo_approved" || row.status === "paid");
  const returned = data.periods.filter((row) => row.status === "open" && row.decision_note);

  return (
    <>
      <PageHeader title={t("tabApprovals")} lead={t("approvalsLead")} />
      <Notice>{t("noPayment")}</Notice>
      <Feedback action={action} />

      <Collapsible title={t("readyToSubmit")}>
        {returned.length > 0 ? (
          <ul className="yala-hr__alert-list">
            {returned.map((row) => (
              <li key={row.id}><span>{row.label}: {t("returnedByCeo")} — {row.decision_note}</span></li>
            ))}
          </ul>
        ) : null}
        <div className="yala-hr__table-wrap">
          <table className="yala-hr__table">
            <thead>
              <tr>
                <th scope="col">{t("periodLabel")}</th>
                <th scope="col">{t("payrollEntries")}</th>
                <th scope="col" />
              </tr>
            </thead>
            <tbody>
              {ready.map((row) => (
                <tr key={row.id}>
                  <td>{row.label}</td>
                  <td>{row.entries.length}</td>
                  <td className="yala-hr__row-actions">
                    {tier.canManage ? (
                      <button type="button" className="yala-hr__btn yala-hr__btn--small" onClick={() => action.run(() => submitPayrollPeriod(row.id), "periodSubmitted")}>
                        {t("submitToCeo")}
                      </button>
                    ) : null}
                  </td>
                </tr>
              ))}
              {ready.length === 0 ? <tr><td colSpan={3}>{t("nothingToSubmit")}</td></tr> : null}
            </tbody>
          </table>
        </div>
      </Collapsible>

      <Collapsible title={t("awaitingCeo")}>
        {!tier.canAdminister ? <Notice>{t("ceoOnlyNote")}</Notice> : null}
        {pending.map((row) => (
          <section key={row.id} className="yala-hr__section">
            <h3>{row.label}</h3>
            <div className="yala-hr__table-wrap">
              <table className="yala-hr__table">
                <thead>
                  <tr>
                    <th scope="col">{t("employeeNumber")}</th>
                    <th scope="col">{t("gross")}</th>
                    <th scope="col">{t("net")}</th>
                  </tr>
                </thead>
                <tbody>
                  {(row.entries || []).map((item) => (
                    <tr key={item.employee_number}>
                      <td>{entryName(item)}</td>
                      <td>{item.gross_salary_mru ?? "—"}</td>
                      <td>{item.net_salary_mru ?? "—"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {tier.canAdminister ? (
              <div className="yala-hr__form">
                <Field id={`note-${row.id}`} label={t("decisionNote")}>
                  <input id={`note-${row.id}`} value={notes[row.id] || ""} onChange={(e) => setNotes({ ...notes, [row.id]: e.target.value })} />
                </Field>
                <div className="yala-hr__actions">
                  <button type="button" className="yala-hr__btn" onClick={() => action.run(() => approvePayrollPeriod(row.id), "periodApproved")}>{t("ceoApprove")}</button>
                  <button type="button" className="yala-hr__btn yala-hr__btn--danger" onClick={() => action.run(() => rejectPayrollPeriod(row.id, notes[row.id] || ""), "periodReturned")}>{t("returnToHr")}</button>
                </div>
              </div>
            ) : null}
          </section>
        ))}
        {pending.length === 0 ? <p className="yala-hr__empty">{t("nothingPending")}</p> : null}
      </Collapsible>

      <Collapsible title={t("approvedPayments")}>
        {!tier.canAdminister ? <Notice>{t("ceoOnlyNote")}</Notice> : null}
        {approved.map((row) => (
          <section key={row.id} className="yala-hr__section">
            <h3>{row.label} <Badge tone={periodTone(row.status)}>{t(`payroll_${row.status}`)}</Badge></h3>
            <div className="yala-hr__table-wrap">
              <table className="yala-hr__table">
                <thead>
                  <tr>
                    <th scope="col">{t("employeeNumber")}</th>
                    <th scope="col">{t("net")}</th>
                    <th scope="col">{t("paymentMethod")}</th>
                    <th scope="col">{t("paidOn")}</th>
                    <th scope="col">{t("paymentReference")}</th>
                  </tr>
                </thead>
                <tbody>
                  {(row.entries || []).map((item) => (
                    tier.canAdminister || item.paid_at ? (
                      <PaymentRow
                        key={`${item.employee_number}-${item.paid_at || ""}`}
                        period={row}
                        item={item}
                        onPay={(period, entry, form) => action.run(() => recordPayrollPayment(period.id, entry.employee_number, form), "paymentRecorded")}
                      />
                    ) : (
                      <tr key={item.employee_number}>
                        <td>{entryName(item)}</td>
                        <td>{item.net_salary_mru}</td>
                        <td colSpan={3}><Badge>{t("notPaid")}</Badge></td>
                      </tr>
                    )
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        ))}
        {approved.length === 0 ? <p className="yala-hr__empty">{t("nothingPending")}</p> : null}
      </Collapsible>
    </>
  );
}

/* ───────────────────────────── The page ───────────────────────────── */

export default function HrPayrollPage() {
  const { t } = useHrLang();
  const [tab, setTab] = useUrlTab("tab", TABS, "salary");
  const data = usePeriods();
  const entries = [
    { id: "salary", label: t("tabSalary") },
    { id: "payslips", label: t("tabPayslips") },
    { id: "history", label: t("tabHistory") },
    { id: "approvals", label: t("tabApprovals") },
  ];
  return (
    <AdminShellPage pathname="/admin/hr/payroll" title={t("hr-payroll")}>
      <HrChrome>
        <HrTabs label={t("hr-payroll")} entries={entries} active={tab} onChange={setTab} />
        {data.denied ? <Notice tone="error">{t("notAuthorizedAction")}</Notice> : null}
        {!data.denied && tab === "salary" ? <SalaryTab data={data} /> : null}
        {!data.denied && tab === "payslips" ? <PayslipsTab data={data} /> : null}
        {!data.denied && tab === "history" ? <HistoryTab /> : null}
        {!data.denied && tab === "approvals" ? <ApprovalsTab data={data} /> : null}
      </HrChrome>
    </AdminShellPage>
  );
}
