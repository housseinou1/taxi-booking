import React, { useState, useEffect } from "react";
import { Modal, StatusChip, useToast } from "../components/library";
import AdminActionGuard from "../components/guards/AdminActionGuard";
import DocumentReviewCard from "../documents/DocumentReviewCard";
import {
  approveDriverDocument,
  rejectDriverDocument,
  requestDriverDocumentInfo,
  requestDriverDocumentReplacement,
  getDocumentHistory,
  documentTypeLabel,
} from "./driverAdminApi";
import { formatTimestamp } from "../../utils/dateUtils";

/**
 * DriverProfileModal - Professional individual profile with organized sections
 * for Personal Information, Vehicle Information, Documents & Verification,
 * Account Status, and Activity History.
 */

const NEXT_STATUS = {
  approve: "approved",
  reject: "rejected",
  info: "information_requested",
  resubmit: "replacement_required",
};

function DriverProfileModal({ driver, onClose }) {
  const { push } = useToast();
  const [documents, setDocuments] = useState([]);
  const [busyId, setBusyId] = useState(null);
  const [error, setError] = useState("");

  useEffect(() => {
    setDocuments(Array.isArray(driver?.documents) ? driver.documents : []);
  }, [driver]);

  const handleDownloadDocument = (doc) => {
    if (!doc.fileUrl) return;
    const link = document.createElement("a");
    link.href = doc.fileUrl;
    link.download = `driver-${driver.driver_id}-${doc.documentType}`;
    link.target = "_blank";
    link.rel = "noreferrer";
    link.click();
  };

  const handleDocumentAction = async (docId, action, reason) => {
    setBusyId(docId);
    setError("");

    try {
      if (action === "approve") {
        await approveDriverDocument(docId);
        push?.({ tone: "success", message: "Document approved" });
      } else if (action === "reject") {
        await rejectDriverDocument(docId, reason);
        push?.({ tone: "success", message: "Document rejected" });
      } else if (action === "info") {
        await requestDriverDocumentInfo(docId, reason);
        push?.({ tone: "success", message: "Information requested" });
      } else if (action === "resubmit") {
        await requestDriverDocumentReplacement(docId, reason);
        push?.({ tone: "success", message: "Resubmission requested" });
      }

      setDocuments((prev) =>
        prev.map((d) =>
          d.id === docId
            ? {
                ...d,
                status: NEXT_STATUS[action] || d.status,
                display_status: NEXT_STATUS[action] || d.display_status,
                rejection_reason: action === "reject" ? reason : d.rejection_reason,
                admin_request_note:
                  action === "info" || action === "resubmit" ? reason : d.admin_request_note,
              }
            : d
        )
      );
    } catch (err) {
      const message =
        err?.response?.data?.detail || err?.response?.data?.error || err?.message || "Action failed";
      setError(message);
      push?.({ tone: "error", message });
    } finally {
      setBusyId(null);
    }
  };

  const getStatusTone = (status) => {
    const statusMap = {
      approved: "success",
      pending: "warning",
      pending_review: "warning",
      rejected: "danger",
      expired: "danger",
      missing: "neutral",
    };
    return statusMap[String(status || "missing").toLowerCase()] || "neutral";
  };

  if (!driver) return null;

  return (
    <Modal open title={`Profile: ${driver.driver_name}`} onClose={onClose}>
      <div className="driver-profile-modal">
        <div className="driver-profile">
          {/* Personal Information */}
          <section className="profile-section personal-info">
            <h3>Personal Information</h3>
            <div className="profile-grid">
              <div className="profile-avatar">
                {driver.driver_photo ? (
                  <img src={driver.driver_photo} alt={driver.driver_name} />
                ) : (
                  <div className="avatar-fallback">
                    {driver.driver_name?.slice(0, 2).toUpperCase() || "??"}
                  </div>
                )}
              </div>
              <div className="profile-details">
                <div className="profile-field">
                  <span className="label">Full Name</span>
                  <span className="value">{driver.driver_name || "—"}</span>
                </div>
                <div className="profile-field">
                  <span className="label">Phone</span>
                  <span className="value">{driver.phone_number || "—"}</span>
                </div>
                <div className="profile-field">
                  <span className="label">Email</span>
                  <span className="value">{driver.email || "—"}</span>
                </div>
                <div className="profile-field">
                  <span className="label">City</span>
                  <span className="value">{driver.city || "—"}</span>
                </div>
                <div className="profile-field">
                  <span className="label">Gender</span>
                  <span className="value">{driver.gender || "—"}</span>
                </div>
              </div>
            </div>
          </section>

          {/* Vehicle Information */}
          <section className="profile-section vehicle-info">
            <h3>Vehicle Information</h3>
            <div className="profile-grid">
              <div className="profile-field">
                <span className="label">Vehicle Type</span>
                <span className="value">{driver.vehicle_type || "—"}</span>
              </div>
              <div className="profile-field">
                <span className="label">Vehicle Category</span>
                <span className="value">{driver.driver_category || "—"}</span>
              </div>
              <div className="profile-field">
                <span className="label">Registration Number</span>
                <span className="value">{driver.registration_number || "—"}</span>
              </div>
              <div className="profile-field">
                <span className="label">Insurance Expiry</span>
                <span className="value">{driver.insurance_expiry || "—"}</span>
              </div>
            </div>
          </section>

          {/* Documents & Verification */}
          <section className="profile-section documents">
            <h3>Documents & Verification</h3>
            <div className="document-cards">
              {documents.length === 0 ? (
                <p className="no-documents">No documents uploaded for this driver.</p>
              ) : (
                documents.map((doc) => {
                  const fileUrl = doc.file_url || doc.file || "";
                  const cardDoc = {
                    id: doc.id,
                    label:
                      doc.document_type_display ||
                      doc.label ||
                      documentTypeLabel(doc.document_type || doc.type),
                    documentType: doc.document_type || doc.type,
                    status: doc.display_status || doc.status,
                    isUploaded: Boolean(doc.is_uploaded ?? fileUrl),
                    fileUrl,
                    uploadedAt: doc.uploaded_at,
                    expiresAt: doc.expires_at,
                    reviewedBy: doc.reviewed_by_name || doc.reviewed_by,
                    reviewedAt: doc.reviewed_at,
                    reason: doc.rejection_reason,
                    infoNote: doc.admin_request_note,
                    required: true,
                  };
                  return (
                    <AdminActionGuard
                      key={doc.id}
                      action="drivers.verify_documents"
                      mode="disable"
                    >
                      <DocumentReviewCard
                        document={cardDoc}
                        busy={busyId === doc.id}
                        StatusChip={StatusChip}
                        formatTimestamp={formatTimestamp}
                        onView={
                          fileUrl
                            ? () => window.open(fileUrl, "_blank", "noopener,noreferrer")
                            : null
                        }
                        onDownload={fileUrl ? () => handleDownloadDocument(cardDoc) : null}
                        onAction={handleDocumentAction}
                        fetchHistory={getDocumentHistory}
                      />
                    </AdminActionGuard>
                  );
                })
              )}
            </div>
            {error ? (
              <p className="drivers-detail__error" role="alert">
                {error}
              </p>
            ) : null}
          </section>

          {/* Account Status */}
          <section className="profile-section account-status">
            <h3>Account Status</h3>
            <div className="status-display">
              <StatusChip
                label={driver.status || "Unknown"}
                tone={getStatusTone(driver.status)}
              />
              <div className="status-details">
                {driver.created_at && (
                  <span>Account Created: {formatTimestamp(driver.created_at)}</span>
                )}
                {driver.last_active && (
                  <span>Last Active: {formatTimestamp(driver.last_active)}</span>
                )}
              </div>
            </div>
          </section>

          {/* Activity History */}
          <section className="profile-section activity-history">
            <h3>Activity History</h3>
            <div className="activity-list">
              {driver.activity_history && driver.activity_history.length > 0 ? (
                driver.activity_history.map((activity, index) => (
                  <div key={index} className="activity-item">
                    <span className="activity-date">{formatTimestamp(activity.created_at)}</span>
                    <span className="activity-action">{activity.action || activity.summary}</span>
                    {activity.details && (
                      <span className="activity-details">{activity.details}</span>
                    )}
                  </div>
                ))
              ) : (
                <p>No activity history available.</p>
              )}
            </div>
          </section>

          {/* Footer */}
          <div className="modal-footer">
            <button
              type="button"
              className="admin-lib-btn admin-lib-btn--ghost"
              onClick={onClose}
            >
              Close
            </button>
          </div>
        </div>
      </div>
    </Modal>
  );
}

export default DriverProfileModal;
