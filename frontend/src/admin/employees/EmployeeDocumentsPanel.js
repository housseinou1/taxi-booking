import React, { useEffect, useState } from "react";

import { AlertBanner, CardSkeleton, RetryBlock, StatusChip, formatTimestamp } from "../components/library";
import {
  downloadBlob,
  downloadCorrespondencePdf,
} from "../correspondence/correspondenceApi";
import { useHrLang } from "./HrChrome";
import { fetchEmployeeDocuments, fetchRegisterCategories } from "./hrCorrespondenceApi";

const STATUS_TONE = {
  draft: "neutral",
  pending_approval: "warning",
  approved: "info",
  signed: "info",
  issued: "success",
  archived: "neutral",
  cancelled: "danger",
};

function day(iso) {
  if (!iso) return "—";
  const text = formatTimestamp(iso);
  return text.split(",")[0] || text;
}

/**
 * "Documents administratifs" — the employee's official document record.
 *
 * Lists CorrespondenceDocument rows linked to this StaffEmployee. The
 * documents themselves stay in the central correspondence register; this
 * panel is a filtered view onto the same records (no duplication).
 */
export default function EmployeeDocumentsPanel({ employeeNumber }) {
  const { t, lang } = useHrLang();
  const [docs, setDocs] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [restricted, setRestricted] = useState(false);
  const [labels, setLabels] = useState({});
  const [busy, setBusy] = useState("");
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    let live = true;
    setLoading(true);
    setError("");
    fetchEmployeeDocuments(employeeNumber)
      .then((response) => {
        if (!live) return;
        setDocs(response.data?.documents || []);
      })
      .catch((err) => {
        if (!live) return;
        if (err?.response?.status === 403) {
          setRestricted(true);
        } else {
          setError(err?.response?.data?.detail || t("rcLoadFail"));
        }
      })
      .finally(() => live && setLoading(false));
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [employeeNumber, reloadKey]);

  useEffect(() => {
    let live = true;
    fetchRegisterCategories(lang)
      .then((response) => {
        if (!live) return;
        const map = {};
        (response.data?.categories || []).forEach((row) => {
          map[row.key] = row.label;
        });
        setLabels(map);
      })
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [lang]);

  const openPdf = (doc, preview) => async () => {
    setBusy(doc.id);
    try {
      const response = await downloadCorrespondencePdf(doc.id, { preview });
      if (preview) {
        window.open(URL.createObjectURL(response.data), "_blank", "noopener");
      } else {
        downloadBlob(response.data, `${doc.reference}.pdf`);
      }
    } catch {
      setError(t("rcActionFail"));
    } finally {
      setBusy("");
    }
  };

  if (restricted) {
    return <AlertBanner tone="warning">{t("rcRestricted")}</AlertBanner>;
  }
  if (loading) return <CardSkeleton />;
  if (error) return <RetryBlock message={error} onRetry={() => setReloadKey((k) => k + 1)} />;
  if (!docs || docs.length === 0) {
    return <p className="yala-hr__empty">{t("rcNoEmployeeDocs")}</p>;
  }

  return (
    <div className="yala-hr__table-wrap hr-emp-docs">
      <table className="yala-hr__table">
        <thead>
          <tr>
            <th>{t("reference")}</th>
            <th>{t("documentTitle")}</th>
            <th>{t("category")}</th>
            <th>{t("rcIssuedOn")}</th>
            <th>{t("rcEffectiveOn")}</th>
            <th>{t("status")}</th>
            <th>{t("rcActions")}</th>
          </tr>
        </thead>
        <tbody>
          {docs.map((doc) => (
            <tr key={doc.id}>
              <td className="hr-reg__ref">{doc.reference}</td>
              <td>{doc.subject}</td>
              <td>
                {doc.register_category ? labels[doc.register_category] || doc.register_category : "—"}
                {doc.confidential ? <span title={t("rcConfidential")}> 🔒</span> : null}
              </td>
              <td>{day(doc.issued_on)}</td>
              <td>{day(doc.effective_on)}</td>
              <td>
                <StatusChip
                  label={t(`rcStatus_${doc.status}`)}
                  tone={STATUS_TONE[doc.status] || "neutral"}
                />
              </td>
              <td>
                <div className="hr-reg__row-actions">
                  <button
                    type="button"
                    className="yala-hr__btn yala-hr__btn--small"
                    disabled={busy === doc.id}
                    onClick={openPdf(doc, true)}
                  >
                    {t("rcPreview")}
                  </button>
                  <button
                    type="button"
                    className="yala-hr__btn yala-hr__btn--small"
                    disabled={busy === doc.id}
                    onClick={openPdf(doc, false)}
                  >
                    {t("rcDownload")}
                  </button>
                </div>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
