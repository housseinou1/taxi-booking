export const ACCOUNT_STATUS_LABELS = {
  pending_approval: "Pending Approval",
  active: "Active",
  suspended: "Suspended",
  deactivated: "Deactivated",
  rejected: "Rejected",
  archived: "Archived",
  removed: "Removed",
};

export function accountStatusTone(status) {
  if (status === "active") return "success";
  if (status === "pending_approval") return "warning";
  if (status === "suspended" || status === "rejected" || status === "removed" || status === "deactivated") {
    return "danger";
  }
  if (status === "archived") return "neutral";
  return "neutral";
}

export function resolveAccountStatus(row = {}) {
  if (row.account_status) return row.account_status;
  if (row.is_active === false) return "deactivated";
  const approval = row.status || row.rider_status || row.courier_status || row.approval_status;
  if (approval === "archived") return "archived";
  if (approval === "rejected") return "rejected";
  if (approval === "pending" || approval === "pending_review") return "pending_approval";
  if (row.suspension_active || row.is_suspended) return "suspended";
  return "active";
}

export function accountStatusLabel(row = {}, t) {
  const status = resolveAccountStatus(row);
  if (typeof t === "function") {
    return t(`accountLifecycle.status.${status}`, {
      defaultValue: ACCOUNT_STATUS_LABELS[status] || status,
    });
  }
  return row.account_status_label || ACCOUNT_STATUS_LABELS[status] || status;
}
