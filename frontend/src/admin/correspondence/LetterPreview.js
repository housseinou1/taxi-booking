import React from "react";

export default function LetterPreview({ identity, document }) {
  const rtl = document?.language === "ar";
  return (
    <article className="corr-preview" dir={rtl ? "rtl" : "ltr"} aria-label="Letter preview">
      <div className="corr-preview__flag" />
      <header className="corr-preview__head">
        <img src="/yala-technologies-mauritania-logo.png" alt="YALA Technologies" width="52" height="48" />
        <div>
          <strong className="notranslate" translate="no">
            {identity?.legal_name || "YALA TECHNOLOGIES – MAURITANIA SUARL"}
          </strong>
          <div className="notranslate" translate="no">
            {identity?.arabic_name || "يالا تكنولوجيز – موريتانيا"}
          </div>
          <div>{identity?.address_display}</div>
          <div>
            {identity?.email} · {identity?.website}
          </div>
          {identity?.letterhead_identifiers ? <div>{identity.letterhead_identifiers}</div> : null}
        </div>
      </header>
      <div className="corr-preview__body">
        <p>
          <strong>Reference:</strong>{" "}
          <span className="notranslate" translate="no">
            {document?.reference || "Allocated on save"}
          </span>
        </p>
        <p>
          <strong>Date:</strong> {document?.issued_on || "—"} · <strong>Place:</strong>{" "}
          {document?.place_of_issuance || identity?.place_of_issuance_display}
        </p>
        <p>
          <strong>To:</strong> {document?.recipient_name || "—"}
          <br />
          {document?.recipient_address}
        </p>
        <p>
          <strong>Subject:</strong> {document?.subject}
        </p>
        <p>{document?.greeting}</p>
        <p style={{ whiteSpace: "pre-wrap" }}>{document?.body}</p>
        <p>{document?.closing}</p>
        {document?.attachments_note ? <p>Attachments: {document.attachments_note}</p> : null}
        <div className="corr-preview__sign">
          <div>
            <strong className="notranslate" translate="no">
              {identity?.signatory?.name || "Housseinou Sakho"}
            </strong>
            <div>{identity?.signatory_role || "Founder and CEO"}</div>
            <div>{identity?.signatory_profession || "Computer Engineer and Full Stack Developer"}</div>
            {(identity?.signatory_contact || []).map((line) => (
              <div key={line} className="notranslate" translate="no">
                {line}
              </div>
            ))}
          </div>
          <div className="corr-preview__box">
            {document?.signature_applied
              ? "Authorized signature applied"
              : "Space reserved for the official signature"}
            <br />
            {document?.stamp_applied
              ? "Official company stamp applied"
              : "Space reserved for the company stamp"}
          </div>
        </div>
      </div>
      <footer className="corr-preview__foot">
        {identity?.legal_name} · Page 1 · Authenticity verification via QR after issuance
      </footer>
    </article>
  );
}
