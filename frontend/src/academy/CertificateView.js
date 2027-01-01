import React from "react";
import QRCode from "react-qr-code";

import "./CertificateView.css";
import { tr } from "../i18nText";

/**
 * Printable certificate card — shown from the learner's certificate list.
 *
 * The QR encodes the PUBLIC verification URL (`/academy/verify/<token>`), so a
 * scan works without a session. The CEO signature block renders a real asset
 * ONLY when `cert.signature_url` is provided by the backend (authorized
 * storage); otherwise it shows an "authorized signature on file" line —
 * a fabricated signature is never drawn.
 */
export default function CertificateView({ certificate, onClose }) {
  if (!certificate) return null;

  const verifyUrl = `${window.location.origin}/academy/verify/${certificate.verification_token}`;

  return (
    <div className="cert-modal" role="dialog" aria-modal="true" aria-label="Certificate">
      <div className="cert-sheet" dir="ltr">
        <button type="button" className="cert-sheet__close" onClick={onClose} aria-label="Close">
          ×
        </button>

        <header className="cert-sheet__header">
          <span className="cert-sheet__logo" aria-hidden="true">
            Y
          </span>
          <div>
            <p className="cert-sheet__brand">{tr("ui.yala_technologies_mauritania", "YALA Technologies – Mauritania")}</p>
            <h2 className="cert-sheet__academy">{tr("ui.academy_certificate_of_completion", "Academy Certificate of Completion")}</h2>
          </div>
          <span className="cert-sheet__seal" aria-hidden="true">
            <span className="cert-sheet__seal-inner">YALA</span>
          </span>
        </header>

        <p className="cert-sheet__presented">{tr("ui.this_certifies_that", "This certifies that")}</p>
        <h3 className="cert-sheet__name">{certificate.learner_name || certificate.user_name}</h3>
        <p className="cert-sheet__presented">{tr("ui.has_successfully_completed_the_course", "has successfully completed the course")}</p>
        <h4 className="cert-sheet__course">{certificate.course_title}</h4>

        {typeof certificate.final_score_pct === "number" ? (
          <p className="cert-sheet__score">
            Final assessment score: <strong>{certificate.final_score_pct}%</strong>
          </p>
        ) : null}

        <footer className="cert-sheet__footer">
          <div className="cert-sheet__sigblock">
            {certificate.signature_url ? (
              <img
                className="cert-sheet__signature"
                src={certificate.signature_url}
                alt="Authorized CEO signature"
              />
            ) : (
              <span className="cert-sheet__sigline" aria-hidden="true" />
            )}
            <span className="cert-sheet__signame">{tr("ui.authorized_signature", "Authorized Signature")}</span>
            <span className="cert-sheet__sigtitle">{tr("ui.chief_executive_officer_yala_technologies_mauritania", "Chief Executive Officer, YALA Technologies – Mauritania")}</span>
          </div>

          <div className="cert-sheet__verify">
            <QRCode value={verifyUrl} size={84} className="cert-sheet__qr" />
            <span className="cert-sheet__verifyhint">{tr("ui.scan_to_verify", "Scan to verify")}</span>
            <span className="cert-sheet__certnum">{certificate.certificate_number}</span>
          </div>

          <div className="cert-sheet__dates">
            <span>
              Issued <strong>{certificate.issue_date}</strong>
            </span>
            <span>
              Valid until <strong>{certificate.expiration_date}</strong>
            </span>
          </div>
        </footer>

        <div className="cert-sheet__actions">
          <button type="button" className="cert-sheet__printbtn" onClick={() => window.print()}>
            Print / Save PDF
          </button>
        </div>
      </div>
    </div>
  );
}
