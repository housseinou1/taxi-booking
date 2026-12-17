import React from "react";
import { useTranslation } from "react-i18next";
import "./EarningsCard.css";

const formatMRU = (value) => {
  const formatted = Number(value || 0).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return `${formatted} MRU`;
};

export default function EarningsCard({ earnings, isOnline, visible = true }) {
  const { t } = useTranslation();
  if (!visible) return null;
  const earningsLabel = t("driverHome.dailyEarnings", "Daily Earnings");
  return (
    <div className="earnings-card">
      <div className="earnings-card__header">
        <span className="earnings-card__label">{earningsLabel}</span>
        {isOnline && <span className="earnings-card__status earnings-card__status--online">ONLINE</span>}
      </div>
      <div className="earnings-card__body">
        <span className="earnings-card__amount">{formatMRU(earnings)}</span>
      </div>
    </div>
  );
}
