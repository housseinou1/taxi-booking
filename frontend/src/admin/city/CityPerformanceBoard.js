import React, { useEffect, useMemo, useState } from "react";

import CouriersManagement from "../delivery/CouriersManagement";
import DriversManagementPage from "../drivers/DriversManagementPage";
import RidersManagementPage from "../riders/RidersManagementPage";
import { operatingPlaceKind } from "./majorOperatingCities";
import { officialCityNamesForAccess } from "./officialCityOptions";
import { fetchCityOperations } from "./cityManagementApi";
import { useOptionalPermissions } from "../permissions/PermissionContext";
import { apiErrorMessage } from "../layouts/errors/apiErrorMessage";

const PERIODS = [
  ["today", "Today"],
  ["yesterday", "Yesterday"],
  ["week", "This week"],
  ["month", "This month"],
  ["year", "This year"],
  ["custom", "Custom"],
  ["all", "All time"],
];

const RANKS = [
  ["drivers", "Registered drivers"],
  ["riders", "Registered riders"],
  ["couriers", "Registered couriers"],
  ["new_registrations", "New registrations"],
  ["completed_rides", "Completed rides"],
  ["completed_deliveries", "Completed deliveries"],
  ["service_revenue_mru", "Service revenue"],
  ["yala_commission_mru", "YALA earnings"],
];

const TABS = [
  ["overview", "Overview"],
  ["drivers", "Drivers"],
  ["riders", "Riders"],
  ["delivery", "Delivery"],
  ["finance", "Finance"],
];

function money(value) {
  if (value === null || value === undefined || value === "") return "Not recorded";
  return `${value} MRU`;
}

function numberValue(row, key) {
  const raw = row[key];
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
    new_registrations: 0,
    completed_rides: 0,
    completed_deliveries: 0,
    service_revenue_mru: "0.00",
    driver_earnings_mru: "0.00",
    courier_earnings_mru: "0.00",
    yala_commission_mru: "0.00",
    ambassador_rewards_mru: "0.00",
  };
}

