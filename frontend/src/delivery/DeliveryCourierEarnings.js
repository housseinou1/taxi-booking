import React, { useCallback, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";

import { API_URL } from "../apiConfig";
import CourierSubpageShell from "./CourierSubpageShell";
import { apiRequest } from "./DeliveryShared";
import { formatMru, sectionCopy, sectionLanguage } from "./deliverySectionCopy";
import "./delivery-courier-flow.css";
import "./delivery-courier-sections.css";

const PERIODS = [
  ["today", "today"],
  ["yesterday", "yesterday"],
  ["week", "thisWeek"],
  ["month", "thisMonth"],
  ["year", "thisYear"],
  ["all", "allTime"],
  ["custom", "custom"],
];

export default function DeliveryCourierEarnings() {
  const { i18n } = useTranslation();
  const copy = sectionCopy(i18n.language);
  const [period, setPeriod] = useState("today");
  const [start, setStart] = useState("");
  const [end, setEnd] = useState("");
  const [data, setData] = useState(null);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    setError("");
    const params = new URLSearchParams({ period });
    if (period === "custom") {
      if (!start || !end) return;
      params.set("start", start);
      params.set("end", end);
    }
    try {
      const payload = await apiRequest(`${API_URL}/deliveries/courier/earnings/?${params.toString()}`);
      setData(payload);
    } catch (err) {
      setError(sectionLanguage(i18n.language) === "en" ? err.message || copy.loading : copy.profileRequired);
    }
  }, [copy.loading, copy.profileRequired, end, i18n.language, period, start]);

  useEffect(() => {
    load();
  }, [load]);

  const selected = data?.selected || data?.[period] || data?.today || {};
  const totals = data?.totals || {};
  const bars = ["today", "week", "month", "year"].map((key) => ({
    key,
    label: copy[PERIODS.find((item) => item[0] === key)[1]],
    value: Number(data?.[key]?.earnings || 0),
  }));
  const max = Math.max(...bars.map((bar) => bar.value), 0);

  return (
    <CourierSubpageShell title={copy.earnings} activeNav="earnings">
      <div className="yds-periods">
        {PERIODS.map(([key, label]) => (
          <button
            key={key}
            type="button"
            className={period === key ? "is-active" : ""}
            onClick={() => setPeriod(key)}
          >
            {copy[label]}
          </button>
        ))}
      </div>
      {period === "custom" ? (
        <div className="yds-toolbar">
          <label>
            {copy.custom}
            <input type="date" value={start} onChange={(event) => setStart(event.target.value)} />
          </label>
          <label>
            {copy.custom}
            <input type="date" value={end} onChange={(event) => setEnd(event.target.value)} />
          </label>
        </div>
      ) : null}
      {error ? <p className="yds-error">{error}</p> : null}
      <p className="yds-note">{copy.policy}</p>
      {data ? (
      <>
      <div className="yds-grid">
        <article className="yds-stat"><span>{copy.net}</span><strong>{formatMru(selected.earnings)}</strong></article>
        <article className="yds-stat"><span>{copy.gross}</span><strong>{formatMru(selected.gross)}</strong></article>
        <article className="yds-stat"><span>{copy.commission}</span><strong>{formatMru(selected.commission)}</strong></article>
        <article className="yds-stat"><span>{copy.completedCount}</span><strong>{selected.count ?? 0}</strong></article>
        <article className="yds-stat"><span>{copy.totalEarnings}</span><strong>{formatMru(totals.net)}</strong></article>
        <article className="yds-stat"><span>{copy.pendingEarnings}</span><strong>{formatMru(totals.pending_earnings)}</strong></article>
        <article className="yds-stat"><span>{copy.availableEarnings}</span><strong>{formatMru(totals.available_earnings)}</strong></article>
      </div>
      <section className="yds-card">
        <div className="yds-bars">
          {bars.map((bar) => (
            <div className="yds-bar" key={bar.key}>
              <span>{bar.label}</span>
              <div><i style={{ width: max > 0 ? `${(bar.value / max) * 100}%` : "0%" }} /></div>
              <strong>{formatMru(bar.value)}</strong>
            </div>
          ))}
        </div>
      </section>
      </>
      ) : null}
    </CourierSubpageShell>
  );
}
