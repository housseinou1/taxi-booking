import React, { useCallback, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";

import { API_URL } from "../apiConfig";
import CourierSubpageShell from "./CourierSubpageShell";
import { apiRequest } from "./DeliveryShared";
import {
  buildDocumentMap,
  getDocumentDisplayStatus,
  getExpiredOrMissingDocuments,
  getRequiredCourierDocumentTypes,
} from "./deliveryDocumentReview";
import { stopBackgroundLocationTracking } from "../native/location";
import SuggestPlaceForm from "../geo/SuggestPlaceForm";
import { sectionCopy } from "./deliverySectionCopy";
import "./delivery-courier-profile.css";
import "./delivery-courier-flow.css";
import "./delivery-courier-sections.css";
import { tr } from "../i18nText";

const DOC_STATUS = {
  approved: { label: "Approved", icon: "✓", tone: "success" },
  expires_soon: { label: "Expires soon", icon: "⚠", tone: "warning" },
  pending_review: { label: "Pending review", icon: "⏳", tone: "review" },
  expired: { label: "Expired", icon: "✕", tone: "danger" },
  rejected: { label: "Rejected", icon: "✕", tone: "danger" },
  missing: { label: "Not uploaded", icon: "○", tone: "muted" },
  uploaded: { label: "Uploaded", icon: "✓", tone: "review" },
};

const DOCUMENT_LABEL_KEYS = {
  national_id_front: "idFront",
  national_id_back: "idBack",
  license: "licenseDoc",
  driver_license: "licenseDoc",
  carte_grise: "registrationDoc",
  vehicle_registration: "registrationDoc",
  insurance: "insuranceDoc",
};

function documentLabel(copy, document) {
  const key = DOCUMENT_LABEL_KEYS[document.type] || DOCUMENT_LABEL_KEYS[String(document.label || "").toLowerCase().replace(/\s+/g, "_")];
  return (key && copy[key]) || document.label || copy.documents;
}

function formatDate(value) {
  if (!value) return "";
  return new Date(value).toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

function openPath(path) {
  window.location.href = path;
}

function DocumentRow({ document, onManage }) {
  const { i18n } = useTranslation();
  const copy = sectionCopy(i18n.language);
  const labels = {
    approved: copy.docApproved,
    expires_soon: copy.docExpires,
    pending_review: copy.docPending,
    expired: copy.docExpired,
    rejected: copy.docRejected,
    missing: copy.docMissing,
    uploaded: copy.docPending,
  };
  const meta = DOC_STATUS[document.ui_status] || DOC_STATUS.missing;
  return (
    <button type="button" className="courier-profile__doc-row" onClick={onManage}>
      <div className="courier-profile__doc-main">
        <span className="courier-profile__doc-label">{documentLabel(copy, document)}</span>
        <span className={`courier-profile__doc-status is-${meta.tone}`}>{labels[document.ui_status] || copy.docMissing}</span>
      </div>
      <div className="courier-profile__doc-meta">
        {document.expires_at ? <small>{formatDate(document.expires_at)}</small> : null}
        <span className={`courier-profile__doc-icon is-${meta.tone}`} aria-hidden>
          {meta.icon}
        </span>
      </div>
    </button>
  );
}

export default function DeliveryCourierProfileDashboard() {
  const { t, i18n } = useTranslation();
  const copy = sectionCopy(i18n.language);
  const [data, setData] = useState(null);
  const [documents, setDocuments] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const courierLogout = () => {
    stopBackgroundLocationTracking().catch(() => {});
    localStorage.removeItem("access");
    localStorage.removeItem("refresh");
    localStorage.removeItem("user");
    localStorage.removeItem("selectedRideId");
    localStorage.removeItem("needs_payment_setup");
    localStorage.removeItem("needs_vehicle_setup");
    localStorage.removeItem("sx_login_redirect");
    localStorage.removeItem("yala_delivery_online_ms");
    import("../native/storage").then(({ removeToken }) => {
      removeToken("access").catch(() => {});
      removeToken("refresh").catch(() => {});
    }).catch(() => {});
    window.location.href = "/login?next=/delivery/courier";
  };

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const [profilePayload, docsPayload] = await Promise.all([
        apiRequest(`${API_URL}/deliveries/courier/account/`),
        apiRequest(`${API_URL}/drivers/me/documents/?context=delivery`).catch(() => []),
      ]);
      setData(profilePayload);
      setDocuments(docsPayload?.documents || docsPayload?.results || docsPayload || []);
    } catch (err) {
      setError(err.message || copy.notRecorded);
    } finally {
      setLoading(false);
    }
  }, [copy.notRecorded]);

  useEffect(() => {
    load();
  }, [load]);

  const documentAlertCount = (() => {
    try {
      const docTypes = getRequiredCourierDocumentTypes(data?.courier_type || "motorcycle");
      return getExpiredOrMissingDocuments(documents, docTypes)?.length || 0;
    } catch {
      return 0;
    }
  })();

  const lifetime = data?.lifetime || {};
  const requiredDocTypes = getRequiredCourierDocumentTypes(data?.courier_type || "motorcycle");
  const uploadedDocMap = buildDocumentMap(documents);
  const profileDocuments =
    Array.isArray(data?.documents) && data.documents.length
      ? data.documents
      : requiredDocTypes.map((docType) => {
          const uploaded = uploadedDocMap[docType.key];
          return {
            type: docType.key,
            label: docType.label,
            expires_at: uploaded?.expires_at,
            ui_status: getDocumentDisplayStatus(uploaded),
          };
        });
  const deliveryTypeLabel = copy[data?.courier_type] || data?.courier_type_label || copy.notRecorded;
  const acceptanceRate = lifetime.acceptance_rate;
  const acceptanceLabel = acceptanceRate == null || acceptanceRate === ""
    ? t("delivery.home.notEnoughRequests", "Not enough requests yet")
    : `${acceptanceRate}%`;
  const initials = (data?.full_name || "C")
    .split(" ")
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part.charAt(0).toUpperCase())
    .join("");
  const statusText = {
    incomplete: copy.notVerified,
    pending: copy.docPending,
    under_review: copy.docPending,
    approved: copy.verified,
    verified: copy.verified,
    rejected: copy.docRejected,
  }[data?.account_status] || data?.account_status || copy.notRecorded;
  const verified = data?.account_status === "verified" || data?.account_status === "approved";
  const registered = data?.date_joined || data?.created_at || data?.registered_at;
  const vehicleText = (() => {
    const vehicle = data?.vehicle;
    if (!vehicle) return "";
    if (typeof vehicle === "string") return vehicle;
    return [vehicle.color, vehicle.make, vehicle.model, vehicle.plate_number]
      .filter((part) => part && !/^temp(-plate)?$/i.test(String(part).trim()))
      .join(" ");
  })();
  const showVehicle = ["bicycle", "motorcycle", "car"].includes(data?.courier_type) && Boolean(vehicleText);

  const setLanguage = (code) => {
    i18n.changeLanguage(code);
  };

  return (
    <CourierSubpageShell title={copy.profile} activeNav="profile">
      {loading ? <p>{copy.loading}</p> : null}
      {error ? <p className="yds-error">{error}</p> : null}
      {!loading && data ? (
        <>
          <section className="yds-card">
            <div className="yds-row">
              <div className="courier-profile__avatar">
                {data.photo_url ? <img src={data.photo_url} alt="" /> : <span>{initials}</span>}
              </div>
              <div>
                <h2>{data.full_name || copy.notRecorded}</h2>
                <span className={`yds-badge ${verified ? "" : "is-warn"}`}>{statusText}</span>
                <p className="courier-profile__availability" role="status">
                  {data.online || data.delivery_mode_enabled ? tr("ui.online", "ONLINE") : tr("ui.offline", "OFFLINE")}
                </p>
              </div>
            </div>
          </section>

          <details className="yds-details" open>
            <summary>{copy.personal}</summary>
            <div className="yds-card">
              <p>{copy.photo}: {data.photo_url ? copy.verified : copy.notRecorded}</p>
              <p>{copy.fullName}: {data.full_name || copy.notRecorded}</p>
              <p>{copy.courierId}: {data.courier_code || data.id || copy.notRecorded}</p>
              <p>{copy.phone}: <bdi>{data.phone || copy.notRecorded}</bdi></p>
              <p>{copy.email}: <bdi>{data.email || copy.notRecorded}</bdi></p>
              <p>{copy.accountStatus}: {statusText}</p>
              <p>{copy.registered}: {registered ? formatDate(registered) : copy.notRecorded}</p>
              <button type="button" className="yds-btn" onClick={() => openPath("/delivery/profile/edit")}>
                {copy.editProfile}
              </button>
            </div>
          </details>

          <details className="yds-details">
            <summary>{copy.professional}</summary>
            <div className="yds-card">
              <p>{copy.category}: {deliveryTypeLabel}</p>
              {showVehicle ? <p>{copy.vehicle}: {vehicleText}</p> : null}
              <p>{copy.city}: {data.city || data.service_city || copy.notRecorded}</p>
              <p>{copy.eligibility}: {acceptanceLabel}</p>
              {data.walking ? (
                <p>
                  {data.walking.max_distance_km || "2.00"} km · {data.walking.max_weight_kg || "5.00"} kg · 80% / 20%
                </p>
              ) : null}
              <p>{copy.documents}: {documentAlertCount ? documentAlertCount : profileDocuments.length}</p>
              {profileDocuments.map((doc) => (
                <DocumentRow
                  key={doc.type || doc.label}
                  document={doc}
                  onManage={() => openPath("/delivery/documents")}
                />
              ))}
              <button type="button" className="yds-btn yds-btn--ghost" onClick={() => openPath("/delivery/documents")}>
                {copy.documents}
              </button>
            </div>
          </details>

          <details className="yds-details">
            <summary>{copy.accountSettings}</summary>
            <div className="yds-card yds-links">
              <button type="button" onClick={() => openPath("/delivery/profile/edit")}>{copy.editProfile}</button>
              <button type="button" onClick={() => openPath("/delivery/wallet")}>{copy.payoutSettings}</button>
              <button type="button" onClick={() => openPath("/delivery/settings")}>{copy.notifications}</button>
              <label className="yds-field">
                {copy.language}
                <select value={(i18n.language || "en").slice(0, 2)} onChange={(event) => setLanguage(event.target.value)}>
                  <option value="en">{tr("settings.english", "English")}</option>
                  <option value="fr">{tr("ui.fran_ais", "Français")}</option>
                  <option value="ar">العربية</option>
                </select>
              </label>
              <button type="button" onClick={() => openPath("/login")}>{copy.password}</button>
              <button type="button" onClick={() => openPath("/delivery/settings")}>{copy.security}</button>
              <button type="button" onClick={() => openPath("https://yalataxi.live/privacy")}>{copy.privacy}</button>
            </div>
          </details>

          <details className="yds-details">
            <summary>{copy.assistance}</summary>
            <div className="yds-card yds-links">
              <button type="button" onClick={() => openPath("/delivery/support")}>{copy.support}</button>
              <button type="button" onClick={() => openPath("/safety")}>{copy.safety}</button>
              <button type="button" onClick={() => openPath("/delivery/courier/terms")}>{copy.terms}</button>
              <button type="button" onClick={() => openPath("https://yalataxi.live/privacy")}>{copy.privacy}</button>
              <button type="button" onClick={() => openPath("https://yalataxi.live/account-deletion/")}>{copy.deleteAccount}</button>
              <button type="button" className="yds-btn yds-btn--danger" onClick={courierLogout}>{copy.logout}</button>
              <SuggestPlaceForm sourceApp="delivery" disclosure />
            </div>
          </details>
        </>
      ) : null}
    </CourierSubpageShell>
  );
}
