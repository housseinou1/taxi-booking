/**
 * DocumentReviewCard — shared per-document review card for Driver Management
 * and Courier Management (CEO Dashboard).
 *
 * Renders the mandatory controls for EVERY uploaded document:
 *   View · Download (when authorized) · Approve · Reject ·
 *   Request Additional Information · Request Resubmission · Document History
 *
 * Unavailable actions are shown disabled with an explanatory title instead of
 * hiding the approval section. Reasons are required (and audited server-side)
 * for reject, resubmission and information requests.
 *
 * The component is presentation-only: the caller supplies action + data
 * callbacks so the same card works for drivers (signed media URLs) and
 * couriers (authenticated blob streaming).
 */
import React, { useState } from "react";
import { useTranslation } from "react-i18next";

export const STATUS_LABELS = {
  missing: "Not uploaded",
  pending_review: "Pending review",
  approved: "Approved",
  rejected: "Rejected",
  replacement_required: "Resubmission required",
  information_requested: "Additional information requested",
  expired: "Expired",
  expiring_soon: "Expiring soon",
};

export const STATUS_TONES = {
  missing: "neutral",
  pending_review: "warning",
  approved: "success",
  rejected: "danger",
  replacement_required: "warning",
  information_requested: "info",
  expired: "danger",
  expiring_soon: "warning",
};

function formatTs(value, formatter) {
  if (!value) return null;
  if (formatter) return formatter(value);
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? String(value) : d.toLocaleString();
}

