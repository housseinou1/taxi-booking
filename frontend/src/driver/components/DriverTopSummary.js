import React from "react";
import { useTranslation } from "react-i18next";
import { formatMoney, MARKET } from "../../marketConfig";
import "./DriverTopSummary.css";

/**
 * Compact floating earnings card for the Driver home — Lyft-style:
 * today's earnings (MRU) large and centered, today's completed trips
 * beside it behind a divider. Rating and acceptance moved off the home
 * screen. Hidden by the parent while a trip is active.
 *
 * Values refresh automatically: the parent polls rides/stats and the
 * ride-updates WebSocket refetches stats on every ride event.
 */
export default function DriverTopSummary({
  todayEarnings = 0,
  tripsToday = 0,
  statusOnline = false,
}) {
  const { t } = useTranslation();

  const formatted = formatMoney(todayEarnings);
  const currency = MARKET.currency || "MRU";
  const earned = formatted.endsWith(` ${currency}`)
    ? formatted.slice(0, -(currency.length + 1))
    : formatted;
  const trips = Number(tripsToday ?? 0);
  const tripsLabel = trips === 1 ? t("driverHome.trip") : t("driverHome.trips");

  return (
    <section
      className={`driver-top-summary${statusOnline ? " is-online" : ""}`}
      aria-label={t("driverHome.todaysPerformance")}
    >
      <div className="driver-top-summary__earnings">
        <span className="driver-top-summary__amount">
          {earned}
          <small> {currency}</small>
        </span>
        <span className="driver-top-summary__label">
          {t("driverHome.todaysEarnings")}
        </span>
      </div>
      <span className="driver-top-summary__divider" aria-hidden="true" />
      <div className="driver-top-summary__rides">
        <span className="driver-top-summary__value">{trips}</span>
        <span className="driver-top-summary__label">{tripsLabel}</span>
      </div>
    </section>
  );
}
