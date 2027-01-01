import React, { useCallback, useEffect, useState } from "react";

import { verifyEmployeeCertificate } from "../admin/employees/employeesApi";
import "./CertificateVerifyPage.css";
import { tr } from "../i18nText";

const STATUS_LABELS = {
  active: "Valid",
  revoked: "Revoked",
  not_found: "Not Found",
};

function statusLabel(status, valid) {
  if (status === "active" && valid) return "Valid";
  return STATUS_LABELS[status] || tr("ui.not_found", "Not Found");
}

/**
 * PUBLIC employee certificate verification — no session required.
 *
 * Reached by scanning the certificate QR code
 * (`/employee-certificates/verify/<token>`) or by manually entering a
 * certificate number (`?number=` / the form). Renders only the whitelisted
 * fields the API returns; internal ids are never displayed.
 */
export default function EmployeeCertificateVerifyPage() {
  const path = window.location.pathname.replace(/\/+$/, "");
  const tokenFromPath =
    path.match(/^\/employee-certificates\/verify\/(.+)$/)?.[1] || "";
  const params = new URLSearchParams(window.location.search);

  const [number, setNumber] = useState(params.get("number") || "");
  const [result, setResult] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const runVerify = useCallback(async ({ token, number: certNumber }) => {
    setLoading(true);
    setError("");
    setResult(null);
    try {
      const data = await verifyEmployeeCertificate({ token, number: certNumber });
      setResult(data || { valid: false, status: "not_found" });
    } catch (err) {
      if (err?.response?.status === 404) {
        setResult({ valid: false, status: "not_found" });
      } else {
        setError("Verification could not be completed. Please try again.");
      }
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    if (tokenFromPath) runVerify({ token: tokenFromPath });
    else if (params.get("number")) runVerify({ number: params.get("number") });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const onSubmit = (event) => {
    event.preventDefault();
    const value = number.trim();
    if (!value) {
      setError("Enter a certificate number, e.g. YALA-EMP-2026-K8P4X9R2");
      return;
    }
    runVerify({ number: value });
  };

  const badge = result ? statusLabel(result.status, result.valid) : null;

  return (
    <div className="acad-verify" dir="ltr">
      <header className="acad-verify__brand">
        <span className="acad-verify__logo" aria-hidden="true">
          Y
        </span>
        <div>
          <h1 className="acad-verify__title">{tr("ui.yala_technologies_mauritania", "YALA Technologies – Mauritania")}</h1>
          <p className="acad-verify__subtitle">{tr("ui.employee_certificate_verification", "Employee Certificate Verification")}</p>
        </div>
      </header>

      <form className="acad-verify__form" onSubmit={onSubmit}>
        <label htmlFor="emp-cert-number" className="acad-verify__label">
          Certificate number
        </label>
        <div className="acad-verify__row">
          <input
            id="emp-cert-number"
            className="acad-verify__input"
            value={number}
            onChange={(e) => setNumber(e.target.value)}
            placeholder="YALA-EMP-2026-K8P4X9R2"
            autoComplete="off"
            spellCheck="false"
          />
          <button type="submit" className="acad-verify__btn" disabled={loading}>
            {loading ? "Verifying…" : "Verify"}
          </button>
        </div>
        <p className="acad-verify__hint">
          Scan the QR code on a certificate or type its identification number.
        </p>
      </form>

      {error ? <p className="acad-verify__error" role="alert">{error}</p> : null}

      {result ? (
        <section
          className={`acad-verify__card ${result.valid ? "acad-verify__card--valid" : "acad-verify__card--invalid"}`}
          aria-live="polite"
        >
          <span
            className={`acad-verify__badge acad-verify__badge--${result.valid ? "valid" : "invalid"}`}
          >
            {badge}
          </span>
          {result.status !== "not_found" ? (
            <dl className="acad-verify__details">
              <div>
                <dt>{tr("ui.recipient", "Recipient")}</dt>
                <dd>{result.recipient_name}</dd>
              </div>
              <div>
                <dt>{tr("ui.recognition", "Recognition")}</dt>
                <dd>{result.category_label}</dd>
              </div>
              <div>
                <dt>{tr("ui.position", "Position")}</dt>
                <dd>{result.position}</dd>
              </div>
              <div>
                <dt>{tr("ui.department", "Department")}</dt>
                <dd>{result.department}</dd>
              </div>
              <div>
                <dt>{tr("ui.certificate_number", "Certificate number")}</dt>
                <dd>{result.certificate_number}</dd>
              </div>
              <div>
                <dt>{tr("ui.issue_date", "Issue date")}</dt>
                <dd>{result.issue_date}</dd>
              </div>
            </dl>
          ) : (
            <p className="acad-verify__missing">
              No certificate matches this number. Check the number and try again.
            </p>
          )}
        </section>
      ) : null}
    </div>
  );
}
