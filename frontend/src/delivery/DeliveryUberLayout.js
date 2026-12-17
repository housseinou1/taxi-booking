import React, { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";

import NotificationCenter from "../components/NotificationCenter";
import DeliveryCourierMenu from "./DeliveryCourierMenu";
import DeliveryMapBackdrop from "./DeliveryMapBackdrop";
import CourierBottomNav from "./components/CourierBottomNav";
import GoOnlineButton from "../driver/components/GoOnlineButton";
import { CoinsIcon, LocateIcon } from "../driver/components/AvailabilityIcons";
import { formatDailyEarnings } from "../driver/utils/earningsDisplay";
import { AVAILABILITY_LABELS } from "../driver/utils/availabilityLabels";
import { initSafeArea } from "../native/safeArea";
import { isDeliveryUberUI } from "../native/platform";
import "./delivery-uber.css";
import "./delivery-premium-ui.css";
import "./delivery-courier-dashboard.css";
import "./delivery-courier-flow.css";
import "./delivery-courier-eats.css";
import "./delivery-mauritania.css";
import "./delivery-instructions.css";
import "./delivery-courier-home.css";

export function DeliveryUberPage({ title, onBack, children }) {
  if (!isDeliveryUberUI()) {
    return <div className="delivery-page">{children}</div>;
  }

  return (
    <div className="delivery-uber-page">
      <header className="delivery-uber-page__header">
        {onBack ? (
          <button type="button" className="delivery-uber__icon-btn" onClick={onBack} aria-label="Back">
            ←
          </button>
        ) : (
          <span className="delivery-uber-page__header-spacer" />
        )}
        <h1>{title}</h1>
      </header>
      <div className="delivery-uber-page__content">{children}</div>
    </div>
  );
}

export function DeliveryCourierShell({
  statusOnline,
  notice,
  error,
  activeDelivery = null,
  incomingOfferActive = false,
  managementPanel = null,
  todayEarnings = null,
  documentAlerts = [],
  onToggleOnline = null,
  onlineToggleLoading = false,
  onlineToggleDisabled = false,
  children,
  showNav = true,
  activeNav = "home",
}) {
  const { t } = useTranslation();
  const [menuOpen, setMenuOpen] = useState(false);
  const [notifyOpen, setNotifyOpen] = useState(false);
  const [notifyCount, setNotifyCount] = useState(0);
  const [mapRecenterToken, setMapRecenterToken] = useState(0);
  const [manageOpen, setManageOpen] = useState(false);

  // The native web view is drawn edge to edge: publish the real safe-area insets once.
  useEffect(() => {
    initSafeArea();
  }, []);

  // Accepting a delivery hands the screen over to the trip panel.
  useEffect(() => {
    if (activeDelivery) setManageOpen(false);
  }, [activeDelivery]);

  // OFFLINE: large GO ONLINE dock. ONLINE: no bottom panel, the map uses the whole screen.
  const showDock = !activeDelivery && !statusOnline && Boolean(onToggleOnline);

  return (
    <main
      className={`delivery-uber delivery-uber--courier delivery-uber--mauritania delivery-uber--eats dch${
        activeDelivery ? " delivery-uber--trip-active" : ""
      }${incomingOfferActive ? " delivery-uber--offer-active" : ""}${
        statusOnline ? " dch--online" : " dch--offline"
      }`}
    >
      <DeliveryMapBackdrop activeDelivery={activeDelivery} recenterToken={mapRecenterToken} />
      <DeliveryCourierMenu
        open={menuOpen}
        online={statusOnline}
        onClose={() => setMenuOpen(false)}
        onGoOffline={() => {
          // Going offline is silent and immediate: no confirmation panel.
          setMenuOpen(false);
          if (statusOnline) onToggleOnline?.();
        }}
        onOpenNotifications={() => {
          setMenuOpen(false);
          setNotifyOpen(true);
        }}
        onOpenManagement={
          managementPanel
            ? () => {
                setMenuOpen(false);
                setManageOpen(true);
              }
            : undefined
        }
        notificationCount={notifyCount}
      />

      <header className="dch-top" aria-label={t("driverHome.topbar", "Top bar")}>
        <div className="dch-bar">
          <button
            type="button"
            className="dch-round-btn"
            onClick={() => setMenuOpen(true)}
            aria-label={t("driverHome.openMenu", "Open menu")}
          >
            <svg width="26" height="26" viewBox="0 0 24 24" fill="none" aria-hidden="true" focusable="false">
              <path d="M4 7h16M4 12h16M4 17h16" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" />
            </svg>
          </button>

          <span className={`dch-pill ${statusOnline ? "is-online" : "is-offline"}`} role="status">
            <span className="dch-pill__dot" aria-hidden="true" />
            {statusOnline ? AVAILABILITY_LABELS.online : AVAILABILITY_LABELS.offline}
          </span>

          <div className="dch-bar__notify">
            <button
              type="button"
              className="dch-round-btn"
              onClick={() => setNotifyOpen(true)}
              aria-label={
                notifyCount > 0
                  ? t("driverHome.openNotificationsWithCount", { count: notifyCount })
                  : t("driverHome.openNotifications")
              }
            >
              <svg width="24" height="24" viewBox="0 0 24 24" fill="none" aria-hidden="true" focusable="false">
                <path
                  d="M6 17h12l-1.6-2.4V10a4.4 4.4 0 0 0-8.8 0v4.6L6 17Zm4.4 2.4a1.8 1.8 0 0 0 3.2 0"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
              {notifyCount > 0 ? (
                <span className="dch-badge" aria-hidden="true">
                  {notifyCount > 9 ? "9+" : notifyCount}
                </span>
              ) : null}
            </button>
          </div>
        </div>

        <button
          type="button"
          className="dch-earnings"
          aria-label={t("driverHome.dailyEarnings")}
          onClick={() => {
            window.location.href = "/delivery/earnings";
          }}
        >
          <span className="dch-earnings__icon" aria-hidden="true">
            <CoinsIcon size={28} />
          </span>
          <span className="dch-earnings__text">
            <strong>{formatDailyEarnings(todayEarnings?.amount)}</strong>
            <span>{t("driverHome.dailyEarnings")}</span>
          </span>
        </button>

        {documentAlerts.length > 0 && !activeDelivery ? (
          <div className="dch-alert" role="alert">
            <p>
              {documentAlerts.map((alert) => alert.label).join(", ")} — {t("driverHome.docsExpired")}
            </p>
            <button
              type="button"
              onClick={() => {
                window.location.href = "/delivery/documents";
              }}
            >
              {t("driverHome.reviewDocuments")}
            </button>
          </div>
        ) : null}
      </header>

      <div className="cce-topbar__notify cce-topbar__notify--menu-anchor dch-notify-anchor">
        <NotificationCenter
          mode="delivery"
          variant="inline"
          hideTrigger
          open={notifyOpen}
          onOpenChange={setNotifyOpen}
          onUnreadCountChange={setNotifyCount}
        />
      </div>

      {notice ? <div className="dch-toast">{notice}</div> : null}
      {error ? <div className="dch-toast dch-toast--error">{error}</div> : null}

      {!activeDelivery ? (
        <button
          type="button"
          className={`dch-gps${showDock ? " has-dock" : ""}`}
          aria-label={t("driverHome.recenterMap")}
          onClick={() => setMapRecenterToken((value) => value + 1)}
        >
          <LocateIcon size={24} />
        </button>
      ) : null}

      {activeDelivery ? (
        <div className="cce-sheet-panel cce-sheet-panel--trip">
          <div className="bottom-sheet bottom-sheet--half bottom-sheet--trip-active">
            <div className="bottom-sheet__handle" aria-hidden>
              <div className="bottom-sheet__handle-bar" />
            </div>
            <div className="bottom-sheet__content cce-sheet__content cce-sheet__content--trip">{children}</div>
          </div>
        </div>
      ) : null}

      {showDock ? (
        <section className="dch-dock" aria-label={t("driverHome.dashboardSheet")}>
          <GoOnlineButton
            isOnline={false}
            variant="delivery"
            loading={onlineToggleLoading}
            disabled={onlineToggleDisabled}
            onToggle={onToggleOnline}
          />
        </section>
      ) : null}

      {manageOpen && managementPanel && !activeDelivery ? (
        <section className="dch-manage" role="dialog" aria-modal="true" aria-label={t("deliveryMenu.manage", "Delivery management")}>
          <header className="dch-manage__bar">
            <button
              type="button"
              className="dch-round-btn"
              onClick={() => setManageOpen(false)}
              aria-label={t("deliveryMenu.manageBack", "Back")}
            >
              <svg width="24" height="24" viewBox="0 0 24 24" fill="none" aria-hidden="true" focusable="false">
                <path d="M15 5l-7 7 7 7" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            </button>
            <h2>{t("deliveryMenu.manage", "Delivery management")}</h2>
          </header>
          <div className="dch-manage__body">{managementPanel}</div>
        </section>
      ) : null}

      {showNav ? <CourierBottomNav activeNav={activeNav} /> : null}
    </main>
  );
}
