import React, { useCallback, useEffect, useMemo, useState } from "react";
import axios from "axios";
import { navigateInApp } from "../navigation/inAppNavigation";

import { API_URL } from "../apiConfig";
import { isDriverYalaUI } from "./yalaColors";
import { Badge, StatusChip, ConfirmationDialog } from "../design-system/components";
import Icon from "../design-system/components/Icon";
import { DriverLoadingState, DriverErrorState } from "./ui/DriverAppStates";
import DriverAvatar from "./components/DriverAvatar";
import TrustedContactsSection from "../safety/TrustedContactsSection";
import {
  driverDocumentsBlockOnline,
  getDriverApprovalNotice,
  getRequiredDocumentExpirationStatus,
} from "./utils/documentReview";
import SuggestPlaceForm from "../geo/SuggestPlaceForm";
import "./DriverProfilePage.css";
import { tr } from "../i18nText";

const DOCUMENT_TYPES = [
  { type: "license", label: "Driver License", group: "Driver Documents" },
  { type: "national_id", label: "National ID", group: "Driver Documents" },
  { type: "profile_photo", label: "Profile Photo", group: "Driver Documents" },
  { type: "insurance", label: "Insurance", group: "Vehicle Documents" },
  { type: "carte_grise", label: "Carte Grise", group: "Vehicle Documents" },
  { type: "vignette", label: "Vignette", group: "Vehicle Documents" },
  { type: "plate_number_photo", label: "Plate Number", group: "Vehicle Documents" },
];

const getValue = (...values) => values.find((value) => value !== undefined && value !== null && value !== "");
const isPlaceholderDisplayValue = (value) => {
  const text = String(value || "").trim();
  const lower = text.toLowerCase();
  if (!text || lower === "n/a" || lower === "not provided" || lower === "not assigned") return true;
  if (/^TEMP\b/i.test(text) || /^TEMP[-_]/i.test(text)) return true;
  return false;
};
const displayValue = (...values) =>
  getValue(...values.filter((candidate) => !isPlaceholderDisplayValue(candidate))) || tr("ui.not_provided", "Not provided");
const titleCase = (value = "") =>
  String(value)
    .replace(/_/g, " ")
    .replace(/\b\w/g, (letter) => letter.toUpperCase());

const getRequestFailure = (reason) => {
  const response = reason?.response;
  const data = response?.data || {};
  return {
    status: response?.status,
    message: data.detail || data.error || reason?.message || tr("ui.request_failed", "Request failed"),
    code: data.code,
  };
};

const getProfileLoadError = (failures = []) => {
  const primary =
    failures.find((item) => item.key === "base")
    || failures.find((item) => item.key === "profile")
    || failures[0];

  if (!primary) {
    return tr("ui.we_could_not_load_your_driver_profile_please_try_again", "We could not load your driver profile. Please try again.");
  }
  if (primary.status === 401) {
    return { redirectToLogin: true };
  }
  if (primary.code === "not_driver_account" || primary.status === 403) {
    return tr("ui.this_account_is_not_linked_to_a_driver_profile_complete_driv", "This account is not linked to a driver profile. Complete driver registration or log in with a driver account.");
  }
  if (primary.code === "driver_profile_missing") {
    return tr("ui.your_driver_profile_is_still_being_set_up_tap_try_again_or_f", "Your driver profile is still being set up. Tap Try again or finish vehicle setup first.");
  }
  return primary.message || tr("ui.we_could_not_load_your_driver_profile_please_try_again", "We could not load your driver profile. Please try again.");
};

const getDocumentStatus = (document, docType = {}) => {
  if (!document?.file) return "missing";
  if (document.status === "rejected") return "rejected";
  const expirationStatus = getRequiredDocumentExpirationStatus(document, {
    required: docType.required !== false,
  });
  if (expirationStatus === "expired") return "expired";
  if (expirationStatus === "expiring_soon") return "expiring_soon";
  if (document.status === "pending_review") return "pending_review";
  if (document.status === "approved" || expirationStatus === "valid") return "valid";
  return document.status || "pending";
};

const findDocumentByType = (documents, type) => {
  if (!Array.isArray(documents)) return null;
  if (type === "carte_grise") {
    return (
      documents.find((doc) => doc.document_type === "carte_grise") ||
      documents.find((doc) => doc.document_type === "vehicle_registration") ||
      null
    );
  }
  return documents.find((doc) => doc.document_type === type) || null;
};

