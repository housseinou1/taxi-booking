import React, { useState } from "react";
import { useTranslation } from "react-i18next";
import Icon from "../../design-system/components/Icon";
import MauritaniaFlag from "../../admin/employees/MauritaniaFlag";
import DriverAvatar from "./DriverAvatar";
import DriverLevelBadge from "./DriverLevelBadge";
import { AVAILABILITY_LABELS } from "../utils/availabilityLabels";
import "./DriverAvatar.css";
import "./HamburgerMenu.css";

const MENU_SECTIONS = [
  {
    titleKey: "driverMenu.account",
    items: [
      { id: "account", icon: "idCard", labelKey: "driverMenu.accountInfo", path: "/driver/account" },
      { id: "city", icon: "navigation", labelKey: "driverMenu.city", path: "/driver/profile/edit?section=account" },
      { id: "settings", icon: "settings", labelKey: "driverMenu.settings", path: "/settings" },
    ],
  },
  {
    titleKey: "driverMenu.vehicle",
    items: [
      { id: "vehicle", icon: "vehicle", labelKey: "driverMenu.vehicleInfo", path: "/driver/vehicle" },
    ],
  },
  {
    titleKey: "driverMenu.documents",
    items: [
      { id: "documents", icon: "documents", labelKey: "driverMenu.myDocuments", path: "/driver/documents" },
    ],
  },
  {
    titleKey: "driverMenu.work",
    items: [
      { id: "history", icon: "trips", labelKey: "driverMenu.history", path: "/driver/history" },
      { id: "code", icon: "qrCode", labelKey: "driverMenu.code", path: "/driver/code" },
      { id: "level", icon: "star", labelKey: "driverMenu.level", path: "/driver/achievements" },
    ],
  },
  {
    titleKey: "driverMenu.money",
    items: [
      { id: "earnings", icon: "earnings", labelKey: "driverMenu.earnings", path: "/driver/earnings" },
      { id: "performance", icon: "trips", labelKey: "driverMenu.performance", path: "/driver/earnings?view=performance" },
      { id: "wallet", icon: "wallet", labelKey: "driverMenu.wallet", path: "/driver/wallet" },
    ],
  },
  {
    titleKey: "driverMenu.inviteSection",
    items: [
      { id: "invite", icon: "gift", labelKey: "driverMenu.invite", path: "/invite" },
    ],
  },
  {
    titleKey: "driverMenu.help",
    items: [
      { id: "notifications", icon: "notifications", labelKey: "driverMenu.notifications", path: "/driver/notifications" },
      { id: "support", icon: "support", labelKey: "driverMenu.support", path: "/driver/support" },
      { id: "logout", icon: "logout", labelKey: "driverMenu.logout", path: null, danger: true },
    ],
  },
];

function verificationKey(status) {
  if (status === "approved") return "verified";
  if (status === "rejected") return "actionRequired";
  return "pending";
}

