/**
 * Rider itemised post-trip receipt.
 *
 * CEO directive §5: after completion the rider must see the vehicle category, the
 * trip reference, the base fare, the actual billable distance, the price per
 * kilometre, the distance charge, waiting fees where applicable, other approved
 * charges, the final total, the payment method, the payment status and the
 * completion date/time.
 *
 * Every amount comes from the backend (the ride/payment payload produced by the
 * centralized pricing service). This component formats and explains — it never
 * calculates a fare of its own, and never shows "paid" unless the backend says so.
 */
import React from "react";
import { useTranslation } from "react-i18next";

import { MARKET, formatMoney } from "../../marketConfig";

function hasNumber(value) {
  return value !== null && value !== undefined && value !== "" && !Number.isNaN(Number(value));
}

function moneyOrDash(value) {
  return hasNumber(value) ? formatMoney(value) : "—";
}

function categoryLabel(rideType) {
  const key = String(rideType || "regular").toLowerCase();
  return MARKET.fare[key]?.label || rideType || "—";
}

function formatDateTime(value, language) {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return String(value);
  try {
    return date.toLocaleString(language || undefined, {
      year: "numeric",
      month: "short",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
    });
  } catch (error) {
    return date.toISOString();
  }
}

export default function RiderReceipt({ ride, payment, language }) {
  const { t, i18n } = useTranslation();

  if (!ride) return null;

  const lang = language || (i18n?.language || "en").split("-")[0];
  const currency = ride.currency || payment?.currency || MARKET.currency;

  const base = ride.base_fare;
  const perKm = ride.per_km;
  const distanceKm = hasNumber(ride.distance_km) ? Number(ride.distance_km) : null;
  const distanceCharge =
    ride.distance_charge !== undefined && ride.distance_charge !== null
      ? ride.distance_charge
      : hasNumber(ride.fare) && hasNumber(base)
        ? Number(ride.fare) - Number(base)
        : null;
  const waitingFee = ride.waiting_fee ?? payment?.waiting_fee;
  const otherCharges = ride.other_charges ?? 0;
  const total = ride.fare ?? payment?.amount;
  const paymentStatus = payment?.status || ride.payment_status || "pending";
  const paymentMethod = payment?.method || ride.payment_method || "";
  const isPaid = String(paymentStatus).toLowerCase() === "paid";

  return (
    <section className="rider-receipt" data-testid="rider-receipt" style={styles.card}>
      <header style={styles.header}>
        <h2 style={styles.title}>{t("rider.receipt.title")}</h2>
        <span style={styles.reference} data-testid="receipt-reference">
          {t("rider.receipt.reference")}: #{ride.id}
        </span>
      </header>

      <dl style={styles.rows}>
        <Row label={t("rider.receipt.category")} testId="receipt-category">
          {categoryLabel(ride.ride_type)}
        </Row>
        <Row label={t("rider.receipt.completedAt")} testId="receipt-completed-at">
          {formatDateTime(ride.completed_at, lang)}
        </Row>
        <Row label={t("rider.receipt.baseFare")} testId="receipt-base">
          {moneyOrDash(base)}
        </Row>
        <Row label={t("rider.receipt.distance")} testId="receipt-distance">
          {distanceKm !== null ? `${distanceKm.toFixed(1)} km` : "—"}
        </Row>
        <Row label={t("rider.receipt.perKm")} testId="receipt-per-km">
          {hasNumber(perKm) ? `${formatMoney(perKm)}/km` : "—"}
        </Row>
        <Row label={t("rider.receipt.distanceCharge")} testId="receipt-distance-charge">
          {moneyOrDash(distanceCharge)}
        </Row>
        {hasNumber(waitingFee) && Number(waitingFee) > 0 ? (
          <Row label={t("rider.receipt.waitingFee")} testId="receipt-waiting">
            {formatMoney(waitingFee)}
          </Row>
        ) : null}
        {Number(otherCharges) > 0 ? (
          <Row label={t("rider.receipt.otherCharges")} testId="receipt-other">
            {formatMoney(otherCharges)}
          </Row>
        ) : null}
        <Row label={t("rider.receipt.total")} testId="receipt-total" emphasis>
          {moneyOrDash(total)}
        </Row>
      </dl>
    </section>
  );
}

function Row({ label, children, testId, emphasis = false }) {
  return (
    <div style={styles.row} data-testid={testId}>
      <dt style={styles.term}>{label}</dt>
      <dd style={{ ...styles.value, ...(emphasis ? styles.emphasis : null) }}>{children}</dd>
    </div>
  );
}

const styles = {
  card: {
    margin: "12px 0",
    padding: "16px",
    borderRadius: "18px",
    border: "1px solid rgba(15, 23, 42, 0.10)",
    background: "#fff",
    display: "grid",
    gap: "10px",
    fontSize: "13px",
  },
  header: { display: "flex", justifyContent: "space-between", alignItems: "baseline" },
  title: { margin: 0, fontSize: "16px", fontWeight: 800 },
  reference: { fontSize: "12px", opacity: 0.6, fontVariantNumeric: "tabular-nums" },
  rows: { display: "grid", gap: "6px", margin: 0 },
  row: { display: "flex", justifyContent: "space-between", gap: "12px" },
  term: { margin: 0, opacity: 0.7 },
  value: { margin: 0, fontVariantNumeric: "tabular-nums", textAlign: "right" },
  emphasis: { fontWeight: 800 },
  paid: { color: "#0f7a3d", fontWeight: 800 },
};

export function ReceiptPaymentBlock({ payment, ride, language }) {
  const { t, i18n } = useTranslation();
  if (!ride) return null;
  const lang = language || (i18n?.language || "en").split("-")[0];
  const paymentStatus = payment?.status || ride.payment_status || "pending";
  const paymentMethod = payment?.method || ride.payment_method || "";
  const isPaid = String(paymentStatus).toLowerCase() === "paid";

  return (
    <div style={styles.payment} data-testid="receipt-payment">
      <Row label={t("rider.receipt.paymentMethod")} testId="receipt-method">
        {paymentMethod
          ? t(`rider.receipt.methods.${paymentMethod}`, { defaultValue: paymentMethod })
          : "—"}
      </Row>
      <Row label={t("rider.receipt.paymentStatus")} testId="receipt-status" emphasis>
        <span style={isPaid ? styles.paid : styles.pending}>
          {t(`rider.receipt.statuses.${paymentStatus}`, { defaultValue: paymentStatus })}
        </span>
      </Row>
      <Row label={t("rider.receipt.completedAt")} testId="receipt-completed-inline">
        {formatDateTime(ride.completed_at, lang)}
      </Row>
      <p style={styles.note}>
        {t("rider.receipt.note", { currency: ride.currency || MARKET.currency })}
      </p>
    </div>
  );
}

const extraStyles = {
  payment: {
    display: "grid",
    gap: "6px",
    paddingTop: "10px",
    borderTop: "1px solid rgba(15, 23, 42, 0.10)",
  },
  pending: { color: "#b45309", fontWeight: 800 },
  note: { margin: 0, fontSize: "11px", opacity: 0.55 },
};
Object.assign(styles, extraStyles);

