import React, { useCallback, useEffect, useState } from "react";
import axios from "axios";

import { API_URL } from "../apiConfig";
import { bindDriverTheme } from "./themeRefresh";
import "./DriverAchievements.css";
import { tr } from "../i18nText";

function buildStyles(COLORS) {
  return {
    containerStyle: {
      minHeight: "100vh",
      backgroundColor: COLORS.darkNavy,
      padding: "20px 16px 100px",
      fontFamily: "-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif",
    },
    headerStyle: {
      display: "flex",
      justifyContent: "space-between",
      alignItems: "center",
      marginBottom: "24px",
      flexWrap: "wrap",
      gap: "12px",
    },
    titleStyle: {
      color: COLORS.white,
      fontSize: "22px",
      fontWeight: "800",
      margin: 0,
    },
    pointsBadgeStyle: {
      display: "flex",
      flexDirection: "column",
      alignItems: "center",
      padding: "8px 16px",
      borderRadius: "12px",
      background: `linear-gradient(135deg, ${COLORS.goldAccent}22, ${COLORS.goldAccent}44)`,
      border: `1px solid ${COLORS.goldAccent}66`,
    },
    headerActionsStyle: {
      display: "flex",
      alignItems: "center",
      gap: "8px",
    },
    hallButtonStyle: {
      minHeight: "44px",
      border: `1px solid ${COLORS.goldAccent}`,
      borderRadius: "999px",
      background: COLORS.goldAccent,
      color: COLORS.onPrimary === "#FFFFFF" ? "#111827" : COLORS.onPrimary,
      padding: "0 14px",
      fontWeight: "900",
      cursor: "pointer",
    },
    pointsLabelStyle: {
      color: COLORS.goldAccent,
      fontSize: "11px",
      fontWeight: "600",
      textTransform: "uppercase",
    },
    pointsValueStyle: {
      color: COLORS.white,
      fontSize: "18px",
      fontWeight: "900",
    },
    loadingStyle: {
      color: COLORS.textMuted,
      textAlign: "center",
      padding: "60px 20px",
      fontSize: "15px",
    },
    emptyStyle: {
      textAlign: "center",
      padding: "60px 20px",
    },
    emptyIconStyle: {
      fontSize: "48px",
      display: "block",
      marginBottom: "16px",
    },
    emptyTextStyle: {
      color: COLORS.white,
      fontSize: "16px",
      fontWeight: "600",
      margin: "0 0 8px",
    },
    emptySubtextStyle: {
      color: COLORS.textMuted,
      fontSize: "14px",
      margin: 0,
    },
    gridStyle: {
      display: "grid",
      gridTemplateColumns: "repeat(auto-fill, minmax(140px, 1fr))",
      gap: "12px",
    },
    cardStyle: {
      background: COLORS.cardBg,
      borderRadius: "14px",
      padding: "20px 12px",
      textAlign: "center",
      border: `1px solid ${COLORS.cardBorder}`,
    },
    badgeIconStyle: {
      fontSize: "36px",
      display: "block",
      marginBottom: "10px",
    },
    cardTitleStyle: {
      color: COLORS.white,
      fontSize: "13px",
      fontWeight: "700",
      margin: "0 0 6px",
    },
    cardDateStyle: {
      color: COLORS.textMuted,
      fontSize: "11px",
      margin: 0,
    },
  };
}

const { bag: driverTheme, syncDriverTheme } = bindDriverTheme(buildStyles);

