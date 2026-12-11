import React, { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";

import NotificationCenter from "../components/NotificationCenter";
import DeliveryCourierMenu from "./DeliveryCourierMenu";
import DeliveryMapBackdrop from "./DeliveryMapBackdrop";
import CourierBottomNav from "./components/CourierBottomNav";
import CourierBottomSheet from "./components/CourierBottomSheet";
import { isDeliveryUberUI } from "../native/platform";
import "./delivery-uber.css";
import "./delivery-premium-ui.css";
import "./delivery-courier-dashboard.css";
import "./delivery-courier-flow.css";
import "./delivery-courier-eats.css";
import "./delivery-mauritania.css";
import "./delivery-instructions.css";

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
  onRefresh,
  activeDelivery = null,
  incomingOfferActive = false,
  earningsLabel = "",
  todayEarnings = null,
  courierStats = null,
  onToggleOnline = null,
  onlineToggleLoading = false,
  onlineToggleDisabled = false,
  children,
  showNav = true,
  activeNav = "home",
  onlineTimeLabel = "0h 0m",
  sheetState = "half",
  onSheetStateChange,
}) {
  const { t } = useTranslation();
  const [menuOpen, setMenuOpen] = useState(false);
  const [notifyOpen, setNotifyOpen] = useState(false);
  const [notifyCount, setNotifyCount] = useState(0);
  const [internalSheet, setInternalSheet] = useState(sheetState);
  const [mapRecenterToken, setMapRecenterToken] = useState(0);

  useEffect(() => {
    setInternalSheet(sheetState);
  }, [sheetState]);

  const handleSheetChange = (next) => {
    setInternalSheet(next);
    onSheetStateChange?.(next);
  };

  const resolvedSheet = onSheetStateChange ? sheetState : internalSheet;

  return (
    <main
      className={`delivery-uber delivery-uber--courier delivery-uber--mauritania delivery-uber--eats${
        activeDelivery ? " delivery-uber--trip-active" : ""
      }${incomingOfferActive ? " delivery-uber--offer-active" : ""}`}
    >
      <DeliveryMapBackdrop activeDelivery={activeDelivery} recenterToken={mapRecenterToken} />
      <DeliveryCourierMenu
        open={menuOpen}
        onClose={() => setMenuOpen(false)}
        onOpenNotifications={() => {
          setMenuOpen(false);
          setNotifyOpen(true);
        }}
        notificationCount={notifyCount}
      />

      <div className="cce-map-controls" aria-label="Map controls">
        <button
          type="button"
          className="cce-glass-btn cce-map-controls__btn"
          aria-label="Recenter map on your location"
          onClick={() => setMapRecenterToken((value) => value + 1)}
        >
          ⌖
        </button>
      </div>

      <header className="cce-topbar">
        <button type="button" className="cce-glass-btn cce-menu-btn" onClick={() => setMenuOpen(true)} aria-label="Menu">
          ☰
        </button>

        <button
          type="button"
          className="cce-earnings"
          onClick={() => { window.location.href = "/delivery/earnings"; }}
        >
          <span>{t("delivery.home.todaysEarnings", "Today's earnings")}</span>
          <strong>
            {todayEarnings?.amount
              ? `${todayEarnings.amount} MRU`
              : earningsLabel || "0.00 MRU"}
          </strong>
          <em className={statusOnline ? "is-online" : "is-offline"}>
            {statusOnline ? t("delivery.home.online", "ONLINE") : t("delivery.home.offline", "OFFLINE")}
          </em>
        </button>

        <div className="cce-topbar__notify cce-topbar__notify--menu-anchor">
          <NotificationCenter
            mode="delivery"
            variant="inline"
            hideTrigger
            open={notifyOpen}
            onOpenChange={setNotifyOpen}
            onUnreadCountChange={setNotifyCount}
          />
        </div>

        <div className="cce-topbar__actions">
          <button
            type="button"
            className="cce-glass-btn cce-notify-btn"
            onClick={() => setNotifyOpen(true)}
            aria-label={
              notifyCount > 0
                ? `Open notifications — ${notifyCount} unread`
                : "Open notifications"
            }
          >
            🔔
            {notifyCount > 0 ? (
              <span className="cce-menu-btn__badge" aria-label={`${notifyCount} unread notifications`}>
                {notifyCount > 9 ? "9+" : notifyCount}
              </span>
            ) : null}
          </button>
          <button type="button" className="cce-glass-btn cce-refresh-btn" onClick={onRefresh} aria-label="Refresh delivery dashboard">
            ↻
          </button>
        </div>
      </header>

      {notice ? <div className="cce-toast">{notice}</div> : null}
      {error ? <div className="cce-toast cce-toast--error">{error}</div> : null}

      {activeDelivery ? (
        <div className="cce-sheet-panel cce-sheet-panel--trip">
          <div className="bottom-sheet bottom-sheet--half bottom-sheet--trip-active">
            <div className="bottom-sheet__handle" aria-hidden>
              <div className="bottom-sheet__handle-bar" />
            </div>
            <div className="bottom-sheet__content cce-sheet__content cce-sheet__content--trip">{children}</div>
          </div>
        </div>
      ) : (
        <CourierBottomSheet
          state={resolvedSheet}
          onStateChange={handleSheetChange}
          contentClassName={resolvedSheet === "collapsed" ? "cce-sheet__content--peek" : ""}
        >
          {children}
        </CourierBottomSheet>
      )}

      {!activeDelivery && onToggleOnline ? (
        <div className="cce-go">
          <button
            type="button"
            className={`cce-go__btn ${statusOnline ? "is-offline" : "is-online"}`}
            disabled={onlineToggleLoading || onlineToggleDisabled}
            onClick={onToggleOnline}
          >
            {onlineToggleLoading
              ? t("delivery.home.updating", "Updating...")
              : statusOnline
                ? t("delivery.home.goOffline", "GO OFFLINE")
                : t("delivery.home.goOnline", "GO ONLINE")}
          </button>
        </div>
      ) : null}

      {showNav ? <CourierBottomNav activeNav={activeNav} /> : null}
    </main>
  );
}
