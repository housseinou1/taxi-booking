import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useTranslation } from "react-i18next";

import AdminActionGuard from "../components/guards/AdminActionGuard";
import {
  AlertBanner,
  SearchableSelect,
  StatusChip,
  ToastProvider,
  useToast,
} from "../components/library";
import { usePermissions } from "../permissions/PermissionContext";
import {
  ALL_CITIES_VALUE,
  UNASSIGNED_CITY_VALUE,
  operatingCityNamesForAccess,
  recordMatchesCity,
} from "../city/officialCityOptions";
import { useOptionalPermissions } from "../permissions/PermissionContext";
import {
  documentTypeLabel,
  exportDriverDocumentRegister,
  getAllDriverDocumentRegister,
} from "./driverAdminApi";
import DriverProfileModal from "./DriverProfileModal";
import "../documents/documents.css";
import "./driverDocuments.css";

function asArray(value) {
  return Array.isArray(value) ? value : value ? [value] : [];
}

function matchesKpi(row, kpi) {
  if (!kpi) return true;
  if (kpi === "verified") return Boolean(row.flags?.documents_verified);
  if (kpi === "awaiting") return Boolean(row.flags?.awaiting_verification);
  if (kpi === "rejected") return Boolean(row.flags?.rejected_documents);
  if (kpi === "expired") return Boolean(row.flags?.expired_documents);
  if (kpi === "expiring") return Boolean(row.flags?.expiring_within_30_days);
  if (kpi === "missing") return Boolean(row.flags?.missing_required_documents);
  return true;
}

export function computeDocumentKpis(rows) {
  const drivers = asArray(rows);
  return {
    totalDrivers: drivers.length,
    verifiedDrivers: drivers.filter((row) => row.flags?.documents_verified).length,
    awaitingApproval: drivers.filter((row) => row.flags?.awaiting_verification).length,
    rejectedDrivers: drivers.filter((row) => row.flags?.rejected_documents).length,
    expiredDrivers: drivers.filter((row) => row.flags?.expired_documents).length,
    expiringSoon: drivers.filter((row) => row.flags?.expiring_within_30_days).length,
    missingDrivers: drivers.filter((row) => row.flags?.missing_required_documents).length,
  };
}

function formatDate(value) {
  if (!value) return "—";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? String(value) : date.toLocaleString();
}

function statusTone(status) {
  if (status === "verified" || status === "valid") return "success";
  if (status === "rejected" || status === "expired" || status === "missing") return "danger";
  if (status === "awaiting_verification" || status === "expiring_30") return "warning";
  return "neutral";
}

function tableStatusKey(status) {
  if (status === "awaiting_verification") return "awaiting";
  if (status === "expiring_30") return "expiring";
  if (status === "none") return "none";
  return status;
}

export default function DriverDocumentsPage({ mode = "documents" }) {
  return (
    <ToastProvider>
      <DriverDocumentsInner mode={mode} />
    </ToastProvider>
  );
}

