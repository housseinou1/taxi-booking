import React, { useCallback, useEffect, useState } from "react";

import { API_URL } from "../apiConfig";
import { isDriverYalaUI } from "./yalaColors";
import "./DriverHallOfFame.css";
import { tr } from "../i18nText";

export default function DriverHallOfFame() {
  const yalaUI = isDriverYalaUI();
  const [data, setData] = useState({ my_recognitions: [], my_stats: {}, achievement_badges: [], driver_of_month: [], top_city: [], top_mauritania: [] });
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    try {
      const response = await fetch(`${API_URL}/drivers/hall-of-fame/`, {
        headers: { Authorization: `Bearer ${localStorage.getItem("access")}` },
      });
      const next = await response.json();
      if (response.ok) setData(next);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  return (
    <main className={yalaUI ? "hof-page hof-page--lyft driver-page--lyft" : "hof-page"}>
      <header className="hof-hero">
        {!yalaUI && (
          <button
            type="button"
            className="hof-hero__back"
            onClick={() => (window.location.href = "/driver/achievements")}
            aria-label={tr("ui.back_to_achievements", "Back to achievements")}
          >{tr("common.back", "Back")}</button>
        )}
        <span className="hof-hero__eyebrow" aria-hidden="true">{tr("ui.yala_driver_recognition", "Yala Driver Recognition")}</span>
        <h1>{tr("ui.hall_of_fame", "Hall of Fame")}</h1>
        <p>{tr("ui.celebrating_mauritania_s_most_loyal_trusted_and_accomplished", "Celebrating Mauritania's most loyal, trusted, and accomplished Yala drivers.")}</p>
      </header>
      {loading ? <p className="hof-loading">{tr("ui.calculating_hall_of_fame_rankings", "Calculating Hall of Fame rankings...")}</p> : (
        <>
          <RecognitionSection title={tr("ui.your_hall_of_fame", "Your Hall of Fame")} items={data.my_recognitions} empty="Complete lifetime milestones and lead your city to earn recognition." />
          <section className="hof-section" aria-labelledby="lifetime-progress">
            <h2 id="lifetime-progress">{tr("ui.your_lifetime_progress", "Your Lifetime Progress")}</h2>
            <div className="hof-progress" role="list" aria-label={tr("ui.lifetime_statistics", "Lifetime statistics")}>
              <div role="listitem"><b>{data.my_stats?.lifetime_completed_rides || 0}</b><span>{tr("ui.lifetime_completed_rides", "Lifetime completed rides")}</span></div>
              <div role="listitem"><b>{data.my_stats?.years_with_yala || 0}</b><span>{tr("ui.years_with_yala", "Years with Yala")}</span></div>
              <div role="listitem"><b>{data.my_stats?.performance_score || 0}</b><span>{tr("ui.performance_score", "Performance score")}</span></div>
            </div>
          </section>
          <section className="hof-section" aria-labelledby="achievement-badges">
            <h2 id="achievement-badges">{tr("ui.achievement_badges", "Achievement Badges")}</h2>
            {data.achievement_badges?.length ? (
              <ul className="hof-achievements" aria-label={tr("ui.achievement_badges_2", "Achievement badges")}>
                {data.achievement_badges.map((item) => (
                  <li key={item.id}>
                    <b aria-hidden="true">{item.icon || "Badge"}</b>
                    <strong>{item.name}</strong>
                    <small>{item.description}</small>
                  </li>
                ))}
              </ul>
            ) : <p className="hof-empty">{tr("ui.no_achievement_badges_earned_yet", "No achievement badges earned yet.")}</p>}
          </section>
          <RecognitionSection title={tr("ui.driver_of_the_month", "Driver of the Month")} items={data.driver_of_month} />
          <RecognitionSection title={tr("ui.top_drivers_in_mauritania", "Top Drivers in Mauritania")} items={data.top_mauritania} />
          <RecognitionSection title={tr("ui.top_drivers_by_city", "Top Drivers by City")} items={data.top_city} />
        </>
      )}
    </main>
  );
}

function RecognitionSection({ title, items = [], empty = "No winners recorded yet." }) {
  const headingId = title.replace(/\s+/g, "-").toLowerCase();
  return (
    <section className="hof-section" aria-labelledby={headingId}>
      <h2 id={headingId}>{title}</h2>
      {items.length === 0 ? <p className="hof-empty">{empty}</p> : (
        <ol className="hof-grid" aria-label={`${title} leaderboard`}>
          {items.map((item, index) => <RecognitionCard key={item.id} item={item} rank={index + 1} />)}
        </ol>
      )}
    </section>
  );
}

function RecognitionCard({ item, rank }) {
  return (
    <li className={`hof-card ${item.badge}`} aria-label={`Rank ${rank}: ${item.driver_name}, ${item.title}`}>
      <div className="hof-badge">{item.badge}</div>
      <span className="hof-card__category">{item.category.replaceAll("_", " ")}</span>
      <h3>{item.title}</h3>
      <strong>{item.driver_name}</strong>
      <p>{item.city || "Mauritania"} · {item.month ? `${item.month}/` : ""}{item.year}</p>
      <div className="hof-stats">
        <div><b>{item.lifetime_completed_rides}</b><small>{tr("ui.lifetime_rides", "Lifetime rides")}</small></div>
        <div><b>{item.years_with_yala}</b><small>{tr("ui.years_with_yala", "Years with Yala")}</small></div>
        <div><b>{item.performance_score}</b><small>{tr("ui.performance", "Performance")}</small></div>
      </div>
    </li>
  );
}
