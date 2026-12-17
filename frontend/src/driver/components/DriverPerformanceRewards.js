import React, { useEffect, useRef, useState } from "react";
import { API_URL } from "../../apiConfig";
import authenticatedApi from "../../auth/authenticatedApi";
import { navigateInApp } from "../../navigation/inAppNavigation";
import DriverPerformanceStrip from "./DriverPerformanceStrip";
import MonthlyRewardCard from "./MonthlyRewardCard";

const REWARD_SURFACE = {
  background: "#fff",
  color: "#0f172a",
  borderRadius: 16,
  border: "1px solid rgba(15, 23, 42, 0.08)",
  padding: "14px 16px",
  marginBottom: 14,
};

/**
 * "Performance & rewards" — the trip statistics (trips today, rating, acceptance,
 * completion, cancellations) and the monthly rewards programme that used to live on the
 * Driver home screen. The home screen is now map-first, so they live on the Earnings
 * page and are reachable from the main menu ("Performance & rewards").
 *
 * Every request is best-effort: a failed request only hides that block, it never breaks
 * the Earnings page.
 */
export default function DriverPerformanceRewards({ focus = false }) {
  const [stats, setStats] = useState(null);
  const [todayEarnings, setTodayEarnings] = useState(0);
  const sectionRef = useRef(null);

  useEffect(() => {
    let cancelled = false;
    Promise.all([
      authenticatedApi.get(`${API_URL}/drivers/me/stats/`).catch(() => null),
      authenticatedApi.get(`${API_URL}/rides/driver/earnings/`).catch(() => null),
    ]).then(([statsRes, earningsRes]) => {
      if (cancelled) return;
      if (statsRes?.data && typeof statsRes.data === "object") setStats(statsRes.data);
      const today = Number(earningsRes?.data?.today_earnings);
      if (Number.isFinite(today)) setTodayEarnings(today);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (focus && sectionRef.current?.scrollIntoView) {
      sectionRef.current.scrollIntoView({ block: "start" });
    }
  }, [focus]);

  return (
    <section
      ref={sectionRef}
      id="performance"
      className="driver-earnings__performance"
      aria-label="Performance and rewards"
    >
      <h3 className="driver-earnings__section-title">Performance &amp; rewards</h3>
      <DriverPerformanceStrip
        stats={stats}
        todayEarnings={todayEarnings}
        onOpenEarnings={() => navigateInApp("/driver/earnings")}
      />
      {/* The reward card is designed for the light Driver home; keep it on a light surface
          inside the dark Earnings page. */}
      <div style={REWARD_SURFACE}>
        <MonthlyRewardCard />
      </div>
    </section>
  );
}
