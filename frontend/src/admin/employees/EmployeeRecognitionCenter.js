import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";

import {
  fetchEmployeeCertificatePdf,
  fetchEmployeeCertificates,
  fetchEmployees,
  issueEmployeeCertificate,
  revokeEmployeeCertificate,
} from "./employeesApi";
import { useHrLang } from "./HrChrome";
import "./EmployeeRecognitionCenter.css";

const CATEGORIES = [
  "excellence",
  "leadership",
  "outstanding_service",
  "dedication",
  "innovation",
  "employee_of_the_year",
];

const fill = (text, n) => text.replace("{n}", n);

function toArray(data) {
  if (Array.isArray(data)) return data;
  if (data && Array.isArray(data.results)) return data.results;
  return [];
}

/**
 * Employee Recognition — CEO-only acknowledgement certificates.
 *
 * The backend enforces the CEO tier on every endpoint (`IsCeoOnly`); this page
 * additionally hides nothing and surfaces the server's 403 verbatim if a
 * non-CEO session somehow reaches it.
 */
export default function EmployeeRecognitionCenter() {
  const { t } = useHrLang();
  const tRef = useRef(t);
  tRef.current = t;
  const tt = (key) => tRef.current(key);
  const [employees, setEmployees] = useState([]);
  const [certs, setCerts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [denied, setDenied] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const [employeeNumber, setEmployeeNumber] = useState("");
  const [category, setCategory] = useState("excellence");
  const [citation, setCitation] = useState("");
  const [busy, setBusy] = useState(false);

  const notify = useCallback((msg) => {
    setNotice(msg);
    window.setTimeout(() => setNotice(""), 3500);
  }, []);

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const [certRes, empRes] = await Promise.all([
        fetchEmployeeCertificates(),
        fetchEmployees({ page_size: 200 }),
      ]);
      setCerts(toArray(certRes.data));
      setEmployees(toArray(empRes.data));
    } catch (err) {
      const statusCode = err?.response?.status;
      if (statusCode === 401 || statusCode === 403) setDenied(true);
      setError(
        err?.response?.data?.detail ||
          tRef.current("rc_denied")
      );
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const activeEmployees = useMemo(
    () => employees.filter((e) => e.employment_status === "active"),
    [employees]
  );

  const selectedEmployee = useMemo(
    () => employees.find((e) => e.employee_number === employeeNumber) || null,
    [employees, employeeNumber]
  );

  const handleIssue = async (event) => {
    event.preventDefault();
    if (!employeeNumber) {
      setError(tt("rc_selectFirst"));
      return;
    }
    setBusy(true);
    setError("");
    try {
      const res = await issueEmployeeCertificate({ employee_number: employeeNumber, category, citation });
      notify(fill(tt("rc_issued"), res.data.certificate_number));
      setCitation("");
      load();
    } catch (err) {
      setError(err?.response?.data?.detail || tt("rc_issueFail"));
    }
    setBusy(false);
  };

  const handlePrint = async (cert) => {
    try {
      const res = await fetchEmployeeCertificatePdf(cert.id);
      const url = window.URL.createObjectURL(new Blob([res.data], { type: "application/pdf" }));
      window.open(url, "_blank", "noopener");
      notify(fill(tt("rc_pdfDone"), (cert.print_count || 0) + 1));
      load();
    } catch (err) {
      setError(err?.response?.data?.detail || tt("rc_pdfFail"));
    }
  };

  const handleRevoke = async (cert) => {
    const reason = window.prompt(tt("rc_revokePrompt"), "");
    if (reason === null) return;
    try {
      await revokeEmployeeCertificate(cert.id, reason);
      notify(fill(tt("rc_revoked"), cert.certificate_number));
      load();
    } catch (err) {
      setError(err?.response?.data?.detail || tt("rc_revokeFail"));
    }
  };

  return (
    <div className="emprec">
      <header className="emprec__header">
        <h2 className="emprec__title">{t("rc_title")}</h2>
        <p className="emprec__subtitle">{t("rc_subtitle")}</p>
      </header>

      {denied ? (
        <p className="emprec__alert emprec__alert--denied" role="alert">
          {error}
        </p>
      ) : null}
      {error && !denied ? (
        <p className="emprec__alert" role="alert">{error}</p>
      ) : null}
      {notice ? <p className="emprec__notice" role="status">{notice}</p> : null}

      {!denied ? (
        <>
          <section className="emprec__panel">
            <h2 className="emprec__paneltitle">{t("rc_issueTitle")}</h2>
            <form className="emprec__form" onSubmit={handleIssue}>
              <div className="emprec__field">
                <label htmlFor="emprec-emp">{t("rc_employee")}</label>
                <select
                  id="emprec-emp"
                  value={employeeNumber}
                  onChange={(e) => setEmployeeNumber(e.target.value)}
                  disabled={loading || !activeEmployees.length}
                >
                  <option value="">{t("rc_selectOption")}</option>
                  {activeEmployees.map((emp) => (
                    <option key={emp.employee_number} value={emp.employee_number}>
                      {emp.full_name} — {emp.job_title} ({emp.department})
                    </option>
                  ))}
                </select>
                {selectedEmployee ? (
                  <p className="emprec__hint">
                    {t("rc_verified")}: {selectedEmployee.full_name} · {selectedEmployee.job_title} ·{" "}
                    {selectedEmployee.department}
                  </p>
                ) : null}
              </div>

              <div className="emprec__field">
                <label htmlFor="emprec-cat">{t("rc_category")}</label>
                <select id="emprec-cat" value={category} onChange={(e) => setCategory(e.target.value)}>
                  {CATEGORIES.map((value) => (
                    <option key={value} value={value}>
                      {t(`rc_cat_${value}`)}
                    </option>
                  ))}
                </select>
              </div>

              <div className="emprec__field emprec__field--wide">
                <label htmlFor="emprec-cit">{t("rc_citation")}</label>
                <textarea
                  id="emprec-cit"
                  rows={2}
                  maxLength={600}
                  value={citation}
                  onChange={(e) => setCitation(e.target.value)}
                  placeholder={t("rc_citationPh")}
                />
              </div>

              <button type="submit" className="emprec__btn" disabled={busy || !employeeNumber}>
                {busy ? t("rc_issuing") : t("rc_issueButton")}
              </button>
            </form>
          </section>

          <section className="emprec__panel">
            <h2 className="emprec__paneltitle">{t("rc_issuedTitle")}</h2>
            {loading ? <p className="emprec__muted">{t("rc_loading")}</p> : null}
            {!loading && certs.length === 0 ? (
              <p className="emprec__muted">{t("rc_none")}</p>
            ) : null}
            {certs.length ? (
              <div className="emprec__tablewrap">
                <table className="emprec__table">
                  <thead>
                    <tr>
                      <th>{t("rc_colCert")}</th>
                      <th>{t("rc_colRecipient")}</th>
                      <th>{t("rc_colCategory")}</th>
                      <th>{t("rc_colIssued")}</th>
                      <th>{t("rc_colPrints")}</th>
                      <th>{t("rc_colStatus")}</th>
                      <th>
                        <span className="emprec__sr">{t("rc_colActions")}</span>
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {certs.map((cert) => (
                      <tr key={cert.id}>
                        <td className="emprec__mono">{cert.certificate_number}</td>
                        <td>
                          {cert.recipient_name}
                          <span className="emprec__muted">
                            {" "}
                            — {cert.position}, {cert.department}
                          </span>
                        </td>
                        <td>{CATEGORIES.includes(cert.category) ? t(`rc_cat_${cert.category}`) : cert.category_label}</td>
                        <td>{cert.issue_date}</td>
                        <td>{cert.print_count}</td>
                        <td>
                          <span
                            className={`emprec__status emprec__status--${cert.status}`}
                          >
                            {cert.status === "issued" || cert.status === "revoked"
                              ? t(`rc_status_${cert.status}`)
                              : cert.status}
                          </span>
                        </td>
                        <td>
                          <span className="emprec__actions">
                            <button
                              type="button"
                              className="emprec__btn emprec__btn--sm"
                              onClick={() => handlePrint(cert)}
                            >
                              {cert.print_count ? t("rc_reprint") : t("rc_print")}
                            </button>
                            <button
                              type="button"
                              className="emprec__btn emprec__btn--sm emprec__btn--danger"
                              disabled={cert.status === "revoked"}
                              onClick={() => handleRevoke(cert)}
                            >
                              {t("rc_revoke")}
                            </button>
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : null}
          </section>
        </>
      ) : null}
    </div>
  );
}
