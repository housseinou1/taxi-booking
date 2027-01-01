import React, { useCallback, useEffect, useMemo, useState } from "react";

import { AdminShellPage } from "../layouts/AdminShell";
import AdminActionGuard from "../components/guards/AdminActionGuard";
import { InlineError, KPICard, StatusChip } from "../components/library";
import {
  DOCUMENT_STATE_LABELS,
  DOCUMENT_STATE_TONES,
  approveCourier,
  approveCourierDocument,
  fetchAdminCourierDetail,
  fetchCourierAuditTrail,
  fetchCourierDeliveries,
  fetchCourierDocumentBlob,
  fetchCourierDocumentDownload,
  fetchCourierRequirements,
  fetchCourierSignatureBlob,
  getCourierDocumentHistory,
  reactivateCourier,
  rejectCourier,
  rejectCourierDocument,
  requestCourierDocumentInfo,
  requestCourierDocumentReplacement,
  suspendCourier,
} from "./deliveryApi";
import SecureDocumentViewer from "../documents/SecureDocumentViewer";
import "../documents/documents.css";
import {
  COURIER_DETAIL_TABS,
  citiesMismatch,
  formatMru,
  formatTimestamp,
  initialsFromName,
  naOr,
  statusTone,
} from "./courierDetailUtils";
import ChangeWorkingCityModal from "../city/ChangeWorkingCityModal";
import "../city/ChangeWorkingCityModal.css";
import { usePermissions } from "../permissions/PermissionContext";
import { tr } from "../../i18nText";

const INITIAL_SECTION = { loading: false, error: null, data: null };
const HISTORY_PAGE_SIZE = 10;

/** CEO gate rendered under AdminShellPage / PermissionProvider only. */
function CeoChangeWorkingCityButton({ className, onClick, title }) {
  const { canView } = usePermissions();
  if (!canView("ceo")) return null;
  return (
    <button type="button" className={className} title={title} onClick={onClick}>
      Change Working City
    </button>
  );
}

function CeoCitiesTabActions({ onChangeWorkingCity, onOpenQueue }) {
  const { canView } = usePermissions();
  if (canView("ceo")) {
    return (
      <button type="button" className="admin-lib-btn admin-lib-btn--ghost" onClick={onChangeWorkingCity}>
        Change Working City
      </button>
    );
  }
  return (
    <button type="button" className="admin-lib-btn admin-lib-btn--ghost" onClick={onOpenQueue}>
      City transfer queue
    </button>
  );
}

function Field({ label, children }) {
  return (
    <div className="courier-dash-field">
      <dt>{label}</dt>
      <dd>{children ?? "N/A"}</dd>
    </div>
  );
}

function AsyncBlock({ state, isEmpty, emptyLabel, children }) {
  if (state.loading) return <p className="courier-dash-muted">Loading…</p>;
  if (state.error) return <p className="courier-dash-alert courier-dash-alert--danger">{state.error}</p>;
  if (isEmpty) return <p className="courier-dash-muted">{emptyLabel}</p>;
  return children;
}

function SectionCard({ title, icon = "profile", children, actions = null, className = "" }) {
  return (
    <section className={`courier-dash-card${className ? ` ${className}` : ""}`}>
      <header className="courier-dash-card__head">
        <h3>
          <span className={`courier-dash-card__icon courier-dash-card__icon--${icon}`} aria-hidden="true" />
          {title}
        </h3>
        {actions}
      </header>
      <div className="courier-dash-card__body">{children}</div>
    </section>
  );
}

function VerificationItem({ ok, label }) {
  return (
    <li className={ok ? "is-ok" : "is-pending"}>
      <span aria-hidden="true">{ok ? "✓" : "!"}</span>
      {label}
    </li>
  );
}

function AttentionRequired({ issues, onAction }) {
  if (!issues.length) {
    return (
      <div className="courier-dash-attention courier-dash-attention--clear" role="status">
        <span className="courier-dash-attention__icon" aria-hidden="true">
          ✓
        </span>
        <p className="courier-dash-attention__clear">No outstanding issues</p>
      </div>
    );
  }

  return (
    <section className="courier-dash-attention" aria-label="Attention required">
      <header className="courier-dash-attention__head">
        <span className="courier-dash-attention__icon" aria-hidden="true">
          !
        </span>
        <h2>Attention Required</h2>
        <span className="courier-dash-attention__count">{issues.length}</span>
      </header>
      <ul className="courier-dash-attention__list">
        {issues.map((issue) => (
          <li key={issue.id} className={`courier-dash-attention__item courier-dash-attention__item--${issue.tone}`}>
            <span className="courier-dash-attention__item-icon" aria-hidden="true">
              !
            </span>
            <div className="courier-dash-attention__copy">
              <strong>{issue.title}</strong>
              <p>{issue.description}</p>
            </div>
            {issue.actionLabel && issue.tab ? (
              <button
                type="button"
                className="courier-dash-attention__action"
                onClick={() => onAction(issue.tab)}
              >
                {issue.actionLabel}
              </button>
            ) : null}
          </li>
        ))}
      </ul>
    </section>
  );
}

/**
 * Full-width Courier Details dashboard (Admin Delivery).
 * Replaces the narrow right-side drawer as the primary courier detail surface.
 */
