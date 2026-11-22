import React, { useCallback, useEffect, useMemo, useState } from "react";

import { DataTable, StatusChip, formatTimestamp } from "../components/library";
import RiderDetailsDrawer from "./RiderDetailsDrawer";
import {
  fetchAllAdminRiders,
  reactivateRider,
  suspendRider,
} from "./ridersApi";
import { filterRiders, getAccountStatus, getVerification } from "./ridersSelectors";
import { getFileUrl, useRiderAdminActions } from "./useRiderAdminActions";
import "./riders.css";

const PAGE_SIZE = 25;

function initials(rider) {
  const name = String(rider?.full_name || rider?.email || "?").trim();
  const parts = name.split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  if (parts.length === 1) return parts[0].slice(0, 2);
  return `${parts[0][0]}${parts[parts.length - 1][0]}`;
}

/**
 * "Customer Profiles" page mounted at /admin/customer-profiles.
 *
 * Profile-centric counterpart to Riders Management: a searchable customer
 * directory where opening a row shows the full profile — personal details,
 * registration city, contact info, securely-fetched National ID and profile
 * photos, verification status, ride/payment/support history, activity, and the
 * administrative audit log. The same audited approve / reject / suspend /
 * reactivate actions are available from inside the profile.
 *
 * Previously the "Customer Profiles" menu entry pointed at
 * /admin/riders/dashboard — a read-only KPI overview titled "Riders Dashboard"
 * with no profiles and no controls — which is the navigation defect this page
 * fixes.
 */
export default function CustomerProfilesPage() {
  const [riders, setRiders] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(1);
  const [selectedRider, setSelectedRider] = useState(null);

  const load = useCallback(async () => {
    setLoading(true);
    setLoadError("");
    try {
      const data = await fetchAllAdminRiders();
      setRiders(Array.isArray(data?.results) ? data.results : []);
    } catch (err) {
      setLoadError(err?.message || "Failed to load customers.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const { notice, error, requestApprove, requestReject, handleBlockUser, ActionDialogs } =
    useRiderAdminActions(load);

  const visibleRows = useMemo(() => filterRiders(riders, { query }), [riders, query]);

  const pageCount = Math.max(1, Math.ceil(visibleRows.length / PAGE_SIZE));
  const safePage = Math.min(page, pageCount);
  const pagedRows = useMemo(
    () => visibleRows.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE),
    [visibleRows, safePage]
  );

  // Drawer-invoked actions must close the drawer first so a confirmation
  // surface never stacks on top of the drawer's aria-modal + focus trap.
  const handleDrawerApprove = (rider) => {
    setSelectedRider(null);
    requestApprove(rider);
  };
  const handleDrawerReject = (rider) => {
    setSelectedRider(null);
    requestReject(rider);
  };
  const handleSuspend = async (rider, reason) => {
    await suspendRider(rider.id, reason);
    setSelectedRider(null);
    await load();
  };
  const handleReactivate = async (rider, reason) => {
    await reactivateRider(rider.id, reason);
    setSelectedRider(null);
    await load();
  };
  const handleDrawerSuspendToggle = (rider) => {
    setSelectedRider(null);
    handleBlockUser(rider.id, rider.is_active);
  };

  const columns = useMemo(
    () => [
      {
        id: "customer",
        label: "Customer",
        render: (row) => {
          const url = row.profile_picture ? getFileUrl(row.profile_picture) : null;
          return (
            <div className="riders-rider-cell">
              {url ? (
                <img className="riders-avatar" src={url} alt="" aria-hidden="true" />
              ) : (
                <span className="riders-avatar riders-avatar--fallback" aria-hidden="true">
                  {initials(row)}
                </span>
              )}
              <span className="riders-rider-cell__name">
                <span className="riders-rider-cell__fullname">
                  {row.full_name || row.email || "Customer"}
                </span>
              </span>
            </div>
          );
        },
      },
      {
        id: "city",
        label: "Registration city",
        render: (row) => row.city_name || "—",
      },
      {
        id: "contact",
        label: "Email / phone",
        render: (row) => (
          <div className="riders-contact">
            <span>{row.email || "—"}</span>
            <span>
              {row.phone_number || "—"}
              {row.phone_number ? (
                <span className={row.phone_verified ? "riders-contact__verified" : "riders-contact__unverified"}>
                  {" "}
                  {row.phone_verified ? "✓ verified" : "unverified"}
                </span>
              ) : null}
            </span>
          </div>
        ),
      },
      {
        id: "verification",
        label: "Identity verification",
        render: (row) => {
          const v = getVerification(row);
          return <StatusChip label={v.label} tone={v.tone} />;
        },
      },
      {
        id: "account",
        label: "Account status",
        render: (row) => {
          const a = getAccountStatus(row);
          return <StatusChip label={a.label} tone={a.tone} />;
        },
      },
      {
        id: "joined",
        label: "Registered",
        sortable: true,
        render: (row) => formatTimestamp(row.date_joined),
      },
    ],
    []
  );

  const rowActions = (row) => (
    <div className="riders-actions">
      <button
        type="button"
        className="admin-lib-btn"
        aria-label={`Open profile for ${row.full_name || row.email}`}
        onClick={() => setSelectedRider(row)}
      >
        View Profile
      </button>
    </div>
  );

  return (
    <section className="riders-management" aria-label="Customer profiles">
      <header className="riders-management__header">
        <h2>Customer Profiles</h2>
        <p>
          Search registered customers and open a full profile — identity
          documents, verification status, history and audited account actions.
        </p>
      </header>

      {notice ? (
        <p className="riders-detail__empty" role="status" style={{ margin: "0 0 8px" }}>
          {notice}
        </p>
      ) : null}

      <DataTable
        title="Customers"
        columns={columns}
        rows={pagedRows}
        rowKey="id"
        loading={loading}
        error={loadError || error || null}
        emptyLabel={query ? "No customers match your search" : "No customers found"}
        searchPlaceholder="Search name, email, phone, or city"
        searchValue={query}
        onSearchChange={(value) => {
          setQuery(value);
          setPage(1);
        }}
        serverMode
        page={safePage}
        pageSize={PAGE_SIZE}
        total={visibleRows.length}
        onPageChange={setPage}
        rowActions={rowActions}
      />

      <RiderDetailsDrawer
        rider={selectedRider}
        open={Boolean(selectedRider)}
        rides={[]}
        getFileUrl={getFileUrl}
        onClose={() => setSelectedRider(null)}
        onApprove={handleDrawerApprove}
        onReject={handleDrawerReject}
        onSuspendToggle={handleDrawerSuspendToggle}
        onSuspend={handleSuspend}
        onReactivate={handleReactivate}
      />

      <ActionDialogs />
    </section>
  );
}