export default function HamburgerMenu({
  isOpen,
  onClose,
  driverProfile = {},
  onNavigate,
  onLogout,
  onGoOffline,
}) {
  const { t } = useTranslation();
  const {
    first_name = "",
    last_name = "",
    profile_picture,
    level = "bronze",
    points = 0,
    nextLevelPoints = 2000,
    rating = 0,
    is_online = false,
    status = "",
    documents_alert = false,
    documents_alert_level = null,
    payment_alert = false,
    account_alert = false,
  } = driverProfile;

  const fullName = `${first_name} ${last_name}`.trim() || t("common.driver", "YALA Driver");
  const documentsAlertLevel = documents_alert_level || (documents_alert ? "error" : null);

  const getItemAlertLevel = (item) => {
    if (item.id === "documents") return documentsAlertLevel;
    if (item.id === "wallet" || item.id === "earnings") return payment_alert ? "error" : null;
    if (item.id === "account" || item.id === "settings") return account_alert ? "error" : null;
    return null;
  };

  const [showLogoutConfirm, setShowLogoutConfirm] = useState(false);

  const handleItemClick = (item) => {
    if (item.id === "logout") {
      setShowLogoutConfirm(true);
      return;
    }
    if (item.path) onNavigate?.(item.path);
    onClose?.();
  };

  return (
    <div className={`hm ${isOpen ? "hm--open" : "hm--closed"}`} aria-hidden={!isOpen}>
      <div className="hm-backdrop" onClick={onClose} aria-label={t("driverMenu.close", "Close menu")} />

      <nav className="hm-drawer" role="navigation" aria-label={t("driverMenu.label", "Driver menu")}>
        {is_online ? (
          <button
            type="button"
            className="hm-offline"
            onClick={() => {
              onClose?.();
              onGoOffline?.();
            }}
          >
            {AVAILABILITY_LABELS.goOffline}
          </button>
        ) : null}
        <header className="hm-header">
          <button className="hm-close" onClick={onClose} aria-label={t("driverMenu.close", "Close menu")} type="button">
            <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
              <path fill="currentColor" d="M18.3 5.71a1 1 0 00-1.41 0L12 10.59 7.11 5.7A1 1 0 005.7 7.11L10.59 12 5.7 16.89a1 1 0 101.41 1.41L12 13.41l4.89 4.89a1 1 0 001.41-1.41L13.41 12l4.89-4.89a1 1 0 000-1.4z" />
            </svg>
          </button>
          <div className="hm-profile">
            <DriverAvatar
              src={profile_picture}
              name={fullName}
              isOnline={is_online}
              wrapperClassName="hm-avatar-wrap"
              ringClassName="hm-avatar"
              imageClassName="driver-avatar__image"
              initialsClassName="hm-avatar hm-avatar--fallback"
              dotClassName="hm-avatar-dot"
            />
            <div className="hm-profile-info">
              <div className="hm-name-row">
                <h2 className="hm-name">{fullName}</h2>
                <MauritaniaFlag className="hm-flag" title={t("driverMenu.flag", "Mauritania")} />
              </div>
              <p className={`hm-verify hm-verify--${verificationKey(status)}`}>
                {t(`riderMenu.status.${verificationKey(status)}`)}
              </p>
              <div className="hm-meta">
                <span className="hm-level-badge">{level}</span>
                {rating > 0 ? <span className="hm-rating">{Number(rating).toFixed(1)}</span> : null}
              </div>
              <span className={`hm-status ${is_online ? "online" : ""}`}>
                <span className="hm-status-dot" aria-hidden="true" />
                {is_online ? AVAILABILITY_LABELS.online : AVAILABILITY_LABELS.offline}
              </span>
            </div>
          </div>
        </header>

        <section className="hm-progress">
          <DriverLevelBadge level={level} points={points} nextLevelPoints={nextLevelPoints} />
        </section>

        {MENU_SECTIONS.map((section) => (
          <div key={section.titleKey}>
            <p className="hm-section">{t(section.titleKey)}</p>
            <ul className="hm-items">
              {section.items.map((item) => (
                <li key={item.id}>
                  <button
                    type="button"
                    className={`hm-item${item.danger ? " hm-item--danger" : ""}`}
                    onClick={() => handleItemClick(item)}
                  >
                    <span className="hm-item-icon" aria-hidden="true">
                      <Icon name={item.icon} size="18px" />
                    </span>
                    <span className="hm-item-text">
                      <strong>{t(item.labelKey)}</strong>
                    </span>
                    {getItemAlertLevel(item) ? (
                      <span className={`hm-item-alert hm-item-alert--${getItemAlertLevel(item)}`} />
                    ) : null}
                  </button>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </nav>

      {showLogoutConfirm ? (
        <div className="hm-logout-overlay" role="presentation">
          <div className="hm-logout-backdrop" onClick={() => setShowLogoutConfirm(false)} />
          <div className="hm-logout-dialog" role="alertdialog" aria-modal="true" aria-labelledby="hm-logout-title">
            <h3 id="hm-logout-title" className="hm-logout-title">{t("driverMenu.logoutTitle", "Log out?")}</h3>
            <div className="hm-logout-actions">
              <button type="button" className="hm-logout-btn hm-logout-btn--cancel" onClick={() => setShowLogoutConfirm(false)}>
                {t("driverMenu.cancel", "Cancel")}
              </button>
              <button
                type="button"
                className="hm-logout-btn hm-logout-btn--confirm"
                onClick={() => {
                  setShowLogoutConfirm(false);
                  onClose?.();
                  onLogout?.();
                }}
              >
                {t("driverMenu.logout", "Log out")}
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
