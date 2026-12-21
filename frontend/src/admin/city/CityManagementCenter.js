import React, { useCallback, useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";

import { isMajorOperatingCityName } from "./majorOperatingCities";
import {
  SERVICE_CATALOG,
  SERVICE_LABELS,
  STATUS_LABELS,
  activateCity,
  createCity,
  deactivateCity,
  fetchCities,
  fetchCity,
  fetchCityAudit,
  fetchCityPeople,
  fetchCityPerformance,
  fetchCityPricing,
  fetchDuplicateCities,
  mergeDuplicateCities,
  setCityLive,
  setCityService,
  updateCity,
  updateCityPricing,
} from "./cityManagementApi";
import { formatMoneyOrDash } from "../components/library/utils/formatters";
import { SearchableSelect } from "../components/library";
import { apiErrorMessage } from "../layouts/errors/apiErrorMessage";
import {
  CLASSIFICATIONS,
  NOUAKCHOTT,
  isNouakchott,
  nouakchottBoroughs,
  resolveCityIdentity,
  resolveRegion,
} from "./mauritaniaGeoIdentity";
import CityOperationsOverview from "./CityOperationsOverview";
import "./CityManagementCenter.css";

/** The service families the platform sells, with a small icon for the dropdown. */
const HIERARCHY_SERVICES = [
  { value: "rider", label: "YALA Rider", icon: "🚕" },
  { value: "driver", label: "YALA Driver", icon: "🧑‍✈️" },
  { value: "delivery", label: "YALA Delivery", icon: "📦" },
];

/**
 * City Management — Yala Admin → CEO Command Center.
 *
 * Adding, editing, activating and configuring cities is entirely dynamic: no
 * source change and no redeploy is required to add a city, and a newly added
 * city is never live. Live operations and live pricing stay Founder/CEO-only
 * on the server; this screen only offers what the signed-in role may do.
 */
const TABS = [
  { id: "details", label: "View Details" },
  { id: "services", label: "Configure Services" },
  { id: "pricing", label: "Configure Pricing" },
  { id: "performance", label: "City Performance" },
  { id: "people", label: "Drivers & Couriers" },
  { id: "audit", label: "Audit Log" },
];

const PRICING_FIELDS = [
  { key: "base_fare", label: "Base fare" },
  { key: "per_km", label: "Distance rate (per km)" },
  { key: "per_minute", label: "Time rate (per minute)" },
  { key: "minimum_fare", label: "Minimum fare" },
  { key: "waiting_per_minute", label: "Waiting fee (per minute)" },
  { key: "service_fee", label: "Service fee" },
  { key: "shared_base_fare", label: "Shared ride base fare" },
  { key: "shared_per_km", label: "Shared ride per km" },
  { key: "shared_discount_percent", label: "Shared ride discount (%)" },
  { key: "delivery_base_fare", label: "Delivery base fare" },
  { key: "delivery_per_km", label: "Delivery per km" },
  { key: "delivery_minimum_fare", label: "Delivery minimum fare" },
  { key: "surge_multiplier", label: "Pricing adjustment (1.00 = none)" },
];

const EMPTY_CITY = {
  name: "",
  name_fr: "",
  name_ar: "",
  region: "",
  latitude: "",
  longitude: "",
  code: "",
};

function ConfirmDialog({ open, title, message, confirmLabel, onConfirm, onCancel }) {
  if (!open) return null;
  return (
    <div className="cmc-modal-backdrop" role="dialog" aria-modal="true">
      <div className="cmc-modal">
        <h3>{title}</h3>
        <p>{message}</p>
        <div className="cmc-modal-actions">
          <button type="button" className="cmc-btn cmc-btn-ghost" onClick={onCancel}>
            Cancel
          </button>
          <button type="button" className="cmc-btn cmc-btn-danger" onClick={onConfirm}>
            {confirmLabel || "Confirm"}
          </button>
        </div>
      </div>
    </div>
  );
}

function statusClass(status) {
  if (status === "live") return "cmc-status cmc-status-live";
  if (status === "inactive") return "cmc-status cmc-status-off";
  return "cmc-status cmc-status-registered";
}

/**
 * Money rendering for city metrics.
 *
 * Delegates to the shared decimal-safe formatter so this page agrees with every
 * other admin surface. The previous local implementation used `toLocaleString`
 * with the `fr-FR` locale, which rendered `1 234,50` here while the rest of the
 * platform rendered `1,234.50`; it also did `Number(value || 0)`, so an absent
 * metric was displayed as a genuine `0.00 MRU` instead of as unavailable.
 */
function money(value) {
  return formatMoneyOrDash(value);
}

/**
 * Coordinates for the registry table.
 *
 * `Number(city.latitude).toFixed(4)` renders "NaN" for a city registered without
 * coordinates, which reads as a measured value. Absent coordinates are shown as a dash.
 */
function coords(city) {
  const lat = city?.latitude;
  const lng = city?.longitude;
  const latNum = lat === null || lat === undefined || lat === "" ? NaN : Number(lat);
  const lngNum = lng === null || lng === undefined || lng === "" ? NaN : Number(lng);
  if (Number.isNaN(latNum) || Number.isNaN(lngNum)) return "—";
  return `${latNum.toFixed(4)}, ${lngNum.toFixed(4)}`;
}

/**
 * Official geographical labels and identification codes must never be machine-translated
 * (e.g. Amourj → Love, AUJ → TODAY). Mark them as non-translatable and render the
 * language-specific official spelling from the registry instead.
 */
function GeoText({ children, className = "", as: Tag = "span", dir }) {
  return (
    <Tag className={`notranslate ${className}`.trim()} translate="no" dir={dir}>
      {children}
    </Tag>
  );
}

function officialCityName(city, language) {
  if (!city) return "";
  if (language === "ar" && city.name_ar) return city.name_ar;
  if (language === "fr" && city.name_fr) return city.name_fr;
  return city.name || "";
}

/** A YALA identification code. Codes are never auto-translated. */
function CodeBadge({ code, assigned, label }) {
  if (!code) {
    return (
      <span className="cmc-code cmc-code--none notranslate" translate="no" title={`No ${label} code assigned yet.`}>
        —
      </span>
    );
  }
  return (
    <span
      className={`cmc-code notranslate ${assigned ? "cmc-code--set" : "cmc-code--proposed"}`}
      translate="no"
      title={assigned ? `Assigned ${label} code` : `Proposed ${label} code — not yet stored on the server.`}
    >
      {code}
    </span>
  );
}

/** Columns the registry can be sorted by. Sorting is client-side over the loaded page. */
const SORTABLE = {
  name: (city) => String(city.name || "").toLowerCase(),
  region: (city) => String(city.region || "").toLowerCase(),
  operational_status: (city) => String(city.operational_status || "").toLowerCase(),
};

export default function CityManagementCenter() {
  const { t, i18n } = useTranslation();
  const language = (i18n.language || "en").slice(0, 2);
  const [cities, setCities] = useState([]);
  const [regions, setRegions] = useState([]);
  const [capabilities, setCapabilities] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [search, setSearch] = useState("");
  const [regionFilter, setRegionFilter] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [sort, setSort] = useState({ key: "name", direction: "asc" });
  /**
   * Location & service hierarchy: Country → Region/Wilaya → City → Borough → Service →
   * Category → Status. Purely a selection state; nothing here writes to the backend.
   */
  const [hierarchy, setHierarchy] = useState({
    region: "",
    cityId: "",
    borough: "",
    service: "",
    category: "",
    status: "",
    cityStatus: "",
    operationalStatus: "",
  });

  const [selectedId, setSelectedId] = useState(null);
  const [detail, setDetail] = useState(null);
  const [performance, setPerformance] = useState(null);
  const [people, setPeople] = useState(null);
  const [audit, setAudit] = useState([]);
  const [duplicates, setDuplicates] = useState(null);
  const [tab, setTab] = useState("details");
  const [busy, setBusy] = useState(false);
  const [confirm, setConfirm] = useState(null);
  const [showAdd, setShowAdd] = useState(false);
  const [addForm, setAddForm] = useState(EMPTY_CITY);
  const [editForm, setEditForm] = useState(null);
  const [pricingForm, setPricingForm] = useState(null);

  const canManage = Boolean(capabilities?.can_manage);
  const canCeo = Boolean(capabilities?.can_ceo_actions);
  const schemaReady = Boolean(capabilities?.city_management_ready);
  const requiresMigration = capabilities?.requires_migration || "";
  /** City additions and activations require Founder/CEO authorization. */
  const canRegisterCities = canCeo;
  const canActivateCities = canCeo;

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const response = await fetchCities({
        search,
        region: regionFilter,
        // Never request inactive/archived towns — only the 14 approved cities.
        status: statusFilter === "inactive" ? "active" : statusFilter,
      });
      const approved = (response.data.cities || []).filter((city) =>
        isMajorOperatingCityName(city.name)
      );
      setCities(approved);
      const approvedRegions = new Set(approved.map((city) => city.region).filter(Boolean));
      setRegions(
        (response.data.regions || []).filter((region) => approvedRegions.has(region.name))
      );
      setCapabilities(response.data.capabilities || null);
    } catch (err) {
      setError(apiErrorMessage(err, { resource: "City Management" }));
    } finally {
      setLoading(false);
    }
  }, [search, regionFilter, statusFilter]);

  useEffect(() => {
    load();
  }, [load]);

  const loadDetail = useCallback(async (cityId) => {
    if (!cityId) {
      setDetail(null);
      setPerformance(null);
      setPeople(null);
      return;
    }
    try {
      const [detailResponse, performanceResponse, peopleResponse] = await Promise.all([
        fetchCity(cityId),
        fetchCityPerformance(cityId),
        fetchCityPeople(cityId),
      ]);
      setDetail(detailResponse.data);
      setPerformance(performanceResponse.data.performance || null);
      setPeople(peopleResponse.data || null);
      setEditForm({
        name: detailResponse.data.city.name || "",
        name_fr: detailResponse.data.city.name_fr || "",
        name_ar: detailResponse.data.city.name_ar || "",
        latitude: detailResponse.data.city.latitude ?? "",
        longitude: detailResponse.data.city.longitude ?? "",
      });
      const pricing = detailResponse.data.pricing || {};
      setPricingForm(
        PRICING_FIELDS.reduce(
          (acc, field) => ({ ...acc, [field.key]: pricing.values?.[field.key] ?? "" }),
          {}
        )
      );
    } catch (err) {
      setError(apiErrorMessage(err, { resource: "city details" }));
    }
  }, []);

  useEffect(() => {
    loadDetail(selectedId);
  }, [selectedId, loadDetail]);

  useEffect(() => {
    if (tab !== "audit") return;
    fetchCityAudit(selectedId ? { city_id: selectedId } : {})
      .then((response) => setAudit(response.data.entries || []))
      .catch(() => setAudit([]));
  }, [tab, selectedId]);

  const selectedCity = useMemo(
    () => cities.find((city) => city.id === selectedId) || detail?.city || null,
    [cities, selectedId, detail]
  );

  // Client-side sort over the loaded registry. The table headers toggle it.
  const sortedCities = useMemo(() => {
    const read = SORTABLE[sort.key];
    if (!read) return cities;
    const next = [...cities].sort((a, b) => {
      const left = read(a);
      const right = read(b);
      if (left < right) return -1;
      if (left > right) return 1;
      return 0;
    });
    return sort.direction === "desc" ? next.reverse() : next;
  }, [cities, sort]);

  /** Full YALA identification for the city currently open in the detail panel. */
  const selectedGeo = useMemo(
    () =>
      selectedCity
        ? resolveCityIdentity({
            cityName: selectedCity.name,
            regionName: selectedCity.region,
            serverCode: selectedCity.code,
            isoCountryCode: selectedCity.iso_country_code,
          })
        : null,
    [selectedCity]
  );

  /**
   * Dropdown option sets. Every list is derived from API data plus the identification
   * reference — no city list is hardcoded, so a city added on the backend appears here
   * without a frontend change.
   */
  const regionOptions = useMemo(
    () =>
      regions
        .map((region) => {
          const geo = resolveRegion(region.name);
          return {
            value: region.name,
            label: geo.wilaya || region.name,
            hint: geo.regionCode || undefined,
            description: geo.isLegacy ? "Legacy region row — belongs to the wilaya shown" : undefined,
          };
        })
        .sort((a, b) => a.label.localeCompare(b.label)),
    [regions]
  );

  /** Cities belonging to the selected wilaya, matched through the legacy-region mapping. */
  const cityOptions = useMemo(() => {
    if (!hierarchy.region) return [];
    const target = resolveRegion(hierarchy.region);
    return cities
      .filter((city) => {
        const cityRegion = resolveRegion(city.region);
        return (
          isMajorOperatingCityName(city.name) &&
          (city.region === hierarchy.region ||
            (cityRegion.wilaya && cityRegion.wilaya === target.wilaya))
        );
      })
      .map((city) => {
        const geo = resolveCityIdentity({
          cityName: city.name,
          regionName: city.region,
          serverCode: city.code,
          isoCountryCode: city.iso_country_code,
        });
        return {
          value: String(city.id),
          label: city.name,
          hint: geo.cityCode || undefined,
          description: geo.yalaId || undefined,
        };
      })
      .sort((a, b) => a.label.localeCompare(b.label));
  }, [cities, hierarchy.region]);

  const selectedHierarchyCity = useMemo(
    () => cities.find((city) => String(city.id) === String(hierarchy.cityId)) || null,
    [cities, hierarchy.cityId]
  );

  /** Boroughs appear only for the national capital. */
  const boroughOptions = useMemo(
    () =>
      nouakchottBoroughs().map((borough) => ({
        value: borough.code,
        label: borough.name,
        hint: borough.code,
        description: `Wilaya ${borough.regionCode} · separate operational reporting`,
      })),
    []
  );

  const showBoroughs = Boolean(selectedHierarchyCity && isNouakchott(selectedHierarchyCity.name));

  /** Service categories depend on the chosen service. */
  const categoryOptions = useMemo(() => {
    if (!hierarchy.service) return [];
    return (SERVICE_CATALOG[hierarchy.service] || []).map((entry) => ({
      value: entry.category,
      label: entry.label,
    }));
  }, [hierarchy.service]);

  /** The identification generated from the current location selection. */
  const hierarchyIdentity = useMemo(() => {
    if (!hierarchy.region) return null;
    const region = resolveRegion(hierarchy.region);

    if (hierarchy.borough) {
      const borough = nouakchottBoroughs().find((b) => b.code === hierarchy.borough);
      return {
        code: hierarchy.borough,
        path: `Mauritania → ${NOUAKCHOTT.wilaya} → ${NOUAKCHOTT.name} → ${borough?.name || ""}`,
        classification: CLASSIFICATIONS.borough,
        regionCode: NOUAKCHOTT.regionCode,
      };
    }

    if (!selectedHierarchyCity) {
      return {
        code: null,
        path: `Mauritania → ${region.wilaya || hierarchy.region} → select a city`,
        classification: null,
        regionCode: region.regionCode,
      };
    }

    const geo = resolveCityIdentity({
      cityName: selectedHierarchyCity.name,
      regionName: selectedHierarchyCity.region,
      serverCode: selectedHierarchyCity.code,
      isoCountryCode: selectedHierarchyCity.iso_country_code,
    });

    return {
      code: geo.yalaId,
      path: `Mauritania → ${geo.regionName} → ${geo.cityName}`,
      classification: geo.classification,
      regionCode: geo.regionCode,
      assigned: geo.assigned,
    };
  }, [hierarchy.region, hierarchy.borough, selectedHierarchyCity]);

  const selectedServiceMeta = HIERARCHY_SERVICES.find((s) => s.value === hierarchy.service) || null;

  /**
   * The identification the Add City form will produce, shown BEFORE anything is saved so the
   * registrar can see the permanent code the city will carry. Derived only; nothing is
   * written until the backend accepts the record.
   */
  const addFormIdentity = useMemo(() => {
    if (!addForm.name || !addForm.region) return null;
    return resolveCityIdentity({
      cityName: addForm.name,
      regionName: addForm.region,
      serverCode: addForm.code,
    });
  }, [addForm.name, addForm.region, addForm.code]);

  const toggleSort = (key) =>
    setSort((prev) =>
      prev.key === key
        ? { key, direction: prev.direction === "asc" ? "desc" : "asc" }
        : { key, direction: "asc" }
    );

  /**
   * YALA identification for every loaded city, plus the codes carried by the server.
   * Derived on the client so the registry shows codes immediately; nothing is written back.
   */
  const geoRows = useMemo(() => {
    const rows = sortedCities.map((city) => ({
      city,
      geo: resolveCityIdentity({
        cityName: city.name,
        regionName: city.region,
        serverCode: city.code,
        isoCountryCode: city.iso_country_code,
      }),
    }));

    // Two rows sharing a YALA identification are the same place registered twice. The code
    // is what makes the collision obvious, so flag it here rather than leaving the CEO to
    // spot two identical strings in a 60-row table.
    const counts = rows.reduce((map, row) => {
      const id = row.geo.yalaId;
      if (id) map[id] = (map[id] || 0) + 1;
      return map;
    }, {});

    return rows.map((row) => ({
      ...row,
      duplicateId: row.geo.yalaId && counts[row.geo.yalaId] > 1 ? counts[row.geo.yalaId] : 0,
    }));
  }, [sortedCities]);

  /** Registry health: approved set only — no proposed-code noise. */
  const registryStats = useMemo(() => {
    const approved = geoRows.length;
    const live = geoRows.filter(({ city }) => city.is_live || city.operational_status === "live").length;
    const duplicateIds = geoRows.filter((row) => row.duplicateId).length;
    return { approved, live, duplicateIds };
  }, [geoRows]);

  const run = useCallback(async (action, successMessage) => {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const response = await action();
      if (successMessage) {
        setNotice(response?.data?.message || successMessage);
      }
      return response;
    } catch (err) {
      setError(apiErrorMessage(err, { resource: "the city action", action: "complete" }));
      return null;
    } finally {
      setBusy(false);
    }
  }, []);

  const refreshAll = useCallback(async () => {
    await load();
    if (selectedId) await loadDetail(selectedId);
  }, [load, loadDetail, selectedId]);

  const handleAddCity = () =>
    run(async () => {
      const response = await createCity(addForm);
      setShowAdd(false);
      setAddForm(EMPTY_CITY);
      await load();
      if (response?.data?.city?.id) setSelectedId(response.data.city.id);
      return response;
    }, "City registered. No service is live yet.");

  const handleSaveCity = () =>
    run(async () => {
      const response = await updateCity(selectedId, editForm);
      await refreshAll();
      return response;
    }, "City information updated.");

  const handleToggleCity = (isActive) =>
    run(async () => {
      const response = isActive
        ? await activateCity(selectedId, { reason: "Activated from City Management" })
        : await deactivateCity(selectedId, { reason: "Deactivated from City Management" });
      await refreshAll();
      return response;
    }, isActive ? "City activated." : "City deactivated.");

  const handleToggleLive = (isLive) =>
    run(async () => {
      const response = await setCityLive(selectedId, isLive, {
        reason: isLive ? "Live operations opened by CEO" : "Live operations closed by CEO",
      });
      await refreshAll();
      return response;
    }, isLive ? "Live operations opened." : "Live operations closed.");

  const handleToggleService = (service, category, isActive) =>
    run(async () => {
      const response = await setCityService(selectedId, {
        service,
        category,
        is_active: isActive,
        reason: isActive
          ? `Activated from City Management (${SERVICE_LABELS[service]})`
          : `Deactivated from City Management (${SERVICE_LABELS[service]})`,
      });
      await loadDetail(selectedId);
      return response;
    }, isActive ? "Service activated." : "Service deactivated.");

  const handleSavePricing = (activate) =>
    run(async () => {
      const response = await updateCityPricing(selectedId, {
        ...pricingForm,
        activate,
        reason: activate ? "Pricing activated by CEO" : "City pricing configured",
      });
      await loadDetail(selectedId);
      return response;
    }, activate ? "City pricing activated." : "City pricing saved (not live).");

  const handleLoadDuplicates = () =>
    run(async () => {
      const response = await fetchDuplicateCities();
      setDuplicates(response.data);
      return null;
    });

  const handleMergeDuplicates = () =>
    run(async () => {
      const response = await mergeDuplicateCities();
      setDuplicates({
        count: Object.keys(response.data.remaining || {}).length,
        groups: response.data.remaining || {},
        message: response.data.message,
      });
      await refreshAll();
      return response;
    }, "Duplicate cities permanently merged.");

  const matrix = detail?.city?.services;
  const pricing = detail?.pricing;

  return (
    <div className="cmc-root">
      <CityOperationsOverview
        onOpenCity={(cityId) => {
          setSelectedId(cityId);
          setTab("performance");
          loadDetail(cityId);
        }}
      />
      <header className="cmc-header">
        <div>
          <h2>{t("cityManagement.title", { defaultValue: "City registry" })}</h2>
          <p>
            {t("cityManagement.subtitle", {
              defaultValue:
                "Approved operating cities only. Official names and identification codes are never auto-translated.",
            })}
          </p>
        </div>
        <div className="cmc-header-actions">
          <button
            type="button"
            className="cmc-btn cmc-btn-ghost"
            onClick={handleLoadDuplicates}
            disabled={busy || !canCeo}
            title={canCeo ? "" : "Only the Founder/CEO can review and merge duplicates."}
          >
            {t("cityManagement.reviewDuplicates", { defaultValue: "Review duplicates" })}
          </button>
          <button
            type="button"
            className="cmc-btn cmc-btn-primary"
            onClick={() => setShowAdd((value) => !value)}
            disabled={!canRegisterCities}
            title={
              canRegisterCities
                ? ""
                : t("cityManagement.ceoOnlyAdd", {
                    defaultValue: "Only the Founder/CEO can add cities.",
                  })
            }
          >
            {showAdd
              ? t("cityManagement.close", { defaultValue: "Close" })
              : t("cityManagement.addCity", { defaultValue: "Add City" })}
          </button>
        </div>
      </header>

      {!schemaReady && (
        <div className="cmc-banner cmc-banner-warn">
          <strong>Migration pending.</strong> City registration, editing, activation,
          reporting and auditing work now. Independent service activation, city pricing and
          service areas need <code>{requiresMigration || "cities.0005_city_management"}</code>{" "}
          to be applied. Nothing is live until you authorize it.
        </div>
      )}

      {error && <div className="cmc-banner cmc-banner-error">{error}</div>}
      {notice && <div className="cmc-banner cmc-banner-ok">{notice}</div>}

      {duplicates && (
        <div className="cmc-banner cmc-banner-info">
          <strong>Duplicate review:</strong> {duplicates.count} group(s).{" "}
          {duplicates.message}{" "}
          <button type="button" className="cmc-link" onClick={() => setDuplicates(null)}>
            dismiss
          </button>

          {Object.entries(duplicates.groups || {}).length === 0 ? (
            <p className="cmc-hint">No duplicate groups found.</p>
          ) : (
            <div className="cmc-duplicates">
              {canManage ? (
                <div className="cmc-actions">
                  <button
                    type="button"
                    className="cmc-btn cmc-btn-primary"
                    disabled={busy}
                    onClick={handleMergeDuplicates}
                  >
                    Merge duplicates permanently
                  </button>
                </div>
              ) : null}
              {Object.entries(duplicates.groups || {}).map(([key, rows]) => (
                <div className="cmc-duplicate-group" key={key}>
                  <div className="cmc-duplicate-head">
                    <strong>{rows[0]?.name || key}</strong>
                    <span className="cmc-hint">{rows.length} records</span>
                  </div>
                  <table className="cmc-table cmc-table-compact">
                    <thead>
                      <tr>
                        <th>ID</th>
                        <th>Name</th>
                        <th>French</th>
                        <th>Region</th>
                        <th>Coordinates</th>
                        <th>Status</th>
                      </tr>
                    </thead>
                    <tbody>
                      {rows.map((row) => (
                        <tr key={row.id}>
                          <td className="cmc-mono">{row.id}</td>
                          <td>
                            <strong>{row.name}</strong>
                          </td>
                          <td>{row.name_fr || "—"}</td>
                          <td>{row.region || "—"}</td>
                          <td className="cmc-mono">{coords(row)}</td>
                          <td>{row.operational_status || row.status || "—"}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {showAdd && (
        <section className="cmc-card">
          <h3>Add City</h3>
          <div className="cmc-grid">
            {[
              ["name", "City name (English) *"],
              ["name_fr", "City name (French)"],
              ["name_ar", "City name (Arabic)"],
              ["code", "Operations code (e.g. ATR)"],
              ["latitude", "Latitude"],
              ["longitude", "Longitude"],
            ].map(([key, label]) => (
              <label key={key} className="cmc-field">
                <span>{label}</span>
                <input
                  type="text"
                  value={addForm[key]}
                  onChange={(event) =>
                    setAddForm((form) => ({ ...form, [key]: event.target.value }))
                  }
                />
              </label>
            ))}
            <SearchableSelect
              label="Region / Wilaya"
              required
              clearable
              value={addForm.region}
              onChange={(value) => setAddForm((form) => ({ ...form, region: value }))}
              options={regionOptions}
              placeholder="Select the wilaya this city belongs to"
              searchPlaceholder="Search wilayas or codes…"
              emptyLabel="No wilaya available"
            />
          </div>

          {/*
            The code the new city will carry. Shown before saving so the registrar sees the
            permanent identification, and so a proposed code is visibly a proposal rather
            than an assigned value.
          */}
          <div className="cmc-hierarchy__result" aria-live="polite">
            <span className="cmc-hierarchy__result-label">YALA identification</span>
            {addFormIdentity?.yalaId ? (
              <span className="cmc-hierarchy__code">{addFormIdentity.yalaId}</span>
            ) : (
              <span className="cmc-hierarchy__code cmc-hierarchy__code--empty">—</span>
            )}
            {addFormIdentity?.yalaId ? (
              <>
                <span className="cmc-hierarchy__path">
                  {addFormIdentity.regionName} → {addFormIdentity.cityName} ·{" "}
                  {addFormIdentity.classification}
                </span>
                <span className="cmc-hierarchy__path">
                  {addFormIdentity.assigned
                    ? "Code taken from the assigned scheme or the operations code you entered."
                    : "Proposed code — it becomes permanent once the backend stores it."}
                </span>
              </>
            ) : (
              <span className="cmc-hierarchy__path">
                Enter a city name and choose its wilaya to preview the identification.
              </span>
            )}
          </div>
          <div className="cmc-actions">
            <button
              type="button"
              className="cmc-btn cmc-btn-primary"
              onClick={handleAddCity}
              disabled={busy || !addForm.name || !addForm.region}
            >
              Register city
            </button>
          </div>
        </section>
      )}

      <section className="cmc-card">
        <div className="cmc-filters">
          <label className="cmc-field">
            <span>Search cities</span>
            <input
              type="search"
              placeholder="Name, region or Arabic spelling"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
            />
          </label>
          <SearchableSelect
            label={t("cityManagement.region", { defaultValue: "Region / Wilaya" })}
            clearable
            clearLabel={t("cityManagement.allRegions", { defaultValue: "Show all regions" })}
            className="cmc-filter-select"
            value={regionFilter}
            onChange={(value) => setRegionFilter(value)}
            options={regionOptions}
            placeholder={t("cityManagement.allRegionsShort", { defaultValue: "All regions" })}
            searchPlaceholder={t("cityManagement.searchRegions", { defaultValue: "Search wilayas…" })}
            emptyLabel={t("cityManagement.noRegion", { defaultValue: "No wilaya available" })}
          />
          <SearchableSelect
            label={t("cityManagement.serviceStatus", { defaultValue: "Service status" })}
            clearable
            clearLabel={t("cityManagement.allStatuses", { defaultValue: "Show all statuses" })}
            className="cmc-filter-select"
            value={statusFilter}
            onChange={(value) => setStatusFilter(value)}
            options={[
              { value: "active", label: t("cityManagement.statusActive", { defaultValue: "Active" }) },
              { value: "live", label: t("cityManagement.statusLive", { defaultValue: "Live" }) },
              {
                value: "registered",
                label: t("cityManagement.statusRegistered", { defaultValue: "Registered (not live)" }),
              },
            ]}
            placeholder={t("cityManagement.allApproved", { defaultValue: "All approved" })}
            searchable={false}
            emptyLabel={t("cityManagement.noStatus", { defaultValue: "No status available" })}
          />
        </div>

        <div className="cmc-registry-strip" aria-label="City registry summary">
          <div className="cmc-registry-strip__item">
            <strong className="notranslate" translate="no">
              {registryStats.approved}
            </strong>
            <span>{t("cityManagement.approvedCities", { defaultValue: "Approved cities" })}</span>
          </div>
          <div className="cmc-registry-strip__item cmc-registry-strip__item--live">
            <strong className="notranslate" translate="no">
              {registryStats.live}
            </strong>
            <span>{t("cityManagement.liveCities", { defaultValue: "Live cities" })}</span>
          </div>
          <div
            className={`cmc-registry-strip__item ${
              registryStats.duplicateIds > 0 ? "cmc-registry-strip__item--warn" : ""
            }`}
          >
            <strong className="notranslate" translate="no">
              {registryStats.duplicateIds}
            </strong>
            <span>{t("cityManagement.duplicateIds", { defaultValue: "Duplicate IDs" })}</span>
          </div>
        </div>

        <section className="cmc-card cmc-hierarchy-card">
          <h3 className="cmc-hierarchy-title">
            {t("cityManagement.locationService", { defaultValue: "Location & service selection" })}
          </h3>
          <p className="cmc-hint">
            {t("cityManagement.locationServiceHint", {
              defaultValue: "Dependent lists: choose a wilaya, then a city, then a service.",
            })}
          </p>

          <div className="cmc-hierarchy">
            <SearchableSelect
              label={t("cityManagement.country", { defaultValue: "Country" })}
              value="MR"
              onChange={() => {}}
              disabled
              searchable={false}
              options={[{ value: "MR", label: "Mauritania", hint: "MR" }]}
              placeholder="Mauritania"
            />

            <SearchableSelect
              label={t("cityManagement.region", { defaultValue: "Region / Wilaya" })}
              required
              clearable
              value={hierarchy.region}
              onChange={(value) =>
                setHierarchy({
                  region: value,
                  cityId: "",
                  borough: "",
                  service: hierarchy.service,
                  category: "",
                  status: hierarchy.status,
                  cityStatus: hierarchy.cityStatus,
                  operationalStatus: hierarchy.operationalStatus,
                })
              }
              options={regionOptions}
              loading={loading && regionOptions.length === 0}
              placeholder={t("cityManagement.selectWilaya", { defaultValue: "Select a wilaya" })}
              searchPlaceholder={t("cityManagement.searchRegions", { defaultValue: "Search wilayas…" })}
              emptyLabel={t("cityManagement.noRegion", { defaultValue: "No wilaya available" })}
            />

            <SearchableSelect
              label={t("cityManagement.city", { defaultValue: "City" })}
              required
              clearable
              value={hierarchy.cityId}
              disabled={!hierarchy.region}
              onChange={(value) =>
                setHierarchy((prev) => ({ ...prev, cityId: value, borough: "" }))
              }
              options={cityOptions}
              placeholder={
                hierarchy.region
                  ? t("cityManagement.selectCity", { defaultValue: "Select a city" })
                  : t("cityManagement.chooseWilayaFirst", { defaultValue: "Choose a wilaya first" })
              }
              searchPlaceholder={t("cityManagement.searchCities", { defaultValue: "Search cities…" })}
              emptyLabel={t("cityManagement.noCityInWilaya", {
                defaultValue: "No approved city in this wilaya",
              })}
            />

            {showBoroughs ? (
              <SearchableSelect
                label={t("cityManagement.borough", { defaultValue: "Borough" })}
                required
                clearable
                value={hierarchy.borough}
                onChange={(value) => setHierarchy((prev) => ({ ...prev, borough: value }))}
                options={boroughOptions}
                placeholder={t("cityManagement.selectBorough", { defaultValue: "Select a borough" })}
                searchPlaceholder={t("cityManagement.searchBoroughs", {
                  defaultValue: "Search boroughs…",
                })}
                emptyLabel={t("cityManagement.noBorough", { defaultValue: "No borough available" })}
              />
            ) : null}

            <SearchableSelect
              label={t("cityManagement.service", { defaultValue: "Service" })}
              value={hierarchy.service}
              onChange={(value) =>
                setHierarchy((prev) => ({ ...prev, service: value, category: "" }))
              }
              options={HIERARCHY_SERVICES.map((s) => ({ value: s.value, label: s.label }))}
              placeholder={t("cityManagement.selectService", { defaultValue: "Select a service" })}
              searchPlaceholder={t("cityManagement.searchServices", {
                defaultValue: "Search services…",
              })}
              emptyLabel={t("cityManagement.noService", { defaultValue: "No service available" })}
            />

            <SearchableSelect
              label={t("cityManagement.category", { defaultValue: "Category" })}
              value={hierarchy.category}
              disabled={!hierarchy.service}
              onChange={(value) => setHierarchy((prev) => ({ ...prev, category: value }))}
              options={categoryOptions}
              placeholder={
                hierarchy.service
                  ? t("cityManagement.selectCategory", { defaultValue: "Select a category" })
                  : t("cityManagement.chooseServiceFirst", { defaultValue: "Choose a service first" })
              }
              searchPlaceholder={t("cityManagement.searchCategories", {
                defaultValue: "Search categories…",
              })}
              emptyLabel={t("cityManagement.noCategory", {
                defaultValue: "No category for this service",
              })}
            />
          </div>

          <div className="cmc-hierarchy__result" aria-live="polite">
            <span className="cmc-hierarchy__result-label">
              {t("cityManagement.yalaId", { defaultValue: "YALA identification" })}
            </span>
            {hierarchyIdentity?.code ? (
              <GeoText className="cmc-hierarchy__code">{hierarchyIdentity.code}</GeoText>
            ) : (
              <span className="cmc-hierarchy__code cmc-hierarchy__code--empty">—</span>
            )}
            {hierarchyIdentity?.path ? (
              <GeoText className="cmc-hierarchy__path">{hierarchyIdentity.path}</GeoText>
            ) : null}
            {selectedServiceMeta ? (
              <span className="cmc-hierarchy__path">
                · {selectedServiceMeta.label}
                {hierarchy.category
                  ? ` / ${
                      categoryOptions.find((c) => c.value === hierarchy.category)?.label ||
                      hierarchy.category
                    }`
                  : ""}
              </span>
            ) : null}
          </div>
        </section>


        {loading ? (
          <p className="cmc-hint">Loading the city registry…</p>
        ) : cities.length === 0 ? (
          <p className="cmc-hint">No city matches the current filters.</p>
        ) : (
          <div className="cmc-table-wrap">
            <table className="cmc-table">
              <thead>
                <tr>
                  <th aria-sort={sort.key === "name" ? (sort.direction === "asc" ? "ascending" : "descending") : "none"}>
                    <button type="button" className="cmc-sort" onClick={() => toggleSort("name")}>
                      City {sort.key === "name" ? (sort.direction === "asc" ? "▲" : "▼") : ""}
                    </button>
                  </th>
                  <th aria-sort={sort.key === "region" ? (sort.direction === "asc" ? "ascending" : "descending") : "none"}>
                    <button type="button" className="cmc-sort" onClick={() => toggleSort("region")}>
                      Region / Wilaya {sort.key === "region" ? (sort.direction === "asc" ? "▲" : "▼") : ""}
                    </button>
                  </th>
                  <th>Region Code</th>
                  <th>City Code</th>
                  <th>YALA Identification</th>
                  <th>Classification</th>
                  <th aria-sort={sort.key === "operational_status" ? (sort.direction === "asc" ? "ascending" : "descending") : "none"}>
                    <button type="button" className="cmc-sort" onClick={() => toggleSort("operational_status")}>
                      Service Status {sort.key === "operational_status" ? (sort.direction === "asc" ? "▲" : "▼") : ""}
                    </button>
                  </th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {geoRows.map(({ city, geo, duplicateId }) => (
                  <React.Fragment key={city.id}>
                    <tr className={city.id === selectedId ? "cmc-row-selected" : ""}>
                      <td>
                        <GeoText as="strong">{officialCityName(city, language)}</GeoText>
                        <div className="cmc-sub notranslate" translate="no">
                          {language !== "en" && city.name && city.name !== officialCityName(city, language)
                            ? `${city.name} · `
                            : null}
                          {language === "en" && city.name_fr && city.name_fr !== city.name
                            ? `${city.name_fr} · `
                            : null}
                          <span dir="rtl">{city.name_ar || "—"}</span>
                        </div>
                      </td>
                      <td>
                        <GeoText>{geo.regionName}</GeoText>
                      </td>
                      <td>
                        <CodeBadge code={geo.regionCode} assigned label="region" />
                      </td>
                      <td>
                        <CodeBadge code={geo.cityCode} assigned={geo.assigned} label="city" />
                      </td>
                      <td>
                        <GeoText className="cmc-mono">{geo.yalaId || "—"}</GeoText>
                        {duplicateId ? (
                          <span
                            className="cmc-flag cmc-flag--dup"
                            title={`${duplicateId} registry rows resolve to this same identification.`}
                          >
                            duplicate id
                          </span>
                        ) : null}
                      </td>
                      <td>{geo.classification}</td>
                      <td>
                        <span className={statusClass(city.operational_status)}>
                          {STATUS_LABELS[city.operational_status] || city.operational_status}
                        </span>
                      </td>
                      <td>
                        <button
                          type="button"
                          className="cmc-btn cmc-btn-ghost"
                          onClick={() => {
                            setSelectedId(city.id);
                            setTab("details");
                          }}
                        >
                          Manage
                        </button>
                      </td>
                    </tr>
                    {isNouakchott(city.name) ? (
                      <tr className="cmc-borough-row">
                        <td colSpan={8}>
                          <div className="cmc-boroughs">
                            <span className="cmc-boroughs__title">
                              Capital boroughs — one city, three areas
                            </span>
                            <ul className="cmc-boroughs__list">
                              {nouakchottBoroughs().map((borough) => (
                                <li key={borough.code}>
                                  <GeoText className="cmc-boroughs__name">{borough.name}</GeoText>
                                  <CodeBadge code={borough.code} assigned label="borough" />
                                </li>
                              ))}
                            </ul>
                          </div>
                        </td>
                      </tr>
                    ) : null}
                  </React.Fragment>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {selectedCity && (
        <section className="cmc-card cmc-detail">
          <div className="cmc-detail-head">
            <div>
              <h3 className="cmc-detail-title">
                <GeoText>{officialCityName(selectedCity, language)}</GeoText>{" "}
                <span className={statusClass(selectedCity.operational_status)}>
                  {STATUS_LABELS[selectedCity.operational_status] ||
                    selectedCity.operational_status}
                </span>
              </h3>
              <p className="cmc-hint notranslate" translate="no">
                <GeoText>{selectedGeo?.regionName || selectedCity.region}</GeoText>
                {" · "}
                <GeoText>{selectedCity.iso_country_code || "MR"}</GeoText>
                {selectedGeo?.yalaId ? (
                  <>
                    {" · "}
                    <GeoText>{selectedGeo.yalaId}</GeoText>
                  </>
                ) : null}
              </p>
              {selectedGeo ? (
                <dl className="cmc-identity">
                  <div>
                    <dt>Region / Wilaya</dt>
                    <dd>
                      <GeoText>{selectedGeo.regionName}</GeoText>{" "}
                      <CodeBadge code={selectedGeo.regionCode} assigned label="region" />
                    </dd>
                  </div>
                  <div>
                    <dt>City</dt>
                    <dd>
                      <GeoText>{officialCityName(selectedCity, language)}</GeoText>{" "}
                      <CodeBadge
                        code={selectedGeo.cityCode}
                        assigned={selectedGeo.assigned}
                        label="city"
                      />
                    </dd>
                  </div>
                  <div>
                    <dt>YALA Identification</dt>
                    <dd>
                      <GeoText className="cmc-mono">{selectedGeo.yalaId || "—"}</GeoText>
                    </dd>
                  </div>
                  <div>
                    <dt>Classification</dt>
                    <dd>{selectedGeo.classification}</dd>
                  </div>
                  <div>
                    <dt>Coordinates</dt>
                    <dd className="cmc-mono notranslate" translate="no">
                      {coords(selectedCity)}
                    </dd>
                  </div>
                </dl>
              ) : null}
            </div>
            <div className="cmc-header-actions">
              <button
                type="button"
                className="cmc-btn cmc-btn-ghost"
                disabled={!canActivateCities || busy}
                title={
                  canActivateCities
                    ? ""
                    : "Only the Founder/CEO can activate or deactivate cities."
                }
                onClick={() =>
                  setConfirm({
                    title: selectedCity.is_active ? "Deactivate city?" : "Activate city?",
                    message: selectedCity.is_active
                      ? `${selectedCity.name} will stop being offered to riders and drivers. No record, driver, rider or ride data is deleted.`
                      : `${selectedCity.name} will be available again in the registry. Services stay exactly as they are.`,
                    confirmLabel: selectedCity.is_active ? "Deactivate" : "Activate",
                    onConfirm: () => {
                      setConfirm(null);
                      handleToggleCity(!selectedCity.is_active);
                    },
                  })
                }
              >
                {selectedCity.is_active ? "Deactivate City" : "Activate City"}
              </button>
              <button
                type="button"
                className="cmc-btn cmc-btn-primary"
                disabled={!canCeo || busy || !schemaReady}
                title={
                  canCeo
                    ? "Founder/CEO authorization required"
                    : "Only the Founder/CEO can open live operations."
                }
                onClick={() =>
                  setConfirm({
                    title: selectedCity.is_live
                      ? "Close live operations?"
                      : "Open live operations?",
                    message: selectedCity.is_live
                      ? `Live ride and delivery operations will stop for ${selectedCity.name}.`
                      : `${selectedCity.name} will begin accepting real bookings for every service you have activated. This is the Founder/CEO authorization step.`,
                    confirmLabel: selectedCity.is_live
                      ? "Close operations"
                      : "Open operations",
                    onConfirm: () => {
                      setConfirm(null);
                      handleToggleLive(!selectedCity.is_live);
                    },
                  })
                }
              >
                {selectedCity.is_live ? "Close Live Operations" : "Open Live Operations"}
              </button>
            </div>
          </div>

          <nav className="cmc-tabs">
            {TABS.map((entry) => (
              <button
                key={entry.id}
                type="button"
                className={`cmc-tab ${tab === entry.id ? "cmc-tab-active" : ""}`}
                onClick={() => setTab(entry.id)}
              >
                {entry.label}
              </button>
            ))}
          </nav>

          {tab === "details" && editForm && (
            <div>
              {/*
                The permanent identification, shown while editing. Read-only: changing it
                would break the stability guarantee, so it is displayed rather than edited.
              */}
              {selectedGeo ? (
                <div className="cmc-hierarchy__result">
                  <span className="cmc-hierarchy__result-label">YALA identification</span>
                  {selectedGeo.yalaId ? (
                    <span className="cmc-hierarchy__code">{selectedGeo.yalaId}</span>
                  ) : (
                    <span className="cmc-hierarchy__code cmc-hierarchy__code--empty">—</span>
                  )}
                  <span className="cmc-hierarchy__path">
                    {selectedGeo.regionName} ({selectedGeo.regionCode || "—"}) →{" "}
                    {selectedCity.name} ({selectedGeo.cityCode || "—"}) ·{" "}
                    {selectedGeo.classification}
                  </span>
                  <span className="cmc-hierarchy__path">
                    Identification is derived from the location and the wilaya code. It is not
                    edited here.
                  </span>
                </div>
              ) : null}
              <div className="cmc-grid">
                {[
                  ["name", "City name (English)"],
                  ["name_fr", "City name (French)"],
                  ["name_ar", "City name (Arabic)"],
                  ["latitude", "Latitude"],
                  ["longitude", "Longitude"],
                ].map(([key, label]) => (
                  <label key={key} className="cmc-field">
                    <span>{label}</span>
                    <input
                      type="text"
                      value={editForm[key]}
                      onChange={(event) =>
                        setEditForm((form) => ({ ...form, [key]: event.target.value }))
                      }
                    />
                  </label>
                ))}
              </div>
              <div className="cmc-actions">
                <button
                  type="button"
                  className="cmc-btn cmc-btn-primary"
                  disabled={!canManage || busy}
                  onClick={handleSaveCity}
                >
                  Save city information
                </button>
              </div>
            </div>
          )}

          {tab === "services" && (
            <div>
              {!schemaReady ? (
                <p className="cmc-hint">
                  Service activation requires <code>{requiresMigration}</code> to be
                  applied. No service is live in the meantime.
                </p>
              ) : (
                Object.entries(SERVICE_LABELS).map(([service, label]) => (
                  <div key={service} className="cmc-service-block">
                    <h4>{label}</h4>
                    <div className="cmc-service-rows">
                      {SERVICE_CATALOG[service].map(({ category, label: categoryLabel }) => {
                        const row = (matrix?.services?.[service]?.categories || []).find(
                          (entry) => entry.category === category
                        );
                        const isActive = Boolean(row?.is_active);
                        return (
                          <div key={category} className="cmc-service-row">
                            <span>{categoryLabel}</span>
                            <span
                              className={
                                isActive
                                  ? "cmc-status cmc-status-live"
                                  : "cmc-status cmc-status-off"
                              }
                            >
                              {isActive ? "Active" : "Inactive"}
                            </span>
                            {/* Activating a service makes it sellable in this city, which is a
                                commercial commitment reserved for the Founder/CEO - consistent with
                                the live-operations toggle and live-pricing activation above.
                                DEACTIVATING stays an operational action so an Operations Manager
                                can still switch a broken service off without waiting for the CEO. */}
                            <button
                              type="button"
                              className="cmc-btn cmc-btn-ghost"
                              disabled={busy || (isActive ? !canManage : !canCeo)}
                              title={
                                !isActive && !canCeo
                                  ? "Only the Founder/CEO can activate a service."
                                  : undefined
                              }
                              onClick={() =>
                                setConfirm({
                                  title: isActive
                                    ? `Deactivate ${categoryLabel}?`
                                    : `Activate ${categoryLabel}?`,
                                  message: isActive
                                    ? `${categoryLabel} will stop being offered in ${selectedCity.name}. Existing records are preserved.`
                                    : `${categoryLabel} will be switched on for ${selectedCity.name}. It still will not take real bookings until the Founder/CEO opens live operations.`,
                                  confirmLabel: isActive ? "Deactivate" : "Activate",
                                  onConfirm: () => {
                                    setConfirm(null);
                                    handleToggleService(service, category, !isActive);
                                  },
                                })
                              }
                            >
                              {isActive ? "Deactivate" : "Activate"}
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                ))
              )}
            </div>
          )}

          {tab === "pricing" && pricingForm && (
            <div>
              <p className="cmc-hint">
                Pricing is configured per city. Existing pricing rules in other cities are
                never copied here, and nothing goes live until the Founder/CEO activates it.
                {pricing?.is_active ? " This city pricing is live." : " This city pricing is not live."}
              </p>
              {!schemaReady ? (
                <p className="cmc-hint">
                  City pricing requires <code>{requiresMigration}</code> to be applied.
                </p>
              ) : (
                <>
                  <div className="cmc-grid">
                    {PRICING_FIELDS.map((field) => (
                      <label key={field.key} className="cmc-field">
                        <span>{field.label}</span>
                        <input
                          type="text"
                          value={pricingForm[field.key] ?? ""}
                          onChange={(event) =>
                            setPricingForm((form) => ({
                              ...form,
                              [field.key]: event.target.value,
                            }))
                          }
                        />
                      </label>
                    ))}
                  </div>
                  <div className="cmc-actions">
                    <button
                      type="button"
                      className="cmc-btn cmc-btn-ghost"
                      disabled={!canManage || busy}
                      onClick={() => handleSavePricing(false)}
                    >
                      Save pricing (not live)
                    </button>
                    <button
                      type="button"
                      className="cmc-btn cmc-btn-primary"
                      disabled={!canCeo || busy}
                      title={
                        canCeo ? "" : "Only the Founder/CEO can activate live pricing."
                      }
                      onClick={() =>
                        setConfirm({
                          title: "Activate live pricing?",
                          message: `Live pricing will apply to ${selectedCity.name}. This is the Founder/CEO authorization step and changes real financial behaviour.`,
                          confirmLabel: "Activate pricing",
                          onConfirm: () => {
                            setConfirm(null);
                            handleSavePricing(true);
                          },
                        })
                      }
                    >
                      Activate live pricing
                    </button>
                  </div>
                </>
              )}
            </div>
          )}

          {tab === "performance" && (
            <div>
              {!performance ? (
                <p className="cmc-hint">Loading verified city figures…</p>
              ) : (
                <>
                  <div className="cmc-metrics">
                    {[
                      ["Total registered drivers", performance.total_drivers],
                      ["Approved drivers", performance.approved_drivers],
                      ["Active drivers", performance.active_drivers],
                      ["Total couriers", performance.total_couriers],
                      ["Active couriers", performance.active_couriers],
                      ["Total riders", performance.total_riders],
                      ["Completed rides", performance.completed_rides],
                      ["Cancelled rides", performance.cancelled_rides],
                      ["Completed deliveries", performance.completed_deliveries],
                      ["Cancelled deliveries", performance.cancelled_deliveries],
                      ["Gross transaction value", money(performance.gross_transaction_value)],
                      ["Platform revenue", money(performance.platform_revenue)],
                    ].map(([label, value]) => (
                      <div key={label} className="cmc-metric">
                        <span>{label}</span>
                        <strong>{value}</strong>
                      </div>
                    ))}
                  </div>
                  <p className="cmc-hint">
                    Verified database counts. Couriers are excluded from driver counts, only
                    completed rides and deliveries contribute money, and wallet liabilities
                    are never counted as revenue.
                  </p>
                </>
              )}
            </div>
          )}

          {tab === "people" && (
            <div className="cmc-people">
              {!people ? (
                <p className="cmc-hint">Loading drivers and couriers…</p>
              ) : (
                <>
                  <div className="cmc-people-col">
                    <h4>Drivers in {people.city_name} ({people.total_drivers})</h4>
                    {people.drivers?.length ? (
                      <ul className="cmc-list">
                        {people.drivers.map((driver) => (
                          <li key={driver.id}>
                            <strong>{driver.name}</strong>
                            <span className="cmc-sub">
                              {driver.status || "no profile"} ·{" "}
                              {driver.is_available ? "available" : "unavailable"}
                            </span>
                          </li>
                        ))}
                      </ul>
                    ) : (
                      <p className="cmc-hint">No driver is registered in this city.</p>
                    )}
                  </div>
                  <div className="cmc-people-col">
                    <h4>Couriers in {people.city_name} ({people.total_couriers})</h4>
                    {people.couriers?.length ? (
                      <ul className="cmc-list">
                        {people.couriers.map((courier) => (
                          <li key={courier.id}>
                            <strong>{courier.name}</strong>
                            <span className="cmc-sub">
                              {courier.status || "no profile"} ·{" "}
                              {courier.is_available ? "available" : "unavailable"}
                            </span>
                          </li>
                        ))}
                      </ul>
                    ) : (
                      <p className="cmc-hint">No courier is registered in this city.</p>
                    )}
                  </div>
                </>
              )}
            </div>
          )}

          {tab === "audit" && (
            <div>
              {audit.length === 0 ? (
                <p className="cmc-hint">No administrative change recorded yet.</p>
              ) : (
                <div className="cmc-table-wrap">
                  <table className="cmc-table">
                    <thead>
                      <tr>
                        <th>When</th>
                        <th>Action</th>
                        <th>Field</th>
                        <th>From</th>
                        <th>To</th>
                        <th>By</th>
                      </tr>
                    </thead>
                    <tbody>
                      {audit.map((entry) => (
                        <tr key={entry.id}>
                          <td className="cmc-mono">
                            {new Date(entry.created_at).toLocaleString()}
                          </td>
                          <td>{entry.action}</td>
                          <td>{entry.field_name || "—"}</td>
                          <td>{entry.old_value || "—"}</td>
                          <td>{entry.new_value || "—"}</td>
                          <td>{entry.actor || "system"}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}
        </section>
      )}

      <ConfirmDialog
        open={Boolean(confirm)}
        title={confirm?.title}
        message={confirm?.message}
        confirmLabel={confirm?.confirmLabel}
        onConfirm={confirm?.onConfirm}
        onCancel={() => setConfirm(null)}
      />
    </div>
  );
}