export default function DriverAchievements() {
  const { yalaUI } = syncDriverTheme();
  const styles = driverTheme.styles;
  const token = localStorage.getItem("access");
  const [achievements, setAchievements] = useState([]);
  const [rewardPoints, setRewardPoints] = useState(0);
  const [dashboard, setDashboard] = useState(null);
  const [challenges, setChallenges] = useState([]);
  const [campaigns, setCampaigns] = useState([]);
  const [bonusSummary, setBonusSummary] = useState(null);
  const [loading, setLoading] = useState(true);

  const fetchAchievements = useCallback(async () => {
    try {
      const [achievementsRes, rewardsRes, dashboardRes, challengesRes, campaignsRes] = await Promise.all([
        axios.get(`${API_URL}/drivers/me/achievements/`, {
          headers: { Authorization: `Bearer ${token}` },
        }),
        axios.get(`${API_URL}/drivers/me/rewards/`, {
          headers: { Authorization: `Bearer ${token}` },
        }),
        axios.get(`${API_URL}/drivers/me/rewards/dashboard/`, {
          headers: { Authorization: `Bearer ${token}` },
        }),
        axios.get(`${API_URL}/drivers/me/challenges/`, {
          headers: { Authorization: `Bearer ${token}` },
        }),
        axios.get(`${API_URL}/incentives/my-progress/`, {
          headers: { Authorization: `Bearer ${token}` },
        }),
      ]);
      setAchievements(
        Array.isArray(achievementsRes.data?.achievements)
          ? achievementsRes.data.achievements
          : [],
      );
      setRewardPoints(rewardsRes.data?.points_balance || 0);
      setDashboard(dashboardRes.data || null);
      setChallenges(
        Array.isArray(challengesRes.data?.challenges)
          ? challengesRes.data.challenges
          : [],
      );
      setCampaigns(
        Array.isArray(campaignsRes.data?.active_campaigns)
          ? campaignsRes.data.active_campaigns
          : Array.isArray(campaignsRes.data?.campaigns)
            ? campaignsRes.data.campaigns
            : [],
      );
      setBonusSummary(campaignsRes.data?.bonus_summary || null);
    } catch (error) {
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    fetchAchievements();
  }, [fetchAchievements]);

  return (
    <div
      className={yalaUI ? "driver-page--lyft" : undefined}
      style={{
        ...styles.containerStyle,
        ...(yalaUI ? { minHeight: "auto", paddingTop: 12 } : null),
      }}
    >
      {!yalaUI && (
        <header style={styles.headerStyle}>
          <h1 style={styles.titleStyle}>{tr("ui.achievements_rewards", "Achievements & Rewards")}</h1>
          <div style={styles.headerActionsStyle}>
            <button style={styles.hallButtonStyle} onClick={() => (window.location.href = "/driver/hall-of-fame")}>{tr("ui.hall_of_fame", "Hall of Fame")}</button>
            <div style={styles.pointsBadgeStyle}>
              <span style={styles.pointsLabelStyle}>{tr("ui.reward_points", "Reward Points")}</span>
              <span style={styles.pointsValueStyle}>{rewardPoints}</span>
            </div>
          </div>
        </header>
      )}

      {yalaUI && (
        <div style={{ ...styles.headerActionsStyle, marginBottom: 16, justifyContent: "space-between" }}>
          <button style={styles.hallButtonStyle} onClick={() => (window.location.href = "/driver/hall-of-fame")}>{tr("ui.hall_of_fame", "Hall of Fame")}</button>
          <div style={styles.pointsBadgeStyle}>
            <span style={styles.pointsLabelStyle}>{tr("ui.reward_points", "Reward Points")}</span>
            <span style={styles.pointsValueStyle}>{rewardPoints}</span>
          </div>
        </div>
      )}

      {dashboard && (
        <section style={{ marginBottom: 20, background: styles.cardStyle.background, borderRadius: 14, padding: 16, border: styles.cardStyle.border }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 12 }}>
            <div>
              <div style={{ color: styles.pointsLabelStyle.color, fontSize: 11, fontWeight: 700, textTransform: "uppercase" }}>{tr("ui.current_level", "Current Level")}</div>
              <div style={{ color: styles.titleStyle.color, fontSize: 22, fontWeight: 900 }}>{dashboard.current_level}</div>
            </div>
            <div style={{ textAlign: "right" }}>
              <div style={{ color: styles.pointsLabelStyle.color, fontSize: 11 }}>{tr("ui.total_points", "Total Points")}</div>
              <div style={{ color: styles.pointsValueStyle.color, fontSize: 20, fontWeight: 900 }}>{dashboard.total_points}</div>
            </div>
          </div>
          <div
            style={{ height: 8, borderRadius: 999, background: "rgba(148,163,184,0.2)", overflow: "hidden", marginBottom: 8 }}
            role="progressbar"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={Math.round(dashboard.progress_percent || 0)}
            aria-label={`Progress to next level: ${Math.round(dashboard.progress_percent || 0)}%`}
          >
            <div style={{ width: `${dashboard.progress_percent || 0}%`, height: "100%", background: "linear-gradient(90deg,#00A651,#fbbf24)" }} />
          </div>
          <div style={{ color: styles.cardDateStyle.color, fontSize: 12, marginBottom: 12 }}>
            {dashboard.points_to_next_level > 0
              ? `${dashboard.points_to_next_level} points to ${dashboard.next_level || "next level"}`
              : "Maximum tier reached"}
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 8, fontSize: 12 }}>
            <div><strong>{dashboard.today_trips}</strong><br />{tr("ui.today_trips", "Today trips")}</div>
            <div><strong>{dashboard.weekly_trips}</strong><br />{tr("ui.week_trips", "Week trips")}</div>
            <div><strong>{dashboard.monthly_trips}</strong><br />{tr("ui.month_trips", "Month trips")}</div>
            <div><strong>{dashboard.today_earnings}</strong><br />{tr("ui.today_mru", "Today MRU")}</div>
            <div><strong>{dashboard.weekly_earnings}</strong><br />{tr("ui.week_mru", "Week MRU")}</div>
            <div><strong>{dashboard.monthly_earnings}</strong><br />{tr("ui.month_mru", "Month MRU")}</div>
          </div>
        </section>
      )}

      {campaigns.length > 0 && (
        <section style={{ marginBottom: 20 }}>
          <h2 style={{ ...styles.titleStyle, fontSize: 16, marginBottom: 10 }}>{tr("ui.incentive_campaigns", "Incentive Campaigns")}</h2>
          {bonusSummary ? (
            <div style={{ color: styles.cardDateStyle.color, fontSize: 12, marginBottom: 8 }}>
              Pending {bonusSummary.pending_bonus} MRU · Paid {bonusSummary.paid_bonus} MRU
            </div>
          ) : null}
          {campaigns.map((c) => (
            <div key={c.program_id || c.id} style={{ ...styles.cardStyle, marginBottom: 8, textAlign: "left", padding: 14 }}>
              <div style={{ display: "flex", justifyContent: "space-between", gap: 8 }}>
                <strong style={{ color: styles.cardTitleStyle.color }}>{c.name}</strong>
                <span style={{ color: styles.cardDateStyle.color, fontSize: 11 }}>{c.status}</span>
              </div>
              <div
                style={{ height: 6, borderRadius: 999, background: "rgba(148,163,184,0.2)", overflow: "hidden", margin: "8px 0" }}
                role="progressbar"
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={Math.round(c.progress_percent || 0)}
                aria-label={`${c.name} progress: ${Math.round(c.progress_percent || 0)}%`}
              >
                <div style={{ width: `${c.progress_percent || 0}%`, height: "100%", background: "#fbbf24" }} />
              </div>
              <div style={{ fontSize: 11, color: styles.cardDateStyle.color }}>
                {c.trips_completed ?? c.current_value}/{c.target_value} trips · {c.trips_remaining ?? 0} remaining · Est. {c.estimated_bonus} MRU
              </div>
              {c.expires_at ? (
                <div style={{ fontSize: 11, color: styles.cardDateStyle.color, marginTop: 4 }}>
                  Expires {new Date(c.expires_at).toLocaleDateString()}
                </div>
              ) : null}
            </div>
          ))}
        </section>
      )}

      {challenges.length > 0 && (
        <section style={{ marginBottom: 20 }}>
          <h2 style={{ ...styles.titleStyle, fontSize: 16, marginBottom: 10 }}>{tr("ui.weekly_challenges", "Weekly Challenges")}</h2>
          {challenges.map((c) => (
            <div key={c.id} style={{ ...styles.cardStyle, marginBottom: 8, textAlign: "left", padding: 14 }}>
              <div style={{ display: "flex", justifyContent: "space-between", gap: 8 }}>
                <strong style={{ color: styles.cardTitleStyle.color }}>{c.name}</strong>
                <span style={{ color: styles.cardDateStyle.color, fontSize: 11 }}>{c.status}</span>
              </div>
              <div style={{ color: styles.cardDateStyle.color, fontSize: 12, margin: "6px 0" }}>{c.description}</div>
              <div
                style={{ height: 6, borderRadius: 999, background: "rgba(148,163,184,0.2)", overflow: "hidden" }}
                role="progressbar"
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={Math.round(c.progress_percent || 0)}
                aria-label={`${c.name} challenge progress: ${Math.round(c.progress_percent || 0)}%`}
              >
                <div style={{ width: `${c.progress_percent || 0}%`, height: "100%", background: "#00A651" }} />
              </div>
              <div style={{ fontSize: 11, color: styles.cardDateStyle.color, marginTop: 4 }}>
                {c.current_value}/{c.target_value} · +{c.reward_points} pts · {c.reward_amount} MRU
              </div>
            </div>
          ))}
        </section>
      )}

      <h2 style={{ ...styles.titleStyle, fontSize: 16, marginBottom: 10 }}>{tr("ui.achievement_badges", "Achievement Badges")}</h2>

      {loading ? (
        <div style={styles.loadingStyle}>{tr("ui.loading_achievements", "Loading achievements...")}</div>
      ) : achievements.length === 0 ? (
        <div style={styles.emptyStyle}>
          <span style={styles.emptyIconStyle}>🏆</span>
          <p style={styles.emptyTextStyle}>{tr("ui.no_achievements_earned_yet", "No achievements earned yet.")}</p>
          <p style={styles.emptySubtextStyle}>{tr("ui.complete_rides_and_maintain_high_ratings_to_unlock_achieveme", "Complete rides and maintain high ratings to unlock achievements.")}</p>
        </div>
      ) : (
        <div style={styles.gridStyle}>
          {achievements.map((achievement) => (
            <div key={achievement.id} style={styles.cardStyle}>
              <span style={styles.badgeIconStyle}>{achievement.icon || "🏅"}</span>
              <h3 style={styles.cardTitleStyle}>{achievement.name}</h3>
              <p style={styles.cardDateStyle}>
                {achievement.earned_at
                  ? new Date(achievement.earned_at).toLocaleDateString()
                  : ""}
              </p>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
