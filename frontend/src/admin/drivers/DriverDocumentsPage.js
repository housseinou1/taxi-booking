import React, { useCallback, useEffect, useMemo, useState } from "react";

import AdminActionGuard from "../components/guards/AdminActionGuard";
import {
  AlertBanner,
  DataTable,
  FilterBar,
  KPICard,
  Select,
  StatusChip,
  ToastProvider,
} from "../components/library";
import {
  expiryBand,
  getCourierApprovalQueue,
  getDriverApprovalQueue,
  getDriverDirectory,
} from "./driverAdminApi";
import { useOperatingCityOptions } from "../layouts/useOperatingCityOptions";
import DriverProfileModal from "./DriverProfileModal";
import "./driverDocuments.css";

/**
 * Driver Documents Management.
 *
 * NEW IMPLEMENTATION: One row per driver with compact document summary.
 * 
 * `mode="documents"`    — the full document register across every driver.
 * `mode="verification"` — the pending review queue. Same component, filtered, so
 *                         "Document Verification" is not a second implementation.
 *
 * Existing admin endpoints:
 *   GET /admin/approvals/drivers/ → driver + DriverDocument rows
 *   GET /drivers/list/            → review_state: missing / expired / expiring /
 *                                   under-review, already computed by the backend.
 */

const EXPIRY_OPTIONS = [
  { value: "", label: "All expiry states" },
  { value: "expired", label: "Expired" },
  { value: "critical", label: "Expiring in 7 days" },
  { value: "soon", label: "Expiring in 30 days" },
  { value: "valid", label: "Valid" },
  { value: "none", label: "No expiry recorded" },
];

const STATUS_OPTIONS = [
  { value: "", label: "All verification states" },
  { value: "pending", label: "Pending" },
  { value: "approved", label: "Approved" },
  { value: "rejected", label: "Rejected" },
  { value: "replacement_required", label: "Replacement requested" },
  { value: "expired", label: "Expired" },
  { value: "missing", label: "Missing" },
];

const PENDING_STATUSES = ["pending", "uploaded", "pending_review"];

// Helper to format document summary: "5/7 approved, 1 pending, 1 rejected"
function formatDocumentSummary(documents) {
  const counts = {
    approved: 0,
    pending: 0,
    rejected: 0,
    expired: 0,
    missing: 0,
    replacement_required: 0,
    information_requested: 0,
  };

  documents.forEach((doc) => {
    // Backend DriverDocument rows use "pending_review"; the register also sees
    // plain "pending" from some serializers — both mean awaiting a decision.
    const raw = String(doc.status || "missing").toLowerCase();
    const status = raw === "pending_review" ? "pending" : raw;
    if (counts[status] !== undefined) {
      counts[status]++;
    }
  });

  const parts = [];
  if (counts.approved > 0) parts.push(`${counts.approved} approved`);
  if (counts.pending > 0) parts.push(`${counts.pending} pending`);
  if (counts.rejected > 0) parts.push(`${counts.rejected} rejected`);
  if (counts.expired > 0) parts.push(`${counts.expired} expired`);
  if (counts.replacement_required > 0) parts.push(`${counts.replacement_required} resubmit required`);
  if (counts.information_requested > 0) parts.push(`${counts.information_requested} info req`);
  if (counts.missing > 0) parts.push(`${counts.missing} missing`);

  return {
    counts,
    text: parts.length > 0 ? parts.join(", ") : "No documents",
    total: documents.length,
  };
}

// Helper to normalize array values
function asArray(value) {
  return Array.isArray(value) ? value : value ? [value] : [];
}

export default function DriverDocumentsPage({ mode = "documents" }) {
  return (
    <ToastProvider>
      <DriverDocumentsInner mode={mode} />
    </ToastProvider>
  );
}

/** Merge the approvals queue (document rows) with the directory (review state).
 * NEW: Return one row per driver with aggregated document summary. */