export default function DocumentReviewCard({
  document: doc,
  busy = false,
  onView,
  onDownload,
  onAction,
  fetchHistory,
  StatusChip,
  formatTimestamp,
}) {
  const { t } = useTranslation();
  const [action, setAction] = useState(null); // "reject" | "resubmit" | "info"
  const [reason, setReason] = useState("");
  const [history, setHistory] = useState(null); // null | {loading}|{data}|{error}
  const [error, setError] = useState("");

  const Chip = StatusChip || (({ label }) => <span>{label}</span>);
  const statusKey = String(doc.status || "missing").toLowerCase();
  const statusLabel = t(`driverDocuments.review.status.${statusKey}`, {
    defaultValue: STATUS_LABELS[statusKey] || statusKey.replace(/_/g, " "),
  });
  const reasonCopy = {
    reject: {
      label: t("driverDocuments.review.rejectReason"),
      confirm: t("driverDocuments.review.confirmReject"),
    },
    resubmit: {
      label: t("driverDocuments.review.resubmitReason"),
      confirm: t("driverDocuments.review.confirmResubmit"),
    },
    info: {
      label: t("driverDocuments.review.infoReason"),
      confirm: t("driverDocuments.review.confirmInfo"),
    },
  };
  const tone = STATUS_TONES[statusKey] || "neutral";
  const hasFile = Boolean(doc.isUploaded ?? doc.fileUrl ?? doc.id);

  const runAction = async (kind) => {
    const trimmed = reason.trim();
    if (reasonCopy[kind] && trimmed.length < 5) return;
    setError("");
    try {
      await onAction(doc.id, kind, trimmed);
      setAction(null);
      setReason("");
    } catch (err) {
      setError(
        err?.response?.data?.detail ||
          err?.response?.data?.error ||
          err?.message ||
          t("driverDocuments.actionFailed")
      );
    }
  };

  const toggleHistory = async () => {
    if (history?.data || history?.loading) {
      setHistory(null);
      return;
    }
    setHistory({ loading: true });
    try {
      const data = await fetchHistory(doc.id);
      setHistory({ data: data?.history || data?.results || [] });
    } catch (err) {
      setHistory({ error: err?.message || t("driverDocuments.review.historyError") });
    }
  };

  const disabledTitle = (base, unavailable) => (unavailable ? unavailable : base);
  const noFile = !hasFile ? t("driverDocuments.review.noFile") : null;

  return (
    <div className="doc-review-card" data-document-id={doc.id || doc.documentType}>
      <div className="doc-review-card__head">
        <strong>{doc.label}</strong>
        {doc.required === false ? (
          <span className="doc-review-card__optional">{t("driverDocuments.review.optional")}</span>
        ) : null}
        <Chip label={statusLabel} tone={tone} />
      </div>

      <div className="doc-review-card__meta">
        {doc.uploadedAt
          ? t("driverDocuments.review.uploaded", { date: formatTs(doc.uploadedAt, formatTimestamp) })
          : t("driverDocuments.review.noUpload")}
        {doc.expiresAt
          ? ` · ${t("driverDocuments.review.expires", { date: formatTs(doc.expiresAt, formatTimestamp) })}`
          : ""}
      </div>
      {doc.reviewedBy || doc.reviewedAt ? (
        <div className="doc-review-card__meta">
          {t("driverDocuments.review.reviewed")}
          {doc.reviewedBy ? ` ${t("driverDocuments.review.reviewedBy", { name: doc.reviewedBy })}` : ""}
          {doc.reviewedAt ? ` · ${formatTs(doc.reviewedAt, formatTimestamp)}` : ""}
        </div>
      ) : null}
      {doc.reason && (statusKey === "rejected" || statusKey === "replacement_required") ? (
        <p className="doc-review-card__note doc-review-card__note--danger">
          {statusKey === "replacement_required"
            ? t("driverDocuments.review.replacementRequested")
            : t("driverDocuments.review.rejectionReason")}
          : {doc.reason}
        </p>
      ) : null}
      {doc.infoNote && statusKey === "information_requested" ? (
        <p className="doc-review-card__note doc-review-card__note--info">
          {t("driverDocuments.review.informationRequested")}: {doc.infoNote}
        </p>
      ) : null}

      <div className="doc-review-card__actions">
        {onView ? (
          <button
            type="button"
            className="admin-lib-btn admin-lib-btn--ghost"
            disabled={busy || !hasFile}
            title={disabledTitle(t("driverDocuments.review.viewTitle"), noFile)}
            onClick={() => onView(doc)}
          >
            {t("driverDocuments.review.view")}
          </button>
        ) : null}
        {onDownload ? (
          <button
            type="button"
            className="admin-lib-btn admin-lib-btn--ghost"
            disabled={busy || !hasFile}
            title={disabledTitle(t("driverDocuments.review.downloadTitle"), noFile)}
            onClick={() => onDownload(doc)}
          >
            {t("driverDocuments.review.download")}
          </button>
        ) : null}
        <button
          type="button"
          className="admin-lib-btn"
          disabled={busy || !hasFile || statusKey === "approved"}
          title={disabledTitle(
            t("driverDocuments.review.approveTitle"),
            noFile || (statusKey === "approved" ? t("driverDocuments.review.alreadyApproved") : null)
          )}
          onClick={() => runAction("approve")}
        >
          {t("driverDocuments.review.approve")}
        </button>
        <button
          type="button"
          className="admin-lib-btn admin-lib-btn--danger"
          disabled={busy || !hasFile || statusKey === "rejected"}
          title={disabledTitle(
            t("driverDocuments.review.rejectTitle"),
            noFile || (statusKey === "rejected" ? t("driverDocuments.review.alreadyRejected") : null)
          )}
          onClick={() => {
            setAction("reject");
            setReason("");
            setError("");
          }}
        >
          {t("driverDocuments.review.reject")}
        </button>
        <button
          type="button"
          className="admin-lib-btn admin-lib-btn--ghost"
          disabled={busy || !hasFile}
          title={disabledTitle(t("driverDocuments.review.infoTitle"), noFile)}
          onClick={() => {
            setAction("info");
            setReason("");
            setError("");
          }}
        >
          {t("driverDocuments.review.requestInfo")}
        </button>
        <button
          type="button"
          className="admin-lib-btn admin-lib-btn--ghost"
          disabled={busy || !hasFile}
          title={disabledTitle(t("driverDocuments.review.resubmitTitle"), noFile)}
          onClick={() => {
            setAction("resubmit");
            setReason("");
            setError("");
          }}
        >
          {t("driverDocuments.review.requestResubmit")}
        </button>
        {fetchHistory ? (
          <button
            type="button"
            className="admin-lib-btn admin-lib-btn--ghost"
            disabled={busy}
            title={t("driverDocuments.review.historyTitle")}
            onClick={toggleHistory}
          >
            {t("driverDocuments.review.history")}
          </button>
        ) : null}
      </div>

      {action ? (
        <div className="doc-review-card__reason">
          <label>{reasonCopy[action].label}</label>
          <textarea
            rows={2}
            value={reason}
            onChange={(event) => setReason(event.target.value)}
          />
          <div className="doc-review-card__reason-actions">
            <button
              type="button"
              className="admin-lib-btn"
              disabled={busy || reason.trim().length < 5}
              onClick={() => runAction(action)}
            >
              {reasonCopy[action].confirm}
            </button>
            <button
              type="button"
              className="admin-lib-btn admin-lib-btn--ghost"
              onClick={() => setAction(null)}
            >
              {t("driverDocuments.cancel")}
            </button>
          </div>
        </div>
      ) : null}
      {error ? (
        <p className="doc-review-card__note doc-review-card__note--danger" role="alert">
          {error}
        </p>
      ) : null}

      {history ? (
        <div className="doc-review-card__history">
          {history.loading ? <p className="doc-review-card__meta">{t("driverDocuments.review.loadingHistory")}</p> : null}
          {history.error ? (
            <p className="doc-review-card__note doc-review-card__note--danger">{history.error}</p>
          ) : null}
          {history.data ? (
            history.data.length === 0 ? (
              <p className="doc-review-card__meta">{t("driverDocuments.review.noHistory")}</p>
            ) : (
              <ul>
                {history.data.map((entry, index) => (
                  <li key={index}>
                    <strong>{entry.summary || entry.action}</strong>
                    <span className="doc-review-card__meta">
                      {entry.actor ? ` — ${entry.actor}` : ""}
                      {entry.created_at ? ` · ${formatTs(entry.created_at, formatTimestamp)}` : ""}
                    </span>
                    {entry.details?.reason ? (
                      <span className="doc-review-card__meta">
                        {" "}
                        {t("driverDocuments.review.reason")}: {entry.details.reason}
                      </span>
                    ) : null}
                  </li>
                ))}
              </ul>
            )
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
