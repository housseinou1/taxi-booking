import React from "react";
import { useTranslation } from "react-i18next";

import { resetAuthRedirectFlag } from "../auth/authenticatedApi";
import { stopBackgroundLocationTracking } from "../native/location";
import Icon from "../design-system/components/Icon";
import MauritaniaFlag from "../admin/employees/MauritaniaFlag";
import { useCourierMenuData } from "./useCourierMenuData";
import { AVAILABILITY_LABELS } from "../driver/utils/availabilityLabels";
import "./delivery-courier-profile.css";

const MENU_SECTIONS = [
  {
    titleKey: "deliveryMenu.account",
    items: [
      { id: "profile", icon: "profile", labelKey: "deliveryMenu.profile", path: "/delivery/account" },
      { id: "settings", icon: "settings", labelKey: "deliveryMenu.settings", path: "/delivery/settings" },
    ],
  },
  {
    titleKey: "deliveryMenu.vehicle",
    items: [
      { id: "type", icon: "vehicle", labelKey: "deliveryMenu.type", path: "/delivery/account#delivery-type" },
    ],
  },
  {
    titleKey: "deliveryMenu.documents",
    items: [
      { id: "documents", icon: "documents", labelKey: "deliveryMenu.documents", path: "/delivery/documents", badgeKey: "documents" },
    ],
  },
  {
    titleKey: "deliveryMenu.work",
    items: [
      { id: "manage", icon: "delivery", labelKey: "deliveryMenu.manage", action: "manage" },
      { id: "history", icon: "delivery", labelKey: "deliveryMenu.history", path: "/delivery/history" },
      { id: "code", icon: "documents", labelKey: "deliveryMenu.code", path: "/delivery/account#courier-code" },
    ],
  },
  {
    titleKey: "deliveryMenu.money",
    items: [
      { id: "earnings", icon: "earnings", labelKey: "deliveryMenu.earnings", path: "/delivery/earnings" },
      { id: "wallet", icon: "wallet", labelKey: "deliveryMenu.wallet", path: "/delivery/wallet" },
      { id: "payouts", icon: "wallet", labelKey: "deliveryMenu.payouts", path: "/delivery/bank" },
    ],
  },
  {
    titleKey: "deliveryMenu.inviteSection",
    items: [
      { id: "invite", icon: "earnings", labelKey: "deliveryMenu.invite", path: "/invite" },
    ],
  },
  {
    titleKey: "deliveryMenu.help",
    items: [
      { id: "notifications", icon: "notifications", labelKey: "deliveryMenu.notifications", action: "notifications" },
      { id: "support", icon: "support", labelKey: "deliveryMenu.support", path: "/delivery/support" },
    ],
  },
];

function statusKey(accountStatus) {
  if (accountStatus === "verified") return "verified";
  if (accountStatus === "rejected" || accountStatus === "suspended" || accountStatus === "expired_documents") {
    return "actionRequired";
  }
  return "pending";
}

function courierLogout() {
  resetAuthRedirectFlag();
  stopBackgroundLocationTracking().catch(() => {});
  ["access", "refresh", "user", "selectedRideId", "needs_payment_setup", "needs_vehicle_setup"]
    .forEach((key) => localStorage.removeItem(key));
  window.location.replace("/login?next=/delivery/courier");
}

export default function DeliveryCourierMenu({
  open,
  online = false,
  onClose,
  onGoOffline,
  onOpenNotifications,
  onOpenManagement,
  notificationCount = 0,
}) {
  const { t } = useTranslation();
  const { profile, documentAlertCount, loading } = useCourierMenuData(open);
  const currentPath = (window.location.pathname || "").replace(/\/+$/, "") || "/";

  if (!open) return null;

  const navigate = (path) => {
    onClose();
    window.history.pushState(null, "", path);
    window.dispatchEvent(new PopStateEvent("popstate"));
  };

  const initials = (profile?.fullName || "C")
    .split(" ")
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part.charAt(0).toUpperCase())
    .join("");
  const verification = statusKey(profile?.accountStatus);

  return (
    <>
      <button type="button" className="delivery-uber__menu-scrim" aria-label={t("deliveryMenu.close", "Close menu")} onClick={onClose} />
      <aside className="delivery-uber__menu delivery-uber__menu--national" aria-label={t("deliveryMenu.label", "Courier menu")}>
        <header className="delivery-uber__menu-profile">
          <div className="delivery-uber__menu-avatar" aria-hidden="true">
            {profile?.photoUrl ? <img src={profile.photoUrl} alt="" /> : <span>{initials || "C"}</span>}
          </div>
          <div className="delivery-uber__menu-profile-body">
            <strong>
              {loading && !profile ? t("deliveryMenu.loading", "Loading") : profile?.fullName || t("deliveryMenu.courier", "Courier")}
              <MauritaniaFlag className="delivery-uber__menu-flag" title={t("deliveryMenu.flag", "Mauritania")} />
            </strong>
            <span className={`delivery-uber__menu-verify delivery-uber__menu-verify--${verification}`}>
              {t(`riderMenu.status.${verification}`)}
            </span>
            <span className={`delivery-uber__menu-status ${(online || profile?.online) ? "is-online" : "is-offline"}`}>
              {(online || profile?.online) ? AVAILABILITY_LABELS.online : AVAILABILITY_LABELS.offline}
            </span>
          </div>
        </header>

        <nav className="delivery-uber__menu-nav">
          {MENU_SECTIONS.map((section) => (
            <div key={section.titleKey}>
              <span className="delivery-uber__menu-subtitle">{t(section.titleKey)}</span>
              {section.items.map((item) => {
                const badgeCount = item.action === "notifications"
                  ? notificationCount
                  : item.badgeKey === "documents"
                    ? documentAlertCount
                    : 0;
                const isActive = item.path && currentPath === item.path.split("#")[0];
                return (
                  <button
                    key={item.id}
                    type="button"
                    className={`delivery-uber__menu-item ${isActive ? "is-active" : ""}`}
                    onClick={() => {
                      if (item.action === "notifications") {
                        onOpenNotifications?.();
                        return;
                      }
                      if (item.action === "manage") {
                        onOpenManagement?.();
                        return;
                      }
                      navigate(item.path);
                    }}
                  >
                    <span className="delivery-uber__menu-item-icon" aria-hidden="true">
                      <Icon name={item.icon} size="18px" />
                    </span>
                    <span className="delivery-uber__menu-item-label">{t(item.labelKey)}</span>
                    {badgeCount > 0 ? (
                      <span className="delivery-uber__menu-badge" aria-label={`${badgeCount}`}>
                        {badgeCount}
                      </span>
                    ) : null}
                  </button>
                );
              })}
            </div>
          ))}
        </nav>

        <footer className="delivery-uber__menu-footer">
          {(online || profile?.online) ? (
            <button
              type="button"
              className="delivery-uber__menu-offline"
              onClick={() => {
                onClose?.();
                onGoOffline?.();
              }}
            >
              {AVAILABILITY_LABELS.goOffline}
            </button>
          ) : null}
          <button type="button" className="delivery-uber__menu-signout" onClick={courierLogout}>
            {t("deliveryMenu.logout", "Log out")}
          </button>
        </footer>
      </aside>
    </>
  );
}
