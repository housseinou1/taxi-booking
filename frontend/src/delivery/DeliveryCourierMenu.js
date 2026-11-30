import React from "react";

import { resetAuthRedirectFlag } from "../auth/authenticatedApi";
import { useCourierMenuData } from "./useCourierMenuData";
import "./delivery-courier-profile.css";

const MENU_SECTIONS = [
  {
    title: "Account",
    items: [
      { icon: "👤", label: "Courier Profile", path: "/delivery/account" },
      { icon: "🪪", label: "Personal Information", path: "/delivery/profile/edit" },
      {
        icon: "�",
        label: "Courier Documents",
        path: "/delivery/documents",
        badgeKey: "documents",
      },
      { icon: "�", label: "Delivery Vehicle Information", path: "/delivery/vehicle-setup" },
      { icon: "📍", label: "Working City", path: "/delivery/profile/edit" },
      { icon: "🔢", label: "Courier Code", path: "/delivery/account#courier-code" },
      { icon: "🛵", label: "Delivery Type", path: "/delivery/account#delivery-type" },
    ],
  },
  {
    title: "Work",
    items: [
      { icon: "💰", label: "Earnings & Wallet", path: "/delivery/earnings" },
      { icon: "👛", label: "Wallet", path: "/delivery/wallet" },
      { icon: "🏦", label: "Payment / Withdrawals", path: "/delivery/bank" },
      { icon: "📦", label: "Delivery History", path: "/delivery/history" },
      { icon: "🔔", label: "Notifications", action: "notifications" },
    ],
  },
  {
    title: "Support & settings",
    items: [
      { icon: "💬", label: "Help & Support", path: "/delivery/support" },
      { icon: "🆘", label: "Safety / SOS", path: "/delivery/support" },
      { icon: "⚙️", label: "Account Settings", path: "/delivery/settings" },
    ],
  },
];

function courierLogout() {
  resetAuthRedirectFlag();
  ["access", "refresh", "user", "selectedRideId", "needs_payment_setup", "needs_vehicle_setup"]
    .forEach((key) => localStorage.removeItem(key));
  window.location.replace("/login?next=/delivery/courier");
}

export default function DeliveryCourierMenu({
  open,
  onClose,
  onOpenNotifications,
  notificationCount = 0,
}) {
  const { profile, documentAlertCount, loading } = useCourierMenuData(open);
  const currentPath = (window.location.pathname || "").replace(/\/+$/, "") || "/";

  if (!open) return null;

  const navigate = (path) => {
    onClose();
    window.history.pushState(null, "", path);
    window.dispatchEvent(new PopStateEvent("popstate"));
  };

  const handleItemClick = (item) => {
    if (item.action === "notifications") {
      onOpenNotifications?.();
      return;
    }
    navigate(item.path);
  };

  const initials = (profile?.fullName || "C")
    .split(" ")
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part.charAt(0).toUpperCase())
    .join("");

  return (
    <>
      <button type="button" className="delivery-uber__menu-scrim" aria-label="Close menu" onClick={onClose} />
      <aside className="delivery-uber__menu delivery-uber__menu--courier-dark" aria-label="Courier menu">
        <header className="delivery-uber__menu-brand">
          <img src="/yala-delivery-logo.png" alt="Yala Delivery" className="delivery-uber__menu-logo" />
          <strong>YALA DELIVERY</strong>
          <span>Courier menu</span>
        </header>

        <header className="delivery-uber__menu-profile">
          <div className="delivery-uber__menu-avatar" aria-hidden>
            {profile?.photoUrl ? (
              <img src={profile.photoUrl} alt="" />
            ) : (
              <span>{initials || "C"}</span>
            )}
          </div>
          <div className="delivery-uber__menu-profile-body">
            <strong>{loading && !profile ? "Loading..." : profile?.fullName || "Courier"}</strong>
            <span className="delivery-uber__menu-profile-meta">Professional delivery courier account</span>
            <span
              className={`delivery-uber__menu-status ${
                profile?.online ? "is-online" : "is-offline"
              }`}
            >
              {profile?.online ? "Online" : "Offline"}
            </span>
          </div>
        </header>

        {profile?.courierTypeLabel ? (
          <div className="delivery-uber__menu-level-card">
            <strong>{profile.courierTypeLabel}</strong>
            <small>{profile.completedDeliveries || 0} completed deliveries</small>
            <small>{profile.courierId || "Yala Delivery courier"}</small>
          </div>
        ) : null}

        <nav className="delivery-uber__menu-nav">
          {MENU_SECTIONS.map((section) => (
            <div key={section.title} className="delivery-uber__menu-section">
              <span className="delivery-uber__menu-subtitle">{section.title}</span>
              {section.items.map((item) => {
            const badgeCount =
              item.action === "notifications"
                ? notificationCount
                : item.badgeKey === "documents"
                  ? documentAlertCount
                  : 0;
            const isActive =
              item.path &&
              (currentPath === item.path ||
                (item.path.startsWith("/delivery/account") && currentPath === "/delivery/account"));

            return (
              <button
                key={`${item.label}-${item.path || item.action || "item"}`}
                type="button"
                className={`delivery-uber__menu-item ${isActive ? "is-active" : ""}`}
                onClick={() => handleItemClick(item)}
              >
                <span className="delivery-uber__menu-item-icon">{item.icon}</span>
                <span className="delivery-uber__menu-item-label">{item.label}</span>
                {badgeCount > 0 ? (
                  <span className="delivery-uber__menu-badge" aria-label={`${badgeCount} document alerts`}>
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
          <button type="button" className="delivery-uber__menu-signout" onClick={courierLogout}>
            Logout
          </button>
        </footer>
      </aside>
    </>
  );
}
