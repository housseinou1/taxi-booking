import React, { useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";

import { operatingPlaceKind } from "./majorOperatingCities";
import {
  NATIONAL_OVERVIEW_VALUE,
  operatingCityNamesForAccess,
} from "./officialCityOptions";
import { fetchCityOperations } from "./cityManagementApi";
import { useOptionalPermissions } from "../permissions/PermissionContext";
import { apiErrorMessage } from "../layouts/errors/apiErrorMessage";

const PERIODS = [
  ["today", "Today"],
  ["yesterday", "Yesterday"],
  ["week", "This week"],
  ["month", "This month"],
  ["year", "This year"],
  ["custom", "Custom period"],
  ["all", "All time"],
];

const RANKS = [
  ["service_revenue_mru", "Service revenue"],
  ["yala_commission_mru", "YALA commissions"],
  ["drivers", "Total drivers"],
  ["riders", "Total riders"],
  ["couriers", "Total couriers"],
  ["completed_rides", "Completed rides"],
  ["completed_deliveries", "Completed deliveries"],
  ["ambassador_rewards_mru", "Ambassador performance"],
];

function money(value) {
  if (value === null || value === undefined || value === "") return "—";
  return `${value} MRU`;
}

function numberValue(row, key) {
  const raw = row?.[key];
  if (typeof raw === "number") return raw;
  const parsed = Number(raw);
  return Number.isFinite(parsed) ? parsed : 0;
}

function blankPerformanceRow(name) {
  return {
    city_id: `catalog-${name}`,
    name,
    drivers: 0,
    riders: 0,
    couriers: 0,
    online_drivers: 0,
    online_couriers: 0,
    completed_rides: 0,
    completed_deliveries: 0,
    service_revenue_mru: "0.00",
    driver_earnings_mru: "0.00",
    courier_earnings_mru: "0.00",
    yala_commission_mru: "0.00",
    ambassador_rewards_mru: "0.00",
  };
}

function MetricCard({ label, value }) {
  return (
    <div className="cmc-metric-card">
      <span className="cmc-metric-card__label">{label}</span>
      <strong className="cmc-metric-card__value notranslate" translate="no">
        {value ?? "—"}
      </strong>
    </div>
  );
}

export default function CityPerformanceBoard({
  includeTest,
  selectedCityId,
  onSelectCity,
  canViewUnassigned = false,
}) {
  const { t } = useTranslation();
  const permissions = useOptionalPermissions()?.permissions;
  const cityNames = operatingCityNamesForAccess(permissions);

  const [period, setPeriod] = useState("all");
  const [start, setStart] = useState("");
  const [end, setEnd] = useState("");
  const [rank, setRank] = useState("service_revenue_mru");
  const [rankOpen, setRankOpen] = useState(false);
  const [unassignedOpen, setUnassignedOpen] = useState(false);
  const [report, setReport] = useState(null);
  const [error, setError] = useState("");

  const cityFilter = selectedCityId || NATIONAL_OVERVIEW_VALUE;

  useEffect(() => {
    if (period === "custom" && (!start || !end)) return undefined;
    let cancelled = false;
    setReport(null);
    fetchCityOperations({
      report: "performance",
      period,
      start,
      end,
      include_test: includeTest ? "1" : "0",
    })
      .then((response) => {
        if (!cancelled) {
          setReport(response.data);
          setError("");
        }
      })
      .catch((err) => {
        if (!cancelled) setError(apiErrorMessage(err, { resource: "City performance" }));
      });
    return () => {
      cancelled = true;
    };
  }, [period, start, end, includeTest]);

  const rows = useMemo(() => {
    const source = Array.isArray(report?.rows) ? report.rows : [];
    const byName = new Map(source.map((row) => [row.name, row]));
    return cityNames.map((name) => byName.get(name) || blankPerformanceRow(name));
  }, [report, cityNames]);

  const selectedRow = useMemo(() => {
    if (!cityFilter || cityFilter === NATIONAL_OVERVIEW_VALUE) return null;
    return (
      rows.find((row) => String(row.city_id) === String(cityFilter)) ||
      rows.find((row) => row.name === cityFilter) ||
      null
    );
  }, [rows, cityFilter]);

  const scopeLabel = selectedRow
    ? selectedRow.name
    : t("cityPerformance.nationalOverview", {
        defaultValue: "National Overview (All Cities)",
      });

  const display = useMemo(() => {
    if (selectedRow) return selectedRow;
    return {
      drivers: report?.national?.drivers ?? 0,
      riders: report?.national?.riders ?? 0,
      couriers: report?.national?.couriers ?? 0,
      online_drivers: report?.national?.online_drivers ?? 0,
      online_couriers: report?.national?.online_couriers ?? 0,
      completed_rides: report?.national?.completed_rides ?? 0,
      completed_deliveries: report?.national?.completed_deliveries ?? 0,
      service_revenue_mru: report?.national?.service_revenue_mru ?? "0.00",
      driver_earnings_mru: report?.national?.driver_earnings_mru ?? "0.00",
      courier_earnings_mru: report?.national?.courier_earnings_mru ?? "0.00",
      yala_commission_mru: report?.national?.yala_commission_mru ?? "0.00",
      ambassador_rewards_mru: report?.national?.ambassador_rewards_mru ?? "0.00",
    };
  }, [selectedRow, report]);

  const ranked = useMemo(() => {
    return [...rows].sort((left, right) => numberValue(right, rank) - numberValue(left, rank));
  }, [rows, rank]);
  const peak = ranked.reduce((highest, row) => Math.max(highest, numberValue(row, rank)), 0);

  const cityOptions = useMemo(
    () => [
      {
        value: NATIONAL_OVERVIEW_VALUE,
        label: t("cityPerformance.nationalOverview", {
          defaultValue: "National Overview (All Cities)",
        }),
      },
      ...cityNames.map((name) => ({
        value: String(rows.find((row) => row.name === name)?.city_id || name),
        label:
          operatingPlaceKind(name) === "village"
            ? `${name} (${t("cityPerformance.village", { defaultValue: "village" })})`
            : name,
      })),
    ],
    [cityNames, rows, t]
  );

  const selectCity = (value) => {
    onSelectCity?.(value === NATIONAL_OVERVIEW_VALUE ? null : value);
  };

  return (
    <section className="cmc-perf cmc-perf--dashboard" aria-label="City performance">
      <div className="cmc-perf-toolbar">
        <div>
          <h3>{t("cityPerformance.title", { defaultValue: "City performance" })}</h3>
          <p className="cmc-hint">
            <span className="notranslate" translate="no">
              {scopeLabel}
            </span>
            {" · "}
            {report?.period_label || t("cityPerformance.allTime", { defaultValue: "All time" })}
            {" · "}
            {t("cityPerformance.amountsInMru", { defaultValue: "amounts in MRU" })}
          </p>
        </div>

        <label className="cmc-field cmc-perf-select">
          <span>{t("cityPerformance.citySelection", { defaultValue: "City selection" })}</span>
          <select
            className="notranslate"
            translate="no"
            value={
              cityFilter === NATIONAL_OVERVIEW_VALUE
                ? NATIONAL_OVERVIEW_VALUE
                : String(selectedRow?.city_id || cityFilter)
            }
            onChange={(event) => selectCity(event.target.value)}
          >
            {cityOptions.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
        </label>

        <label className="cmc-field cmc-perf-select">
          <span>{t("cityPerformance.reportingPeriod", { defaultValue: "Reporting period" })}</span>
          <select value={period} onChange={(event) => setPeriod(event.target.value)}>
            {PERIODS.map(([id, label]) => (
              <option key={id} value={id}>
                {t(`cityPerformance.period.${id}`, { defaultValue: label })}
              </option>
            ))}
          </select>
        </label>
      </div>

      {period === "custom" ? (
        <div className="cmc-perf-dates">
          <label className="cmc-field">
            <span>{t("cityPerformance.startDate", { defaultValue: "Start date" })}</span>
            <input type="date" value={start} onChange={(event) => setStart(event.target.value)} />
          </label>
          <label className="cmc-field">
            <span>{t("cityPerformance.endDate", { defaultValue: "End date" })}</span>
            <input type="date" value={end} onChange={(event) => setEnd(event.target.value)} />
          </label>
        </div>
      ) : null}

      {error ? <p className="cmc-error">{error}</p> : null}
      {!report && !error ? (
        <p className="cmc-op-loading">
          {t("cityPerformance.loading", { defaultValue: "Loading city performance…" })}
        </p>
      ) : null}

      {report ? (
        <>
          <div className="cmc-perf-section">
            <h4>{t("cityPerformance.operational", { defaultValue: "Operational performance" })}</h4>
            <div className="cmc-metric-grid">
              <MetricCard
                label={t("cityPerformance.totalDrivers", { defaultValue: "Total drivers" })}
                value={display.drivers}
              />
              <MetricCard
                label={t("cityPerformance.totalRiders", { defaultValue: "Total riders" })}
                value={display.riders}
              />
              <MetricCard
                label={t("cityPerformance.totalCouriers", { defaultValue: "Total couriers" })}
                value={display.couriers}
              />
              <MetricCard
                label={t("cityPerformance.onlineDrivers", { defaultValue: "Online drivers" })}
                value={display.online_drivers}
              />
              <MetricCard
                label={t("cityPerformance.onlineCouriers", { defaultValue: "Online couriers" })}
                value={display.online_couriers}
              />
              <MetricCard
                label={t("cityPerformance.completedRides", { defaultValue: "Completed rides" })}
                value={display.completed_rides}
              />
              <MetricCard
                label={t("cityPerformance.completedDeliveries", {
                  defaultValue: "Completed deliveries",
                })}
                value={display.completed_deliveries}
              />
            </div>
          </div>

          <div className="cmc-perf-section">
            <h4>{t("cityPerformance.financial", { defaultValue: "Financial performance" })}</h4>
            <div className="cmc-metric-grid">
              <MetricCard
                label={t("cityPerformance.serviceRevenue", { defaultValue: "Total service revenue" })}
                value={money(display.service_revenue_mru)}
              />
              <MetricCard
                label={t("cityPerformance.driverEarnings", { defaultValue: "Driver earnings" })}
                value={money(display.driver_earnings_mru)}
              />
              <MetricCard
                label={t("cityPerformance.courierEarnings", { defaultValue: "Courier earnings" })}
                value={money(display.courier_earnings_mru)}
              />
              <MetricCard
                label={t("cityPerformance.yalaCommissions", { defaultValue: "YALA commissions" })}
                value={money(display.yala_commission_mru)}
              />
              <MetricCard
                label={t("cityPerformance.ambassadorRewards", { defaultValue: "Ambassador rewards" })}
                value={money(display.ambassador_rewards_mru)}
              />
            </div>
          </div>

          <details
            className="cmc-perf-collapse"
            open={rankOpen}
            onToggle={(event) => setRankOpen(event.target.open)}
          >
            <summary>
              {t("cityPerformance.cityRanking", { defaultValue: "City ranking" })}
            </summary>
            <div className="cmc-perf-rank">
              <label className="cmc-field cmc-perf-select">
                <span>{t("cityPerformance.rankBy", { defaultValue: "Rank cities by" })}</span>
                <select value={rank} onChange={(event) => setRank(event.target.value)}>
                  {RANKS.map(([id, label]) => (
                    <option key={id} value={id}>
                      {t(`cityPerformance.rank.${id}`, { defaultValue: label })}
                    </option>
                  ))}
                </select>
              </label>
              {rankOpen ? (
                <div className="cmc-perf-bars" role="list">
                  {ranked.map((row, index) => {
                    const value = numberValue(row, rank);
                    const width = peak > 0 ? Math.max(4, Math.round((value / peak) * 100)) : 0;
                    return (
                      <button
                        key={row.city_id}
                        type="button"
                        role="listitem"
                        className={`cmc-perf-bar${
                          selectedRow?.city_id === row.city_id ? " is-selected" : ""
                        }`}
                        onClick={() => selectCity(String(row.city_id))}
                      >
                        <span className="cmc-perf-bar__rank">{index + 1}</span>
                        <span className="notranslate" translate="no">
                          {row.name}
                        </span>
                        <div>
                          <i style={{ width: `${width}%` }} />
                        </div>
                        <strong className="notranslate" translate="no">
                          {String(row[rank]).includes(".") ? money(row[rank]) : row[rank]}
                        </strong>
                      </button>
                    );
                  })}
                </div>
              ) : null}
            </div>
          </details>

          {canViewUnassigned && report.unassigned ? (
            <details
              className="cmc-perf-collapse"
              open={unassignedOpen}
              onToggle={(event) => setUnassignedOpen(event.target.open)}
            >
              <summary>
                {t("cityPerformance.unassignedAccounts", {
                  defaultValue: "Unassigned accounts",
                })}
              </summary>
              <p className="cmc-hint">
                {t("cityPerformance.unassignedNote", {
                  defaultValue:
                    "Accounts without a verified operating city. Unassigned is not a city.",
                })}
              </p>
              {unassignedOpen ? (
                <div className="cmc-metric-grid">
                  <MetricCard
                    label={t("cityPerformance.totalDrivers", { defaultValue: "Total drivers" })}
                    value={report.unassigned.drivers}
                  />
                  <MetricCard
                    label={t("cityPerformance.totalRiders", { defaultValue: "Total riders" })}
                    value={report.unassigned.riders}
                  />
                  <MetricCard
                    label={t("cityPerformance.totalCouriers", { defaultValue: "Total couriers" })}
                    value={report.unassigned.couriers}
                  />
                  <MetricCard
                    label={t("cityPerformance.serviceRevenue", {
                      defaultValue: "Total service revenue",
                    })}
                    value={money(report.unassigned.service_revenue_mru)}
                  />
                  <MetricCard
                    label={t("cityPerformance.yalaCommissions", {
                      defaultValue: "YALA commissions",
                    })}
                    value={money(report.unassigned.yala_commission_mru)}
                  />
                </div>
              ) : null}
            </details>
          ) : null}
        </>
      ) : null}
    </section>
  );
}
