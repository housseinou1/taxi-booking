/**
 * YALA Monthly Driver Reward — driver-facing progress card.
 *
 * Shows the approved promotion exactly as specified by the CEO:
 *   monthly target 75 trips · reward 2 000 MRU · completed qualifying trips ·
 *   remaining trips · progress bar · current period · eligibility + payment
 *   status · previous monthly rewards.
 *
 * Data comes from `GET /incentives/monthly-reward/` (backend is authoritative:
 * it derives the counts from completed + paid trips, never from the client).
 *
 * The card is deliberately non-blocking: if the endpoint is unreachable or the
 * promotion is not configured, it renders nothing and the approved dashboard
 * layout stays exactly as it was.
 */
import React, { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";

import authenticatedApi from "../../auth/authenticatedApi";
import { API_URL } from "../../apiConfig";
import { formatMoney } from "../../marketConfig";

const PERIOD_LABELS = {
  en: ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"],
  fr: ["janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août", "septembre", "octobre", "novembre", "décembre"],
  ar: ["يناير", "فبراير", "مارس", "أبريل", "مايو", "يونيو", "يوليو", "أغسطس", "سبتمبر", "أكتوبر", "نوفمبر", "ديسمبر"],
};

function periodLabel(period, language) {
  if (!period) return "";
  const names = PERIOD_LABELS[language] || PERIOD_LABELS.en;
  const monthName = names[(period.month || 1) - 1] || "";
  return `${monthName} ${period.year}`;
}

export default function MonthlyRewardCard() {
  const { t, i18n } = useTranslation();
  const [data, setData] = useState(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let cancelled = false;

    (async () => {
      try {
        const response = await authenticatedApi.get(`${API_URL}/incentives/monthly-reward/`);
        if (cancelled) return;
        setData(response?.data || null);
      } catch (error) {
        // Never break the driver home because of a promotion call.
        if (!cancelled) setFailed(true);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, []);

  if (failed || !data || data.available === false) return null;

  const program = data.program || {};
  const qualified = data.status === "qualified" || data.status === "pending_payout" || data.status === "paid";
  const done = Number(data.qualifying_trips || 0);
  const target = Number(program.target_trips || data.target_trips || 75);
  const remaining = Math.max(0, Number(data.trips_remaining ?? target - done));
  const percent = Math.max(0, Math.min(100, Number(data.progress_percent || 0)));
  const reward = data.reward_amount || program.reward_amount || "2000.00";
  const language = (i18n?.language || "en").split("-")[0];

  return (
    <section
      className="driver-dashboard-content__section"
      data-testid="monthly-reward-card"
      style={styles.card}
      aria-label={t("incentives.monthlyReward.title")}
    >
      <h3 className="yds-section-title">{t("incentives.monthlyReward.title")}</h3>
      <p style={styles.period}>{periodLabel(data.period, language)}</p>

      <div style={styles.figures}>
        <div style={styles.figure}>
          <span style={styles.value} data-testid="monthly-reward-progress-text">
            {t("incentives.monthlyReward.progressText", { done, target })}
          </span>
          <span style={styles.label}>{t("incentives.monthlyReward.completedLabel")}</span>
        </div>
        <div style={styles.figure}>
          <span style={styles.value}>{formatMoney(reward)}</span>
          <span style={styles.label}>{t("incentives.monthlyReward.rewardLabel")}</span>
        </div>
      </div>

      <div
        style={styles.bar}
        role="progressbar"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={percent}
        aria-label={t("incentives.monthlyReward.progressLabel")}
      >
        <div style={{ ...styles.barFill, width: `${percent}%` }} />
      </div>

      <p style={styles.status} data-testid="monthly-reward-status">
        {qualified
          ? t("incentives.monthlyReward.qualified", { amount: formatMoney(reward) })
          : t("incentives.monthlyReward.remaining", { count: remaining })}
      </p>

      {data.status === "paid" ? <p style={styles.note}>{t("incentives.monthlyReward.paidNote")}</p> : null}

      {Array.isArray(data.history) && data.history.length > 0 ? (
        <ul style={styles.history} data-testid="monthly-reward-history">
          {data.history.slice(0, 3).map((item) => (
            <li key={item.period} style={styles.historyItem}>
              <span>{item.period}</span>
              <span>
                {t("incentives.monthlyReward.historyItem", {
                  trips: item.qualifying_trips,
                  amount: formatMoney(item.amount),
                })}
              </span>
            </li>
          ))}
        </ul>
      ) : null}
    </section>
  );
}

const styles = {
  card: { display: "grid", gap: "8px" },
  period: { margin: 0, fontSize: "13px", opacity: 0.7 },
  figures: { display: "flex", justifyContent: "space-between", gap: "12px" },
  figure: { display: "grid", gap: "2px" },
  value: { fontSize: "18px", fontWeight: 800 },
  label: { fontSize: "12px", opacity: 0.65 },
  bar: {
    height: "8px",
    borderRadius: "999px",
    background: "rgba(148, 163, 184, 0.25)",
    overflow: "hidden",
  },
  barFill: { height: "100%", borderRadius: "999px", background: "#00A651" },
  status: { margin: 0, fontSize: "14px", fontWeight: 600 },
  note: { margin: 0, fontSize: "12px", opacity: 0.7 },
  history: { margin: 0, padding: 0, listStyle: "none", display: "grid", gap: "4px" },
  historyItem: {
    display: "flex",
    justifyContent: "space-between",
    fontSize: "12px",
    opacity: 0.75,
  },
};
