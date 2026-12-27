import React from "react";
import { useTranslation } from "react-i18next";
import { formatMoney, MARKET } from "../../marketConfig";
import "./DriverTopSummary.css";

/**
 * Pinned earnings summary for the Driver home — mirrors the Delivery
 * CourierTopSummary strip (same glass-card design, four tiles):
 * today's earnings (MRU) · completed trips · rating · acceptance.
 *
 * Hidden by the parent while a trip is active; restored automatically.
 */
export default function DriverTopSummary({
  todayEarnings = 0,
  tripsToday = 0,
  rating = 0,
  acceptanceRate = 0,
  statusOnline = false,
}) {
  const { t } = useTranslation();

  const formatted = formatMoney(todayEarnings);
  const currency = MARKET.currency || "MRU";
  const earned = formatted.endsWith(` ${currency}`)
    ? formatted.slice(0, -(currency.length + 1))
    : formatted;
  const trips = Number(tripsToday ?? 0);
  const ratingLabel = Number(rating || 0) > 0 ? Number(rating).toFixed(1) : "—";
  const arLabel = `${Math.round(Number(acceptanceRate ?? 0))}%`;

  return (
    <section
      className={`driver-top-summary${statusOnline ? " is-online" : ""}`}
      aria-label={t("driverHome.todaysPerformance")}
    >
      <div className="driver-top-summary__item driver-top-summary__item--accent">
        <span className="driver-top-summary__value">
          {earned}
          <small> {currency}</small>
        </span>
        <span className="driver-top-summary__label">{t("driverHome.today")}</span>
      </div>
      <div className="driver-top-summary__item">
        <span className="driver-top-summary__value">{trips}</span>
        <span className="driver-top-summary__label">{t("driverHome.trips")}</span>
      </div>
      <div className="driver-top-summary__item driver-top-summary__item--rating">
        <span className="driver-top-summary__value">★ {ratingLabel}</span>
        <span className="driver-top-summary__label">{t("driverHome.rating")}</span>
      </div>
      <div className="driver-top-summary__item driver-top-summary__item--ar">
        <span className="driver-top-summary__value">{arLabel}</span>
        <span className="driver-top-summary__label">{t("driverHome.acceptance")}</span>
      </div>
    </section>
  );
}