export default function CourierDetailsPage({
  courierId,
  pathname = "/admin/delivery/couriers",
}) {
  const [courier, setCourier] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [tab, setTab] = useState("overview");
  const [history, setHistory] = useState(INITIAL_SECTION);
  const [audit, setAudit] = useState(INITIAL_SECTION);
  const [historyPage, setHistoryPage] = useState(1);
  const [requirements, setRequirements] = useState(INITIAL_SECTION);
  const [documentState, setDocumentState] = useState({ loadingId: null, error: null });
  const [viewer, setViewer] = useState(null);
  const [signatureState, setSignatureState] = useState({ loading: false, error: null });
  const [showSignatureTech, setShowSignatureTech] = useState(false);
  // Do not call usePermissions() here — this component wraps AdminShellPage, so
  // the provider is a child. CEO gates live in child components under the shell.
  const [cityChangeOpen, setCityChangeOpen] = useState(false);
  const [cityChangeNotice, setCityChangeNotice] = useState("");
  const [action, setAction] = useState({
    kind: null,
    reason: "",
    submitting: false,
    error: null,
    documentId: null,
    documentLabel: "",
    documentStatus: "",
  });
  const [notice, setNotice] = useState(null);

  const loadCourier = useCallback(async () => {
    if (!courierId) return;
    setLoading(true);
    setError("");
    try {
      const data = await fetchAdminCourierDetail(courierId);
      setCourier(data);
    } catch (err) {
      setCourier(null);
      setError(err?.response?.data?.detail || tr("ui.could_not_load_courier_details", "Could not load courier details."));
    } finally {
      setLoading(false);
    }
  }, [courierId]);

  useEffect(() => {
    loadCourier();
  }, [loadCourier]);

  useEffect(() => {
    setHistoryPage(1);
    setNotice(null);
    setAction({
      kind: null,
      reason: "",
      submitting: false,
      error: null,
      documentId: null,
      documentLabel: "",
      documentStatus: "",
    });
    setShowSignatureTech(false);
    setTab("overview");
  }, [courierId]);

  useEffect(() => {
    if (!courierId) return undefined;
    let cancelled = false;
    setRequirements({ loading: true, error: null, data: null });
    fetchCourierRequirements(courierId)
      .then((data) => {
        if (!cancelled) setRequirements({ loading: false, error: null, data });
      })
      .catch((err) => {
        if (!cancelled) {
          setRequirements({
            loading: false,
            error: err?.response?.data?.detail || tr("ui.could_not_load_courier_requirements", "Could not load courier requirements."),
            data: null,
          });
        }
      });
    return () => {
      cancelled = true;
    };
  }, [courierId]);

  useEffect(() => {
    if (!courierId) return undefined;
    let cancelled = false;
    setHistory((prev) => ({ ...prev, loading: true, error: null }));
    fetchCourierDeliveries(courierId, { page: historyPage, page_size: HISTORY_PAGE_SIZE })
      .then((data) => {
        if (!cancelled) setHistory({ loading: false, error: null, data });
      })
      .catch((err) => {
        if (!cancelled) {
          setHistory({
            loading: false,
            error: err?.response?.data?.detail || tr("ui.failed_to_load_delivery_history", "Failed to load delivery history."),
            data: null,
          });
        }
      });
    return () => {
      cancelled = true;
    };
  }, [courierId, historyPage]);

  const userId = courier?.user_id;
  useEffect(() => {
    if (!userId) return undefined;
    let cancelled = false;
    setAudit((prev) => ({ ...prev, loading: true, error: null }));
    fetchCourierAuditTrail(userId)
      .then((data) => {
        if (!cancelled) setAudit({ loading: false, error: null, data });
      })
      .catch((err) => {
        if (!cancelled) {
          setAudit({
            loading: false,
            error: err?.response?.data?.detail || tr("ui.failed_to_load_account_activity", "Failed to load account activity."),
            data: null,
          });
        }
      });
    return () => {
      cancelled = true;
    };
  }, [userId]);

  const openDocument = useCallback(
    async (documentId) => {
      if (!courierId || !documentId) return;
      setDocumentState({ loadingId: documentId, error: null });
      try {
        const uploaded = (courier?.documents || []).filter((doc) => doc.id && doc.is_uploaded);
        const index = Math.max(0, uploaded.findIndex((doc) => doc.id === documentId));
        setViewer({
          index,
          items: uploaded.map((doc) => ({
            id: doc.id,
            label: doc.label || doc.type || `Document ${doc.id}`,
            downloadName: `courier-${courierId}-document-${doc.id}`,
            loadBlob: () => fetchCourierDocumentBlob(courierId, doc.id),
          })),
        });
        setDocumentState({ loadingId: null, error: null });
      } catch (err) {
        setDocumentState({
          loadingId: null,
          error: err?.response?.data?.detail || err?.message || tr("ui.could_not_open_the_document", "Could not open the document."),
        });
      }
    },
    [courierId, courier]
  );

  const downloadDocument = useCallback(
    async (documentId) => {
      if (!courierId || !documentId) return;
      setDocumentState({ loadingId: documentId, error: null });
      try {
        const blob = await fetchCourierDocumentDownload(courierId, documentId);
        const url = window.URL.createObjectURL(blob);
        const link = window.document.createElement("a");
        link.href = url;
        link.download = `courier-${courierId}-document-${documentId}`;
        link.click();
        window.URL.revokeObjectURL(url);
        setDocumentState({ loadingId: null, error: null });
      } catch (err) {
        setDocumentState({
          loadingId: null,
          error: err?.response?.data?.detail || err?.message || tr("ui.could_not_download_the_document", "Could not download the document."),
        });
      }
    },
    [courierId]
  );

  const [docHistory, setDocHistory] = useState({}); // documentId -> {loading|data|error}

  const toggleDocHistory = useCallback(async (documentId) => {
    setDocHistory((prev) => {
      if (prev[documentId]?.data || prev[documentId]?.open === false) {
        const next = { ...prev };
        delete next[documentId];
        return next;
      }
      return { ...prev, [documentId]: { loading: true, open: true } };
    });
    try {
      const data = await getCourierDocumentHistory(documentId);
      setDocHistory((prev) => ({
        ...prev,
        [documentId]: { open: true, data: data?.history || [] },
      }));
    } catch (err) {
      setDocHistory((prev) => ({
        ...prev,
        [documentId]: { open: true, error: err?.message || tr("driverDocuments.review.historyError", "Could not load history.") },
      }));
    }
  }, []);

  const openSignature = useCallback(async () => {
    if (!courierId) return;
    setSignatureState({ loading: true, error: null });
    try {
      await fetchCourierSignatureBlob(courierId);
      setViewer({
        index: 0,
        items: [
          {
            id: `signature-${courierId}`,
            label: "Courier signature",
            downloadName: `courier-${courierId}-signature`,
            loadBlob: () => fetchCourierSignatureBlob(courierId),
          },
        ],
      });
      setSignatureState({ loading: false, error: null });
    } catch (err) {
      setSignatureState({
        loading: false,
        error:
          err?.response?.data?.detail ||
          err?.message ||
          tr("ui.could_not_open_the_signature_image", "Could not open the signature image."),
      });
    }
  }, [courierId]);

  const openAction = (kind, extras = {}) =>
    setAction({
      kind,
      reason: "",
      submitting: false,
      error: null,
      documentId: extras.documentId || null,
      documentLabel: extras.documentLabel || "",
      documentStatus: extras.documentStatus || "",
    });
  const closeAction = () =>
    setAction({
      kind: null,
      reason: "",
      submitting: false,
      error: null,
      documentId: null,
      documentLabel: "",
      documentStatus: "",
    });

  const submitAction = useCallback(async () => {
    if (!action.kind) return;
    const { kind, reason, documentId } = action;

    if (kind === "city_transfer") {
      // Modal + API enforce CEO-only; open from any staff who can reach this action.
      closeAction();
      setCityChangeOpen(true);
      return;
    }

    if (!courierId) return;
    if (kind === "reject" && reason.trim().length < 5) {
      setAction((prev) => ({ ...prev, error: "A rejection reason is required (5+ characters)." }));
      return;
    }
    if (kind === "suspend" && reason.trim().length < 5) {
      setAction((prev) => ({ ...prev, error: "A suspension reason is required (5+ characters)." }));
      return;
    }
    if (
      (kind === "doc_reject" || kind === "doc_replace" || kind === "doc_info") &&
      reason.trim().length < 5
    ) {
      setAction((prev) => ({
        ...prev,
        error: "A reason is required (5+ characters).",
      }));
      return;
    }
    setAction((prev) => ({ ...prev, submitting: true, error: null }));
    try {
      let result;
      if (kind === "approve") result = await approveCourier(courierId);
      else if (kind === "reject") result = await rejectCourier(courierId, reason.trim());
      else if (kind === "suspend") result = await suspendCourier(courierId, reason.trim());
      else if (kind === "doc_approve") result = await approveCourierDocument(courierId, documentId);
      else if (kind === "doc_reject")
        result = await rejectCourierDocument(courierId, documentId, reason.trim());
      else if (kind === "doc_replace")
        result = await requestCourierDocumentReplacement(courierId, documentId, reason.trim());
      else if (kind === "doc_info")
        result = await requestCourierDocumentInfo(courierId, documentId, reason.trim());
      else result = await reactivateCourier(courierId, reason.trim());
      setNotice({
        tone: "success",
        message:
          result?.message ||
          result?.detail ||
          (kind.startsWith("doc_")
            ? "Document decision saved. Courier account status was not changed."
            : `Courier ${kind === "reactivate" ? "reactivated" : `${kind}d`}.`),
      });
      closeAction();
      await loadCourier();
      if (kind.startsWith("doc_")) {
        try {
          const data = await fetchCourierRequirements(courierId);
          setRequirements({ loading: false, error: null, data });
        } catch (_err) {
          /* requirements refresh is best-effort */
        }
      }
    } catch (err) {
      setAction((prev) => ({
        ...prev,
        submitting: false,
        error:
          err?.response?.data?.detail ||
          err?.response?.data?.error ||
          err?.message ||
          tr("ui.the_action_could_not_be_completed", "The action could not be completed."),
      }));
    }
  }, [action, courierId, loadCourier]);

  const settings = courier?.delivery_settings || {};
  const signature = courier?.legal_signature || {};
  const documents = courier?.documents || [];
  const steps = courier?.onboarding?.steps || [];
  const earnings = courier?.earnings || null;
  const wallet = courier?.wallet || null;
  const deliveryCities = settings.delivery_cities || [];
  const accountCity = courier?.city_name || "";
  const authorizedWorkingCity = deliveryCities[0] || accountCity || "—";
  const cityMismatch = citiesMismatch(accountCity, deliveryCities);
  const pendingReviewDocs = documents.filter(
    (doc) => String(doc.status || "").toLowerCase() === "pending_review"
  );
  const expiredDocs = documents.filter((doc) => {
    const status = String(doc.status || doc.display_status || "").toLowerCase();
    return status === "expired" || Boolean(doc.is_expired);
  });
  const rejectedDocs = documents.filter((doc) => {
    const status = String(doc.status || "").toLowerCase();
    return status === "rejected" || status === "replacement_required";
  });
  const incompleteOnboardingSteps = steps.filter((step) => step && step.complete === false);
  const approvalBlockers = requirements.data?.approval_blockers || null;
  const approvalBlockedByRequirements = Boolean(approvalBlockers?.blocked);
  const canApprove =
    Boolean(courier) &&
    courier.status !== "approved" &&
    courier.signature_complete &&
    expiredDocs.length === 0 &&
    (!requirements.data || !approvalBlockedByRequirements);
  const approveBlockedReason = !courier
    ? ""
    : courier.status === "approved"
      ? "Courier is already approved"
      : !courier.signature_complete
        ? "Blocked until the electronic signature is complete"
        : expiredDocs.length > 0
          ? "Blocked while expired documents remain unresolved"
          : approvalBlockedByRequirements
            ? (approvalBlockers?.reasons || []).join(" ") ||
              "Blocked by incomplete or expired document requirements"
            : "Approve this courier application";
  const canReject = Boolean(courier) && courier.status !== "rejected";
  const historyRows = history.data?.results || [];
  const historySummary = history.data?.summary || null;
  const auditRows = Array.isArray(audit.data) ? audit.data : audit.data?.results || [];

  const actionLabels = useMemo(
    () => ({
      approve: "Approve courier account",
      reject: "Reject courier application",
      suspend: "Suspend courier",
      reactivate: "Reactivate courier",
      city_transfer: "Open CEO city transfer",
      doc_approve: `Approve document${action.documentLabel ? `: ${action.documentLabel}` : ""}`,
      doc_reject: `Reject document${action.documentLabel ? `: ${action.documentLabel}` : ""}`,
      doc_replace: `Request replacement${action.documentLabel ? `: ${action.documentLabel}` : ""}`,
      doc_info: `Request additional information${action.documentLabel ? `: ${action.documentLabel}` : ""}`,
    }),
    [action.documentLabel]
  );

  const pagePath = pathname || `/admin/delivery/couriers/${courierId}`;
  const title = courier?.name ? `Courier · ${courier.name}` : "Courier Details";

  const identitySubmitted = documents.some((doc) =>
    Boolean(doc.is_uploaded || doc.uploaded_at || doc.status)
  );
  const accountVerified = String(courier?.status || "").toLowerCase() === "approved";

  const attentionIssues = useMemo(() => {
    if (!courier) return [];
    const issues = [];

    if (cityMismatch) {
      issues.push({
        id: "city-mismatch",
        tone: "warning",
        title: "Operating-city mismatch",
        description: `Account city ${accountCity || "N/A"} differs from service cities (${
          deliveryCities.join(", ") || "N/A"
        }).`,
        actionLabel: "Review Operating City",
        tab: "cities",
      });
    }

    if (pendingReviewDocs.length > 0) {
      issues.push({
        id: "docs-pending",
        tone: "warning",
        title: "Documents pending verification",
        description: `${pendingReviewDocs.length} document${
          pendingReviewDocs.length === 1 ? "" : "s"
        } awaiting review.`,
        actionLabel: "Review Documents",
        tab: "documents",
      });
    }

    if (expiredDocs.length > 0) {
      issues.push({
        id: "docs-expired",
        tone: "danger",
        title: "Expired documents",
        description: `${expiredDocs.length} document${
          expiredDocs.length === 1 ? " has" : "s have"
        } expired and must be replaced.`,
        actionLabel: "Review Documents",
        tab: "documents",
      });
    }

    if (rejectedDocs.length > 0) {
      issues.push({
        id: "docs-rejected",
        tone: "danger",
        title: "Rejected documents",
        description: `${rejectedDocs.length} document${
          rejectedDocs.length === 1 ? " was" : "s were"
        } rejected and need resubmission.`,
        actionLabel: "Review Documents",
        tab: "documents",
      });
    }

    if (!courier.signature_complete) {
      issues.push({
        id: "signature-incomplete",
        tone: "warning",
        title: "Incomplete electronic agreement",
        description: "The courier has not completed the required electronic signature.",
        actionLabel: "Review Agreement",
        tab: "agreement",
      });
    }

    if (incompleteOnboardingSteps.length > 0) {
      issues.push({
        id: "onboarding-incomplete",
        tone: "warning",
        title: "Incomplete onboarding",
        description: `${incompleteOnboardingSteps.length} onboarding step${
          incompleteOnboardingSteps.length === 1 ? " remains" : "s remain"
        } incomplete.`,
        actionLabel: "Review Checklist",
        tab: "onboarding",
      });
    }

    if (documents.length === 0) {
      issues.push({
        id: "docs-missing",
        tone: "danger",
        title: "Documents not uploaded",
        description: "Required courier documents have not been submitted.",
        actionLabel: "Review Documents",
        tab: "documents",
      });
    }

    const blockerReasons = approvalBlockers?.blocked
      ? (approvalBlockers.reasons || []).filter(Boolean)
      : [];
    blockerReasons.forEach((reason, index) => {
      const normalized = String(reason).toLowerCase();
      const alreadyCovered =
        (normalized.includes("expired") && expiredDocs.length > 0) ||
        (normalized.includes("signature") && !courier.signature_complete) ||
        (normalized.includes("missing") && documents.length === 0) ||
        (normalized.includes("pending") && pendingReviewDocs.length > 0) ||
        (normalized.includes("reject") && rejectedDocs.length > 0);
      if (alreadyCovered) return;
      issues.push({
        id: `approval-blocker-${index}`,
        tone: "danger",
        title: "Approval requirement",
        description: reason,
        actionLabel: "Review Documents",
        tab: "documents",
      });
    });

    return issues;
  }, [
    accountCity,
    approvalBlockers,
    cityMismatch,
    courier,
    deliveryCities,
    documents.length,
    expiredDocs.length,
    incompleteOnboardingSteps.length,
    pendingReviewDocs.length,
    rejectedDocs.length,
  ]);

  return (
    <AdminShellPage pathname={pagePath} title={title}>
      <div className="courier-dash" data-testid="courier-dash">
        <div className="courier-dash-toolbar">
          <a className="courier-dash-back" href="/admin/delivery/couriers">
            ← Back to Courier Management
          </a>
        </div>

        {loading ? <p className="courier-dash-muted">Loading courier details…</p> : null}
        {error ? (
          <InlineError message={error}>
            <button type="button" className="admin-lib-btn" onClick={loadCourier}>
              Retry
            </button>
          </InlineError>
        ) : null}
        {notice ? (
          <p
            className={
              notice.tone === "success"
                ? "courier-dash-alert courier-dash-alert--success"
                : "courier-dash-alert courier-dash-alert--danger"
            }
          >
            {notice.message}
          </p>
        ) : null}

        {courier && !loading && !error ? (
          <>
            <header className="courier-dash-hero">
              <section className="courier-dash-panel courier-dash-panel--identity" aria-label="Courier identity">
                <div className="courier-dash-avatar" aria-hidden="true">
                  {initialsFromName(courier.name, courier.email)}
                </div>
                <div className="courier-dash-panel__body">
                  <h1 className="courier-dash-hero__title">{naOr(courier.name || courier.email)}</h1>
                  <div className="courier-dash-hero__meta">
                    <span className="courier-dash-id">ID {naOr(courier.id)}</span>
                    <StatusChip
                      label={courier.courier_status_label || courier.courier_status}
                      tone={statusTone(courier.courier_status)}
                    />
                    <StatusChip
                      label={courier.is_active ? "Active" : "Inactive"}
                      tone={courier.is_active ? "success" : "neutral"}
                    />
                    <StatusChip
                      label={courier.courier_online ? "Online" : "Offline"}
                      tone={courier.courier_online ? "success" : "neutral"}
                    />
                    <StatusChip
                      label={naOr(accountCity)}
                      tone={cityMismatch ? "warning" : "neutral"}
                    />
                  </div>
                  <p className="courier-dash-hero__sub">
                    {naOr(courier.email)} · {naOr(courier.phone_number)}
                    {courier.phone_verified ? " (verified)" : " (unverified)"}
                  </p>
                </div>
              </section>

              <section className="courier-dash-panel courier-dash-panel--verify" aria-label="Verification status">
                <h2 className="courier-dash-panel__title">Verification</h2>
                <ul className="courier-dash-verify">
                  <VerificationItem ok={accountVerified} label="Account approved" />
                  <VerificationItem ok={identitySubmitted} label="Identity submitted" />
                  <VerificationItem
                    ok={pendingReviewDocs.length === 0 && documents.length > 0 && expiredDocs.length === 0}
                    label={
                      expiredDocs.length > 0
                        ? `Expired documents (${expiredDocs.length})`
                        : pendingReviewDocs.length > 0
                          ? `Documents under review (${pendingReviewDocs.length})`
                          : documents.length > 0
                            ? "Documents reviewed"
                            : "Documents not uploaded"
                    }
                  />
                  <VerificationItem
                    ok={Boolean(courier.signature_complete)}
                    label={
                      courier.signature_complete
                        ? "Electronic agreement complete"
                        : "Electronic agreement incomplete"
                    }
                  />
                </ul>
              </section>

              <section className="courier-dash-panel courier-dash-panel--actions" aria-label="Administrative actions">
                <h2 className="courier-dash-panel__title">Actions</h2>
                <AdminActionGuard module="delivery" mode="disable">
                  <div className="courier-dash-hero__actions">
                    <button
                      type="button"
                      className="admin-lib-btn courier-dash-btn courier-dash-btn--approve"
                      disabled={!canApprove}
                      title={approveBlockedReason}
                      onClick={() => openAction("approve")}
                    >
                      Approve
                    </button>
                    <button
                      type="button"
                      className="admin-lib-btn courier-dash-btn courier-dash-btn--reject"
                      disabled={!canReject}
                      onClick={() => openAction("reject")}
                    >
                      Reject
                    </button>
                    {courier.is_suspended ? (
                      <button
                        type="button"
                        className="admin-lib-btn courier-dash-btn courier-dash-btn--approve"
                        onClick={() => openAction("reactivate")}
                      >
                        Reactivate
                      </button>
                    ) : (
                      <button
                        type="button"
                        className="admin-lib-btn courier-dash-btn courier-dash-btn--suspend"
                        onClick={() => openAction("suspend")}
                      >
                        Suspend
                      </button>
                    )}
                    <CeoChangeWorkingCityButton
                      className="admin-lib-btn courier-dash-btn courier-dash-btn--transfer"
                      title="CEO: correct or transfer the authorized working city"
                      onClick={() => setCityChangeOpen(true)}
                    />
                    <button
                      type="button"
                      className="admin-lib-btn courier-dash-btn courier-dash-btn--transfer"
                      title="Open pending city-transfer request queue"
                      onClick={() => window.location.assign("/admin/administration/city-transfers")}
                    >
                      City transfer queue
                    </button>
                  </div>
                </AdminActionGuard>
              </section>
            </header>

            <AttentionRequired
              issues={attentionIssues}
              onAction={(nextTab) => setTab(nextTab)}
            />

            <div className="admin-kpi-row courier-dash-kpis" aria-label="Courier operational statistics">
              <KPICard
                label="Completed deliveries"
                value={courier.total_deliveries_completed ?? 0}
                icon={<span className="courier-dash-kpi-icon courier-dash-kpi-icon--box" />}
              />
              <KPICard
                label="Active deliveries"
                value={historySummary?.active ?? 0}
                icon={<span className="courier-dash-kpi-icon courier-dash-kpi-icon--bike" />}
              />
              <KPICard
                label="Total earnings"
                value={
                  earnings?.total?.earnings != null
                    ? formatMru(earnings.total.earnings)
                    : formatMru(0)
                }
                icon={<span className="courier-dash-kpi-icon courier-dash-kpi-icon--coin" />}
              />
              <KPICard
                label="Rating"
                value={courier.delivery_rating ?? "—"}
                icon={<span className="courier-dash-kpi-icon courier-dash-kpi-icon--star" />}
              />
              <KPICard
                label="Documents pending review"
                value={pendingReviewDocs.length}
                icon={<span className="courier-dash-kpi-icon courier-dash-kpi-icon--doc" />}
              />
            </div>

            <nav className="courier-dash-tabs-wrap" aria-label="Courier detail sections">
              <div className="courier-dash-tabs" role="tablist">
                {COURIER_DETAIL_TABS.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    role="tab"
                    id={`courier-tab-${item.id}`}
                    aria-controls={`courier-panel-${item.id}`}
                    aria-selected={tab === item.id}
                    tabIndex={tab === item.id ? 0 : -1}
                    className={`courier-dash-tab${tab === item.id ? " is-active" : ""}`}
                    onClick={() => setTab(item.id)}
                  >
                    <span className="courier-dash-tab__label">{item.label}</span>
                    {item.id === "documents" &&
                    (pendingReviewDocs.length > 0 || expiredDocs.length > 0) ? (
                      <span className="courier-dash-tab__dot" aria-hidden="true" />
                    ) : null}
                  </button>
                ))}
              </div>
            </nav>

            <div
              className="courier-dash-tabpanel"
              role="tabpanel"
              id={`courier-panel-${tab}`}
              aria-labelledby={`courier-tab-${tab}`}
            >
              {tab === "overview" ? (
                <div className="courier-dash-grid">
                  <SectionCard title="Profile summary" icon="profile">
                    <dl className="courier-dash-fields">
                      <Field label="Application status">
                        <StatusChip
                          label={courier.status_label || courier.status}
                          tone={statusTone(courier.status)}
                        />
                      </Field>
                      <Field label="Vehicle">
                        {naOr(settings.vehicle_type || courier.vehicle_type)}
                      </Field>
                      <Field label="Account city">{naOr(accountCity)}</Field>
                      <Field label="Service cities">
                        {deliveryCities.join(", ") || "N/A"}
                      </Field>
                      <Field label="Signature">
                        {signature.signature_complete ? "Complete" : "Incomplete"}
                      </Field>
                      <Field label="Joined">{formatTimestamp(courier.date_joined)}</Field>
                    </dl>
                  </SectionCard>
                  <SectionCard title="Operational snapshot" icon="ops">
                    <dl className="courier-dash-fields">
                      <Field label="Delivery mode">
                        {settings.delivery_mode_enabled ? "Enabled" : "Disabled"}
                      </Field>
                      <Field label="Online now">{courier.courier_online ? "Yes" : "No"}</Field>
                      <Field label="Plate">{naOr(courier.plate_number)}</Field>
                      <Field label="Chat warnings">{naOr(settings.chat_warnings)}</Field>
                    </dl>
                  </SectionCard>
                </div>
              ) : null}

              {tab === "personal" ? (
                <SectionCard title="Personal Information" icon="profile">
                  <dl className="courier-dash-fields">
                    <Field label="Courier ID">{naOr(courier.id)}</Field>
                    <Field label="Email">{naOr(courier.email)}</Field>
                    <Field label="Phone">
                      {naOr(courier.phone_number)}
                      {courier.phone_verified ? " (verified)" : " (unverified)"}
                    </Field>
                    <Field label="Account">
                      <StatusChip
                        label={courier.is_active ? "Active" : "Inactive"}
                        tone={courier.is_active ? "success" : "neutral"}
                      />
                    </Field>
                    <Field label="Application status">
                      <StatusChip
                        label={courier.status_label || courier.status}
                        tone={statusTone(courier.status)}
                      />
                    </Field>
                    <Field label="Joined">{formatTimestamp(courier.date_joined)}</Field>
                    {courier.rejection_reason ? (
                      <Field label="Rejection reason">{courier.rejection_reason}</Field>
                    ) : null}
                  </dl>
                </SectionCard>
              ) : null}

              {tab === "vehicle" ? (
                <SectionCard title="Vehicle & Delivery Settings" icon="vehicle">
                  {requirements.loading ? <p className="courier-dash-muted">Loading requirements…</p> : null}
                  {requirements.error ? <InlineError message={requirements.error} /> : null}
                  <dl className="courier-dash-fields">
                    <Field label="Vehicle type">
                      {naOr(
                        requirements.data?.vehicle_label ||
                          requirements.data?.vehicle_type ||
                          settings.vehicle_type ||
                          courier.vehicle_type
                      )}
                    </Field>
                    <Field label="Plate">{naOr(courier.plate_number)}</Field>
                    <Field label="Max package">{naOr(settings.max_package_size)}</Field>
                    <Field label="Delivery mode">
                      {settings.delivery_mode_enabled ? "Enabled" : "Disabled"}
                    </Field>
                    <Field label="Online now">{courier.courier_online ? "Yes" : "No"}</Field>
                    <Field label="Accepts">
                      {[
                        settings.accepts_food ? "Food" : null,
                        settings.accepts_pharmacy ? "Pharmacy" : null,
                        settings.accepts_fragile ? "Fragile" : null,
                      ]
                        .filter(Boolean)
                        .join(", ") || "N/A"}
                    </Field>
                    {settings.is_suspended ? (
                      <Field label="Suspension reason">{naOr(settings.suspension_reason)}</Field>
                    ) : null}
                  </dl>
                </SectionCard>
              ) : null}

              {tab === "documents" ? (
                <SectionCard
                  title="Documents & Verification"
                  icon="docs"
                  className="courier-dash-card--documents"
                >
                  <div className="courier-dash-status-strip" aria-label="Status distinctions">
                    <div>
                      <span className="courier-dash-muted">Courier account</span>
                      <StatusChip
                        label={naOr(courier.courier_status_label || courier.status_label || courier.status)}
                        tone={statusTone(courier.courier_status || courier.status)}
                      />
                    </div>
                    <div>
                      <span className="courier-dash-muted">Document verification</span>
                      <StatusChip
                        label={
                          pendingReviewDocs.length > 0
                            ? `${pendingReviewDocs.length} pending review`
                            : rejectedDocs.length > 0 || expiredDocs.length > 0
                              ? "Issues remain"
                              : documents.length > 0
                                ? "Documents reviewed"
                                : "No documents"
                        }
                        tone={
                          pendingReviewDocs.length > 0 || rejectedDocs.length > 0 || expiredDocs.length > 0
                            ? "warning"
                            : documents.length > 0
                              ? "success"
                              : "neutral"
                        }
                      />
                    </div>
                    <div>
                      <span className="courier-dash-muted">Onboarding readiness</span>
                      <StatusChip
                        label={
                          requirements.data?.approval_blockers?.blocked
                            ? "Requirements incomplete"
                            : "Ready for account approval"
                        }
                        tone={requirements.data?.approval_blockers?.blocked ? "danger" : "success"}
                      />
                    </div>
                  </div>
                  <p className="courier-dash-muted">
                    Document decisions are independent of courier account approval. Approving or
                    rejecting a file never changes account status.
                  </p>

                  {requirements.data ? (
                    <ul className="courier-dash-req">
                      {(requirements.data.documents?.requirements || []).map((row) => (
                        <li key={row.document_type}>
                          <span>{row.label}</span>
                          <StatusChip
                            label={DOCUMENT_STATE_LABELS[row.state] || row.state}
                            tone={DOCUMENT_STATE_TONES[row.state] || "neutral"}
                          />
                          {row.expires_at ? (
                            <span className="courier-dash-muted">
                              expires {String(row.expires_at).slice(0, 10)}
                            </span>
                          ) : null}
                        </li>
                      ))}
                    </ul>
                  ) : null}

                  {documents.length === 0 ? (
                    <p className="courier-dash-muted">No documents uploaded.</p>
                  ) : (
                    <div className="courier-dash-table-wrap">
                      <table className="courier-dash-table courier-dash-table--doc-review">
                        <thead>
                          <tr>
                            <th scope="col">Document</th>
                            <th scope="col">Status</th>
                            <th scope="col">Uploaded</th>
                            <th scope="col">Expiration</th>
                            <th scope="col">View</th>
                            <th scope="col">Approve</th>
                            <th scope="col">Reject</th>
                          </tr>
                        </thead>
                        <tbody>
                          {documents.map((doc) => {
                            const displayStatus = doc.display_status || doc.status;
                            const canReviewFile = Boolean(doc.is_uploaded);
                            const isExpired =
                              Boolean(doc.is_expired) ||
                              String(displayStatus).toLowerCase() === "expired";
                            const statusKey = String(displayStatus || "").toLowerCase();
                            const alreadyApproved = statusKey === "approved";
                            const canApproveDoc =
                              canReviewFile && !isExpired && !alreadyApproved;
                            const canRejectDoc = canReviewFile && statusKey !== "rejected";
                            return (
                              <React.Fragment key={doc.id}>
                              <tr>
                                <td>
                                  <strong>{naOr(doc.label || doc.type)}</strong>
                                  {doc.rejection_reason ? (
                                    <p className="courier-dash-muted">{doc.rejection_reason}</p>
                                  ) : null}
                                </td>
                                <td>
                                  <StatusChip
                                    label={
                                      DOCUMENT_STATE_LABELS[statusKey] ||
                                      naOr(doc.display_status || doc.status)
                                    }
                                    tone={
                                      DOCUMENT_STATE_TONES[statusKey] || statusTone(doc.status)
                                    }
                                  />
                                </td>
                                <td>{formatTimestamp(doc.uploaded_at)}</td>
                                <td>{doc.expires_at ? String(doc.expires_at).slice(0, 10) : "N/A"}</td>
                                <td className="courier-dash-doc-col">
                                  <button
                                    type="button"
                                    className="admin-lib-btn admin-lib-btn--ghost"
                                    disabled={!canReviewFile || documentState.loadingId === doc.id}
                                    onClick={() => openDocument(doc.id)}
                                  >
                                    {documentState.loadingId === doc.id ? "Opening…" : "View"}
                                  </button>
                                </td>
                                <td className="courier-dash-doc-col">
                                  <AdminActionGuard module="delivery" mode="disable">
                                    <button
                                      type="button"
                                      className="admin-lib-btn courier-dash-btn courier-dash-btn--approve"
                                      disabled={!canApproveDoc}
                                      title={
                                        !canReviewFile
                                          ? "No uploaded file to approve"
                                          : isExpired
                                            ? "Expired documents cannot be approved"
                                            : alreadyApproved
                                              ? "Document is already approved"
                                              : "Approve this document only"
                                      }
                                      onClick={() =>
                                        openAction("doc_approve", {
                                          documentId: doc.id,
                                          documentLabel: doc.label || doc.type,
                                          documentStatus: displayStatus,
                                        })
                                      }
                                    >
                                      Approve
                                    </button>
                                  </AdminActionGuard>
                                </td>
                                <td className="courier-dash-doc-col">
                                  <AdminActionGuard module="delivery" mode="disable">
                                    <button
                                      type="button"
                                      className="admin-lib-btn courier-dash-btn courier-dash-btn--reject"
                                      disabled={!canRejectDoc}
                                      title={
                                        !canReviewFile
                                          ? "No uploaded file to reject"
                                          : statusKey === "rejected"
                                            ? "Document is already rejected"
                                            : "Reject this document only"
                                      }
                                      onClick={() =>
                                        openAction("doc_reject", {
                                          documentId: doc.id,
                                          documentLabel: doc.label || doc.type,
                                          documentStatus: displayStatus,
                                        })
                                      }
                                    >
                                      Reject
                                    </button>
                                  </AdminActionGuard>
                                  <AdminActionGuard module="delivery" mode="disable">
                                    <button
                                      type="button"
                                      className="admin-lib-btn courier-dash-btn courier-dash-btn--transfer courier-dash-doc-replace"
                                      disabled={
                                        !canReviewFile || statusKey === "replacement_required"
                                      }
                                      title={
                                        !canReviewFile
                                          ? "No uploaded file"
                                          : statusKey === "replacement_required"
                                            ? "Replacement already requested"
                                            : "Ask for a new upload of this document"
                                      }
                                      onClick={() =>
                                        openAction("doc_replace", {
                                          documentId: doc.id,
                                          documentLabel: doc.label || doc.type,
                                        })
                                      }
                                    >
                                      Request Resubmission
                                    </button>
                                    <button
                                      type="button"
                                      className="admin-lib-btn courier-dash-btn courier-dash-doc-replace"
                                      disabled={!canReviewFile}
                                      title={
                                        !canReviewFile
                                          ? "No uploaded file"
                                          : "Ask the courier for additional information (note required)"
                                      }
                                      onClick={() =>
                                        openAction("doc_info", {
                                          documentId: doc.id,
                                          documentLabel: doc.label || doc.type,
                                        })
                                      }
                                    >
                                      Request Info
                                    </button>
                                  </AdminActionGuard>
                                </td>
                                <td className="courier-dash-doc-col">
                                  <button
                                    type="button"
                                    className="admin-lib-btn admin-lib-btn--ghost"
                                    disabled={!canReviewFile || documentState.loadingId === doc.id}
                                    title={canReviewFile ? "Download the uploaded file (authenticated)" : "No uploaded file"}
                                    onClick={() => downloadDocument(doc.id)}
                                  >
                                    Download
                                  </button>
                                  <button
                                    type="button"
                                    className="admin-lib-btn admin-lib-btn--ghost"
                                    title="Show the audited review history for this document"
                                    onClick={() => toggleDocHistory(doc.id)}
                                  >
                                    History
                                  </button>
                                </td>
                              </tr>
                              {docHistory[doc.id]?.open ? (
                                <tr>
                                  <td colSpan={6}>
                                    <div className="doc-review-card__history">
                                      {docHistory[doc.id].loading ? (
                                        <p className="courier-dash-muted">Loading history…</p>
                                      ) : docHistory[doc.id].error ? (
                                        <p className="courier-dash-alert courier-dash-alert--danger">
                                          {docHistory[doc.id].error}
                                        </p>
                                      ) : (docHistory[doc.id].data || []).length === 0 ? (
                                        <p className="courier-dash-muted">
                                          No recorded actions for this document yet.
                                        </p>
                                      ) : (
                                        <ul>
                                          {(docHistory[doc.id].data || []).map((entry, index) => (
                                            <li key={index}>
                                              <strong>{entry.summary || entry.action}</strong>
                                              <span className="courier-dash-muted">
                                                {entry.actor ? ` — ${entry.actor}` : ""}
                                                {entry.created_at
                                                  ? ` · ${formatTimestamp(entry.created_at)}`
                                                  : ""}
                                              </span>
                                              {entry.details?.reason ? (
                                                <span className="courier-dash-muted">
                                                  {" "}
                                                  Reason: {entry.details.reason}
                                                </span>
                                              ) : null}
                                            </li>
                                          ))}
                                        </ul>
                                      )}
                                    </div>
                                  </td>
                                </tr>
                              ) : null}
                            </React.Fragment>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  )}
                  {documentState.error ? (
                    <p className="courier-dash-alert courier-dash-alert--danger">
                      {documentState.error}
                    </p>
                  ) : null}
                  <p className="courier-dash-muted">
                    Documents are streamed through the authenticated admin endpoint — never from a
                    public media URL.
                  </p>
                </SectionCard>
              ) : null}

              {tab === "cities" ? (
                <SectionCard
                  title="Operating Cities"
                  icon="cities"
                  actions={
                    <CeoCitiesTabActions
                      onChangeWorkingCity={() => setCityChangeOpen(true)}
                      onOpenQueue={() => window.location.assign("/admin/administration/city-transfers")}
                    />
                  }
                >
                  <dl className="courier-dash-fields">
                    <Field label="Account city">{naOr(accountCity)}</Field>
                    <Field label="Delivery service cities">
                      {deliveryCities.join(", ") || "N/A"}
                    </Field>
                    <Field label="Transfer requirement">
                      {cityMismatch
                        ? "CEO operating-city transfer required"
                        : "Account city and service cities are aligned"}
                    </Field>
                  </dl>
                  {cityMismatch ? (
                    <p className="courier-dash-alert courier-dash-alert--warning" role="status">
                      Account city is {accountCity}, but delivery service cities are{" "}
                      {deliveryCities.join(", ") || "N/A"}. Records are not changed automatically.
                    </p>
                  ) : null}
                </SectionCard>
              ) : null}

              {tab === "agreement" ? (
                <SectionCard title="Electronic Agreement" icon="legal">
                  <dl className="courier-dash-fields">
                    <Field label="Signature complete">
                      {signature.signature_complete ? "Yes" : "No"}
                    </Field>
                    <Field label="Signed name">{naOr(signature.signed_full_name)}</Field>
                    <Field label="Agreement version">
                      {naOr(signature.terms_version)}
                      {signature.terms_version_current === false ? " (outdated)" : ""}
                    </Field>
                    <Field label="Accepted at">
                      {formatTimestamp(signature.terms_accepted_at)}
                    </Field>
                    <Field label="Legal declaration">
                      {signature.legal_declaration_accepted ? "Accepted" : "Not accepted"}
                    </Field>
                  </dl>
                  {!signature.signature_complete ? (
                    <p className="courier-dash-alert courier-dash-alert--warning">
                      Approval is blocked until the courier completes the electronic signature.
                    </p>
                  ) : null}
                  <div className="courier-dash-inline-actions">
                    <button
                      type="button"
                      className="admin-lib-btn admin-lib-btn--ghost"
                      disabled={!signature.signature_image_available || signatureState.loading}
                      onClick={openSignature}
                    >
                      {signatureState.loading ? "Opening…" : "View signature image"}
                    </button>
                    <button
                      type="button"
                      className="admin-lib-btn admin-lib-btn--ghost"
                      onClick={() => setShowSignatureTech((value) => !value)}
                    >
                      {showSignatureTech ? "Hide technical details" : "Show technical details"}
                    </button>
                  </div>
                  {showSignatureTech ? (
                    <dl className="courier-dash-fields">
                      <Field label="Signed IP">{naOr(signature.signed_ip_address)}</Field>
                      <Field label="Signed device">{naOr(signature.signed_device_info)}</Field>
                    </dl>
                  ) : null}
                  {signatureState.error ? (
                    <p className="courier-dash-alert courier-dash-alert--danger">
                      {signatureState.error}
                    </p>
                  ) : null}
                  <p className="courier-dash-muted">
                    The signature image is streamed through the authenticated admin endpoint — the
                    public media URL is never exposed.
                  </p>
                </SectionCard>
              ) : null}

              {tab === "onboarding" ? (
                <SectionCard title="Onboarding Checklist" icon="list">
                  <p className="courier-dash-muted">{naOr(courier.onboarding?.message)}</p>
                  {steps.length === 0 ? (
                    <p className="courier-dash-muted">No onboarding steps reported.</p>
                  ) : (
                    <ul className="courier-dash-steps">
                      {steps.map((step) => (
                        <li key={step.id}>
                          <StatusChip
                            label={step.complete ? "Done" : naOr(step.status)}
                            tone={step.complete ? "success" : "warning"}
                          />
                          <div>
                            <strong>{naOr(step.title)}</strong>
                            <p className="courier-dash-muted">{naOr(step.description)}</p>
                          </div>
                        </li>
                      ))}
                    </ul>
                  )}
                </SectionCard>
              ) : null}

              {tab === "deliveries" ? (
                <SectionCard title="Deliveries & Performance" icon="ops">
                  {historySummary ? (
                    <p className="courier-dash-muted">
                      {historySummary.total} total · {historySummary.delivered} delivered ·{" "}
                      {historySummary.active} active · {historySummary.cancelled} cancelled ·{" "}
                      {historySummary.exceptions} exceptions
                    </p>
                  ) : null}
                  <AsyncBlock
                    state={history}
                    isEmpty={historyRows.length === 0}
                    emptyLabel="No deliveries for this courier yet."
                  >
                    <div className="courier-dash-table-wrap">
                      <table className="courier-dash-table">
                        <thead>
                          <tr>
                            <th scope="col">ID</th>
                            <th scope="col">Status</th>
                            <th scope="col">Route</th>
                            <th scope="col">Fare</th>
                            <th scope="col">Earning</th>
                            <th scope="col">Delivered</th>
                          </tr>
                        </thead>
                        <tbody>
                          {historyRows.map((row) => (
                            <tr key={row.id}>
                              <td>#{row.id}</td>
                              <td>
                                <StatusChip label={naOr(row.status)} tone={statusTone(row.status)} />
                              </td>
                              <td>
                                {naOr(row.pickup)} → {naOr(row.destination)}
                              </td>
                              <td>{formatMru(row.fare)}</td>
                              <td>{formatMru(row.driver_earning)}</td>
                              <td>{formatTimestamp(row.delivered_at)}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                    {history.data?.total_pages > 1 ? (
                      <div className="courier-dash-inline-actions">
                        <button
                          type="button"
                          className="admin-lib-btn admin-lib-btn--ghost"
                          disabled={historyPage <= 1}
                          onClick={() => setHistoryPage((page) => Math.max(1, page - 1))}
                        >
                          Previous
                        </button>
                        <span>
                          Page {naOr(history.data?.page)} of {naOr(history.data?.total_pages)}
                        </span>
                        <button
                          type="button"
                          className="admin-lib-btn admin-lib-btn--ghost"
                          disabled={historyPage >= (history.data?.total_pages || 1)}
                          onClick={() => setHistoryPage((page) => page + 1)}
                        >
                          Next
                        </button>
                      </div>
                    ) : null}
                  </AsyncBlock>
                </SectionCard>
              ) : null}

              {tab === "earnings" ? (
                <SectionCard title="Earnings & Wallet" icon="wallet">
                  {earnings ? (
                    <div className="courier-dash-table-wrap">
                      <table className="courier-dash-table">
                        <thead>
                          <tr>
                            <th scope="col">Period</th>
                            <th scope="col">Deliveries</th>
                            <th scope="col">Earnings</th>
                            <th scope="col">Commission</th>
                          </tr>
                        </thead>
                        <tbody>
                          {["today", "week", "month", "total"].map((key) => (
                            <tr key={key}>
                              <td>{key.charAt(0).toUpperCase() + key.slice(1)}</td>
                              <td>{naOr(earnings[key]?.count)}</td>
                              <td>{formatMru(earnings[key]?.earnings)}</td>
                              <td>{formatMru(earnings[key]?.commission)}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  ) : (
                    <p className="courier-dash-muted">No earnings data available.</p>
                  )}
                  {wallet ? (
                    <dl className="courier-dash-fields">
                      <Field label="Available balance">{formatMru(wallet.available_balance)}</Field>
                      <Field label="Pending balance">{formatMru(wallet.pending_balance)}</Field>
                      <Field label="Wallet balance">{formatMru(wallet.wallet_balance)}</Field>
                      <Field label="Total earned">{formatMru(wallet.total_earned)}</Field>
                      <Field label="Paid deliveries">{naOr(wallet.completed_deliveries)}</Field>
                    </dl>
                  ) : null}
                  <p className="courier-dash-muted">
                    Read-only summary. Payouts and withdrawals are handled in payments modules.
                  </p>
                </SectionCard>
              ) : null}

              {tab === "audit" ? (
                <SectionCard title="Approval & Audit History" icon="audit">
                  <AsyncBlock
                    state={audit}
                    isEmpty={auditRows.length === 0}
                    emptyLabel="No administrative actions recorded yet."
                  >
                    <ul className="courier-dash-audit">
                      {auditRows.map((row) => (
                        <li key={row.id}>
                          <strong>{naOr(row.action)}</strong> — {naOr(row.summary)}
                          <br />
                          <span className="courier-dash-muted">
                            {formatTimestamp(row.created_at)}
                          </span>
                        </li>
                      ))}
                    </ul>
                  </AsyncBlock>
                </SectionCard>
              ) : null}
            </div>
          </>
        ) : null}

        {action.kind ? (
          <div className="courier-dash-dialog-backdrop" role="presentation" onClick={closeAction}>
            <div
              className="courier-dash-dialog"
              role="dialog"
              aria-modal="true"
              aria-label={actionLabels[action.kind]}
              onClick={(event) => event.stopPropagation()}
            >
              <h4>{actionLabels[action.kind]}</h4>
              {action.kind === "approve" ? (
                <p className="courier-dash-muted">
                  Approving activates the courier account only. Document verification remains a
                  separate control and is not bypassed by this action.
                </p>
              ) : null}
              {action.kind === "doc_approve" ? (
                <p className="courier-dash-muted">
                  This approves the selected document only. The courier account status will not
                  change.
                  {action.documentStatus &&
                  !["pending", "pending_review", "uploaded"].includes(
                    String(action.documentStatus).toLowerCase()
                  )
                    ? ` Current status: ${action.documentStatus}. Confirm re-review before continuing.`
                    : ""}
                </p>
              ) : null}
              {action.kind === "doc_reject" &&
              action.documentStatus &&
              !["pending", "pending_review", "uploaded"].includes(
                String(action.documentStatus).toLowerCase()
              ) ? (
                <p className="courier-dash-muted">
                  Current status: {action.documentStatus}. Confirm re-review before rejecting.
                  The courier account status will not change.
                </p>
              ) : null}
              {action.kind === "city_transfer" ? (
                <p className="courier-dash-muted">
                  Operating-city transfers require CEO authorization. Continue only if you are
                  authorized to open the City Transfer console. No city change is applied from this
                  confirmation alone.
                </p>
              ) : null}
              {action.kind !== "approve" &&
              action.kind !== "city_transfer" &&
              action.kind !== "doc_approve" ? (
                <label className="courier-dash-dialog__field">
                  Reason{" "}
                  {action.kind === "suspend" ||
                  action.kind === "reject" ||
                  action.kind === "doc_reject" ||
                  action.kind === "doc_replace" ||
                  action.kind === "doc_info"
                    ? "(required)"
                    : "(optional)"}
                  <textarea
                    rows={3}
                    value={action.reason}
                    onChange={(event) =>
                      setAction((prev) => ({ ...prev, reason: event.target.value }))
                    }
                  />
                </label>
              ) : null}
              {action.error ? (
                <p className="courier-dash-alert courier-dash-alert--danger">{action.error}</p>
              ) : null}
              <div className="courier-dash-inline-actions">
                <button
                  type="button"
                  className="admin-lib-btn admin-lib-btn--ghost"
                  onClick={closeAction}
                  disabled={action.submitting}
                >
                  Cancel
                </button>
                <button
                  type="button"
                  className="admin-lib-btn courier-dash-btn courier-dash-btn--approve"
                  onClick={submitAction}
                  disabled={action.submitting}
                >
                  {action.submitting
                    ? "Working…"
                    : action.kind === "city_transfer"
                      ? "Continue to City Transfer"
                      : "Confirm"}
                </button>
              </div>
            </div>
          </div>
        ) : null}

        <ChangeWorkingCityModal
          open={cityChangeOpen}
          onClose={() => setCityChangeOpen(false)}
          subject={{
            kind: "courier",
            userId: courier?.user_id,
            accountId: courier?.id,
            name: courier?.full_name || courier?.email,
            email: courier?.email,
            registeredCity: accountCity || "—",
            authorizedCity: authorizedWorkingCity,
          }}
          onSuccess={(result) => {
            setCityChangeNotice(
              result?.message ||
                `Working city updated to ${result?.new_authorized_city || "the selected city"}.`
            );
            loadCourier();
          }}
        />
        {cityChangeNotice ? (
          <p className="courier-dash-alert courier-dash-alert--success" role="status">
            {cityChangeNotice}
          </p>
        ) : null}
      </div>
      <SecureDocumentViewer
        open={Boolean(viewer)}
        items={viewer?.items || []}
        index={viewer?.index || 0}
        onClose={() => setViewer(null)}
      />
    </AdminShellPage>
  );
}
