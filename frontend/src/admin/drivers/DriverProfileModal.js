import React, { useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";

import { Modal, StatusChip, useToast } from "../components/library";
import AdminActionGuard from "../components/guards/AdminActionGuard";
import DocumentReviewCard from "../documents/DocumentReviewCard";
import {
  approveDriverDocument,
  documentTypeLabel,
  getDocumentHistory,
  fetchDriverDocumentBlob,
  getDriverDocumentProfile,
  rejectDriverDocument,
  requestDriverDocumentAccess,
  requestDriverDocumentInfo,
  requestDriverDocumentReplacement,
} from "./driverAdminApi";
import { formatTimestamp } from "../../utils/dateUtils";
import SecureDocumentViewer from "../documents/SecureDocumentViewer";
import "../documents/documents.css";
import "./driverDocuments.css";

function DriverProfileModal({ driver, onClose, onChanged, focus = "profile" }) {
  const { t, i18n } = useTranslation();
  const isArabic = String(i18n.language || "").toLowerCase().startsWith("ar");
  const { push } = useToast();
  const [profile, setProfile] = useState(null);
  const [documents, setDocuments] = useState([]);
  const [busyId, setBusyId] = useState(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [confirm, setConfirm] = useState(null);
  const [viewer, setViewer] = useState(null);

  const driverId = driver?.driver_id || driver?.id;

  useEffect(() => {
    let cancelled = false;
    async function load() {
      setLoading(true);
      setError("");
      try {
        const payload = await getDriverDocumentProfile(driverId);
        if (cancelled) return;
        setProfile(payload);
        setDocuments(Array.isArray(payload?.documents) ? payload.documents : []);
      } catch (err) {
        if (!cancelled) {
          setError(err?.message || t("driverDocuments.profileError"));
          setDocuments([]);
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    if (driverId) load();
    return () => {
      cancelled = true;
    };
  }, [driverId, t]);

  const identity = profile?.driver || driver || {};

  const uploadedDocuments = documents.filter((doc) => doc.id && doc.is_uploaded);

  const viewerItems = uploadedDocuments.map((doc) => ({
    id: doc.id,
    label: t(`driverDocuments.types.${doc.document_type}`, {
      defaultValue: doc.document_type_display || documentTypeLabel(doc.document_type),
    }),
    downloadName: `driver-${driverId}-${doc.document_type || "document"}`,
    loadBlob: () => fetchDriverDocumentBlob(doc.id),
  }));

  const openSecureFile = async (doc, action) => {
    if (!doc?.id) return;
    setBusyId(doc.id);
    try {
      await requestDriverDocumentAccess(doc.id, action);
      if (action === "download") {
        const blob = await fetchDriverDocumentBlob(doc.id, { download: true });
        const link = document.createElement("a");
        const url = URL.createObjectURL(blob);
        link.href = url;
        link.download = `driver-${driverId}-${doc.document_type || "document"}`;
        document.body.appendChild(link);
        link.click();
        link.remove();
        window.setTimeout(() => URL.revokeObjectURL(url), 1000);
      } else {
        const index = Math.max(
          0,
          uploadedDocuments.findIndex((row) => row.id === doc.id)
        );
        setViewer({ index });
      }
    } catch (err) {
      const message = err?.message || t("driverDocuments.accessError");
      setError(message);
      push?.({ tone: "error", message });
    } finally {
      setBusyId(null);
    }
  };

  const applyAction = async (docId, action, reason) => {
    setBusyId(docId);
    setError("");
    try {
      if (action === "approve") {
        await approveDriverDocument(docId, reason);
        push?.({ tone: "success", message: t("driverDocuments.approved") });
      } else if (action === "reject") {
        await rejectDriverDocument(docId, reason);
        push?.({ tone: "success", message: t("driverDocuments.rejected") });
      } else if (action === "info") {
        await requestDriverDocumentInfo(docId, reason);
        push?.({ tone: "success", message: t("driverDocuments.infoRequested") });
      } else if (action === "resubmit") {
        await requestDriverDocumentReplacement(docId, reason);
        push?.({ tone: "success", message: t("driverDocuments.replacementRequested") });
      }
      const payload = await getDriverDocumentProfile(driverId);
      setProfile(payload);
      setDocuments(Array.isArray(payload?.documents) ? payload.documents : []);
      onChanged?.();
    } catch (err) {
      const message =
        err?.response?.data?.detail || err?.response?.data?.error || err?.message || t("driverDocuments.actionFailed");
      setError(message);
      push?.({ tone: "error", message });
    } finally {
      setBusyId(null);
      setConfirm(null);
    }
  };

  const handleDocumentAction = async (docId, action, reason) => {
    if (action === "approve") {
      setConfirm({ docId, action, reason: reason || t("driverDocuments.verifyReason") });
      return;
    }
    await applyAction(docId, action, reason);
  };

  const focusedDocuments = useMemo(() => {
    if (focus === "verify" || focus === "reject" || focus === "replace") {
      return documents.filter((doc) => doc.is_uploaded && ["pending_review", "information_requested", "uploaded"].includes(String(doc.status)));
    }
    return documents;
  }, [documents, focus]);

  return (
    <Modal
      open
      title={`${t("driverDocuments.profileTitle")}: ${identity.full_name || driver?.full_name || ""}`}
      onClose={onClose}
    >
      <div className="driver-profile-modal" dir={isArabic ? "rtl" : "ltr"}>
        <div className="driver-profile">
          <section className="profile-section">
            <h3>{t("driverDocuments.personal")}</h3>
            <div className="profile-grid">
              <div className="profile-field">
                <span className="label">{t("driverDocuments.columns.name")}</span>
                <span className="value">{identity.full_name || driver?.full_name || "—"}</span>
              </div>
              <div className="profile-field">
                <span className="label">{t("driverDocuments.columns.id")}</span>
                <span className="value">{identity.identification_number || driver?.identification_number || "—"}</span>
              </div>
              <div className="profile-field">
                <span className="label">{t("driverDocuments.columns.phone")}</span>
                <span className="value">{identity.phone_number || driver?.phone_number || "—"}</span>
              </div>
              <div className="profile-field">
                <span className="label">{t("driverDocuments.columns.city")}</span>
                <span className="value">{identity.city || driver?.city || "—"}</span>
              </div>
              <div className="profile-field">
                <span className="label">{t("driverDocuments.columns.category")}</span>
                <span className="value">{identity.vehicle_category || driver?.vehicle_category || "—"}</span>
              </div>
              <div className="profile-field">
                <span className="label">{t("driverDocuments.accountStatus")}</span>
                <span className="value">{identity.account_status || driver?.account_status || "—"}</span>
              </div>
            </div>
          </section>

          <section className="profile-section documents">
            <h3>{t("driverDocuments.requiredDocuments")}</h3>
            {loading ? <p>{t("driverDocuments.loading")}</p> : null}
            <div className="document-cards">
              {!loading && focusedDocuments.length === 0 ? (
                <p className="no-documents">{t("driverDocuments.noDocuments")}</p>
              ) : (
                focusedDocuments.map((doc) => {
                  const cardDoc = {
                    id: doc.id,
                    label: t(`driverDocuments.types.${doc.document_type}`, {
                      defaultValue: doc.document_type_display || documentTypeLabel(doc.document_type),
                    }),
                    documentType: doc.document_type,
                    status: doc.display_status || doc.status,
                    isUploaded: Boolean(doc.is_uploaded),
                    fileUrl: doc.file_url,
                    uploadedAt: doc.uploaded_at,
                    expiresAt: doc.expires_at,
                    reviewedBy: doc.reviewed_by,
                    reviewedAt: doc.reviewed_at,
                    reason: doc.rejection_reason,
                    infoNote: doc.admin_request_note,
                    required: doc.required !== false,
                  };
                  return (
                    <AdminActionGuard
                      key={`${doc.document_type}-${doc.id || "missing"}`}
                      action="drivers.verify_documents"
                      mode="disable"
                    >
                      <DocumentReviewCard
                        document={cardDoc}
                        busy={busyId === doc.id}
                        StatusChip={StatusChip}
                        formatTimestamp={formatTimestamp}
                        onView={doc.id && doc.is_uploaded ? () => openSecureFile(doc, "view") : null}
                        onDownload={doc.id && doc.is_uploaded ? () => openSecureFile(doc, "download") : null}
                        onAction={doc.id ? handleDocumentAction : null}
                        fetchHistory={doc.id ? getDocumentHistory : null}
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

          {confirm ? (
            <div className="driver-docs__confirm" role="dialog" aria-label={t("driverDocuments.confirmVerify")}>
              <p>{t("driverDocuments.confirmVerify")}</p>
              <div className="driver-docs__toolbar-actions">
                <button
                  type="button"
                  className="driver-docs__btn"
                  onClick={() => applyAction(confirm.docId, "approve", confirm.reason)}
                >
                  {t("driverDocuments.confirm")}
                </button>
                <button
                  type="button"
                  className="driver-docs__btn driver-docs__btn--ghost"
                  onClick={() => setConfirm(null)}
                >
                  {t("driverDocuments.cancel")}
                </button>
              </div>
            </div>
          ) : null}

          <div className="modal-footer">
            <button type="button" className="admin-lib-btn admin-lib-btn--ghost" onClick={onClose}>
              {t("driverDocuments.close")}
            </button>
          </div>
        </div>
      </div>
      <SecureDocumentViewer
        open={Boolean(viewer)}
        items={viewerItems}
        index={viewer?.index || 0}
        onClose={() => setViewer(null)}
      />
    </Modal>
  );
}

export default DriverProfileModal;
