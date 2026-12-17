import React, { useEffect, useMemo, useState } from "react";

import authenticatedApi from "../../auth/authenticatedApi";
import { API_URL } from "../../apiConfig";
import { MAJOR_OPERATING_CITIES } from "./majorOperatingCities";
import { officialCityNamesForAccess } from "./officialCityOptions";
import { useOptionalPermissions } from "../permissions/PermissionContext";
import CityPerformanceBoard from "./CityPerformanceBoard";
import { fetchCityOperations } from "./cityManagementApi";
import { apiErrorMessage } from "../layouts/errors/apiErrorMessage";

const METHODS = [
  ["walking", "Walking"],
  ["bicycle", "Bicycle"],
  ["motorcycle", "Motorcycle"],
  ["car", "Car"],
];

function Stat({ label, value }) {
  return (
    <div className="cmc-op-stat">
      <span>{label}</span>
      <strong>{value ?? "—"}</strong>
    </div>
  );
}

export default function CityOperationsOverview({ onOpenCity, showBoard = true, showCards = true }) {
  const allowedCityNames = officialCityNamesForAccess(useOptionalPermissions()?.permissions);
  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  const [includeTest, setIncludeTest] = useState(false);
  const [selected, setSelected] = useState(null);

  useEffect(() => {
    let cancelled = false;
    fetchCityOperations({ include_test: includeTest ? "1" : "0" })
      .then((response) => {
        if (!cancelled) {
          setData(response.data);
          setError("");
        }
      })
      .catch((err) => {
        if (!cancelled) setError(apiErrorMessage(err, { resource: "City operations" }));
      });
    return () => {
      cancelled = true;
    };
  }, [includeTest]);

  const national = data?.national;
  const cityCards = useMemo(() => {
    const allowed = new Set(allowedCityNames);
    const byName = new Map((data?.cities || []).map((row) => [row.name, row]));
    return MAJOR_OPERATING_CITIES
      .filter((spec) => allowed.has(spec.name))
      .map((spec) => {
        const existing = byName.get(spec.name) || {
          city_id: `catalog-${spec.name}`,
          name: spec.name,
          drivers: { total: 0, approved: 0, pending: 0, online: 0 },
          riders: { total: 0, verified: 0, pending: 0, payments_mru: "0.00" },
          couriers: {
            total: 0,
            pending: 0,
            online: 0,
            earnings_mru: "0.00",
            commission_mru: "0.00",
            methods: { walking: 0, bicycle: 0, motorcycle: 0, car: 0 },
          },
          ambassadors: {
            ambassadors: 0,
            validated: 0,
            rewards_earned_mru: "0.00",
            outstanding_liability_mru: "0.00",
          },
        };
        return {
          ...existing,
          name: spec.name,
          region: spec.region,
          place_kind: spec.kind || "city",
        };
      });
  }, [data, allowedCityNames]);
  const city = cityCards.find((row) => row.city_id === selected) || null;

  return (
    <section className="cmc-op" aria-label="City operations">
      <div className="cmc-op-head">
        <div>
          <h3>National overview</h3>
        </div>
        <label className="cmc-op-test">
          <input
            type="checkbox"
            checked={includeTest}
            onChange={(event) => setIncludeTest(event.target.checked)}
          />
          Include confirmed test accounts
        </label>
        <button
          type="button"
          className="cmc-btn cmc-btn-ghost"
          onClick={async () => {
            const response = await authenticatedApi.get(`${API_URL}/cities/management/operations/`, {
              params: { export: "csv", include_test: includeTest ? "1" : "0" },
              responseType: "blob",
            });
            const url = URL.createObjectURL(response.data);
            const link = document.createElement("a");
            link.href = url;
            link.download = "yala-city-operations.csv";
            link.click();
            URL.revokeObjectURL(url);
          }}
        >
          Export
        </button>
      </div>
      {error ? <p className="cmc-error">{error}</p> : null}
      {!data && !error ? <p className="cmc-op-loading">Loading city figures…</p> : null}
      {national ? (
        <p className="cmc-perf-rule">
          Account counts are the current registry. Rides, deliveries and money follow the selected reporting rules and count each completed transaction once. Unassigned is not an operating city.
        </p>
      ) : null}
      {national ? (
        <div className="cmc-op-grid">
          <Stat label="Drivers" value={national.drivers} />
          <Stat label="Riders" value={national.riders} />
          <Stat label="Couriers" value={national.couriers} />
          <Stat label="Online drivers" value={national.online_drivers} />
          <Stat label="Online couriers" value={national.online_couriers ?? "—"} />
          <Stat label="Approved drivers" value={national.approved_drivers} />
          <Stat label="Pending drivers" value={national.pending_drivers} />
          <Stat label="Completed rides" value={national.completed_rides} />
          <Stat label="Completed deliveries" value={national.completed_deliveries} />
          <Stat label="Revenue" value={`${national.revenue_mru ?? "—"} MRU`} />
          <Stat label="Driver earnings" value={`${national.driver_earnings_mru ?? "—"} MRU`} />
          <Stat label="Courier earnings" value={`${national.courier_earnings_mru ?? "—"} MRU`} />
          <Stat label="YALA commission" value={`${national.platform_commission_mru ?? "—"} MRU`} />
          <Stat label="Ambassador rewards" value={`${national.ambassador_rewards_mru ?? "—"} MRU`} />
          <Stat label="Unassigned drivers" value={national.unassigned_drivers ?? "—"} />
          <Stat label="Unassigned riders" value={national.unassigned_riders ?? "—"} />
        </div>
      ) : null}
      {showBoard ? (
        <CityPerformanceBoard
          includeTest={includeTest}
          selectedCity={city}
          onOpenCity={(cityId) => {
            setSelected(cityId);
            onOpenCity?.(cityId);
          }}
        />
      ) : null}
      {showCards ? (
      <div className="cmc-op-cities">
        <button type="button" className={!selected ? "is-selected" : ""} onClick={() => setSelected(null)}>
          All cities
        </button>
        {cityCards.map((row) => {
          const pending = (row.drivers.pending || 0) + (row.riders.pending || 0) + (row.couriers.pending || 0);
          const active = (row.drivers.online || 0) + (row.couriers.online || 0);
          return (
            <button
              key={row.city_id}
              type="button"
              className={`cmc-city-card ${selected === row.city_id ? "is-selected" : ""}`}
              onClick={() => {
                setSelected(row.city_id);
                onOpenCity?.(row.city_id);
              }}
            >
              <strong>{row.name}</strong>
              <span>{row.place_kind === "village" ? `${row.region} · Village` : row.region}</span>
              <span>Drivers {row.drivers.total}</span>
              <span>Riders {row.riders.total}</span>
              <span>Couriers {row.couriers.total}</span>
              <span>Pending {pending}</span>
              <span>Active {active}</span>
            </button>
          );
        })}
        {data?.unassigned ? (
          <div className="cmc-city-card cmc-city-card--unassigned">
            <strong>Unassigned</strong>
            <span>Not placed in a city</span>
            <span>Drivers {data.unassigned.drivers ?? "—"}</span>
            <span>Riders {data.unassigned.riders ?? "—"}</span>
          </div>
        ) : null}
      </div>
      ) : null}
      {city ? (
        <div className="cmc-op-detail">
          <h4>{city.name}</h4>
          <div className="cmc-op-grid">
            <Stat label="Rides also in another city" value={city.overlap?.completed_rides ?? 0} />
            <Stat label="Approved drivers" value={city.drivers.approved} />
            <Stat label="Pending drivers" value={city.drivers.pending} />
            <Stat label="Online drivers" value={city.drivers.online} />
            <Stat label="Driver earnings" value={`${city.drivers.earnings_mru} MRU`} />
            <Stat label="Verified riders" value={city.riders.verified} />
            <Stat label="Rider payments" value={`${city.riders.payments_mru} MRU`} />
            <Stat label="Online couriers" value={city.couriers.online} />
            <Stat label="Courier earnings" value={`${city.couriers.earnings_mru} MRU`} />
            <Stat label="Delivery commission" value={`${city.couriers.commission_mru} MRU`} />
            {METHODS.map(([key, label]) => (
              <Stat key={key} label={label} value={city.couriers.methods[key]} />
            ))}
            <Stat label="Ambassadors" value={city.ambassadors.ambassadors} />
            <Stat label="Validated referrals" value={city.ambassadors.validated} />
            <Stat label="Rewards earned" value={`${city.ambassadors.rewards_earned_mru} MRU`} />
            <Stat label="Outstanding rewards" value={`${city.ambassadors.outstanding_liability_mru} MRU`} />
          </div>
        </div>
      ) : null}
    </section>
  );
}