// Presentation-only mapping of the existing backend-derived approval status to a
// badge intent, icon, and human-readable label. Does not introduce new statuses,
// infer verification, or alter gating.
const getAccountStatusMeta = (status) => {
  const key = String(status || "").toLowerCase();
  const map = {
    approved: { intent: "success", icon: "check", label: "Approved" },
    active: { intent: "success", icon: "check", label: "Approved" },
    pending: { intent: "warning", icon: "clock", label: "Pending review" },
    pending_review: { intent: "warning", icon: "clock", label: "Pending review" },
    under_review: { intent: "warning", icon: "clock", label: "Under review" },
    submitted: { intent: "warning", icon: "clock", label: "Pending review" },
    incomplete: { intent: "warning", icon: "edit", label: "Setup incomplete" },
    rejected: { intent: "danger", icon: "warning", label: "Rejected" },
    suspended: { intent: "danger", icon: "warning", label: "Suspended" },
    blocked: { intent: "danger", icon: "warning", label: "Blocked" },
    expired: { intent: "danger", icon: "warning", label: "Documents expired" },
  };
  return map[key] || { intent: "neutral", icon: "profile", label: titleCase(status || "Pending") };
};

const VIEW_TITLES = {
  profile: "My Profile",
  account: "Account Information",
  vehicle: "Vehicle Information",
};

