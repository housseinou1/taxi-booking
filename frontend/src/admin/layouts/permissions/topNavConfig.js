/**
 * YALA TECHNOLOGIES — ENTERPRISE TOP NAVIGATION
 *
 * The nine management sections. Each path is an existing page and is gated
 * with the same rules as the sidebar.
 */
import { itemAllowed } from "./sidebarNavConfig";
import { idCardAdminUiEnabled } from "../../../config/backendFeatureGates";

export const TOP_NAV_GROUPS = [
  {
    id: "national",
    label: "National Overview",
    icon: "layout",
    children: [
      { id: "dash-exec", module: "home", label: "National dashboard", path: "/admin", icon: "chart" },
      { id: "dash-live", module: "ops", label: "Live Operations", path: "/admin/ops-center/live", icon: "map-pin" },
      { id: "ops-rides", module: "rides", label: "Ride Management", path: "/admin/rides", icon: "car" },
      { id: "dash-regional", module: "analytics", label: "Reports & Analytics", path: "/admin/business-intelligence", icon: "bar" },
    ],
  },
  {
    id: "cities",
    label: "City Management",
    icon: "pin",
    children: [
      { id: "ops-cities", module: "ceo", label: "City Management", path: "/admin/cities", icon: "pin" },
      {
        id: "dash-nationwide",
        module: "ops",
        label: "Multi-City Operations",
        path: "/admin/multi-city",
        icon: "layers",
        featureFlag: "multi_city",
      },
    ],
  },
  {
    id: "drivers",
    label: "Driver Management",
    icon: "users",
    children: [
      { id: "drv-mgmt", module: "drivers", label: "Driver Management", path: "/admin/drivers", icon: "user-check" },
      { id: "drv-apps", module: "drivers", label: "Applications & Approvals", path: "/admin/approvals", icon: "file-plus" },
      { id: "drv-docs", module: "drivers", label: "Documents", path: "/admin/driver-documents", icon: "folder" },
    ],
  },
  {
    id: "customers",
    label: "Rider Management",
    icon: "user-circle",
    children: [
      { id: "cust-riders", module: "riders", label: "Rider Management", path: "/admin/riders", icon: "users" },
      { id: "cust-profiles", module: "riders", label: "Customer Profiles", path: "/admin/customer-profiles", icon: "id" },
      { id: "cust-complaints", module: "support", label: "Support", path: "/admin/support", icon: "message" },
    ],
  },
  {
    id: "delivery",
    label: "Delivery Management",
    icon: "package",
    children: [
      { id: "del-couriers", module: "delivery", label: "Couriers", path: "/admin/delivery/couriers", icon: "truck" },
      { id: "del-orders", module: "delivery", label: "Delivery Orders", path: "/admin/delivery/directory", icon: "list" },
      { id: "del-track", module: "delivery", label: "Tracking", path: "/admin/delivery", icon: "map" },
    ],
  },
  {
    id: "ambassadors",
    label: "Ambassador Management",
    icon: "award",
    children: [
      { id: "amb-center", module: "ceo", label: "YALA Ambassador", path: "/admin/ambassadors", icon: "award" },
    ],
  },
  {
    id: "finance",
    label: "Financial Management",
    icon: "credit-card",
    children: [
      { id: "fin-revenue", module: "finance", label: "Revenue", path: "/admin/ops-center/finance", icon: "trend-up" },
      { id: "fin-tx", module: "finance", label: "Transactions", path: "/admin/finance-ops", icon: "repeat" },
      { id: "fin-payments", module: "finance", label: "Payments", path: "/admin/payments", icon: "banknote" },
    ],
  },
  {
    id: "safety",
    label: "Trust & Safety",
    icon: "shield",
    children: [
      { id: "safe-trust", module: "trust_safety", label: "Trust & Safety", path: "/admin/trust-safety", icon: "shield-alert" },
      { id: "safe-incidents", module: "trust_safety", label: "Incidents", path: "/admin/safety", icon: "alert-triangle" },
      { id: "safe-audit", module: "security", label: "Audit Logs", path: "/admin/security/audit", icon: "scroll" },
    ],
  },
  {
    id: "administration",
    label: "System Administration",
    icon: "settings",
    children: [
      { id: "adm-roles", module: "employees", label: "Roles & Permissions", path: "/admin/roles", icon: "key" },
      { id: "adm-platform", module: "system", label: "System Status", path: "/admin/status", icon: "sliders" },
      { id: "hr-directory", module: "employees", label: "Employees", path: "/admin/employees", icon: "users" },
      {
        id: "hr-id-cards",
        module: "employees",
        label: "Employee ID Cards",
        path: "/admin/employees/id-cards",
        icon: "badge",
      },
    ],
  },
];

/**
 * Top-level groups the signed-in role may see (at least one visible child).
 */
export function filterTopNavItems(permissions) {
  return TOP_NAV_GROUPS.map((group) => {
    const children = (group.children || []).filter((child) => {
      if (child.id === "hr-id-cards" && !idCardAdminUiEnabled()) return false;
      return itemAllowed(child, permissions);
    });
    if (!children.length) return null;
    return { ...group, children };
  }).filter(Boolean);
}
