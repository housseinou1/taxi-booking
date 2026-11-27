import React, { useCallback, useState } from "react";

import { API_URL } from "../../apiConfig";
import { ConfirmationDialog, Modal } from "../components/library";
import {
  approveRiderAccount,
  rejectRiderAccount,
  setRiderUserBlocked,
} from "./ridersApi";

/**
 * Shared account-action wiring for the standalone rider/customer admin pages
 * (RidersManagementPage, CustomerProfilesPage). Owns the approve confirmation,
 * the reason-required reject modal and the block/unblock call so each page only
 * renders `<ActionDialogs />` and passes the request callbacks into the table.
 *
 * Every action hits the audited backend endpoints — the server enforces the
 * mandatory phone/identity checks for approval and the >=5-char reason for
 * rejection; nothing is approved or rejected client-side.
 */
export function useRiderAdminActions(load) {
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [approveTarget, setApproveTarget] = useState(null);
  const [rejectTarget, setRejectTarget] = useState(null);
  const [rejectReason, setRejectReason] = useState("");

  const riderLabel = (rider) =>
    rider?.full_name || rider?.email || `customer #${rider?.id}`;

  const extractError = (err, fallback) => {
    const data = err?.response?.data;
    if (data && typeof data === "object") {
      if (data.error) return data.error;
      if (data.detail) return data.detail;
    }
    return err?.message || fallback;
  };

  const requestApprove = useCallback((rider) => {
    setApproveTarget(rider);
    setError("");
  }, []);

  const confirmApprove = async () => {
    if (!approveTarget || busy) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await approveRiderAccount(approveTarget.id);
      setNotice(`${riderLabel(approveTarget)} approved.`);
      await load?.();
    } catch (err) {
      setError(extractError(err, `Could not approve ${riderLabel(approveTarget)}.`));
    } finally {
      setApproveTarget(null);
      setBusy(false);
    }
  };

  const requestReject = useCallback((rider) => {
    setRejectTarget(rider);
    setRejectReason("");
    setError("");
  }, []);

  const confirmReject = async () => {
    if (!rejectTarget || busy) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await rejectRiderAccount(rejectTarget.id, rejectReason);
      setNotice(`${riderLabel(rejectTarget)} rejected.`);
      await load?.();
    } catch (err) {
      setError(extractError(err, `Could not reject ${riderLabel(rejectTarget)}.`));
    } finally {
      setRejectTarget(null);
      setBusy(false);
    }
  };

  const handleBlockUser = useCallback(
    async (userId, shouldBlock) => {
      setError("");
      setNotice("");
      try {
        await setRiderUserBlocked(userId, shouldBlock);
        setNotice(shouldBlock ? "Account deactivated." : "Account reactivated.");
        await load?.();
      } catch (err) {
        setError(extractError(err, "Could not update the account status."));
      }
    },
    [load]
  );

  const ActionDialogs = () => (
    <>
      <ConfirmationDialog
        open={Boolean(approveTarget)}
        title="Approve customer"
        message={`Approve ${approveTarget ? riderLabel(approveTarget) : "this customer"}? The backend enforces the phone-verification and identity-document requirements and records this decision in the audit log.`}
        confirmLabel={busy ? "Approving…" : "Approve"}
        tone="primary"
        onConfirm={confirmApprove}
        onCancel={() => setApproveTarget(null)}
      />

      <Modal
        open={Boolean(rejectTarget)}
        title="Reject customer"
        onClose={() => setRejectTarget(null)}
        footer={
          <>
            <button
              type="button"
              className="admin-lib-btn admin-lib-btn--ghost"
              onClick={() => setRejectTarget(null)}
            >
              Cancel
            </button>
            <button
              type="button"
              className="admin-lib-btn admin-lib-btn--danger"
              disabled={busy || rejectReason.trim().length < 5}
              onClick={confirmReject}
            >
              {busy ? "Rejecting…" : "Confirm rejection"}
            </button>
          </>
        }
      >
        <p>
          Reject {rejectTarget ? riderLabel(rejectTarget) : "this customer"}? A
          clear reason is required (audited) and the account is deactivated.
        </p>
        <label
          className="riders-cell-hint"
          style={{ display: "block", margin: "0 0 4px" }}
          htmlFor="customer-reject-reason"
        >
          Rejection reason (required — audited)
        </label>
        <textarea
          id="customer-reject-reason"
          rows={3}
          value={rejectReason}
          onChange={(event) => setRejectReason(event.target.value)}
          style={{ width: "100%", boxSizing: "border-box" }}
        />
      </Modal>
    </>
  );

  return {
    notice,
    error,
    requestApprove,
    requestReject,
    handleBlockUser,
    ActionDialogs,
  };
}

/** Resolve a media path to an absolute URL (same rule the legacy dashboard uses). */
export function getFileUrl(path) {
  if (!path) return null;
  if (path.startsWith("http")) return path;
  return `${API_URL}${path}`;
}