export default function DriverProfilePage({ onBack, view = "profile" }) {
  const [data, setData] = useState({
    base: null,
    profile: null,
    stats: null,
    documents: [],
    reviews: [],
    achievements: [],
  });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [logoutOpen, setLogoutOpen] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);
  const token = localStorage.getItem("access");

  const authHeaders = useMemo(
    () => ({ headers: { Authorization: `Bearer ${token}` } }),
    [token]
  );

  const loadProfile = useCallback(async () => {
    if (!token) {
      window.location.href = "/login";
      return;
    }

    setLoading(true);
    setError("");
    const endpoints = [
      ["base", "/drivers/me/"],
      ["profile", "/drivers/me/profile/"],
      ["stats", "/drivers/me/stats/"],
      ["documents", "/drivers/me/documents/"],
      ["reviews", "/drivers/me/feedback/reviews/"],
      ["achievements", "/drivers/me/achievements/"],
    ];

    const responses = await Promise.allSettled(
      endpoints.map(([, path]) => axios.get(`${API_URL}${path}`, authHeaders))
    );

    const next = {
      base: null,
      profile: null,
      stats: null,
      documents: [],
      reviews: [],
      achievements: [],
    };
    const failures = [];

    responses.forEach((response, index) => {
      const [key] = endpoints[index];
      if (response.status !== "fulfilled") {
        failures.push({ key, ...getRequestFailure(response.reason) });
        return;
      }
      const payload = response.value.data;
      if (key === "documents") {
        next.documents = payload.documents || payload.results || [];
      } else if (key === "reviews") next.reviews = payload.results || payload.reviews || [];
      else if (key === "achievements") next.achievements = payload.achievements || payload.results || [];
      else next[key] = payload;
    });

    const hasCoreProfile = Boolean(next.base || next.profile);
    if (!hasCoreProfile) {
      const loadError = getProfileLoadError(failures);
      if (loadError?.redirectToLogin) {
        window.location.href = "/login";
        return;
      }
      setError(loadError);
    } else {
      setData(next);
      const nonCoreFailure = failures.find((item) => !["base", "profile"].includes(item.key));
      if (nonCoreFailure) {
        console.warn("Driver profile partial load:", failures);
      }
    }
    setLoading(false);
  }, [authHeaders, token]);

  useEffect(() => {
    loadProfile();
  }, [loadProfile]);

  const handleLogout = () => {
    localStorage.removeItem("access");
    localStorage.removeItem("refresh");
    localStorage.removeItem("user");
    window.location.href = "/login";
  };

  // Confirm before ending the session; guard against duplicate submissions.
  const confirmLogout = () => {
    if (loggingOut) return;
    setLoggingOut(true);
    handleLogout();
  };

  const handleMenuAction = (action) => {
    if (action) navigateInApp(action);
  };

  if (loading) {
    return (
      <main className="dp-shell dp-state">
        <DriverLoadingState
          title={tr("ui.loading_your_driver_profile", "Loading your driver profile")}
          message="Preparing profile, vehicle, documents, and rewards."
        />
      </main>
    );
  }

  if (error && !data.base && !data.profile) {
    return (
      <main className="dp-shell dp-state">
        <DriverErrorState
          title={tr("ui.profile_unavailable", "Profile unavailable")}
          message={error}
          actionLabel="Try again"
          onAction={loadProfile}
        />
        {String(error).toLowerCase().includes("not linked") && (
          <button
            type="button"
            className="dp-retry-btn"
            onClick={() => { window.location.href = "/driver-vehicle-setup"; }}
          >{tr("ui.complete_driver_setup", "Complete driver setup")}</button>
        )}
      </main>
    );
  }

  // --- Derived data (preserving all existing logic) ---
  const base = data.base || {};
  const enhanced = data.profile || {};
  const stats = data.stats || enhanced.stats || {};
  const user = base.user || enhanced.user || {};
  const vehicle = enhanced.vehicle || base.vehicle || {};
  const firstName = getValue(enhanced.first_name, base.first_name, user.first_name, "");
  const lastName = getValue(enhanced.last_name, base.last_name, user.last_name, "");
  const fullName =
    getValue(enhanced.driver_name, base.driver_name, `${firstName} ${lastName}`.trim(), user.full_name) ||
    "Yala Driver";
  const level = String(getValue(enhanced.level?.current_level, base.driver_level, base.driver_category, "bronze")).toLowerCase();
  const isOnline = Boolean(getValue(enhanced.is_available, base.is_available, false));
  const rating = Number(getValue(stats.average_rating, base.average_rating, enhanced.rating, 0));
  const driverPhoto = getValue(enhanced.driver_photo, enhanced.profile_photo, base.driver_photo, base.profile_photo, user.photo_url);
  const driverId = getValue(base.driver_id, base.driver_code, enhanced.driver_id, enhanced.driver_code, base.id, enhanced.id, user.id);
  // Raw vehicle values for the structured summary (rows hidden when absent).
  const vehicleMakeRaw = getValue(vehicle.make, base.vehicle_make, base.car_make);
  const vehicleModelRaw = getValue(vehicle.model, base.vehicle_model, base.car_model);
  const vehicleColorRaw = getValue(vehicle.color, base.vehicle_color, base.car_color);
  const vehiclePlateRaw = getValue(vehicle.plate_number, base.vehicle_plate, base.plate_number);
  const vehicleTypeRaw = getValue(vehicle.car_type, base.car_type, enhanced.car_type);
  const vehicleYearRaw = getValue(vehicle.year, vehicle.vehicle_year, base.vehicle_year);
  const vehicleCategoryRaw = getValue(
    vehicle.category,
    vehicle.vehicle_category,
    base.vehicle_category,
    base.category,
    enhanced.vehicle_category,
    enhanced.category
  );
  // Vehicle verification is shown only when the backend provides an explicit
  // boolean — never inferred, so approval is never implied.
  const vehicleVerified = getValue(
    vehicle.is_verified,
    vehicle.verified,
    base.vehicle_verified,
    enhanced.vehicle_verified
  );
  const vehicleVerifiedMeta =
    vehicleVerified === true
      ? { intent: "success", label: "Verified" }
      : vehicleVerified === false
      ? { intent: "warning", label: "Pending" }
      : null;

  const vehicleName = [vehicleMakeRaw, vehicleModelRaw]
    .filter((v) => !isPlaceholderDisplayValue(v) && v)
    .join(" ");

  const hasVehicle =
    [vehicleMakeRaw, vehicleModelRaw, vehicleColorRaw, vehicleYearRaw, vehiclePlateRaw, vehicleCategoryRaw, vehicleTypeRaw]
      .some((v) => !isPlaceholderDisplayValue(v) && v);

  const contactPhone = displayValue(base.phone_number, enhanced.phone_number, user.phone_number);
  const contactEmail = displayValue(base.email, enhanced.email, user.email);
  // Raw (unformatted) values for the structured details section — rows are hidden
  // when the value is missing or a placeholder, never rendered as "Not provided".
  const cityRaw = getValue(
    base.city_name, base.city?.name, enhanced.city_name, enhanced.city?.name,
    user.city_name, user.city?.name
  );
  const addressRaw = getValue(
    base.address, enhanced.address, user.address,
    base.street_address, enhanced.street_address, user.street_address
  );
  const memberSinceRaw = getValue(base.date_joined, base.created_at, user.date_joined, user.created_at);
  const memberSince = (() => {
    if (!memberSinceRaw) return "";
    const date = new Date(memberSinceRaw);
    if (Number.isNaN(date.getTime())) return "";
    try {
      return date.toLocaleDateString(undefined, { year: "numeric", month: "long" });
    } catch {
      return "";
    }
  })();
  const preferredLanguageRaw = getValue(base.preferred_language, enhanced.preferred_language, user.preferred_language);
  const levelPoints = Number(getValue(enhanced.level?.points, stats.level_points, 0)) || 0;
  const nextLevelPoints = Number(getValue(enhanced.level?.next_level_points, stats.next_level_points, 0)) || 0;
  const hasLevelProgress = nextLevelPoints > 0;
  const levelProgress = hasLevelProgress
    ? Math.max(0, Math.min(100, Math.round((levelPoints / nextLevelPoints) * 100)))
    : 0;
  const nextLevelRaw = getValue(enhanced.level?.next_level, stats.next_level);
  const nextLevel = nextLevelRaw ? titleCase(nextLevelRaw) : "";

  const documentsByType = DOCUMENT_TYPES.map((item) => ({
    item,
    document: findDocumentByType(data.documents, item.type),
  }));

  const approvalStatus = getValue(enhanced.status, base.status, "pending");
  const approvalNotice = getDriverApprovalNotice(
    { ...base, ...enhanced, status: approvalStatus },
    data.documents
  );

  const profileForEligibility = { ...base, ...enhanced, status: approvalStatus, documents: data.documents };
  const isOnlineBlockedByDocs = driverDocumentsBlockOnline(profileForEligibility);
  const blockingDocs = documentsByType
    .filter(({ item }) => item.required !== false)
    .filter(({ item, document }) => ["expired", "rejected", "missing"].includes(getDocumentStatus(document, item)))
    .map(({ item, document }) => ({
      key: item.type,
      label: item.label,
      status: getDocumentStatus(document, item),
      hasFile: Boolean(document?.file),
    }));
  const hasBlockingDocs = blockingDocs.length > 0;

  const getEligibilityMeta = () => {
    if (hasBlockingDocs) {
      if (blockingDocs.some((d) => d.status === "expired")) return { intent: "danger", label: "Expired required documents", reason: "expired" };
      if (blockingDocs.some((d) => d.status === "rejected")) return { intent: "danger", label: "Rejected required documents", reason: "rejected" };
      if (blockingDocs.some((d) => d.status === "missing")) return { intent: "danger", label: "Missing required documents", reason: "missing" };
    }
    if (isOnlineBlockedByDocs) return { intent: "danger", label: "Missing required documents", reason: "missing" };
    if (approvalStatus === "approved") return { intent: "success", label: "Eligible to go online", reason: "eligible" };
    if (approvalStatus === "pending_review") return { intent: "warning", label: "Pending review", reason: "pending_review" };
    if (approvalStatus === "rejected") return { intent: "danger", label: "Application rejected", reason: "rejected_account" };
    return { intent: "warning", label: "Account approval pending", reason: "pending" };
  };
  const eligibilityMeta = getEligibilityMeta();

  return (
    <main className={`dp-shell${isDriverYalaUI() ? " dp-shell--lyft" : ""}`}>
      {/* Top Bar */}
      <header className="dp-topbar">
        <button
          type="button"
          className="dp-topbar-btn"
          aria-label={tr("ui.back_to_driver_dashboard", "Back to driver dashboard")}
          onClick={() => (onBack ? onBack() : (window.location.href = "/driver"))}
        >
          ←
        </button>
        <h1 className="dp-topbar-title">{VIEW_TITLES[view] || VIEW_TITLES.profile}</h1>
        <button
          type="button"
          className="dp-topbar-btn"
          aria-label={tr("ui.open_driver_settings", "Open driver settings")}
          onClick={() => handleMenuAction("/settings")}
        >
          <Icon name="settings" size="20px" />
        </button>
      </header>

      <div className="dp-content">
        {error && (
          <div className="dp-alert" role="alert" aria-live="assertive" aria-atomic="true">
            {error}
          </div>
        )}
        {view === "profile" && approvalStatus !== "approved" && (() => {
          const meta = getAccountStatusMeta(approvalStatus);
          const isProblem = meta.intent === "danger";
          return (
            <section
              className={`dp-status-card dp-status-card--${meta.intent}`}
              role={isProblem ? "alert" : "status"}
              aria-label={`Account status: ${meta.label}`}
            >
              <span className="dp-status-card__icon" aria-hidden="true"><Icon name={meta.icon} size="22px" /></span>
              <div className="dp-status-card__body">
                <div className="dp-status-card__head">
                  <span className="dp-status-card__title">{tr("driverDocuments.accountStatus", "Account status")}</span>
                  <Badge intent={meta.intent}>{meta.label}</Badge>
                </div>
                {approvalNotice && (
                  <p className="dp-status-card__notice">{approvalNotice}</p>
                )}
                {isProblem && (
                  <button
                    type="button"
                    className="dp-status-card__action"
                    onClick={() => handleMenuAction("/driver/support")}
                  >{tr("ui.get_help", "Get help")}</button>
                )}
              </div>
            </section>
          );
        })()}

        {/* Driver Eligibility Summary */}
        {view === "profile" && <section
          className={`dp-section-card dp-eligibility-card${
            eligibilityMeta.intent === "danger"
              ? " dp-eligibility-card--danger"
              : eligibilityMeta.intent === "success"
              ? " dp-eligibility-card--success"
              : ""
          }`}
          role={eligibilityMeta.intent === "danger" ? "alert" : "status"}
          aria-live={eligibilityMeta.intent === "danger" ? "assertive" : "polite"}
          aria-label={tr("ui.driver_eligibility", "Driver eligibility")}
        >
          <div className="dp-section-header">
            <h3 className="dp-section-title">{tr("ui.go_online_eligibility", "Go online eligibility")}</h3>
            <StatusChip intent={eligibilityMeta.intent} dot>
              {eligibilityMeta.label}
            </StatusChip>
          </div>
          {hasBlockingDocs && (
            <ul className="dp-eligibility-list" aria-label={tr("ui.documents_blocking_online_access", "Documents blocking online access")}>
              {blockingDocs.map((doc) => (
                <li key={doc.key} className="dp-eligibility-item">
                  <span className="dp-eligibility-item__name">{doc.label}</span>
                  <span className="dp-eligibility-item__reason">
                    {doc.status === "missing" && "Missing — upload required"}
                    {doc.status === "expired" && "Expired — replace required"}
                    {doc.status === "rejected" && "Rejected — retry required"}
                  </span>
                  <button
                    type="button"
                    className="dp-eligibility-item__action"
                    onClick={() => navigateInApp("/driver/documents")}
                    aria-label={`${doc.label}: ${
                      doc.status === "missing" ? "Upload" : doc.status === "expired" ? "Replace" : "Retry"
                    } in My Documents`}
                  >
                    {doc.status === "missing" ? "Upload" : doc.status === "expired" ? "Replace" : "Retry"}
                  </button>
                </li>
              ))}
            </ul>
          )}
          {!hasBlockingDocs && approvalStatus === "approved" && (
            <p className="dp-eligibility-card__notice">{tr("ui.all_requirements_are_met_you_can_go_online", "All requirements are met. You can go online.")}</p>
          )}
          {!hasBlockingDocs && approvalStatus !== "approved" && approvalNotice && (
            <p className="dp-eligibility-card__notice">{approvalNotice}</p>
          )}
        </section>}

        {/* Hero Section */}
        {view === "profile" && <section className="dp-hero" aria-label={tr("ui.driver_profile_hero", "Driver profile hero")}>
          <DriverAvatar
            src={driverPhoto}
            name={fullName}
            isOnline={isOnline}
            wrapperClassName="dp-hero-photo"
            ringClassName="dp-photo-ring"
            imageClassName="driver-avatar__image"
            initialsClassName="dp-photo-initials"
            dotClassName="dp-online-dot"
          />
          <div className="dp-hero-info">
            <div className="dp-hero-name-row">
              <h2 className="dp-hero-name">{fullName}</h2>
              {approvalStatus === "approved" && (
                <span
                  className="dp-verified"
                  aria-label={tr("profile.verifiedDriver", "Verified driver")}
                  title={tr("profile.verifiedDriver", "Verified driver")}
                  role="img"
                >
                  <span aria-hidden="true">✓</span>
                </span>
              )}
            </div>
            {driverId && (
              <p className="dp-hero-id" aria-label={tr("ui.driver_id", "Driver ID")}>
                ID&nbsp;#{driverId}
              </p>
            )}
            {rating > 0 && (
              <p className="dp-hero-rating" aria-label={`Driver rating ${rating.toFixed(1)} out of 5`}>
                <span aria-hidden="true">★</span> {rating.toFixed(1)}
              </p>
            )}
            <p className={`dp-hero-availability ${isOnline ? "is-online" : "is-offline"}`} role="status">
              {isOnline ? tr("ui.online", "ONLINE") : tr("ui.offline", "OFFLINE")}
            </p>
          </div>
        </section>}

        {/* Level Card */}
        {view === "profile" && <section className="dp-level-card">
          <div className="dp-level-header">
            <div className="dp-level-current">
              <span className="dp-level-label">{tr("driverMenu.level", "Driver Level")}</span>
              <strong className="dp-level-name">{titleCase(level)}</strong>
            </div>
            {nextLevel && (
              <div className="dp-level-next">
                <span className="dp-level-label">{tr("ui.next_level", "Next Level")}</span>
                <strong className="dp-level-name">{nextLevel}</strong>
              </div>
            )}
          </div>
          {hasLevelProgress && (
            <div className="dp-level-progress-wrap">
              <div className="dp-level-bar">
                <div className="dp-level-bar-fill" style={{ width: `${levelProgress}%` }} />
              </div>
              <div className="dp-level-points">
                <span>{levelPoints} pts</span>
                <span>{nextLevelPoints} pts needed</span>
              </div>
            </div>
          )}
        </section>}

        {/* Personal Information */}
        {view === "account" && <section className="dp-section-card">
          <h3 className="dp-section-title">{tr("ui.personal_information", "Personal information")}</h3>
          <div className="dp-detail-list" role="list">
            <DetailRow label={tr("ui.full_name", "Full name")} value={fullName} />
            <DetailRow label={tr("supportCenter.phone", "Phone")} value={contactPhone} />
            <DetailRow label={tr("auth.email", "Email")} value={contactEmail} />
            <DetailRow label={tr("savedPlaces.city", "City")} value={cityRaw} />
            <DetailRow label={tr("correspondence.profile.address", "Address")} value={addressRaw} />
            <DetailRow label={tr("ui.preferred_language", "Preferred language")} value={titleCase(preferredLanguageRaw)} />
            <DetailRow label={tr("profile.memberSince", "Member since")} value={memberSince} />
          </div>
          <button
            type="button"
            className="dp-row-btn dp-detail-edit"
            onClick={() => handleMenuAction("/driver/profile/edit?section=account")}
          >
            <span className="dp-row-icon"><Icon name="edit" size="18px" /></span>
            <span className="dp-row-text">
              <strong>{tr("ui.edit_account_details", "Edit account details")}</strong>
              <small>{tr("ui.update_your_name_phone_and_email", "Update your name, phone and email")}</small>
            </span>
            <span className="dp-row-arrow">›</span>
          </button>
        </section>}

        {/* Vehicle Summary */}
        {view === "vehicle" && <section className="dp-section-card dp-vehicle-card" aria-label={tr("ui.vehicle_summary", "Vehicle summary")}>
          <div className="dp-section-header dp-vehicle-card__header">
            <div className="dp-vehicle-card__title-group">
              <span className="dp-vehicle-card__icon" aria-hidden="true"><Icon name="vehicle" size="20px" /></span>
              <h3 className="dp-section-title">{tr("driverMenu.vehicle", "Vehicle")}</h3>
            </div>
            <div className="dp-vehicle-card__badges">
              {vehicleVerifiedMeta && (
                <StatusChip intent={vehicleVerifiedMeta.intent} dot>
                  {vehicleVerifiedMeta.label}
                </StatusChip>
              )}
              <button
                type="button"
                className="dp-vehicle-card__edit"
                onClick={() => handleMenuAction("/driver/profile/edit?section=vehicle")}
                aria-label={tr("ui.edit_vehicle_details", "Edit vehicle details")}
              >{tr("broadcast.edit", "Edit")}</button>
            </div>
          </div>

          <div className="dp-vehicle-identity">
            {vehicleName ? (
              <h4 className="dp-vehicle-identity__name">{vehicleName}</h4>
            ) : hasVehicle ? (
              <h4 className="dp-vehicle-identity__name">{tr("ui.vehicle_details", "Vehicle details")}</h4>
            ) : (
              <h4 className="dp-vehicle-identity__name dp-vehicle-identity__name--empty">{tr("ui.no_vehicle_on_file", "No vehicle on file")}</h4>
            )}

            {vehiclePlateRaw && !isPlaceholderDisplayValue(vehiclePlateRaw) && (
              <div className="dp-vehicle-identity__meta" aria-label={tr("ui.vehicle_plate_number", "Vehicle plate number")}>
                <span className="dp-plate-badge">{vehiclePlateRaw}</span>
              </div>
            )}
          </div>

          {hasVehicle ? (
            <div className="dp-detail-list" role="list">
              <DetailRow label={tr("ui.make", "Make")} value={vehicleMakeRaw} />
              <DetailRow label={tr("ui.model", "Model")} value={vehicleModelRaw} />
              <DetailRow label={tr("ui.color", "Color")} value={titleCase(vehicleColorRaw)} />
              <DetailRow label={tr("ui.year", "Year")} value={vehicleYearRaw} />
              <DetailRow label={tr("cityManagement.category", "Category")} value={titleCase(vehicleCategoryRaw)} />
              <DetailRow label={tr("geo.suggestKind", "Type")} value={titleCase(vehicleTypeRaw)} />
              <DetailRow label={tr("profile.plateNumber", "Plate number")} value={vehiclePlateRaw} />
            </div>
          ) : (
            <p className="dp-vehicle-empty">{tr("ui.add_your_vehicle_details_to_go_online", "Add your vehicle details to go online.")}</p>
          )}

          <button
            type="button"
            className="dp-row-btn dp-detail-edit"
            onClick={() => handleMenuAction("/driver/documents")}
          >
            <span className="dp-row-icon" aria-hidden="true"><Icon name="documents" size="18px" /></span>
            <span className="dp-row-text">
              <strong>{tr("ui.vehicle_documents", "Vehicle documents")}</strong>
              <small>{tr("ui.managed_in_my_documents", "Managed in My Documents")}</small>
            </span>
            <span className="dp-row-arrow">›</span>
          </button>
        </section>}

        {/* Profile quick links — keeps the three profile sections one tap away */}
        {view === "profile" && (
          <section className="dp-section-card" aria-label={tr("ui.profile_sections", "Profile sections")}>
            <h3 className="dp-section-title">{tr("settings.manage", "Manage")}</h3>
            <button type="button" className="dp-row-btn" onClick={() => handleMenuAction("/driver/account")}>
              <span className="dp-row-icon"><Icon name="idCard" size="18px" /></span>
              <span className="dp-row-text">
                <strong>{tr("driverMenu.accountInfo", "Account Information")}</strong>
                <small>{tr("ui.name_phone_and_account_details", "Name, phone and account details")}</small>
              </span>
              <span className="dp-row-arrow">›</span>
            </button>
            <button type="button" className="dp-row-btn" onClick={() => handleMenuAction("/driver/vehicle")}>
              <span className="dp-row-icon"><Icon name="vehicle" size="18px" /></span>
              <span className="dp-row-text">
                <strong>{tr("driverMenu.vehicleInfo", "Vehicle Information")}</strong>
                <small>{tr("ui.car_make_model_and_plate", "Car make, model and plate")}</small>
              </span>
              <span className="dp-row-arrow">›</span>
            </button>
            <button type="button" className="dp-row-btn" onClick={() => handleMenuAction("/driver/documents")}>
              <span className="dp-row-icon"><Icon name="documents" size="18px" /></span>
              <span className="dp-row-text">
                <strong>{tr("driverMenu.myDocuments", "My Documents")}</strong>
                <small>{tr("ui.license_insurance_registration", "License, insurance, registration")}</small>
              </span>
              <span className="dp-row-arrow">›</span>
            </button>
          </section>
        )}

        {/* Trusted Contacts */}
        {view === "account" && <section className="dp-section-card">
          <TrustedContactsSection compact />
        </section>}

        {/* Settings Section */}
        {view === "account" && <section className="dp-section-card">
          <h3 className="dp-section-title">Account &amp; security settings</h3>
          <div className="dp-settings-rows">
            <button type="button" className="dp-row-btn" onClick={() => handleMenuAction("/driver/profile/edit?section=account")}>
              <span className="dp-row-icon"><Icon name="settings" size="18px" /></span>
              <span className="dp-row-text">
                <strong>{tr("settings.accountSettings", "Account settings")}</strong>
                <small>{tr("ui.edit_your_account_details", "Edit your account details")}</small>
              </span>
              <span className="dp-row-arrow">›</span>
            </button>
            <button type="button" className="dp-row-btn" onClick={() => handleMenuAction("/settings")}>
              <span className="dp-row-icon"><Icon name="language" size="18px" /></span>
              <span className="dp-row-text">
                <strong>{tr("settings.language", "Language")}</strong>
                <small>{tr("ui.app_language_preferences", "App language preferences")}</small>
              </span>
              <span className="dp-row-arrow">›</span>
            </button>
            <button type="button" className="dp-row-btn" onClick={() => handleMenuAction("/settings")}>
              <span className="dp-row-icon"><Icon name="notifications" size="18px" /></span>
              <span className="dp-row-text">
                <strong>{tr("settings.notifications", "Notifications")}</strong>
                <small>{tr("ui.push_and_in_app_notifications", "Push and in-app notifications")}</small>
              </span>
              <span className="dp-row-arrow">›</span>
            </button>
            <button type="button" className="dp-row-btn" onClick={() => handleMenuAction("/settings")}>
              <span className="dp-row-icon"><Icon name="lock" size="18px" /></span>
              <span className="dp-row-text">
                <strong>{tr("ui.security", "Security")}</strong>
                <small>{tr("ui.password_and_2fa_settings", "Password and 2FA settings")}</small>
              </span>
              <span className="dp-row-arrow">›</span>
            </button>
          </div>
        </section>}

        {view === "profile" ? <SuggestPlaceForm sourceApp="driver" disclosure /> : null}

        {/* Logout */}
        {view !== "vehicle" && <button
          type="button"
          className="dp-logout-btn"
          onClick={() => setLogoutOpen(true)}
          aria-haspopup="dialog"
        >
          <Icon name="logout" size="18px" />{tr("settings.logout", "Logout")}</button>}
      </div>

      <ConfirmationDialog
        open={logoutOpen}
        danger
        title={tr("driverMenu.logoutTitle", "Log out?")}
        confirmLabel={loggingOut ? "Logging out…" : "Log out"}
        cancelLabel="Cancel"
        onConfirm={confirmLogout}
        onCancel={() => setLogoutOpen(false)}
      >
        You&apos;ll need to sign in again to access your driver account on this device.
      </ConfirmationDialog>

      {/* Bottom Navigation */}
      <nav className="dp-bottom-nav">
        <button type="button" className="dp-nav-tab" onClick={() => handleMenuAction("/driver")}>
          <span className="dp-nav-icon"><Icon name="home" size="20px" /></span>
          <span className="dp-nav-label">{tr("common.home", "Home")}</span>
        </button>
        <button type="button" className="dp-nav-tab" onClick={() => handleMenuAction("/driver/history")}>
          <span className="dp-nav-icon"><Icon name="trips" size="20px" /></span>
          <span className="dp-nav-label">{tr("ui.rides", "Rides")}</span>
        </button>
        <button type="button" className="dp-nav-tab" onClick={() => handleMenuAction("/driver")}>
          <span className="dp-nav-icon"><Icon name="home" size="20px" /></span>
          <span className="dp-nav-label">{isOnline ? tr("ui.online", "ONLINE") : tr("ui.offline", "OFFLINE")}</span>
        </button>
        <button type="button" className="dp-nav-tab" onClick={() => handleMenuAction("/driver/earnings")}>
          <span className="dp-nav-icon"><Icon name="earnings" size="20px" /></span>
          <span className="dp-nav-label">{tr("dashboard.earnings", "Earnings")}</span>
        </button>
        <button type="button" className="dp-nav-tab dp-nav-tab--active" aria-current="page">
          <span className="dp-nav-icon" aria-hidden="true"><Icon name="profile" size="20px" /></span>
          <span className="dp-nav-label">{tr("settings.profile", "Profile")}</span>
        </button>
      </nav>
    </main>
  );
}

function DetailRow({ label, value }) {
  const text = String(value ?? "").trim();
  if (!text || isPlaceholderDisplayValue(text)) return null;
  return (
    <div className="dp-detail-row" role="listitem">
      <span className="dp-detail-label">{label}</span>
      <span className="dp-detail-value">{text}</span>
    </div>
  );
}