export default function CityPerformanceBoard({ includeTest, selectedCity, onOpenCity }) {
  const [period, setPeriod] = useState("all");
  const [start, setStart] = useState("");
  const [end, setEnd] = useState("");
  const [rank, setRank] = useState("service_revenue_mru");
  const [tab, setTab] = useState("overview");
  const [report, setReport] = useState(null);
  const [error, setError] = useState("");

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

  const allowedCityNames = officialCityNamesForAccess(useOptionalPermissions()?.permissions);
  const rows = useMemo(() => {
    const source = Array.isArray(report?.rows) ? report.rows : [];
    const byName = new Map(source.map((row) => [row.name, row]));
    return allowedCityNames.map((name) => byName.get(name) || blankPerformanceRow(name));
  }, [report, allowedCityNames]);
  const ranked = useMemo(() => {
    return [...rows].sort((left, right) => numberValue(right, rank) - numberValue(left, rank));
  }, [rows, rank]);
  const peak = ranked.reduce((highest, row) => Math.max(highest, numberValue(row, rank)), 0);
  const selected = rows.find((row) => row.city_id === selectedCity?.city_id) || null;

  return (
    <section className="cmc-perf" aria-label="City performance">
      <div className="cmc-op-head">
        <div>
          <h3>City performance</h3>
          <p>{report?.period_label || "All time"} · amounts in MRU</p>
        </div>
        <div className="cmc-perf-periods" role="group" aria-label="Reporting period">
          {PERIODS.map(([id, label]) => (
            <button
              key={id}
              type="button"
              className={period === id ? "is-selected" : ""}
              onClick={() => setPeriod(id)}
            >
              {label}
            </button>
          ))}
        </div>
      </div>
      {period === "custom" ? (
        <div className="cmc-perf-dates">
          <label>
            Start
            <input type="date" value={start} onChange={(event) => setStart(event.target.value)} />
          </label>
          <label>
            End
            <input type="date" value={end} onChange={(event) => setEnd(event.target.value)} />
          </label>
        </div>
      ) : null}
      {error ? <p className="cmc-error">{error}</p> : null}
      {!report && !error ? <p className="cmc-op-loading">Loading city performance…</p> : null}
      {report && !Array.isArray(report.rows) ? <p className="cmc-op-loading">City performance figures are unavailable.</p> : null}
      {Array.isArray(report?.rows) ? (
        <>
          <div className="cmc-perf-scroll">
            <table className="cmc-table cmc-perf-summary">
              <caption>Drivers, riders, couriers, revenue and YALA earnings by city</caption>
              <thead>
                <tr>
                  <th>City</th>
                  <th>Drivers</th>
                  <th>Riders</th>
                  <th>Couriers</th>
                  <th>Revenue</th>
                  <th>YALA earnings</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => (
                  <tr key={`summary-${row.city_id}`}>
                    <td>
                      <button type="button" className="cmc-link" onClick={() => onOpenCity?.(row.city_id)}>
                        {operatingPlaceKind(row.name) === "village" ? `${row.name} (village)` : row.name}
                      </button>
                    </td>
                    <td>{row.drivers}</td>
                    <td>{row.riders}</td>
                    <td>{row.couriers}</td>
                    <td>{money(row.service_revenue_mru)}</td>
                    <td>{money(row.yala_commission_mru)}</td>
                  </tr>
                ))}
                {report.unassigned ? (
                  <tr>
                    <td>Unassigned</td>
                    <td>{report.unassigned.drivers}</td>
                    <td>{report.unassigned.riders}</td>
                    <td>{report.unassigned.couriers}</td>
                    <td>{money(report.unassigned.service_revenue_mru)}</td>
                    <td>{money(report.unassigned.yala_commission_mru)}</td>
                  </tr>
                ) : null}
                <tr>
                  <td>National total</td>
                  <td>{report.national.drivers}</td>
                  <td>{report.national.riders}</td>
                  <td>{report.national.couriers}</td>
                  <td>{money(report.national.service_revenue_mru)}</td>
                  <td>{money(report.national.yala_commission_mru)}</td>
                </tr>
              </tbody>
            </table>
          </div>
          <div className="cmc-perf-scroll">
            <table className="cmc-table cmc-perf-table">
              <thead>
                <tr>
                  <th>City</th>
                  <th>Drivers</th>
                  <th>Riders</th>
                  <th>Couriers</th>
                  <th>Online drivers</th>
                  <th>Online couriers</th>
                  <th>Completed rides</th>
                  <th>Completed deliveries</th>
                  <th>Service revenue</th>
                  <th>Driver earnings</th>
                  <th>Courier earnings</th>
                  <th>YALA commissions</th>
                  <th>Ambassador rewards</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => (
                  <tr key={row.city_id}>
                    <td>
                      <button type="button" className="cmc-link" onClick={() => onOpenCity?.(row.city_id)}>
                        {operatingPlaceKind(row.name) === "village" ? `${row.name} (village)` : row.name}
                      </button>
                    </td>
                    <td>{row.drivers}</td>
                    <td>{row.riders}</td>
                    <td>{row.couriers}</td>
                    <td>{row.online_drivers}</td>
                    <td>{row.online_couriers}</td>
                    <td>{row.completed_rides}</td>
                    <td>{row.completed_deliveries}</td>
                    <td>{money(row.service_revenue_mru)}</td>
                    <td>{money(row.driver_earnings_mru)}</td>
                    <td>{money(row.courier_earnings_mru)}</td>
                    <td>{money(row.yala_commission_mru)}</td>
                    <td>{money(row.ambassador_rewards_mru)}</td>
                  </tr>
                ))}
                {report.unassigned ? (
                  <tr>
                    <td>Unassigned</td>
                    <td>{report.unassigned.drivers}</td>
                    <td>{report.unassigned.riders}</td>
                    <td>{report.unassigned.couriers}</td>
                    <td>{report.unassigned.online_drivers}</td>
                    <td>{report.unassigned.online_couriers}</td>
                    <td>{report.unassigned.completed_rides}</td>
                    <td>{report.unassigned.completed_deliveries}</td>
                    <td>{money(report.unassigned.service_revenue_mru)}</td>
                    <td>{money(report.unassigned.driver_earnings_mru)}</td>
                    <td>{money(report.unassigned.courier_earnings_mru)}</td>
                    <td>{money(report.unassigned.yala_commission_mru)}</td>
                    <td>{money(report.unassigned.ambassador_rewards_mru)}</td>
                  </tr>
                ) : null}
                <tr>
                  <td>National total</td>
                  <td>{report.national.drivers}</td>
                  <td>{report.national.riders}</td>
                  <td>{report.national.couriers}</td>
                  <td>{report.national.online_drivers}</td>
                  <td>{report.national.online_couriers}</td>
                  <td>{report.national.completed_rides}</td>
                  <td>{report.national.completed_deliveries}</td>
                  <td>{money(report.national.service_revenue_mru)}</td>
                  <td>{money(report.national.driver_earnings_mru)}</td>
                  <td>{money(report.national.courier_earnings_mru)}</td>
                  <td>{money(report.national.yala_commission_mru)}</td>
                  <td>{money(report.national.ambassador_rewards_mru)}</td>
                </tr>
              </tbody>
            </table>
          </div>
          <div className="cmc-perf-rank">
            <label>
              Rank cities by
              <select value={rank} onChange={(event) => setRank(event.target.value)}>
                {RANKS.map(([id, label]) => (
                  <option key={id} value={id}>
                    {label}
                  </option>
                ))}
              </select>
            </label>
            <div className="cmc-perf-bars">
              {ranked.slice(0, 8).map((row) => {
                const value = numberValue(row, rank);
                const width = peak > 0 ? Math.max(4, Math.round((value / peak) * 100)) : 0;
                return (
                  <div key={row.city_id} className="cmc-perf-bar">
                    <span>{row.name}</span>
                    <div>
                      <i style={{ width: `${width}%` }} />
                    </div>
                    <strong>{String(row[rank]).includes(".") ? money(row[rank]) : row[rank]}</strong>
                  </div>
                );
              })}
            </div>
          </div>
        </>
      ) : null}
      {selectedCity ? (
        <div className="cmc-perf-city">
          <h4>{selectedCity.name}</h4>
          <div className="cmc-perf-tabs" role="tablist">
            {TABS.map(([id, label]) => (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={tab === id}
                className={tab === id ? "is-selected" : ""}
                onClick={() => setTab(id)}
              >
                {label}
              </button>
            ))}
          </div>
          {tab === "overview" ? (
            <div className="cmc-op-grid">
              <p>
                New registrations in this period: {selected?.new_registrations ?? "—"}
              </p>
              <p>Completed rides: {selected?.completed_rides ?? selectedCity.drivers?.completed_rides ?? "—"}</p>
              <p>Completed deliveries: {selected?.completed_deliveries ?? selectedCity.couriers?.completed_deliveries ?? "—"}</p>
              <p>Rides also counted in another city: {selectedCity.overlap?.completed_rides ?? 0}</p>
            </div>
          ) : null}
          {tab === "drivers" ? <DriversManagementPage lockedCity={selectedCity.name} /> : null}
          {tab === "riders" ? <RidersManagementPage lockedCity={selectedCity.name} /> : null}
          {tab === "delivery" ? (
            <CouriersManagement embedded lockedCity={selectedCity.name} pathname="/admin/cities" />
          ) : null}
          {tab === "finance" && selected?.finance ? (
            <div className="cmc-op-grid">
              <p>Taxi revenue {money(selected.finance.taxi_revenue_mru)}</p>
              <p>Driver earnings {money(selected.finance.driver_earnings_mru)}</p>
              <p>YALA taxi commission {money(selected.finance.taxi_commission_mru)}</p>
              <p>Delivery revenue {money(selected.finance.delivery_revenue_mru)}</p>
              <p>Courier earnings {money(selected.finance.courier_earnings_mru)}</p>
              <p>YALA delivery commission {money(selected.finance.delivery_commission_mru)}</p>
              <p>Ambassador rewards {money(selected.finance.ambassador_rewards_mru)}</p>
              <p>Refunds {money(selected.finance.refunds_mru)}</p>
              <p>Payment processing {money(selected.finance.processing_expenses_mru)}</p>
              <p>Other expenses {money(selected.finance.other_expenses_mru)}</p>
              <p>Net earnings {money(selected.finance.net_earnings_mru)}</p>
              <p>Recorded result {money(selected.finance.recorded_result_mru)}</p>
            </div>
          ) : null}
        </div>
      ) : null}
    </section>
  );
}
