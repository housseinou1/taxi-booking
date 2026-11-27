import React, { useCallback, useEffect, useMemo, useState } from "react";

import {
  fetchEmployeeCertificatePdf,
  fetchEmployeeCertificates,
  fetchEmployees,
  issueEmployeeCertificate,
  revokeEmployeeCertificate,
} from "./employeesApi";
import "./EmployeeRecognitionCenter.css";

const CATEGORIES = [
  { value: "excellence", label: "Excellence" },
  { value: "leadership", label: "Leadership" },
  { value: "outstanding_service", label: "Outstanding Service" },
  { value: "dedication", label: "Dedication" },
  { value: "innovation", label: "Innovation" },
  { value: "employee_of_the_year", label: "Employee of the Year" },
];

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
          "Only the CEO can manage employee acknowledgement certificates."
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
      setError("Select an employee first.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      const res = await issueEmployeeCertificate({ employee_number: employeeNumber, category, citation });
      notify(`Certificate ${res.data.certificate_number} issued.`);
      setCitation("");
      load();
    } catch (err) {
      setError(err?.response?.data?.detail || "Issuance failed.");
    }
    setBusy(false);
  };

  const handlePrint = async (cert) => {
    try {
      const res = await fetchEmployeeCertificatePdf(cert.id);
      const url = window.URL.createObjectURL(new Blob([res.data], { type: "application/pdf" }));
      window.open(url, "_blank", "noopener");
      notify(`PDF generated (print #${(cert.print_count || 0) + 1}).`);
      load();
    } catch (err) {
      setError(err?.response?.data?.detail || "PDF generation failed.");
    }
  };

  const handleRevoke = async (cert) => {
    const reason = window.prompt("Revocation reason (recorded in the audit log):", "");
    if (reason === null) return;
    try {
      await revokeEmployeeCertificate(cert.id, reason);
      notify(`Certificate ${cert.certificate_number} revoked.`);
      load();
    } catch (err) {
      setError(err?.response?.data?.detail || "Revocation failed.");
    }
  };

  return (
    <div className="emprec">
      <header className="emprec__header">
        <h1 className="emprec__title">Employee Recognition</h1>
        <p className="emprec__subtitle">
          CEO-issued acknowledgement certificates — verified identity, secure
          numbers, QR verification, green-and-gold print design.
        </p>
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
            <h2 className="emprec__paneltitle">Issue certificate</h2>
            <form className="emprec__form" onSubmit={handleIssue}>
              <div className="emprec__field">
                <label htmlFor="emprec-emp">Employee</label>
                <select
                  id="emprec-emp"
                  value={employeeNumber}
                  onChange={(e) => setEmployeeNumber(e.target.value)}
                  disabled={loading || !activeEmployees.length}
                >
                  <option value="">— select active employee —</option>
                  {activeEmployees.map((emp) => (
                    <option key={emp.employee_number} value={emp.employee_number}>
                      {emp.full_name} — {emp.job_title} ({emp.department})
                    </option>
                  ))}
                </select>
                {selectedEmployee ? (
                  <p className="emprec__hint">
                    Verified: {selectedEmployee.full_name} · {selectedEmployee.job_title} ·{" "}
                    {selectedEmployee.department}
                  </p>
                ) : null}
              </div>

              <div className="emprec__field">
                <label htmlFor="emprec-cat">Recognition category</label>
                <select id="emprec-cat" value={category} onChange={(e) => setCategory(e.target.value)}>
                  {CATEGORIES.map((c) => (
                    <option key={c.value} value={c.value}>
                      {c.label}
                    </option>
                  ))}
                </select>
              </div>

              <div className="emprec__field emprec__field--wide">
                <label htmlFor="emprec-cit">Citation (optional)</label>
                <textarea
                  id="emprec-cit"
                  rows={2}
                  maxLength={600}
                  value={citation}
                  onChange={(e) => setCitation(e.target.value)}
                  placeholder="Recognition text printed on the certificate."
                />
              </div>

              <button type="submit" className="emprec__btn" disabled={busy || !employeeNumber}>
                {busy ? "Issuing…" : "Issue certificate"}
              </button>
            </form>
          </section>

          <section className="emprec__panel">
            <h2 className="emprec__paneltitle">Issued certificates</h2>
            {loading ? <p className="emprec__muted">Loading…</p> : null}
            {!loading && certs.length === 0 ? (
              <p className="emprec__muted">No certificates issued yet.</p>
            ) : null}
            {certs.length ? (
              <div className="emprec__tablewrap">
                <table className="emprec__table">
                  <thead>
                    <tr>
                      <th>Certificate</th>
                      <th>Recipient</th>
                      <th>Category</th>
                      <th>Issued</th>
                      <th>Prints</th>
                      <th>Status</th>
                      <th>
                        <span className="emprec__sr">Actions</span>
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
                        <td>{cert.category_label}</td>
                        <td>{cert.issue_date}</td>
                        <td>{cert.print_count}</td>
                        <td>
                          <span
                            className={`emprec__status emprec__status--${cert.status}`}
                          >
                            {cert.status}
                          </span>
                        </td>
                        <td>
                          <span className="emprec__actions">
                            <button
                              type="button"
                              className="emprec__btn emprec__btn--sm"
                              onClick={() => handlePrint(cert)}
                            >
                              {cert.print_count ? "Reprint" : "Print"} PDF
                            </button>
                            <button
                              type="button"
                              className="emprec__btn emprec__btn--sm emprec__btn--danger"
                              disabled={cert.status === "revoked"}
                              onClick={() => handleRevoke(cert)}
                            >
                              Revoke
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
