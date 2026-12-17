import React, { useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { Icon, IconButton, SecondaryButton, ScreenContainer } from "../../design-system";
import { DriverLoadingState, DriverErrorState } from "../ui/DriverAppStates";
import NotificationCenter from "../../components/NotificationCenter";
import GoOnlineButton from "../components/GoOnlineButton";
import { CoinsIcon, LocateIcon } from "../components/AvailabilityIcons";
import { navigateInApp } from "../../navigation/inAppNavigation";
import { initSafeArea } from "../../native/safeArea";
import { formatDailyEarnings } from "../utils/earningsDisplay";
import { AVAILABILITY_LABELS } from "../utils/availabilityLabels";
import "./DriverDashboardContent.css";

function getDocumentAlertProps(documentsAlertLevel, driverProfile, t) {
  if (!documentsAlertLevel) return null;
  if (documentsAlertLevel === "error" || documentsAlertLevel === "danger") {
    return {
      message: t("driverHome.docsExpired"),
      intent: "danger",
    };
  }
  const soon = driverProfile?.expiring_soon_documents?.[0];
  const days = soon?.days_remaining;
  if (days !== undefined && days !== null) {
    return {
      message: t("driverHome.docsExpiresIn", { count: days }),
      intent: "warning",
    };
  }
  return {
    message: t("driverHome.docsAttention"),
    intent: "warning",
  };
}

/**
 * YALA Driver home screen (overlay on the full-screen map).
 *
 * OFFLINE: gray OFFLINE indicator, daily earnings, large green GO ONLINE button at the bottom.
 * ONLINE:  green ONLINE indicator, daily earnings, no bottom panel — the map uses the whole
 *          screen. Going offline is only possible from the main menu (no dialog, no button here).
 */
export default function DriverDashboardContent({
  driverProfile,
  isOnline = false,
  toggleLoading,
  toggleError,
  documentsBlockOnline,
  documentsAlertLevel,
  todayEarnings,
  onToggleAvailability,
  onOpenMenu,
  onRecenter,
  loading,
  error,
  onRetry,
}) {
  const { t } = useTranslation();
  const [notifyOpen, setNotifyOpen] = useState(false);
  const [notifyCount, setNotifyCount] = useState(0);

  // The native web view is drawn edge to edge: publish the real safe-area insets once.
  useEffect(() => {
    initSafeArea();
  }, []);

  const documentAlert = useMemo(
    () => getDocumentAlertProps(documentsAlertLevel, driverProfile, t),
    [documentsAlertLevel, driverProfile, t]
  );

  if (loading) {
    return (
      <ScreenContainer className="driver-dashboard-content driver-dashboard-content--loading">
        <DriverLoadingState title="Loading dashboard" />
      </ScreenContainer>
    );
  }

  if (error) {
    return (
      <ScreenContainer className="driver-dashboard-content driver-dashboard-content--error">
        <DriverErrorState
          title="Unable to load dashboard"
          message={error}
          actionLabel={onRetry ? "Try again" : ""}
          onAction={onRetry}
        />
      </ScreenContainer>
    );
  }

  const showGoOnline = !isOnline && !documentsBlockOnline;
  const showDock = !isOnline;

  return (
    <ScreenContainer className="driver-dashboard-content">
      <div className="driver-dashboard-content__shell">
        <div className="driver-dashboard-content__top">
          <header className="driver-dashboard-content__topbar" aria-label={t("driverHome.topbar")}>
            <IconButton
              className="driver-dashboard-content__menu-btn"
              aria-label={t("driverHome.openMenu")}
              icon={<Icon name="menu" size={26} />}
              onClick={onOpenMenu}
            />
            <div className="driver-dashboard-content__topbar-center">
              <span
                className={`driver-dashboard-content__online-pill${isOnline ? " is-online" : " is-offline"}`}
                role="status"
              >
                <span className="driver-dashboard-content__online-dot" aria-hidden="true" />
                {isOnline ? AVAILABILITY_LABELS.online : AVAILABILITY_LABELS.offline}
              </span>
            </div>
            <div className="driver-dashboard-content__topbar-actions">
              <div className="driver-dashboard-content__notify-wrap">
                <button
                  type="button"
                  className="driver-dashboard-content__notify-btn"
                  aria-label={
                    notifyCount > 0
                      ? t("driverHome.openNotificationsWithCount", { count: notifyCount })
                      : t("driverHome.openNotifications")
                  }
                  onClick={() => setNotifyOpen((value) => !value)}
                >
                  <Icon name="notifications" size={24} />
                  {notifyCount > 0 ? (
                    <span className="driver-dashboard-content__notify-badge" aria-hidden="true">
                      {notifyCount > 9 ? "9+" : notifyCount}
                    </span>
                  ) : null}
                </button>
                <NotificationCenter
                  mode="ride"
                  variant="inline"
                  hideTrigger
                  open={notifyOpen}
                  onOpenChange={setNotifyOpen}
                  onUnreadCountChange={setNotifyCount}
                />
              </div>
            </div>
          </header>

          <section
            className="driver-dashboard-content__earnings"
            aria-label={t("driverHome.dailyEarnings")}
          >
            <span className="driver-dashboard-content__earnings-icon" aria-hidden="true">
              <CoinsIcon size={28} />
            </span>
            <span className="driver-dashboard-content__earnings-text">
              <strong className="driver-dashboard-content__earnings-amount">
                {formatDailyEarnings(todayEarnings)}
              </strong>
              <span className="driver-dashboard-content__earnings-label">
                {t("driverHome.dailyEarnings")}
              </span>
            </span>
          </section>

          {documentAlert && documentAlert.message ? (
            <div
              className={`driver-dashboard-content__alert driver-dashboard-content__alert--${documentAlert.intent}`}
              role="alert"
            >
              <Icon name="warning" size="md" />
              <p className="driver-dashboard-content__alert-text">{documentAlert.message}</p>
              <SecondaryButton
                size="sm"
                variant="outlined"
                onClick={() => navigateInApp("/driver/documents")}
              >
                {t("driverHome.reviewDocuments")}
              </SecondaryButton>
            </div>
          ) : null}
        </div>

        {/* GPS / recenter control: always visible, sits above the dock while offline */}
        {onRecenter ? (
          <button
            type="button"
            className={`driver-dashboard-content__gps-btn${showDock ? " has-dock" : ""}`}
            onClick={onRecenter}
            aria-label={t("driverHome.recenterMap")}
          >
            <LocateIcon size={24} />
          </button>
        ) : null}

        {/* Bottom dock: only while offline, and only holds the GO ONLINE action. */}
        {showDock ? (
          <section className="driver-dashboard-content__dock" aria-label={t("driverHome.dashboardSheet")}>
            {toggleError ? (
              <p className="driver-dashboard-content__error" role="alert">
                {toggleError}
              </p>
            ) : null}

            {documentsBlockOnline ? (
              <SecondaryButton fullWidth onClick={() => navigateInApp("/driver/documents")}>
                {t("driverHome.uploadDocuments")}
              </SecondaryButton>
            ) : null}

            {showGoOnline ? (
              <GoOnlineButton
                isOnline={false}
                variant="driver"
                loading={toggleLoading}
                onToggle={onToggleAvailability}
              />
            ) : null}
          </section>
        ) : null}
      </div>
    </ScreenContainer>
  );
}
