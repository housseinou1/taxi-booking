import React from "react";
import { tr } from "../../i18nText";

export default function DeliveryCourierTodayPeek({
  todayEarnings,
  courierStats = null,
  onlineTimeLabel,
  statusOnline,
  sheetState,
  onExpand,
}) {
  const handleActivate = () => {
    if (sheetState === "collapsed") {
      onExpand?.("half");
    }
  };

  return (
    <section
      className={`cce-today-peek ${sheetState === "collapsed" ? "is-collapsed" : ""}`}
      aria-label={tr("ui.today_s_summary", "Today's summary")}
    >
      <button
        type="button"
        className="cce-today-peek__header"
        onClick={handleActivate}
        aria-expanded={sheetState !== "collapsed"}
      >
        <div className="cce-today-peek__header-left">
          <span className="cce-today-peek__chevron" aria-hidden>
            {sheetState === "collapsed" ? "▴" : "▾"}
          </span>
          <span>{tr("driverHome.today", "Today")}</span>
          <span className={`cce-today-peek__status ${statusOnline ? "is-online" : ""}`}>
            {statusOnline ? "ONLINE" : "OFFLINE"}
          </span>
        </div>
        <div className="cce-today-peek__header-right">
          <span className="cce-today-peek__rating">★ {courierStats?.rating || "—"}</span>
          <span className="cce-today-peek__ar">
            AR {courierStats?.acceptanceRate == null ? "—" : `${courierStats.acceptanceRate}%`}
          </span>
        </div>
      </button>

      <div className="cce-today-peek__stats">
        <div className="cce-today-peek__stat">
          <span className="cce-today-peek__stat-value">{todayEarnings?.count || 0}</span>
          <span className="cce-today-peek__stat-label">{tr("ui.deliveries", "Deliveries")}</span>
        </div>
        <div className="cce-today-peek__stat">
          <span className="cce-today-peek__stat-value">
            {todayEarnings?.amount || "0"}
            <span className="cce-currency"> MRU</span>
          </span>
          <span className="cce-today-peek__stat-label">{tr("ui.earned", "Earned")}</span>
        </div>
        <div className="cce-today-peek__stat">
          <span className="cce-today-peek__stat-value">{onlineTimeLabel || "0h 0m"}</span>
          <span className="cce-today-peek__stat-label">{tr("ui.online", "Online")}</span>
        </div>
      </div>

      {sheetState === "collapsed" ? (
        <p className="cce-today-peek__hint">{tr("ui.swipe_up_for_requests_and_activity", "Swipe up for requests and activity")}</p>
      ) : null}
    </section>
  );
}
