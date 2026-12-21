import React from "react";

export default function LetterPreview({ identity, document }) {
  const rtl = document?.language === "ar";
  return (
    <article className="corr-preview" dir={rtl ? "rtl" : "ltr"} aria-label="Letter preview">
      <header className="corr-preview__head">
        <img src="/yala-technologies-mauritania-logo.png" alt="YALA Technologies" className="corr-preview__logo" />
        <div className="corr-preview__headtext">
          <strong className="notranslate" translate="no">
            {identity?.legal_name || "YALA TECHNOLOGIES – MAURITANIA SUARL"}
          </strong>
          <div className="notranslate corr-preview__arabic" translate="no" dir="rtl">
            {identity?.arabic_name || "يالا تكنولوجيز – موريتانيا"}
          </div>
          <div className="notranslate corr-preview__directorate" translate="no">
            DIRECTION GÉNÉRALE
          </div>
          <div className="notranslate corr-preview__arabic" translate="no" dir="rtl">
            الإدارة العامة
          </div>
        </div>
      </header>
      <div className="corr-preview__body">
        {document?.status ? (
          <p className="corr-preview__status">
            <span className={`corr-status corr-status--${document.status}`}>{document.status.replace("_", " ")}</span>
          </p>
        ) : null}
        <div className="corr-preview__meta">
          <p>
            <strong>Reference:</strong>{" "}
            <span className="notranslate" translate="no">
              {document?.reference || "Allocated on save"}
            </span>
          </p>
          <p>
            <strong>Date:</strong> {document?.issued_on || "—"} · <strong>Place:</strong>{" "}
            {document?.place_of_issuance || identity?.place_of_issuance_display || "Nouakchott"}
          </p>
        </div>
        <div className="corr-preview__to">
          <p>
            <strong>To:</strong> {document?.recipient_name || "—"}
            {document?.recipient_address ? (
              <>
                <br />
                {document.recipient_address}
              </>
            ) : null}
          </p>
        </div>
        <p className="corr-preview__subject">
          <strong>Subject:</strong> {document?.subject || "—"}
        </p>
        {document?.greeting ? <p>{document.greeting}</p> : null}
        <p className="corr-preview__letterbody">{document?.body}</p>
        {document?.closing ? <p>{document.closing}</p> : null}
        {document?.attachments_note ? <p className="corr-preview__attach">Attachments: {document.attachments_note}</p> : null}
        <div className="corr-preview__sign">
          <div className="corr-preview__signatory">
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
          <div className="corr-preview__stamps">
            <div className="corr-preview__box">
              {document?.signature_applied
                ? "Authorized signature applied"
                : "Space reserved for the official signature"}
            </div>
            <div className="corr-preview__box">
              {document?.stamp_applied
                ? "Official company stamp applied"
                : "Space reserved for the company stamp"}
            </div>
          </div>
        </div>
      </div>
      <footer className="corr-preview__foot">
        <strong className="notranslate" translate="no">
          {identity?.legal_name || "YALA TECHNOLOGIES – MAURITANIA SUARL"}
        </strong>
        <div>
          Adresse :{" "}
          <span className="notranslate" translate="no">
            {identity?.address?.fr || "Lots 301 — EXT P5 — Sebkha — Nouakchott"}
          </span>
        </div>
        <div className="notranslate" translate="no">
          Téléphone : {identity?.phone || "+222 22 11 43 73"} · Courriel :{" "}
          {identity?.email || "support@yalataxi.live"}
        </div>
        <div className="notranslate" translate="no">
          Site web : {identity?.website || "www.yalataxi.live"}
        </div>
      </footer>
    </article>
  );
}