export function buildDocumentRows(queueDrivers, directoryRows) {
  const byProfile = new Map();
  const byUser = new Map();
  directoryRows.forEach((row) => {
    byProfile.set(row.id, row);
    byUser.set(row.user_id, row);
  });

  // Group documents by driver
  const driverDocuments = new Map();

  queueDrivers.forEach((driver) => {
    const documents = asArray(driver.documents);
    const driverId = driver.profile_id || driver.id;
    driverDocuments.set(driverId, documents);
  });

  // Build one row per driver
  const rows = [];

  queueDrivers.forEach((driver) => {
    const profile = byProfile.get(driver.profile_id) || byUser.get(driver.id) || {};
    const documents = driverDocuments.get(driver.profile_id || driver.id) || [];

    const base = {
      id: `driver-${driver.profile_id || driver.id}`,
      driver_id: driver.profile_id || driver.id,
      driver_name: driver.full_name || profile.driver_name || driver.email || "",
      driver_photo: driver.profile_picture || profile.driver_photo || "",
      phone_number: driver.phone_number || profile.phone_number || "",
      email: driver.email || profile.email || "",
      city: driver.city_name || profile.city_name || "",
      vehicle_type:
        driver.car_type || profile.car_type || profile.driver_category_label || "",
      driver_category: profile.driver_category_label || profile.driver_category || "",
      driver_status: driver.status || profile.status || "",
      status: driver.status || profile.status || "",
      created_at: driver.date_joined || driver.created_at || null,
      last_active: profile.last_active || null,
      gender: profile.gender || "",
      registration_number: profile.registration_number || "",
      insurance_expiry: profile.insurance_expiry || null,
      activity_history: driver.approval_history || [],
    };

    // Add document summary
    const docSummary = formatDocumentSummary(documents);
    base.documents = documents;
    base.documents_approved = docSummary.counts.approved;
    base.documents_pending = docSummary.counts.pending;
    base.documents_rejected = docSummary.counts.rejected;
    base.documents_expired = docSummary.counts.expired;
    base.documents_missing = docSummary.counts.missing;
    base.documents_total = documents.length;
    base.doc_summary_text = docSummary.text;
    base.doc_summary_counts = docSummary.counts;

    // Required documents the backend reports as missing for this driver.
    asArray(profile.missing_document_types).forEach((type) => {
      // Add to missing count in summary
      base.documents_missing++;
      base.documents_total++;
    });

    rows.push(base);
  });

  return rows;
}

/**
 * Document KPIs, computed only from backend-provided review state.
 *
 * `directoryRows` are `/drivers/list/` rows; each already carries
 * `all_required_documents_uploaded`, `documents_under_review`,
 * `missing_document_types`, `expired_document_types` and `expiring_soon_documents`.
 * No threshold or category is invented here.
 */
export function computeDocumentKpis(directoryRows, rows) {
  const drivers = asArray(directoryRows);
  const rejectedDriverIds = new Set(
    asArray(rows)
      .filter((row) => String(row.status).toLowerCase() === "rejected")
      .map((row) => row.driver_id)
  );

  return {
    totalDrivers: drivers.length,
    verifiedDrivers: drivers.filter(
      (row) => row.all_required_documents_uploaded && !asArray(row.expired_document_types).length
    ).length,
    awaitingApproval: drivers.filter((row) => row.documents_under_review).length,
    rejectedDrivers: rejectedDriverIds.size,
    expiredDrivers: drivers.filter((row) => asArray(row.expired_document_types).length).length,
    expiringSoon: drivers.filter((row) => asArray(row.expiring_soon_documents).length).length,
    missingDrivers: drivers.filter((row) => asArray(row.missing_document_types).length).length,
  };
}

