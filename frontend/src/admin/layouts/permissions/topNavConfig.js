/**
 * YALA TECHNOLOGIES — ENTERPRISE TOP NAVIGATION
 *
 * The nine management sections. Each path is an existing page and is gated
 * with the same rules as the sidebar.
 */
import { itemAllowed } from "./sidebarNavConfig";
import { idCardAdminUiEnabled } from "../../../config/backendFeatureGates";
import { localizeHrNav, readHrLang } from "../../employees/hrCopy";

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
    id: "human-resources",
    label: "Human Resources Management",
    icon: "briefcase",
    children: [
      { id: "hr-dashboard", module: "employees", label: "HR Dashboard", path: "/admin/hr", icon: "layout" },
      { id: "hr-employees", module: "employees", label: "Employee Management", path: "/admin/employees", icon: "users" },
      { id: "hr-directory", module: "employees", label: "Employee Directory", path: "/admin/employees?view=directory", icon: "id" },
      { id: "hr-register", module: "employees", label: "Employee Registration", path: "/admin/employees?view=register", icon: "file-plus" },
      { id: "hr-id-cards", module: "employees", label: "Employee ID Cards", path: "/admin/employees/id-cards", icon: "badge" },
      { id: "hr-departments", module: "employees", label: "Departments & Positions", path: "/admin/hr/departments", icon: "layers" },
      { id: "hr-contracts", module: "employees", label: "Employment Contracts", path: "/admin/hr/contracts", icon: "folder" },
      { id: "hr-documents", module: "employees", label: "Employee Documents", path: "/admin/hr/documents", icon: "folder" },
      { id: "hr-attendance", module: "employees", label: "Attendance Management", path: "/admin/attendance", icon: "clock" },
      { id: "hr-clock", module: "employees", label: "Clock In / Clock Out", path: "/admin/attendance?tab=clock", icon: "log-in" },
      { id: "hr-breaks", module: "employees", label: "Break Management", path: "/admin/attendance?tab=breaks", icon: "clock" },
      { id: "hr-leave", module: "employees", label: "Leave Management", path: "/admin/attendance?tab=leave", icon: "clock" },
      { id: "hr-payroll", module: "employees", label: "Payroll Management", path: "/admin/hr/payroll", icon: "banknote" },
      { id: "hr-reports", module: "employees", label: "HR Reports & Analytics", path: "/admin/hr/reports", icon: "chart" },
      { id: "hr-operations", module: "employees", label: "HR Operations", path: "/admin/hr/operations", icon: "briefcase" },
      { id: "hr-verification", module: "employees", label: "Employee Verification", path: "/admin/verification", icon: "user-check" },
      { id: "hr-break-notices", module: "employees", label: "Break Notifications", path: "/admin/break-notifications", icon: "message" },
      { id: "hr-recognition", module: "ceo", label: "Employee Recognition", path: "/admin/employee-recognition", icon: "badge" },
    ],
  },
  {
    id: "administration",
    label: "System Administration",
    icon: "settings",
    children: [
      { id: "adm-roles", module: "employees", label: "Roles & Permissions", path: "/admin/roles", icon: "key" },
      { id: "adm-platform", module: "system", label: "System Status", path: "/admin/status", icon: "sliders" },
      { id: "adm-security", module: "security", label: "System Security", path: "/admin/security", icon: "shield" },
      { id: "adm-audit", module: "security", label: "System Audit Logs", path: "/admin/security/audit", icon: "scroll" },
    ],
  },
];

/**
 * Top-level groups the signed-in role may see (at least one visible child).
 */
export function filterTopNavItems(permissions, lang = readHrLang()) {
  const visible = TOP_NAV_GROUPS.map((group) => {
    const children = (group.children || []).filter((child) => {
      if (child.id === "hr-id-cards" && !idCardAdminUiEnabled()) return false;
      return itemAllowed(child, permissions);
    });
    if (!children.length) return null;
    return { ...group, children };
  }).filter(Boolean);
  return localizeHrNav(visible, lang);
}
