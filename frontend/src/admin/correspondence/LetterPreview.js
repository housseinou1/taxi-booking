import React, { useMemo } from "react";
import QRCode from "react-qr-code";

import { sanitizeLetterHtml } from "./letterHtml";
import { tr } from "../../i18nText";

const META_LABELS = {
  en: { reference: "Reference:", date: "Date:", place: "Place:", to: "To:", subject: "Subject:", attachments: "Attachments:", signatureReserved: "Official signature will be applied automatically upon authorized issuance", signatureApplied: "Authorized signature applied", stampReserved: "Official company stamp will be applied automatically upon approval", stampApplied: "Official company stamp applied", invalidated: "CANCELLED — INVALID DOCUMENT", preliminary: "DRAFT — NOT ISSUED", footerAddress: "Address:", footerPhone: "Telephone:", footerEmail: "Email:", footerWebsite: "Website:", verification: "Document authenticity verification",
    statuses: { draft: "Draft", pending_approval: "Pending approval", approved: "Approved", signed: "Signed", issued: "Issued", archived: "Archived", cancelled: "Cancelled" } },
  fr: { reference: "Référence :", date: "Date :", place: "Lieu :", to: "À l'attention de :", subject: "Objet :", attachments: "Pièces jointes :", signatureReserved: "La signature officielle sera apposée automatiquement à l'émission autorisée", signatureApplied: "Signature autorisée apposée", stampReserved: "Le cachet officiel sera apposé automatiquement à l'approbation", stampApplied: "Cachet officiel de l'entreprise apposé", invalidated: "ANNULÉ — DOCUMENT INVALIDE", preliminary: "BROUILLON — NON ÉMIS", footerAddress: "Adresse :", footerPhone: "Téléphone :", footerEmail: "Courriel :", footerWebsite: "Site web :", verification: "Vérification de l'authenticité du document",
    statuses: { draft: "Brouillon", pending_approval: "En attente de validation", approved: "Approuvé", signed: "Signé", issued: "Émis", archived: "Archivé", cancelled: "Annulé" } },
  ar: { reference: "المرجع:", date: "التاريخ:", place: "المكان:", to: "إلى:", subject: "الموضوع:", attachments: "المرفقات:", signatureReserved: "سيتم تطبيق التوقيع الرسمي تلقائيًا عند الإصدار المعتمد", signatureApplied: "تم التوقيع المعتمد", stampReserved: "سيتم تطبيق ختم الشركة الرسمي تلقائيًا عند الاعتماد", stampApplied: "تم ختم الشركة الرسمي", invalidated: "ملغى — وثيقة غير صالحة", preliminary: "مسودة — غير صادرة", footerAddress: "العنوان:", footerPhone: "الهاتف:", footerEmail: "البريد الإلكتروني:", footerWebsite: "الموقع الإلكتروني:", verification: "التحقق من صحة الوثيقة",
    statuses: { draft: "مسودة", pending_approval: "في انتظار الاعتماد", approved: "معتمد", signed: "موقَّع", issued: "صادر", archived: "مؤرشف", cancelled: "ملغى" } },
};

const MONTHS = {
  en: ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"],
  fr: ["janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août", "septembre", "octobre", "novembre", "décembre"],
  ar: ["يناير", "فبراير", "مارس", "أبريل", "مايو", "يونيو", "يوليو", "أغسطس", "سبتمبر", "أكتوبر", "نوفمبر", "ديسمبر"],
};

function placeDateLine(document, lang, fallbackPlace) {
  const iso = String(document?.issued_on || "").slice(0, 10);
  const place = document?.place_of_issuance || fallbackPlace || "Nouakchott";
  const parts = iso.split("-").map(Number);
  if (parts.length !== 3 || parts.some(Number.isNaN)) return `${place}, ${iso || "—"}`;
  const [year, month, day] = parts;
  const monthName = (MONTHS[lang] || MONTHS.en)[month - 1];
  if (lang === "fr") return `${place}, le ${day} ${monthName} ${year}`;
  if (lang === "ar") return `${place}، ${day} ${monthName} ${year}`;
  return `${place}, ${monthName} ${day}, ${year}`;
}

