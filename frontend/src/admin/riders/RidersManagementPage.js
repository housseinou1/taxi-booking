import React, { useCallback, useEffect, useState } from "react";

import RidersManagement from "./RidersManagement";
import { fetchAllAdminRiders } from "./ridersApi";
import { getFileUrl, useRiderAdminActions } from "./useRiderAdminActions";
import "./riders.css";
import { tr } from "../../i18nText";

/**
 * Standalone "Riders Management" page mounted at /admin/riders.
 *
 * Previously this path rendered the generic AdminModuleHub — a tile grid of
 * links — so "Rider Management" in the Customers menu never reached an actual
 * rider record, and the approve/reject controls only existed inside the legacy
 * dashboard. This page mounts the real RidersManagement directory inside
 * AdminShellPage (PermissionProvider is supplied by the shell) and wires the
 * account actions to the audited backend endpoints:
 *
 *   POST /auth/users/<id>/approve-rider/   — phone + identity enforced, audited
 *   POST /auth/users/<id>/reject-rider/    — reason required (>=5 chars), audited
 *   POST /auth/users/<id>/block|unblock/   — login suspend/reactivate, audited
 */
export default function RidersManagementPage({ lockedCity = "" }) {
  const [riders, setRiders] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setLoadError("");
    try {
      const data = await fetchAllAdminRiders();
      setRiders(Array.isArray(data?.results) ? data.results : []);
    } catch (err) {
      setLoadError(err?.message || tr("ui.failed_to_load_customers", "Failed to load customers."));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const { notice, error, requestApprove, requestReject, handleBlockUser, ActionDialogs } =
    useRiderAdminActions(load);

  return (
    <div className="riders-page">
      {notice ? (
        <p className="riders-detail__empty" role="status" style={{ margin: "0 0 8px" }}>
          {notice}
        </p>
      ) : null}
      <RidersManagement
        riders={riders}
        rides={[]}
        loading={loading}
        error={loadError || error || null}
        getFileUrl={getFileUrl}
        onApproveRider={(id) => requestApprove(riders.find((r) => String(r.id) === String(id)) || { id })}
        onRejectRider={(id) => requestReject(riders.find((r) => String(r.id) === String(id)) || { id })}
        onBlockUser={handleBlockUser}
        onRefresh={load}
        lockedCity={lockedCity}
      />
      <ActionDialogs />
    </div>
  );
}
