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

const REASON_ACTIONS = {
  reject: {
    label: "Rejection reason (required — audited)",
    confirm: "Confirm rejection",
  },
  resubmit: {
    label: "What must be replaced? (required — audited)",
    confirm: "Request resubmission",
  },
  info: {
    label: "What additional information is needed? (required — audited)",
    confirm: "Send information request",
  },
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
  const [action, setAction] = useState(null); // "reject" | "resubmit" | "info"
  const [reason, setReason] = useState("");
  const [history, setHistory] = useState(null); // null | {loading}|{data}|{error}
  const [error, setError] = useState("");

  const Chip = StatusChip || (({ label }) => <span>{label}</span>);
  const statusKey = String(doc.status || "missing").toLowerCase();
  const statusLabel = STATUS_LABELS[statusKey] || statusKey.replace(/_/g, " ");
  const tone = STATUS_TONES[statusKey] || "neutral";
  const hasFile = Boolean(doc.isUploaded ?? doc.fileUrl ?? doc.id);

  const runAction = async (kind) => {
    const trimmed = reason.trim();
    if (REASON_ACTIONS[kind] && trimmed.length < 5) return;
    setError("");
    try {
      await onAction(doc.id, kind, trimmed);
      setAction(null);
      setReason("");
    } catch (err) {
      setError(err?.response?.data?.detail || err?.response?.data?.error || err?.message || "Action failed.");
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
      setHistory({ error: err?.message || "Could not load history." });
    }
  };

  const disabledTitle = (base, unavailable) => (unavailable ? unavailable : base);
  const noFile = !hasFile ? "No uploaded file" : null;

  return (
    <div className="doc-review-card" data-document-id={doc.id || doc.documentType}>
      <div className="doc-review-card__head">
        <strong>{doc.label}</strong>
        {doc.required === false ? <span className="doc-review-card__optional">optional</span> : null}
        <Chip label={statusLabel} tone={tone} />
      </div>

      <div className="doc-review-card__meta">
        {doc.uploadedAt ? `Uploaded ${formatTs(doc.uploadedAt, formatTimestamp)}` : "No upload on file"}
        {doc.expiresAt ? ` · Expires ${formatTs(doc.expiresAt, formatTimestamp)}` : ""}
      </div>
      {doc.reviewedBy || doc.reviewedAt ? (
        <div className="doc-review-card__meta">
          Reviewed
          {doc.reviewedBy ? ` by ${doc.reviewedBy}` : ""}
          {doc.reviewedAt ? ` · ${formatTs(doc.reviewedAt, formatTimestamp)}` : ""}
        </div>
      ) : null}
      {doc.reason && (statusKey === "rejected" || statusKey === "replacement_required") ? (
        <p className="doc-review-card__note doc-review-card__note--danger">
          {statusKey === "replacement_required" ? "Replacement requested" : "Rejection reason"}: {doc.reason}
        </p>
      ) : null}
      {doc.infoNote && statusKey === "information_requested" ? (
        <p className="doc-review-card__note doc-review-card__note--info">
          Information requested: {doc.infoNote}
        </p>
      ) : null}

      <div className="doc-review-card__actions">
        {onView ? (
          <button
            type="button"
            className="admin-lib-btn admin-lib-btn--ghost"
            disabled={busy || !hasFile}
            title={disabledTitle("Open the uploaded file", noFile)}
            onClick={() => onView(doc)}
          >
            View
          </button>
        ) : null}
        {onDownload ? (
          <button
            type="button"
            className="admin-lib-btn admin-lib-btn--ghost"
            disabled={busy || !hasFile}
            title={disabledTitle("Download the uploaded file (audited access)", noFile)}
            onClick={() => onDownload(doc)}
          >
            Download
          </button>
        ) : null}
        <button
          type="button"
          className="admin-lib-btn"
          disabled={busy || !hasFile || statusKey === "approved"}
          title={disabledTitle(
            "Approve this document only",
            noFile || (statusKey === "approved" ? "Document is already approved" : null)
          )}
          onClick={() => runAction("approve")}
        >
          Approve
        </button>
        <button
          type="button"
          className="admin-lib-btn admin-lib-btn--danger"
          disabled={busy || !hasFile || statusKey === "rejected"}
          title={disabledTitle(
            "Reject this document (reason required)",
            noFile || (statusKey === "rejected" ? "Document is already rejected" : null)
          )}
          onClick={() => {
            setAction("reject");
            setReason("");
            setError("");
          }}
        >
          Reject
        </button>
        <button
          type="button"
          className="admin-lib-btn admin-lib-btn--ghost"
          disabled={busy || !hasFile}
          title={disabledTitle("Ask for more detail about this document (note required)", noFile)}
          onClick={() => {
            setAction("info");
            setReason("");
            setError("");
          }}
        >
          Request info
        </button>
        <button
          type="button"
          className="admin-lib-btn admin-lib-btn--ghost"
          disabled={busy || !hasFile}
          title={disabledTitle("Ask for a new upload of this document (reason required)", noFile)}
          onClick={() => {
            setAction("resubmit");
            setReason("");
            setError("");
          }}
        >
          Request resubmission
        </button>
        {fetchHistory ? (
          <button
            type="button"
            className="admin-lib-btn admin-lib-btn--ghost"
            disabled={busy}
            title="Show the audited review history for this document"
            onClick={toggleHistory}
          >
            History
          </button>
        ) : null}
      </div>

      {action ? (
        <div className="doc-review-card__reason">
          <label>{REASON_ACTIONS[action].label}</label>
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
              {REASON_ACTIONS[action].confirm}
            </button>
            <button
              type="button"
              className="admin-lib-btn admin-lib-btn--ghost"
              onClick={() => setAction(null)}
            >
              Cancel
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
          {history.loading ? <p className="doc-review-card__meta">Loading history…</p> : null}
          {history.error ? (
            <p className="doc-review-card__note doc-review-card__note--danger">{history.error}</p>
          ) : null}
          {history.data ? (
            history.data.length === 0 ? (
              <p className="doc-review-card__meta">No recorded actions for this document yet.</p>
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
                      <span className="doc-review-card__meta"> Reason: {entry.details.reason}</span>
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