export default function LetterPreview({ identity, document, stampUrl, signatureUrl }) {
  const rtl = document?.language === "ar";
  const lang = ["en", "fr", "ar"].includes(document?.language) ? document.language : "en";
  const labels = META_LABELS[lang];
  const invalidated = document?.status === "cancelled";
  const preliminary = !invalidated && !["issued", "archived"].includes(document?.status || "");
  const bodyHtml = useMemo(() => sanitizeLetterHtml(document?.body || ""), [document?.body]);
  const orientation = document?.page_orientation === "landscape" ? "landscape" : "portrait";
  const margins = ["narrow", "normal", "wide"].includes(document?.page_margins) ? document.page_margins : "normal";
  return (
    <article className={`corr-preview corr-preview--${orientation} corr-preview--margins-${margins}`} dir={rtl ? "rtl" : "ltr"} aria-label="Letter preview">
      {invalidated ? <div className="corr-preview__watermark" aria-hidden="true">{labels.invalidated}</div> : null}
      {!invalidated && preliminary ? (
        <div className="corr-preview__watermark corr-preview__watermark--draft" aria-hidden="true">{labels.preliminary}</div>
      ) : null}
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
            <span className={`corr-status corr-status--${document.status}`}>
              {labels.statuses[document.status] || document.status.replace("_", " ")}
            </span>
          </p>
        ) : null}
        <div className="corr-preview__meta">
          <p>
            <strong>{labels.reference}</strong>{" "}
            <span className="notranslate" translate="no">
              {document?.reference || "—"}
            </span>
          </p>
          <p>{placeDateLine(document, lang, identity?.place_of_issuance_display)}</p>
        </div>
        <div className="corr-preview__to">
          <p>
            <strong>{labels.to}</strong> {document?.recipient_name || "—"}
            {document?.recipient_address ? (
              <>
                <br />
                {document.recipient_address}
              </>
            ) : null}
          </p>
        </div>
        <p className="corr-preview__subject">
          <strong>
            {labels.subject} {document?.subject || "—"}
          </strong>
        </p>
        {document?.greeting ? <p>{document.greeting}</p> : null}
        <div className="corr-preview__letterbody" dangerouslySetInnerHTML={{ __html: bodyHtml }} />
        {document?.closing ? <p>{document.closing}</p> : null}
        {document?.attachments_note ? (
          <p className="corr-preview__attach">
            {labels.attachments} {document.attachments_note}
          </p>
        ) : null}
        <div className="corr-preview__sign">
          <div className="corr-preview__auth">
            <div className="corr-preview__signatory">
              <strong className="notranslate" translate="no">
                {identity?.signatory_name || (lang === "ar" ? "حسينو ساغو" : "Housseinou Sakho")}
              </strong>
              <div className={document?.language !== "ar" ? "corr-preview__titleline" : ""}>{identity?.signatory_role || tr("ui.founder_and_chief_executive_officer", "Founder and Chief Executive Officer")}</div>
              <div className={document?.language !== "ar" ? "corr-preview__titleline" : ""}>{identity?.signatory_profession || tr("ui.computer_engineer_and_full_stack_developer", "Computer Engineer and Full Stack Developer")}</div>
            </div>
            <div className="corr-preview__stamps">
              {document?.stamp_applied && !invalidated && stampUrl ? (
                <img className="corr-preview__stamp" src={stampUrl} alt="" />
              ) : (
                <div className="corr-preview__box corr-preview__box--stamp">
                  {document?.stamp_applied && !invalidated ? labels.stampApplied : labels.stampReserved}
                </div>
              )}
              {document?.signature_applied && !invalidated && signatureUrl ? (
                <img className="corr-preview__signature" src={signatureUrl} alt="" />
              ) : document?.signature_applied && !invalidated ? (
                <div className="corr-preview__box corr-preview__box--signature">{labels.signatureApplied}</div>
              ) : (
                <div className="corr-preview__box corr-preview__box--signature">{labels.signatureReserved}</div>
              )}
            </div>
          </div>
          {document?.verification_token ? (
            <div className="corr-preview__qr">
              <QRCode
                value={`${window.location.origin}/verify/document/${document.verification_token}`}
                size={76}
              />
              <div className="corr-preview__qrlabel">{labels.verification}</div>
            </div>
          ) : null}
        </div>
      </div>
      <footer className="corr-preview__foot">
        <strong className="notranslate" translate="no">
          {identity?.legal_name || "YALA TECHNOLOGIES – MAURITANIA SUARL"}
        </strong>
        <div>
          {labels.footerAddress}{" "}
          <span className="notranslate" translate="no">
            {identity?.address?.fr || tr("ui.lots_301_ext_p5_sebkha_nouakchott", "Lots 301 — EXT P5 — Sebkha — Nouakchott")}
          </span>
        </div>
        <div>
          {labels.footerPhone}{" "}
          <span className="notranslate" translate="no">
            {identity?.phone || "+222 22 11 43 73"}
          </span>{" "}
          · {labels.footerEmail}{" "}
          <span className="notranslate" translate="no">
            {identity?.email || "support@yalataxi.live"}
          </span>
        </div>
        <div className="notranslate" translate="no">
          {labels.footerWebsite} {identity?.website || "www.yalataxi.live"}
        </div>
      </footer>
    </article>
  );
}
