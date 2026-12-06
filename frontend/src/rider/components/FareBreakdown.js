/**
 * Rider fare breakdown — the itemised, pre-booking price explanation.
 *
 * CEO directive §2: before booking, the rider must see the selected category,
 * the base fare, the estimated distance, the price per kilometre, the total
 * distance charge, any additional fees and the estimated total.
 *
 * Every number here comes from the backend estimate (`/rides/estimate/`, which is
 * produced by `app_settings.pricing_service.resolve_ride_fare`). This component
 * never computes a price of its own — it only formats and explains what the
 * authoritative engine returned.
 */
import React from "react";
import { useTranslation } from "react-i18next";

import { MARKET, formatMoney } from "../../marketConfig";

function hasNumber(value) {
  return value !== null && value !== undefined && value !== "" && !Number.isNaN(Number(value));
}

export default function FareBreakdown({ rideType, estimate, additionalFees = 0, distanceKm }) {
  const { t } = useTranslation();

  if (!estimate || !hasNumber(estimate.estimated_fare)) return null;

  const label = MARKET.fare[rideType]?.label || rideType;
  const currency = estimate.currency || MARKET.currency;
  const base = hasNumber(estimate.base_fare) ? estimate.base_fare : null;
  const perKm = hasNumber(estimate.per_km) ? estimate.per_km : null;
  const billableKm = hasNumber(estimate.billable_distance_km)
    ? Number(estimate.billable_distance_km)
    : hasNumber(distanceKm)
      ? Number(distanceKm)
      : null;
  const distanceCharge = hasNumber(estimate.distance_charge)
    ? estimate.distance_charge
    : base !== null && hasNumber(estimate.estimated_fare)
      ? Number(estimate.estimated_fare) - Number(base)
      : null;
  const extras = Number(additionalFees) || 0;

  return (
    <dl className="fare-breakdown" data-testid="fare-breakdown" style={styles.root}>
      <div style={styles.header} data-testid="fare-breakdown-category">
        <dt style={styles.headerLabel}>{t("rider.fareBreakdown.category")}</dt>
        <dd style={styles.headerValue}>{label}</dd>
      </div>

      {base !== null ? (
        <div style={styles.row}>
          <dt style={styles.term}>{t("rider.fareBreakdown.baseFare")}</dt>
          <dd style={styles.value} data-testid="fare-breakdown-base">
            {formatMoney(base)}
          </dd>
        </div>
      ) : null}

      {billableKm !== null ? (
        <div style={styles.row}>
          <dt style={styles.term}>{t("rider.fareBreakdown.distance")}</dt>
          <dd style={styles.value} data-testid="fare-breakdown-distance">
            {`${billableKm.toFixed(1)} km`}
          </dd>
        </div>
      ) : null}

      {perKm !== null ? (
        <div style={styles.row}>
          <dt style={styles.term}>{t("rider.fareBreakdown.perKm")}</dt>
          <dd style={styles.value} data-testid="fare-breakdown-per-km">
            {`${formatMoney(perKm)}/km`}
          </dd>
        </div>
      ) : null}

      {distanceCharge !== null ? (
        <div style={styles.row}>
          <dt style={styles.term}>{t("rider.fareBreakdown.distanceCharge")}</dt>
          <dd style={styles.value} data-testid="fare-breakdown-distance-charge">
            {formatMoney(distanceCharge)}
          </dd>
        </div>
      ) : null}

      <div style={styles.row}>
        <dt style={styles.term}>{t("rider.fareBreakdown.additionalFees")}</dt>
        <dd style={styles.value} data-testid="fare-breakdown-extras">
          {formatMoney(extras)}
        </dd>
      </div>

      <div style={{ ...styles.row, ...styles.total }} data-testid="fare-breakdown-total">
        <dt style={{ ...styles.term, ...styles.totalText }}>{t("rider.fareBreakdown.total")}</dt>
        <dd style={{ ...styles.value, ...styles.totalText }}>
          {formatMoney(Number(estimate.estimated_fare) + extras)}
        </dd>
      </div>

      <p style={styles.note}>{t("rider.fareBreakdown.note", { currency })}</p>
    </dl>
  );
}

const styles = {
  root: {
    margin: "12px 0 0",
    padding: "14px 16px",
    borderRadius: "16px",
    background: "rgba(15, 23, 42, 0.04)",
    display: "grid",
    gap: "6px",
    fontSize: "13px",
  },
  header: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: "4px",
  },
  headerLabel: { margin: 0, fontWeight: 600, opacity: 0.65 },
  headerValue: { margin: 0, fontWeight: 800 },
  row: { display: "flex", justifyContent: "space-between", gap: "12px" },
  term: { margin: 0, opacity: 0.75 },
  value: { margin: 0, fontVariantNumeric: "tabular-nums" },
  total: {
    marginTop: "6px",
    paddingTop: "8px",
    borderTop: "1px solid rgba(15, 23, 42, 0.12)",
  },
  totalText: { fontWeight: 800, opacity: 1, fontSize: "15px" },
  note: { margin: 0, fontSize: "11px", opacity: 0.55 },
};
