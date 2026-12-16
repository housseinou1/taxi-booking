import React, { useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  Kpi,
  EarningsCard,
  SecondaryButton,
  QuickActionTile,
  Icon,
  IconButton,
  Section,
  ScreenContainer,
} from "../../design-system";
import {
  DriverLoadingState,
  DriverErrorState,
} from "../ui/DriverAppStates";
import NotificationCenter from "../../components/NotificationCenter";
import GoOnlineButton from "../components/GoOnlineButton";
import MonthlyRewardCard from "../components/MonthlyRewardCard";
import { formatMoney } from "../../marketConfig";
import { navigateInApp } from "../../navigation/inAppNavigation";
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

export default function DriverDashboardContent({
  driverProfile,
  isOnline = false,
  toggleLoading,
  toggleError,
  documentsBlockOnline,
  documentsAlert,
  documentsAlertLevel,
  todayTripsCount,
  todayEarnings,
  acceptanceRate,
  missedRides,
  driverPerformance,
  earningsByPeriod,
  recentRides,
  onToggleAvailability,
  onOpenMenu,
  loading,
  error,
  onRetry,
  openOfflineRequest = 0,
}) {
  const { t } = useTranslation();
  const [notifyOpen, setNotifyOpen] = useState(false);
  const [offlinePrompt, setOfflinePrompt] = useState(false);
  const [notifyCount, setNotifyCount] = useState(0);

  const rating = Number(
    driverPerformance?.average_rating ||
      driverProfile?.average_rating ||
      driverProfile?.rating ||
      0
  );
  const completion = Number(driverPerformance?.completion_rate ?? 0);
  const onlineHours = Number(
    driverPerformance?.online_hours_today || driverProfile?.online_hours_today || 0
  );
  const driverScore = Number(
    driverPerformance?.driver_score || driverProfile?.driver_score || 0
  );
  const driverScoreLabel =
    driverPerformance?.driver_score_label ||
    driverProfile?.driver_score_label ||
    "";

  const documentAlert = useMemo(
    () => getDocumentAlertProps(documentsAlertLevel, driverProfile, t),
    [documentsAlertLevel, driverProfile, t]
  );

  useEffect(() => {
    if (!isOnline) setOfflinePrompt(false);
  }, [isOnline]);

  useEffect(() => {
    if (openOfflineRequest) setOfflinePrompt(true);
  }, [openOfflineRequest]);

  const todayEarningsFormatted = formatMoney(todayEarnings ?? 0);
  const weeklyEarnings = earningsByPeriod?.week ?? 0;
  const weeklyEarningsFormatted = formatMoney(weeklyEarnings);

  const recentTrips = useMemo(() => {
    const trips = Array.isArray(recentRides)
      ? recentRides.filter((r) => r.status === "completed").slice(0, 3)
      : [];
    return trips;
  }, [recentRides]);

  const [sheetExpanded, setSheetExpanded] = useState(false);
  const dragStartY = useRef(null);
  const dragStartExpanded = useRef(false);

  const toggleSheet = () => setSheetExpanded((v) => !v);

  const handlePointerDown = (e) => {
    dragStartY.current = e.clientY ?? e.touches?.[0]?.clientY;
    dragStartExpanded.current = sheetExpanded;
  };

  const handlePointerMove = (e) => {
    if (dragStartY.current == null) return;
    const clientY = e.clientY ?? e.touches?.[0]?.clientY;
    const delta = dragStartY.current - clientY;
    if (Math.abs(delta) > 48) {
      setSheetExpanded(dragStartExpanded.current ? delta < 0 : delta > 0);
    }
  };

  const handlePointerUp = () => {
    dragStartY.current = null;
  };

  const handleKeyDown = (e) => {
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      toggleSheet();
    }
  };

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

  return (
    <ScreenContainer className="driver-dashboard-content">
      <div className="driver-dashboard-content__shell">
        <header className="driver-dashboard-content__topbar" aria-label={t("driverHome.topbar")}>
          <IconButton
            className="driver-dashboard-content__menu-btn"
            aria-label={t("driverHome.openMenu")}
            icon={<Icon name="menu" size={26} />}
            onClick={onOpenMenu}
          />
          <div className="driver-dashboard-content__topbar-center">
            {isOnline ? (
              <button
                type="button"
                className="driver-dashboard-content__online-pill"
                onClick={() => setOfflinePrompt(true)}
                aria-label="ONLINE"
              >
                <span className="driver-dashboard-content__online-dot" aria-hidden="true" />
                ONLINE
              </button>
            ) : (
              <span className="driver-dashboard-content__online-pill is-offline" role="status">
                <span className="driver-dashboard-content__online-dot" aria-hidden="true" />
                OFFLINE
              </span>
            )}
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

        <section
          className={[
            "driver-dashboard-content__bottom-sheet",
            sheetExpanded ? "is-expanded" : "is-collapsed",
          ].join(" ")}
          aria-label={t("driverHome.dashboardSheet")}
        >
          <div
            className="driver-dashboard-content__sheet-grip"
            role="button"
            tabIndex={0}
            aria-label={sheetExpanded ? t("driverHome.collapseDashboard") : t("driverHome.expandDashboard")}
            aria-pressed={sheetExpanded}
            onClick={toggleSheet}
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerLeave={handlePointerUp}
            onTouchStart={handlePointerDown}
            onTouchMove={handlePointerMove}
            onTouchEnd={handlePointerUp}
            onKeyDown={handleKeyDown}
          >
            <span className="driver-dashboard-content__grip-bar" aria-hidden="true" />
          </div>

          <div className="driver-dashboard-content__sheet-summary" aria-live="polite">
            {!isOnline ? (
              <div className="driver-dashboard-content__summary-status">
                <div>
                  <h2 className="driver-dashboard-content__status-title">
                    {t("driverHome.youAreOffline")}
                  </h2>
                  <p className="driver-dashboard-content__status-caption">
                    {t("driverHome.goOnlineToAcceptTrips")}
                  </p>
                </div>
              </div>
            ) : null}

            <div className="driver-dashboard-content__summary-kpis">
              <Kpi icon="🚗" value={todayTripsCount} label={t("driverHome.trips")} />
              <Kpi icon="💰" value={todayEarningsFormatted} label={t("driverHome.earnings")} />
            </div>

            {isOnline && offlinePrompt ? (
              <div className="driver-offline-confirm" role="dialog" aria-label="GO OFFLINE">
                <button
                  type="button"
                  className="driver-offline-confirm__go"
                  disabled={toggleLoading}
                  onClick={onToggleAvailability}
                >
                  {toggleLoading ? t("driverHome.connecting", "Connecting...") : "GO OFFLINE"}
                </button>
                <button
                  type="button"
                  className="driver-offline-confirm__cancel"
                  onClick={() => setOfflinePrompt(false)}
                >
                  {t("driverMenu.cancel", "Cancel")}
                </button>
              </div>
            ) : null}

            {documentsBlockOnline && !isOnline ? (
              <SecondaryButton
                fullWidth
                onClick={() => navigateInApp("/driver/documents")}
              >
                {t("driverHome.uploadDocuments")}
              </SecondaryButton>
            ) : null}

            {!isOnline && !documentsBlockOnline ? (
              <GoOnlineButton
                isOnline={false}
                loading={toggleLoading}
                onToggle={onToggleAvailability}
              />
            ) : null}

            {toggleError ? (
              <p className="driver-dashboard-content__error" role="alert">
                {toggleError}
              </p>
            ) : null}
          </div>

          <div className="driver-dashboard-content__sheet-body">
            <Section className="driver-dashboard-content__section" aria-label={t("driverHome.todaysPerformance")}>
              <h3 className="yds-section-title">{t("driverHome.todaysPerformance")}</h3>
              <div className="driver-dashboard-content__kpi-grid">
                <Kpi icon="🚗" value={todayTripsCount} label={t("driverHome.trips")} />
                <Kpi icon="💰" value={todayEarningsFormatted} label={t("driverHome.earnings")} />
                <Kpi icon="✅" value={`${acceptanceRate}%`} label={t("driverHome.acceptance")} />
                {rating > 0 ? <Kpi icon="⭐" value={rating.toFixed(1)} label={t("driverHome.rating")} /> : null}
                {completion > 0 ? <Kpi icon="🎯" value={`${Math.round(completion)}%`} label={t("driverHome.completion")} /> : null}
                {onlineHours > 0 ? <Kpi icon="🕒" value={`${onlineHours}h`} label={t("driverHome.onlineHours")} /> : null}
                {missedRides > 0 ? <Kpi icon="🔔" value={missedRides} label={t("driverHome.missed")} /> : null}
              </div>
            </Section>

            {driverScore > 0 && driverScoreLabel ? (
              <Section className="driver-dashboard-content__section" aria-label={t("driverHome.driverScore")}>
                <h3 className="yds-section-title">{t("driverHome.driverScore")}</h3>
                <p className="driver-dashboard-content__sheet-score">
                  {driverScore}/100 · {driverScoreLabel}
                </p>
              </Section>
            ) : null}

            <Section className="driver-dashboard-content__section" aria-label={t("driverHome.earnings")}>
              <h3 className="yds-section-title">{t("driverHome.earnings")}</h3>
              <div className="driver-dashboard-content__earnings-grid">
                <EarningsCard
                  title={t("driverHome.today")}
                  amount={todayEarningsFormatted}
                  period={t("driverHome.todaysEarnings")}
                />
                {weeklyEarnings > 0 ? (
                  <EarningsCard
                    title={t("driverHome.thisWeek")}
                    amount={weeklyEarningsFormatted}
                    period={t("driverHome.weeklyEarnings")}
                  />
                ) : null}
              </div>
              <SecondaryButton
                variant="text"
                fullWidth
                onClick={() => navigateInApp("/driver/wallet")}
              >
                {t("driverHome.openWallet")}
              </SecondaryButton>
            </Section>

            {/* Approved monthly promotion (75 trips -> 2 000 MRU). The card hides
                itself when the promotion is not configured or unreachable, so the
                approved home layout is unchanged for drivers without the offer. */}
            <MonthlyRewardCard />

            <Section className="driver-dashboard-content__section" aria-label={t("driverHome.quickActions")}>
              <h3 className="yds-section-title">{t("driverHome.quickActions")}</h3>
              <div className="driver-dashboard-content__quick-actions">
                <QuickActionTile
                  title={t("driverHome.earnings")}
                  icon={<Icon name="earnings" size="lg" />}
                  onClick={() => navigateInApp("/driver/earnings")}
                  aria-label={t("driverHome.openEarnings")}
                />
                <QuickActionTile
                  title={t("driverHome.rideHistory")}
                  icon={<Icon name="history" size="lg" />}
                  onClick={() => navigateInApp("/driver/history")}
                  aria-label={t("driverHome.openRideHistory")}
                />
                <QuickActionTile
                  title={t("driverHome.documents")}
                  icon={<Icon name="documents" size="lg" />}
                  onClick={() => navigateInApp("/driver/documents")}
                  aria-label={t("driverHome.openDocuments")}
                />
                <QuickActionTile
                  title={t("driverHome.support")}
                  icon={<Icon name="support" size="lg" />}
                  onClick={() => navigateInApp("/driver/support")}
                  aria-label={t("driverHome.openSupport")}
                />
              </div>
            </Section>

            {recentTrips.length > 0 ? (
              <Section className="driver-dashboard-content__section" aria-label={t("driverHome.recentActivity")}>
                <h3 className="yds-section-title">{t("driverHome.recentTrips")}</h3>
                <ul className="driver-dashboard-content__recent-list">
                  {recentTrips.map((ride) => (
                    <li key={ride.id} className="driver-dashboard-content__recent-item">
                      <span className="yds-type-body">{ride.destination || t("driverHome.trip")}</span>
                      <span className="yds-type-caption">
                        {ride.completed_at
                          ? new Date(ride.completed_at).toLocaleDateString()
                          : ride.created_at
                          ? new Date(ride.created_at).toLocaleDateString()
                          : ""}
                        {" "}
                        {ride.fare ? formatMoney(ride.fare) : ""}
                      </span>
                    </li>
                  ))}
                </ul>
                <SecondaryButton
                  variant="text"
                  fullWidth
                  onClick={() => navigateInApp("/driver/history")}
                >
                  {t("driverHome.viewAllTrips")}
                </SecondaryButton>
              </Section>
            ) : null}
          </div>
        </section>
      </div>
    </ScreenContainer>
  );
}
