import React, { useCallback, useEffect, useMemo, useState } from "react";

import { AdminShellPage } from "../layouts/AdminShell";
import { DataTable, KPICard, StatusChip } from "../components/library";
import { useOfficialCityFilterOptions } from "../city/officialCityOptions";
import { fetchAdminCouriers } from "./deliveryApi";
import WalkingCourierPanel from "./WalkingCourierPanel";
import AccountActionsMenu from "../accountLifecycle/AccountActionsMenu";
import { accountStatusLabel, accountStatusTone, resolveAccountStatus } from "../accountLifecycle/accountStatus";
import { tr } from "../../i18nText";

const PAGE_SIZE = 25;

export const QUEUE_OPTIONS = [
  { value: "all", label: "All couriers" },
  { value: "pending", label: "Pending approval" },
  { value: "approved", label: "Approved" },
  { value: "suspended", label: "Suspended" },
  { value: "online", label: "Online now" },
  { value: "rejected", label: "Rejected" },
];

export const VEHICLE_OPTIONS = [
  { value: "", label: "All vehicles" },
  { value: "walking", label: "Walking Courier" },
  { value: "motorcycle", label: "Motorcycle" },
  { value: "bicycle", label: "Bicycle" },
  { value: "car", label: "Car" },
];

function statusTone(status) {
  if (status === "approved") return "success";
  if (status === "rejected" || status === "suspended") return "danger";
  if (status === "pending" || status === "pending_review") return "info";
  return "neutral";
}

// Document summary from the backend-provided review counts on each row —
// e.g. "3/4 approved, 1 pending". The directory payload carries counts, not
// the document objects themselves.
function documentSummaryText(row) {
  const total = row.documents_total ?? 0;
  const approved = row.documents_approved ?? 0;
  const pending = row.documents_pending ?? 0;
  if (!total) return tr("ui.no_documents", "No documents");
  const parts = [`${approved}/${total} approved`];
  if (pending > 0) parts.push(`${pending} pending`);
  return parts.join(", ");
}

export const COURIER_COLUMNS = [
  {
    id: "name",
    label: "Courier",
    sortable: true,
    render: (row) => (
      <span className="courier-docs__driver">
        {row.photo ? (
          <img src={row.photo} alt="" className="courier-docs__avatar" />
        ) : (
          <span className="courier-docs__avatar courier-docs__avatar--fallback" aria-hidden="true">
            {String(row.name || row.email || "?").slice(0, 2).toUpperCase()}
          </span>
        )}
        <span>{row.name || row.email || "—"}</span>
      </span>
    ),
  },
  { id: "phone_number", label: "Phone", sortable: true },
  { id: "city_name", label: "City", sortable: true },
  { id: "vehicle_type", label: "Vehicle", sortable: true },
  {
    id: "document_summary",
    label: "Documents",
    render: (row) => (
      <span style={{ fontSize: "0.85rem", color: "var(--admin-text-muted, #6b7280)" }}>
        {documentSummaryText(row)}
      </span>
    ),
  },
  {
    id: "signature_complete",
    label: "Signature",
    render: (row) => (row.signature_complete ? "Signed" : "Missing"),
  },
  {
    id: "approval_status",
    label: "Registration approval",
    sortable: true,
    render: (row) => (
      <StatusChip
        label={row.status_label || row.approval_status || row.status || "—"}
        tone={row.approval_status === "approved" || row.status === "approved" ? "success" : row.approval_status === "rejected" || row.status === "rejected" ? "danger" : "warning"}
      />
    ),
  },
  {
    id: "account_status",
    label: "Account status",
    sortable: true,
    render: (row) => (
      <StatusChip
        label={accountStatusLabel(row)}
        tone={accountStatusTone(resolveAccountStatus(row))}
      />
    ),
  },
  {
    id: "availability_status",
    label: "Availability",
    render: (row) => (
      <StatusChip
        label={row.availability_status === "online" || row.courier_online ? "Online" : "Offline"}
        tone={row.availability_status === "online" || row.courier_online ? "success" : "neutral"}
      />
    ),
  },
  { id: "total_deliveries_completed", label: "Deliveries", sortable: true },
  { id: "delivery_rating", label: "Rating", sortable: true },
];