function DriverDocumentsInner({ mode }) {

  const [queue, setQueue] = useState({ loading: true, error: "", drivers: [] });
  const [directory, setDirectory] = useState({ loading: true, error: "", rows: [] });
  const [filters, setFilters] = useState({
    city: "",
    category: "",
    documentType: "",
    status: "",
    expiry: "",
  });
  const [search, setSearch] = useState("");
  const [sortKey, setSortKey] = useState("driver_name");
  const [sortDirection, setSortDirection] = useState("asc");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const [selectedDriver, setSelectedDriver] = useState(null);

  const load = useCallback(async () => {
    setQueue((prev) => ({ ...prev, loading: true, error: "" }));
    setDirectory((prev) => ({ ...prev, loading: true, error: "" }));

    const [driverQueueResult, courierQueueResult, directoryResult] =
      await Promise.allSettled([
        getDriverApprovalQueue(),
        getCourierApprovalQueue(),
        getDriverDirectory(),
      ]);

    // Couriers are drivers with delivery mode enabled — they are excluded from
    // the driver queue, so their documents only exist in the courier queue.
    const queueDrivers = [
      ...(driverQueueResult.status === "fulfilled" ? asArray(driverQueueResult.value?.results || driverQueueResult.value) : []),
      ...(courierQueueResult.status === "fulfilled" ? asArray(courierQueueResult.value?.results || courierQueueResult.value) : []),
    ];
    const queueErrors = [
      driverQueueResult.status === "rejected"
        ? driverQueueResult.reason?.message || "Could not load driver documents."
        : "",
      courierQueueResult.status === "rejected"
        ? courierQueueResult.reason?.message || "Could not load courier documents."
        : "",
    ].filter(Boolean);
    setQueue({ loading: false, error: queueErrors.join(" "), drivers: queueDrivers });

    if (directoryResult.status === "fulfilled") {
      const payload = directoryResult.value;
      setDirectory({ loading: false, error: "", rows: asArray(payload?.results || payload) });
    } else {
      setDirectory({
        loading: false,
        error: directoryResult.reason?.message || "Could not load driver review state.",
        rows: [],
      });
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const allRows = useMemo(
    () => buildDocumentRows(queue.drivers, directory.rows),
    [queue.drivers, directory.rows]
  );

  const filteredRows = useMemo(() => {
    const query = search.trim().toLowerCase();
    return allRows.filter((row) => {
      if (mode === "verification" && row.status === "approved") return false;
      if (filters.city && row.city !== filters.city) return false;
      if (filters.category && row.driver_category !== filters.category) return false;
      if (filters.status) {
        const status = String(row.status || "").toLowerCase();
        if (filters.status === "pending") {
          if (!PENDING_STATUSES.includes(status)) return false;
        } else if (status !== filters.status) {
          return false;
        }
      }
      if (filters.expiry && expiryBand(row.insurance_expiry) !== filters.expiry) return false;
      if (!query) return true;
      return [row.driver_name, row.phone_number, row.city, row.driver_id]
        .map((value) => String(value ?? "").toLowerCase())
        .some((value) => value.includes(query));
    });
  }, [allRows, filters, mode, search]);

  const kpis = useMemo(
    () => computeDocumentKpis(directory.rows, allRows),
    [directory.rows, allRows]
  );

  const { nameFilterOptions: cityOptions } = useOperatingCityOptions();

  const categoryOptions = useMemo(() => {
    const categories = new Set();
    directory.rows.forEach((row) => {
      const label = row.driver_category_label || row.driver_category;
      if (label) categories.add(label);
    });
    return [
      { value: "", label: "All driver categories" },
      ...[...categories].sort().map((category) => ({ value: category, label: category })),
    ];
  }, [directory.rows]);

  const loading = queue.loading || directory.loading;

  return (
    <div className="driver-docs">
      <header className="driver-docs__head">
        <div>
          <h2>{mode === "verification" ? "Document Verification" : "Driver Documents"}</h2>
          <p>
            {mode === "verification"
              ? "Review queue for documents awaiting a decision. Every approval and rejection is audited."
              : "Central register of every driver document on file, with expiry monitoring."}
          </p>
        </div>
        <button type="button" className="admin-lib-btn admin-lib-btn--ghost" onClick={load}>
          Refresh
        </button>
      </header>

      {queue.error ? (
        <AlertBanner tone="danger">{`Document queue: ${queue.error}`}</AlertBanner>
      ) : null}
      {directory.error ? (
        <AlertBanner tone="warning">{`Driver review state: ${directory.error}`}</AlertBanner>
      ) : null}

      <div className="admin-kpi-row driver-docs__kpis">
        <KPICard label="Registered drivers" value={kpis.totalDrivers} icon="🚕" loading={directory.loading} />
        <KPICard label="Documents verified" value={kpis.verifiedDrivers} tone="success" icon="✅" loading={directory.loading} />
        <KPICard label="Awaiting approval" value={kpis.awaitingApproval} tone="warning" icon="⏳" loading={directory.loading} />
        <KPICard label="With rejected documents" value={kpis.rejectedDrivers} tone="danger" icon="⛔" loading={directory.loading} />
        <KPICard label="With expired documents" value={kpis.expiredDrivers} tone="danger" icon="📛" loading={directory.loading} />
        <KPICard label="Expiring soon (30 days)" value={kpis.expiringSoon} tone="warning" icon="🔔" loading={directory.loading} />
        <KPICard label="Missing required documents" value={kpis.missingDrivers} tone="danger" icon="📄" loading={directory.loading} />
      </div>

      <DataTable
        title={mode === "verification" ? "Pending document review" : "Document register"}
        columns={[
          {
            id: "driver_name",
            label: "Driver",
            sortable: true,
            render: (row) => (
              <span className="driver-docs__driver">
                {row.driver_photo ? (
                  <img src={row.driver_photo} alt="" className="driver-docs__avatar" />
                ) : (
                  <span className="driver-docs__avatar driver-docs__avatar--fallback" aria-hidden="true">
                    {String(row.driver_name || "?").slice(0, 2).toUpperCase()}
                  </span>
                )}
                <span>{row.driver_name || "—"}</span>
              </span>
            ),
          },
          { id: "phone_number", label: "Phone", sortable: true },
          { id: "city", label: "City", sortable: true },
          { id: "vehicle_type", label: "Vehicle", sortable: true },
          {
            id: "document_summary",
            label: "Documents",
            render: (row) => (
              <span style={{ fontSize: "0.85rem", color: "var(--admin-text-muted, #cbd5e1)" }}>
                {row.doc_summary_text || "No documents"}
              </span>
            ),
          },
          {
            id: "status",
            label: "Status",
            sortable: true,
            render: (row) => (
              <StatusChip
                label={String(row.status || "").replace(/_/g, " ")}
                tone={row.status === "approved" ? "success" : row.status === "rejected" ? "danger" : "warning"}
              />
            ),
          },
          {
            id: "actions",
            label: "Actions",
            render: (row) => (
              <AdminActionGuard
                module="drivers"
                action="drivers.verify_documents"
                fallback={<small className="driver-docs__na">Permission required</small>}
              >
                <button
                  type="button"
                  className="admin-lib-btn admin-lib-btn--ghost"
                  onClick={() => setSelectedDriver(row)}
                >
                  View Profile
                </button>
              </AdminActionGuard>
            ),
          },
        ]}
        rows={filteredRows}
        rowKey="id"
        loading={loading}
        emptyLabel={
          mode === "verification"
            ? "No drivers are waiting for document review."
            : "No driver documents found."
        }
        searchValue={search}
        onSearchChange={(value) => {
          setSearch(value);
          setPage(1);
        }}
        searchPlaceholder="Search driver, phone, city…"
        sortKey={sortKey}
        sortDirection={sortDirection}
        onSortChange={(key, direction) => {
          setSortKey(key);
          setSortDirection(direction);
        }}
        page={page}
        pageSize={pageSize}
        total={filteredRows.length}
        onPageChange={setPage}
        onPageSizeChange={(size) => {
          setPageSize(size);
          setPage(1);
        }}
        onRefresh={load}
        exportFilename={`yala-driver-${mode}`}
        filters={
          <FilterBar
            onReset={() =>
              setFilters({ city: "", category: "", documentType: "", status: "", expiry: "" })
            }
          >
            <Select label="City" value={filters.city} onChange={(value) => setFilters((f) => ({ ...f, city: value }))} options={cityOptions} />
            <Select label="Driver category" value={filters.category} onChange={(value) => setFilters((f) => ({ ...f, category: value }))} options={categoryOptions} />
            <Select label="Verification status" value={filters.status} onChange={(value) => setFilters((f) => ({ ...f, status: value }))} options={STATUS_OPTIONS} />
            <Select label="Expiration" value={filters.expiry} onChange={(value) => setFilters((f) => ({ ...f, expiry: value }))} options={EXPIRY_OPTIONS} />
          </FilterBar>
        }
      />

      {selectedDriver && (
        <DriverProfileModal driver={selectedDriver} onClose={() => setSelectedDriver(null)} />
      )}
    </div>
  );
}
