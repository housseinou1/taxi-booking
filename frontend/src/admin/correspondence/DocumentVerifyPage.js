import React, { useEffect, useState } from "react";
import axios from "axios";

import { API_URL } from "../../apiConfig";

const LABELS = {
  en: {
    title: "YALA document verification",
    authentic: "This official document is authentic.",
    notFound: "This document could not be verified.",
    cancelled: "This document has been cancelled and is no longer valid.",
    reference: "Reference:",
    status: "Status:",
    issuedOn: "Issued on:",
    subject: "Subject:",
    statuses: { draft: "Draft", pending_approval: "Pending approval", approved: "Approved", signed: "Signed", issued: "Issued", archived: "Archived", cancelled: "Cancelled" },
  },
  fr: {
    title: "Vérification de document YALA",
    authentic: "Ce document officiel est authentique.",
    notFound: "Ce document n'a pas pu être vérifié.",
    cancelled: "Ce document a été annulé et n'est plus valide.",
    reference: "Référence :",
    status: "Statut :",
    issuedOn: "Date d'émission :",
    subject: "Objet :",
    statuses: { draft: "Brouillon", pending_approval: "En attente de validation", approved: "Approuvé", signed: "Signé", issued: "Émis", archived: "Archivé", cancelled: "Annulé" },
  },
  ar: {
    title: "التحقق من وثيقة يالا",
    authentic: "هذه الوثيقة الرسمية أصلية.",
    notFound: "تعذر التحقق من هذه الوثيقة.",
    cancelled: "تم إلغاء هذه الوثيقة ولم تعد صالحة.",
    reference: "المرجع:",
    status: "الحالة:",
    issuedOn: "تاريخ الإصدار:",
    subject: "الموضوع:",
    statuses: { draft: "مسودة", pending_approval: "في انتظار الاعتماد", approved: "معتمد", signed: "موقَّع", issued: "صادر", archived: "مؤرشف", cancelled: "ملغى" },
  },
};

export default function DocumentVerifyPage({ token }) {
  const [result, setResult] = useState(null);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!token) {
      setError("not_found");
      return;
    }
    axios
      .get(`${API_URL}/correspondence/verify/${token}/`)
      .then((response) => setResult(response.data))
      .catch((err) => {
        const data = err?.response?.data;
        if (data) setResult(data);
        else setError("not_found");
      });
  }, [token]);

  const lang = ["en", "fr", "ar"].includes(result?.language) ? result.language : "fr";
  const labels = LABELS[lang];
  const statusLabel = labels.statuses[result?.status] || result?.status || "—";

  return (
    <main className="corr-verify" dir={lang === "ar" ? "rtl" : "ltr"}>
      <h1>{labels.title}</h1>
      {error || (result && !result.authentic && !result.cancelled) ? (
        <p className="corr-error">{labels.notFound}</p>
      ) : null}
      {result?.cancelled ? (
        <section>
          <p className="corr-error">{labels.cancelled}</p>
          <p>
            {labels.reference} <strong className="notranslate">{result.reference}</strong>
          </p>
          <p>
            {labels.status} <strong>{statusLabel}</strong>
          </p>
        </section>
      ) : null}
      {result?.authentic ? (
        <section>
          <p>{labels.authentic}</p>
          <p>
            {labels.reference} <strong className="notranslate">{result.reference}</strong>
          </p>
          <p>
            {labels.status} <strong>{statusLabel}</strong>
          </p>
          {result.issued_on ? (
            <p>
              {labels.issuedOn} {result.issued_on}
            </p>
          ) : null}
          {result.subject ? (
            <p>
              {labels.subject} {result.subject}
            </p>
          ) : null}
          <p className="notranslate">{result.company}</p>
        </section>
      ) : null}
    </main>
  );
}
