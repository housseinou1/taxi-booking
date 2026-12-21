import React from "react";
import { useTranslation } from "react-i18next";
import Icon from "../../design-system/components/Icon";
import MauritaniaFlag from "../../admin/employees/MauritaniaFlag";
import { getVerificationKey } from "../utils/riderProfileSettingsApi";
import "./RiderHamburgerMenu.css";

const MENU_SECTIONS = [
  {
    titleKey: "riderMenu.myRides",
    items: [
      { icon: "trips", labelKey: "riderMenu.book", action: "book" },
      { icon: "history", labelKey: "riderMenu.history", path: "/rider-history" },
      { icon: "home", labelKey: "riderMenu.saved", path: "/saved-places" },
    ],
  },
  {
    titleKey: "riderMenu.myDeliveries",
    items: [
      { icon: "delivery", labelKey: "riderMenu.orderDelivery", path: "/delivery?intent=order" },
      { icon: "trips", labelKey: "riderMenu.trackDelivery", path: "/delivery?intent=track" },
      { icon: "history", labelKey: "riderMenu.deliveryHistory", path: "/delivery?intent=history" },
    ],
  },
  {
    titleKey: "riderMenu.myAccount",
    items: [
      { icon: "profile", labelKey: "riderMenu.personal", path: "/rider-profile" },
      { icon: "wallet", labelKey: "riderMenu.payments", path: "/wallet" },
      { icon: "settings", labelKey: "riderMenu.settings", path: "/settings" },
      {
        icon: "logout",
        labelKey: "riderMenu.deleteAccount",
        href: "https://yalataxi.live/account-deletion/",
        danger: true,
      },
    ],
  },
  {
    titleKey: "riderMenu.inviteSection",
    items: [
      { icon: "earnings", labelKey: "riderMenu.invite", path: "/invite" },
    ],
  },
  {
    titleKey: "riderMenu.servicesSection",
    items: [
      { icon: "delivery", labelKey: "riderMenu.services", path: "/services" },
    ],
  },
  {
    titleKey: "riderMenu.helpSection",
    items: [
      { icon: "support", labelKey: "riderMenu.support", path: "/support" },
      { icon: "emergency", labelKey: "riderMenu.safety", path: "/safety" },
      { icon: "documents", labelKey: "riderMenu.privacy", path: "/privacy" },
      { icon: "logout", labelKey: "riderMenu.logout", action: "logout", danger: true },
    ],
  },
];

export default function RiderHamburgerMenu({
  isOpen,
  onClose,
  riderProfile = {},
  onNavigate,
  onBookRide,
  onLogout,
}) {
  const { t } = useTranslation();
  const firstName = riderProfile.first_name || "";
  const lastName = riderProfile.last_name || "";
  const fullName = riderProfile.full_name || `${firstName} ${lastName}`.trim() || t("common.rider", "YALA Rider");
  const initials = fullName
    .split(" ")
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part.charAt(0).toUpperCase())
    .join("");
  const photo = riderProfile.profile_picture || riderProfile.photo || "";
  const statusKey = getVerificationKey(riderProfile);

  const handleItemClick = (item) => {
    if (item.action === "logout") {
      onLogout?.();
    } else if (item.action === "book") {
      onBookRide?.();
    } else if (item.href) {
      window.open(item.href, "_blank", "noopener,noreferrer");
    } else if (item.path) {
      onNavigate?.(item.path);
    }
    onClose?.();
  };

  const handleItemKeyDown = (event, item) => {
    if (event.key !== "Enter" && event.key !== " ") return;
    event.preventDefault();
    handleItemClick(item);
  };

  return (
    <div
      className={`hamburger-menu rider-menu ${isOpen ? "hamburger-menu--open" : "hamburger-menu--closed"}`}
      aria-hidden={!isOpen}
    >
      <div
        className="hamburger-menu__backdrop"
        onClick={onClose}
        aria-label={t("riderMenu.close", "Close menu")}
      />

      <nav className="hamburger-menu__drawer" role="navigation" aria-label={t("riderMenu.label", "Rider menu")}>
        <div className="hamburger-menu__header">
          {photo ? (
            <img src={photo} alt="" className="hamburger-menu__avatar" />
          ) : (
            <div className="hamburger-menu__avatar-placeholder" aria-hidden="true">
              {initials || "YR"}
            </div>
          )}
          <div className="hamburger-menu__profile-info">
            <h2 className="hamburger-menu__name">
              {fullName}
              <span aria-hidden="true" className="hamburger-menu__flag-wrap">
                <MauritaniaFlag className="hamburger-menu__flag" title={t("riderMenu.flag", "Mauritania")} />
              </span>
            </h2>
            <p className={`hamburger-menu__status hamburger-menu__status--${statusKey}`}>
              {t(`riderMenu.status.${statusKey}`)}
            </p>
          </div>
          <button
            className="hamburger-menu__close"
            onClick={onClose}
            aria-label={t("riderMenu.close", "Close menu")}
            type="button"
          >
            <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
              <path fill="currentColor" d="M18.3 5.71a1 1 0 00-1.41 0L12 10.59 7.11 5.7A1 1 0 005.7 7.11L10.59 12 5.7 16.89a1 1 0 101.41 1.41L12 13.41l4.89 4.89a1 1 0 001.41-1.41L13.41 12l4.89-4.89a1 1 0 000-1.4z" />
            </svg>
          </button>
        </div>

        {MENU_SECTIONS.map((section) => (
          <div key={section.titleKey}>
            <p className="hamburger-menu__section">{t(section.titleKey)}</p>
            <ul className="hamburger-menu__items">
              {section.items.map((item) => (
                <li key={item.labelKey}>
                  <button
                    type="button"
                    className={`hamburger-menu__item ${item.danger ? "hamburger-menu__item--danger" : ""}`}
                    onClick={() => handleItemClick(item)}
                    onKeyDown={(event) => handleItemKeyDown(event, item)}
                  >
                    <span className="hamburger-menu__item-icon" aria-hidden="true">
                      <Icon name={item.icon} size="18px" />
                    </span>
                    <span className="hamburger-menu__item-label">{t(item.labelKey)}</span>
                  </button>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </nav>
    </div>
  );
}