function Filters({ filters, cityOptions = [], onChange, onClear, lockCity = false }) {
  return (
    <div className="admin-filters">
      {lockCity ? null : (
      <label className="admin-filters__field">
        City
        <select value={filters.city} onChange={(e) => onChange("city", e.target.value)}>
          {cityOptions.map((option) => (
            <option key={option.value || "all-cities"} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
      </label>
      )}
      <label className="admin-filters__field">
        Queue
        <select value={filters.queue} onChange={(e) => onChange("queue", e.target.value)}>
          {QUEUE_OPTIONS.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
      </label>
      <label className="admin-filters__field">
        Vehicle
        <select
          value={filters.vehicle_type}
          onChange={(e) => onChange("vehicle_type", e.target.value)}
        >
          {VEHICLE_OPTIONS.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
      </label>
      <label className="admin-filters__field">
        <input
          type="checkbox"
          checked={filters.include_test}
          onChange={(e) => onChange("include_test", e.target.checked)}
        />
        Include test accounts
      </label>
      <button type="button" className="admin-lib-btn admin-lib-btn--ghost" onClick={onClear}>
        Clear filters
      </button>
    </div>
  );
}

export default function CouriersManagement({ pathname = "/admin/delivery/couriers", lockedCity = "", embedded = false } = {}) {
  const [rows, setRows] = useState([]);
  const [summary, setSummary] = useState(null);
  const [meta, setMeta] = useState({ count: 0, page: 1, total_pages: 1, page_size: PAGE_SIZE });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState("");
  const cityOptions = useOfficialCityFilterOptions();
  const [filters, setFilters] = useState({ queue: "all", vehicle_type: "", city: lockedCity, include_test: false });
  const [sort, setSort] = useState({ key: "", direction: "asc" });

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const data = await fetchAdminCouriers({
        page,
        page_size: PAGE_SIZE,
        search,
        queue: filters.queue === "all" ? "" : filters.queue,
        vehicle_type: filters.vehicle_type,
        city: filters.city,
        include_test: filters.include_test ? "1" : "0",
        ordering: sort.key ? (sort.direction === "desc" ? `-${sort.key}` : sort.key) : "newest",
      });
      setRows(data.results || []);
      setSummary(data.summary || null);
      setMeta({
        count: data.count || 0,
        page: data.page || 1,
        total_pages: data.total_pages || 1,
        page_size: data.page_size || PAGE_SIZE,
      });
    } catch (err) {
      setError(err?.response?.data?.detail || tr("ui.could_not_load_couriers", "Could not load couriers."));
      setRows([]);
    } finally {
      setLoading(false);
    }
  }, [page, search, filters, sort]);

  useEffect(() => {
    load();
  }, [load]);

  const openCourier = useCallback((id) => {
    if (!id) return;
    window.location.assign(`/admin/delivery/couriers/${id}`);
  }, []);

  const onFilterChange = (key, value) => {
    setPage(1);
    setFilters((prev) => ({ ...prev, [key]: value }));
  };

  const filtersNode = useMemo(
    () => (
      <Filters
        filters={filters}
        cityOptions={cityOptions}
        onChange={onFilterChange}
        lockCity={Boolean(lockedCity)}
        onClear={() => {
          setPage(1);
          setFilters({ queue: "all", vehicle_type: "", city: lockedCity, include_test: false });
          setSearch("");
        }}
      />
    ),
    [filters, lockedCity, cityOptions]
  );

  const body = (
      <div className="admin-delivery">
        <div className="admin-kpi-row">
          <KPICard
            label="Total couriers"
            value={summary?.total}
            loading={loading}
            error={error}
            onRefresh={load}
          />
          <KPICard
            label="Approved"
            value={summary?.approved}
            loading={loading}
            error={error}
            onRefresh={load}
          />
          <KPICard
            label="Pending approval"
            value={summary?.pending}
            loading={loading}
            error={error}
            onRefresh={load}
          />
          <KPICard
            label="Online now"
            value={summary?.online}
            loading={loading}
            error={error}
            onRefresh={load}
          />
          <KPICard
            label="Suspended"
            value={summary?.suspended}
            loading={loading}
            error={error}
            onRefresh={load}
          />
        </div>

        {embedded ? null : <WalkingCourierPanel />}

        <DataTable
          title="Couriers"
          columns={COURIER_COLUMNS}
          rows={rows}
          rowKey="id"
          loading={loading}
          error={error}
          emptyLabel={filters.city ? "No couriers in this city." : "No couriers match these filters."}
          serverMode
          searchValue={search}
          onSearchChange={(value) => {
            setPage(1);
            setSearch(value);
          }}
          searchPlaceholder="Search name, email, phone or plate…"
          sortKey={sort.key}
          sortDirection={sort.direction}
          onSortChange={(key, direction) => setSort({ key, direction })}
          page={meta.page}
          pageSize={meta.page_size}
          total={meta.count}
          onPageChange={setPage}
          onRefresh={load}
          filters={filtersNode}
          rowActions={(row) => (
            <div className="drivers-actions">
              <AccountActionsMenu
                userId={row.user_id}
                name={row.name || row.email}
                row={row}
                onViewProfile={() => openCourier(row.id)}
                onChanged={load}
                archiveDomain="courier"
                extraItems={[
                  {
                    id: "documents",
                    label: "View documents",
                    onClick: () => openCourier(row.id),
                  },
                ]}
              />
            </div>
          )}
        />
      </div>
  );

  if (embedded) return body;
  return (
    <AdminShellPage pathname={pathname} title="Courier Management">
      {body}
    </AdminShellPage>
  );
}