function DriverDocumentsInner({ mode }) {
  const { t, i18n } = useTranslation();
  const isArabic = String(i18n.language || "").toLowerCase().startsWith("ar");
  const { push } = useToast() || {};
  const { canExport, canAction } = usePermissions();
  const permissions = useOptionalPermissions()?.permissions;
  const [state, setState] = useState({
    loading: true,
    error: "",
    rows: [],
    statistics: null,
    cities: [],
    categories: [],
    documentTypes: [],
    countingRules: null,
  });
  const [filters, setFilters] = useState({
    city: "",
    category: "",
    documentType: "",
    verification: "",
    expiration: "",
    registeredFrom: "",
    registeredTo: "",
  });
  const [kpiFilter, setKpiFilter] = useState("");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const [selectedDriver, setSelectedDriver] = useState(null);
  const [profileFocus, setProfileFocus] = useState("profile");
  const [openActionsId, setOpenActionsId] = useState(null);
  const [menuPos, setMenuPos] = useState(null);
  const actionsMenuRef = useRef(null);

  const load = useCallback(async () => {
    setState((prev) => ({ ...prev, loading: true, error: "" }));
    try {
      const payload = await getAllDriverDocumentRegister();
      setState({
        loading: false,
        error: "",
        rows: asArray(payload?.results),
        statistics: payload?.statistics || null,
        cities: asArray(payload?.cities),
        categories: asArray(payload?.categories),
        documentTypes: asArray(payload?.document_types),
        countingRules: payload?.statistics?.counting_rules || null,
      });
    } catch (err) {
      setState((prev) => ({
        ...prev,
        loading: false,
        error: err?.message || t("driverDocuments.loadError"),
        rows: [],
        statistics: null,
      }));
    }
  }, [t]);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    if (!openActionsId) return undefined;
    const close = (event) => {
      if (actionsMenuRef.current && !actionsMenuRef.current.contains(event.target)) {
        setOpenActionsId(null);
        setMenuPos(null);
      }
    };
    const onKey = (event) => {
      if (event.key === "Escape") {
        setOpenActionsId(null);
        setMenuPos(null);
      }
    };
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", close);
      document.removeEventListener("keydown", onKey);
    };
  }, [openActionsId]);

  const cityOptions = useMemo(() => {
    const names = state.cities.length
      ? state.cities
      : operatingCityNamesForAccess(permissions);
    return [
      { value: ALL_CITIES_VALUE, label: t("driverDocuments.allCities") },
      { value: UNASSIGNED_CITY_VALUE, label: t("driverDocuments.unassignedCity") },
      ...names.map((name) => ({ value: name, label: name })),
    ];
  }, [permissions, state.cities, t]);

  const categoryOptions = useMemo(
    () => [
      { value: "", label: t("driverDocuments.allCategories") },
      ...state.categories.map((category) => ({ value: category, label: category })),
    ],
    [state.categories, t]
  );

  const documentTypeOptions = useMemo(
    () => [
      { value: "", label: t("driverDocuments.allDocumentTypes") },
      ...(state.documentTypes.length
        ? state.documentTypes
        : [
            "national_id",
            "license",
            "carte_grise",
            "insurance",
            "vignette",
            "profile_photo",
            "plate_number_photo",
          ].map((value) => ({ value, label: documentTypeLabel(value) }))
      ).map((item) => {
        const value = typeof item === "string" ? item : item.value;
        return {
          value,
          label: t(`driverDocuments.types.${value}`, {
            defaultValue: typeof item === "string" ? documentTypeLabel(item) : item.label,
          }),
        };
      }),
    ],
    [state.documentTypes, t]
  );

  const verificationOptions = [
    { value: "", label: t("driverDocuments.allVerification") },
    { value: "verified", label: t("driverDocuments.status.verified") },
    { value: "awaiting_verification", label: t("driverDocuments.status.awaiting") },
    { value: "rejected", label: t("driverDocuments.status.rejected") },
    { value: "missing", label: t("driverDocuments.status.missing") },
    { value: "expired", label: t("driverDocuments.status.expired") },
    { value: "incomplete", label: t("driverDocuments.status.incomplete") },
  ];

  const expirationOptions = [
    { value: "", label: t("driverDocuments.allExpiration") },
    { value: "expired", label: t("driverDocuments.expiry.expired") },
    { value: "expiring_30", label: t("driverDocuments.expiry.expiring") },
    { value: "valid", label: t("driverDocuments.expiry.valid") },
    { value: "none", label: t("driverDocuments.expiry.none") },
  ];

  const scopedRows = useMemo(() => {
    return state.rows.filter((row) => {
      if (mode === "verification" && !row.flags?.awaiting_verification) return false;
      if (filters.city && !recordMatchesCity(row.city, filters.city)) return false;
      return true;
    });
  }, [filters.city, mode, state.rows]);

  const kpis = useMemo(() => {
    if (state.statistics && !filters.city && mode !== "verification") {
      return {
        totalDrivers: state.statistics.registered_drivers,
        verifiedDrivers: state.statistics.documents_verified,
        awaitingApproval: state.statistics.awaiting_verification,
        rejectedDrivers: state.statistics.rejected_documents,
        expiredDrivers: state.statistics.expired_documents,
        expiringSoon: state.statistics.expiring_within_30_days,
        missingDrivers: state.statistics.missing_required_documents,
      };
    }
    return computeDocumentKpis(scopedRows);
  }, [filters.city, mode, scopedRows, state.statistics]);

  const filteredRows = useMemo(() => {
    const query = search.trim().toLowerCase();
    return scopedRows.filter((row) => {
      if (!matchesKpi(row, kpiFilter)) return false;
      if (filters.category && row.vehicle_category !== filters.category) return false;
      if (filters.documentType) {
        const types = new Set([
          ...(row.required_document_types || []),
          ...(row.uploaded_document_types || []),
        ]);
        if (!types.has(filters.documentType)) return false;
      }
      if (filters.verification && row.verification_status !== filters.verification) return false;
      if (filters.expiration && row.expiration_status !== filters.expiration) return false;
      const registered = String(row.registered_at || "").slice(0, 10);
      if (filters.registeredFrom && registered && registered < filters.registeredFrom) return false;
      if (filters.registeredTo && registered && registered > filters.registeredTo) return false;
      if (!query) return true;
      return [
        row.full_name,
        row.phone_number,
        row.identification_number,
        row.national_id_number,
        row.driver_code,
      ]
        .map((value) => String(value ?? "").toLowerCase())
        .some((value) => value.includes(query));
    });
  }, [filters, kpiFilter, scopedRows, search]);

  const pageCount = Math.max(1, Math.ceil(filteredRows.length / pageSize));
  const safePage = Math.min(page, pageCount);
  const pagedRows = filteredRows.slice((safePage - 1) * pageSize, safePage * pageSize);

  const resetFilters = () => {
    setFilters({
      city: "",
      category: "",
      documentType: "",
      verification: "",
      expiration: "",
      registeredFrom: "",
      registeredTo: "",
    });
    setKpiFilter("");
    setSearch("");
    setPage(1);
  };

  const openProfile = (row, focus = "profile") => {
    setSelectedDriver(row);
    setProfileFocus(focus);
    setOpenActionsId(null);
    setMenuPos(null);
  };

  const handleExport = async () => {
    try {
      const blob = await exportDriverDocumentRegister({
        city: filters.city,
        category: filters.category,
        document_type: filters.documentType,
        verification_status: filters.verification,
        expiration_status: filters.expiration,
        registered_from: filters.registeredFrom,
        registered_to: filters.registeredTo,
        search,
        kpi: kpiFilter,
      });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = "yala-driver-documents.csv";
      link.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      push?.({ tone: "error", message: err?.message || t("driverDocuments.exportError") });
    }
  };

  const kpiCards = [
    { id: "registered", label: t("driverDocuments.kpis.registered"), value: kpis.totalDrivers, filter: "" },
    { id: "verified", label: t("driverDocuments.kpis.verified"), value: kpis.verifiedDrivers, filter: "verified" },
    { id: "awaiting", label: t("driverDocuments.kpis.awaiting"), value: kpis.awaitingApproval, filter: "awaiting" },
    { id: "rejected", label: t("driverDocuments.kpis.rejected"), value: kpis.rejectedDrivers, filter: "rejected" },
    { id: "expired", label: t("driverDocuments.kpis.expired"), value: kpis.expiredDrivers, filter: "expired" },
    { id: "expiring", label: t("driverDocuments.kpis.expiring"), value: kpis.expiringSoon, filter: "expiring" },
    { id: "missing", label: t("driverDocuments.kpis.missing"), value: kpis.missingDrivers, filter: "missing" },
  ];

  return (
    <div className="driver-docs" dir={isArabic ? "rtl" : "ltr"} lang={isArabic ? "ar" : i18n.language}>
      <header className="driver-docs__head">
        <div>
          <p className="driver-docs__eyebrow">YALA TECHNOLOGIES – MAURITANIA SUARL</p>
          {mode === "verification" ? <h2>{t("driverDocuments.verificationTitle")}</h2> : null}
          <p>{t("driverDocuments.lead")}</p>
        </div>
      </header>

      {state.error ? <AlertBanner tone="danger">{state.error}</AlertBanner> : null}

      <div className="driver-docs__kpis" role="group" aria-label={t("driverDocuments.overview")}>
        {kpiCards.map((card) => (
          <button
            key={card.id}
            type="button"
            className={`driver-docs__kpi${kpiFilter === card.filter && card.id !== "registered" ? " is-active" : ""}${
              card.id === "registered" && !kpiFilter ? " is-active" : ""
            }`}
            onClick={() => {
              setKpiFilter(card.filter);
              setPage(1);
            }}
          >
            <span>{card.label}</span>
            <strong>{state.loading ? "…" : card.value}</strong>
          </button>
        ))}
      </div>
      <p className="driver-docs__note">{t("driverDocuments.overlapNote")}</p>

      <section className="driver-docs__toolbar" aria-label={t("driverDocuments.filters")}>
        <label className="driver-docs__search">
          <span>{t("driverDocuments.search")}</span>
          <input
            type="search"
            value={search}
            placeholder={t("driverDocuments.searchPlaceholder")}
            onChange={(event) => {
              setSearch(event.target.value);
              setPage(1);
            }}
          />
        </label>
        <SearchableSelect
          label={t("driverDocuments.city")}
          value={filters.city}
          onChange={(value) => {
            setFilters((prev) => ({ ...prev, city: value }));
            setPage(1);
          }}
          options={cityOptions}
          placeholder={t("driverDocuments.allCities")}
          searchPlaceholder={t("driverDocuments.searchCity")}
        />
        <SearchableSelect
          label={t("driverDocuments.category")}
          value={filters.category}
          onChange={(value) => {
            setFilters((prev) => ({ ...prev, category: value }));
            setPage(1);
          }}
          options={categoryOptions}
          placeholder={t("driverDocuments.allCategories")}
        />
        <SearchableSelect
          label={t("driverDocuments.documentType")}
          value={filters.documentType}
          onChange={(value) => {
            setFilters((prev) => ({ ...prev, documentType: value }));
            setPage(1);
          }}
          options={documentTypeOptions}
          placeholder={t("driverDocuments.allDocumentTypes")}
        />
        <SearchableSelect
          label={t("driverDocuments.verification")}
          value={filters.verification}
          onChange={(value) => {
            setFilters((prev) => ({ ...prev, verification: value }));
            setPage(1);
          }}
          options={verificationOptions}
          placeholder={t("driverDocuments.allVerification")}
          searchable={false}
        />
        <SearchableSelect
          label={t("driverDocuments.expiration")}
          value={filters.expiration}
          onChange={(value) => {
            setFilters((prev) => ({ ...prev, expiration: value }));
            setPage(1);
          }}
          options={expirationOptions}
          placeholder={t("driverDocuments.allExpiration")}
          searchable={false}
        />
        <label className="driver-docs__date">
          <span>{t("driverDocuments.registeredFrom")}</span>
          <input
            type="date"
            value={filters.registeredFrom}
            onChange={(event) => {
              setFilters((prev) => ({ ...prev, registeredFrom: event.target.value }));
              setPage(1);
            }}
          />
        </label>
        <label className="driver-docs__date">
          <span>{t("driverDocuments.registeredTo")}</span>
          <input
            type="date"
            value={filters.registeredTo}
            onChange={(event) => {
              setFilters((prev) => ({ ...prev, registeredTo: event.target.value }));
              setPage(1);
            }}
          />
        </label>
        <div className="driver-docs__toolbar-actions">
          <button type="button" className="driver-docs__btn driver-docs__btn--ghost" onClick={resetFilters}>
            {t("driverDocuments.reset")}
          </button>
          <button type="button" className="driver-docs__btn driver-docs__btn--ghost" onClick={load}>
            {t("driverDocuments.refresh")}
          </button>
          <AdminActionGuard action="drivers.verify_documents" mode="hide">
            <button
              type="button"
              className="driver-docs__btn"
              onClick={handleExport}
              disabled={!(canAction?.("drivers.verify_documents") || canExport?.("reports"))}
            >
              {t("driverDocuments.export")}
            </button>
          </AdminActionGuard>
        </div>
      </section>

      <section className="driver-docs__panel">
        <div className="driver-docs__panel-head">
          <h3>{t("driverDocuments.register")}</h3>
          <p>
            {t("driverDocuments.showing", {
              shown: filteredRows.length,
              total: scopedRows.length,
            })}
          </p>
        </div>
        <div className="driver-docs__table-wrap">
          <table className="driver-docs__table">
            <thead>
              <tr>
                <th>{t("driverDocuments.columns.id")}</th>
                <th>{t("driverDocuments.columns.name")}</th>
                <th>{t("driverDocuments.columns.phone")}</th>
                <th>{t("driverDocuments.columns.city")}</th>
                <th>{t("driverDocuments.columns.category")}</th>
                <th>{t("driverDocuments.columns.required")}</th>
                <th>{t("driverDocuments.columns.uploaded")}</th>
                <th>{t("driverDocuments.columns.verification")}</th>
                <th>{t("driverDocuments.columns.expiration")}</th>
                <th>{t("driverDocuments.columns.updated")}</th>
                <th>{t("driverDocuments.columns.actions")}</th>
              </tr>
            </thead>
            <tbody>
              {state.loading ? (
                <tr>
                  <td colSpan={11}>{t("driverDocuments.loading")}</td>
                </tr>
              ) : pagedRows.length === 0 ? (
                <tr>
                  <td colSpan={11}>
                    {state.error
                      ? t("driverDocuments.loadError")
                      : t("driverDocuments.empty")}
                  </td>
                </tr>
              ) : (
                pagedRows.map((row) => (
                  <tr key={row.driver_id}>
                    <td>{row.identification_number || "—"}</td>
                    <td>
                      <button
                        type="button"
                        className="driver-docs__name"
                        onClick={() => openProfile(row, "profile")}
                      >
                        {row.full_name || "—"}
                      </button>
                    </td>
                    <td>{row.phone_number || "—"}</td>
                    <td>{row.city || t("driverDocuments.unassignedCity")}</td>
                    <td>{row.vehicle_category || "—"}</td>
                    <td>{row.required_documents}</td>
                    <td>{row.uploaded_documents}</td>
                    <td>
                      <StatusChip
                        label={t(`driverDocuments.tableStatus.${tableStatusKey(row.verification_status)}`, {
                          defaultValue: t(`driverDocuments.status.${row.verification_status}`, {
                            defaultValue: row.verification_status,
                          }),
                        })}
                        tone={statusTone(row.verification_status)}
                      />
                    </td>
                    <td>
                      <StatusChip
                        label={t(`driverDocuments.tableExpiry.${tableStatusKey(row.expiration_status)}`, {
                          defaultValue: t(`driverDocuments.expiry.${row.expiration_status}`, {
                            defaultValue: row.expiration_status,
                          }),
                        })}
                        tone={statusTone(row.expiration_status)}
                      />
                    </td>
                    <td>{formatDate(row.last_updated)}</td>
                    <td>
                      <div className="driver-docs__actions">
                        <button
                          type="button"
                          className="driver-docs__btn driver-docs__btn--ghost"
                          aria-expanded={openActionsId === row.driver_id}
                          onClick={(event) => {
                            const rect = event.currentTarget.getBoundingClientRect();
                            const width = 280;
                            const left = Math.max(
                              8,
                              Math.min(window.innerWidth - width - 8, isArabic ? rect.left : rect.right - width)
                            );
                            setMenuPos({ top: rect.bottom + 4, left, width });
                            setOpenActionsId((current) =>
                              current === row.driver_id ? null : row.driver_id
                            );
                          }}
                        >
                          {t("driverDocuments.actions")}
                        </button>
                        {openActionsId === row.driver_id && menuPos
                          ? createPortal(
                              <div
                                ref={actionsMenuRef}
                                className="driver-docs__menu driver-docs__menu--portal"
                                role="menu"
                                style={{ top: menuPos.top, left: menuPos.left, width: menuPos.width }}
                              >
                                <button type="button" role="menuitem" onClick={() => openProfile(row, "profile")}>
                                  {t("driverDocuments.menu.profile")}
                                </button>
                                <button type="button" role="menuitem" onClick={() => openProfile(row, "preview")}>
                                  {t("driverDocuments.menu.preview")}
                                </button>
                                <AdminActionGuard action="drivers.verify_documents" mode="disable">
                                  <button type="button" role="menuitem" onClick={() => openProfile(row, "verify")}>
                                    {t("driverDocuments.menu.verify")}
                                  </button>
                                </AdminActionGuard>
                                <AdminActionGuard action="drivers.verify_documents" mode="disable">
                                  <button type="button" role="menuitem" onClick={() => openProfile(row, "reject")}>
                                    {t("driverDocuments.menu.reject")}
                                  </button>
                                </AdminActionGuard>
                                <AdminActionGuard action="drivers.verify_documents" mode="disable">
                                  <button type="button" role="menuitem" onClick={() => openProfile(row, "replace")}>
                                    {t("driverDocuments.menu.replace")}
                                  </button>
                                </AdminActionGuard>
                                <button type="button" role="menuitem" onClick={() => openProfile(row, "history")}>
                                  {t("driverDocuments.menu.history")}
                                </button>
                                <AdminActionGuard action="drivers.verify_documents" mode="disable">
                                  <button type="button" role="menuitem" onClick={() => openProfile(row, "download")}>
                                    {t("driverDocuments.menu.download")}
                                  </button>
                                </AdminActionGuard>
                              </div>,
                              document.body
                            )
                          : null}
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
        <div className="driver-docs__pager">
          <button
            type="button"
            className="driver-docs__btn driver-docs__btn--ghost"
            disabled={safePage <= 1}
            onClick={() => setPage((value) => Math.max(1, value - 1))}
          >
            {t("driverDocuments.previous")}
          </button>
          <span>
            {t("driverDocuments.page", { page: safePage, pages: pageCount })}
          </span>
          <button
            type="button"
            className="driver-docs__btn driver-docs__btn--ghost"
            disabled={safePage >= pageCount}
            onClick={() => setPage((value) => value + 1)}
          >
            {t("driverDocuments.next")}
          </button>
          <label>
            {t("driverDocuments.pageSize")}
            <select
              value={pageSize}
              onChange={(event) => {
                setPageSize(Number(event.target.value));
                setPage(1);
              }}
            >
              {[10, 20, 50].map((size) => (
                <option key={size} value={size}>
                  {size}
                </option>
              ))}
            </select>
          </label>
        </div>
      </section>

      {selectedDriver ? (
        <DriverProfileModal
          driver={selectedDriver}
          focus={profileFocus}
          onClose={() => setSelectedDriver(null)}
          onChanged={load}
        />
      ) : null}
    </div>
  );
}