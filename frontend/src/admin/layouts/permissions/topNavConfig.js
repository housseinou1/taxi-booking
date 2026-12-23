/**
 * YALA TECHNOLOGIES — ENTERPRISE TOP NAVIGATION
 *
 * The nine management sections. Each path is an existing page and is gated
 * with the same rules as the sidebar.
 */
import { itemAllowed } from "./sidebarNavConfig";
import { localizeHrNav, readHrLang } from "../../employees/hrCopy";
import { navText } from "../navCopy";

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
      { id: "drv-archives", module: "drivers", label: "Driver Archives", path: "/admin/drivers/archives", icon: "folder" },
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
      { id: "cust-archives", module: "riders", label: "Rider Archives", path: "/admin/riders/archives", icon: "folder" },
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
      { id: "del-archives", module: "delivery", label: "Courier Archives", path: "/admin/delivery/archives", icon: "folder" },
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
    label: "HR Management",
    icon: "briefcase",
    children: [
      { id: "hr-dashboard", module: "employees", label: "HR Dashboard", path: "/admin/hr", icon: "layout" },
      { id: "hr-employees", module: "employees", label: "Employee Management", path: "/admin/employees", icon: "users" },
      { id: "hr-recruitment", module: "employees", label: "Recruitment & Onboarding", path: "/admin/hr/recruitment", icon: "layers" },
      { id: "hr-records", module: "employees", label: "Employee Records & Identification", path: "/admin/hr/records", icon: "badge" },
      { id: "hr-correspondence", module: "employees", label: "Correspondence & Documents", path: "/admin/hr/correspondence", icon: "scroll" },
      { id: "hr-attendance", module: "employees", label: "Attendance & Leave Management", path: "/admin/attendance", icon: "clock" },
      { id: "hr-payroll", module: "employees", label: "Payroll Management", path: "/admin/hr/payroll", icon: "banknote" },
    ],
  },
  {
    id: "administration",
    label: "System Administration",
    icon: "settings",
    children: [
      {
        id: "adm-sub-corr",
        label: "Administrative Correspondence",
        icon: "scroll",
        children: [
          { id: "adm-corr", module: "system", label: "Correspondence Dashboard", path: "/admin/correspondence", icon: "layout" },
          { id: "adm-corr-create", module: "system", label: "Create a Letter", path: "/admin/correspondence/create", icon: "file-plus" },
          { id: "adm-corr-templates", module: "system", label: "Document Templates", path: "/admin/correspondence/templates", icon: "folder" },
          { id: "adm-corr-in", module: "system", label: "Incoming Correspondence", path: "/admin/correspondence/incoming", icon: "list" },
          { id: "adm-corr-out", module: "system", label: "Outgoing Correspondence", path: "/admin/correspondence/outgoing", icon: "list" },
          { id: "adm-corr-pending", module: "system", label: "Pending Approvals", path: "/admin/correspondence/pending", icon: "file-plus" },
          { id: "adm-corr-archives", module: "system", label: "Document Archives", path: "/admin/correspondence/archives", icon: "folder" },
          { id: "adm-corr-letterhead", module: "system", label: "Company Letterhead & Stamp", path: "/admin/correspondence/letterhead", icon: "scroll" },
          { id: "adm-corr-identity", module: "system", label: "Company Information", path: "/admin/company-information", icon: "key" },
        ],
      },
      {
        id: "adm-sub-bc",
        label: "Broadcast & Notifications",
        icon: "bell",
        children: [
          { id: "adm-bc-dash", module: "system", label: "Notifications Dashboard", path: "/admin/broadcast", icon: "layout" },
          { id: "adm-bc-create", module: "system", label: "Create Broadcast", path: "/admin/broadcast/create", icon: "file-plus" },
          { id: "adm-bc-sched", module: "system", label: "Scheduled Messages", path: "/admin/broadcast/scheduled", icon: "clock" },
          { id: "adm-bc-emg", module: "system", label: "Emergency Alerts", path: "/admin/broadcast/emergency", icon: "shield", danger: true },
          { id: "adm-bc-updates", module: "system", label: "Application Updates", path: "/admin/broadcast/updates", icon: "sliders" },
          { id: "adm-bc-tpl", module: "system", label: "Message Templates", path: "/admin/broadcast/templates", icon: "folder" },
          { id: "adm-bc-history", module: "system", label: "Message History", path: "/admin/broadcast/history", icon: "list" },
          { id: "adm-bc-reports", module: "system", label: "Delivery Reports", path: "/admin/broadcast/reports", icon: "scroll" },
        ],
      },
      {
        id: "adm-sub-roles",
        label: "Roles & Permissions",
        icon: "key",
        children: [
          { id: "adm-roles", module: "employees", label: "Roles & Permissions", path: "/admin/roles", icon: "key" },
        ],
      },
      {
        id: "adm-sub-sec",
        label: "Security Center",
        icon: "shield",
        children: [
          { id: "adm-security", module: "security", label: "System Security", path: "/admin/security", icon: "shield" },
          { id: "adm-audit", module: "security", label: "System Audit Logs", path: "/admin/security/audit", icon: "scroll" },
        ],
      },
      {
        id: "adm-sub-sys",
        label: "System Status",
        icon: "sliders",
        children: [
          { id: "adm-platform", module: "system", label: "System Status", path: "/admin/status", icon: "sliders" },
        ],
      },
    ],
  },
];

/**
 * Translate every group and child label so the bar never mixes languages.
 * HR labels come from the authoritative hrCopy dictionary afterwards.
 */
export function localizeTopNav(groups, lang = readHrLang()) {
  const translated = (groups || []).map((group) => ({
    ...group,
    label: navText(lang, group.id) || group.label,
    children: (group.children || []).map((child) => ({
      ...child,
      label: navText(lang, child.id) || child.label,
      ...(child.children?.length
        ? {
            children: child.children.map((sub) => ({
              ...sub,
              label: navText(lang, sub.id) || sub.label,
            })),
          }
        : {}),
    })),
  }));
  return localizeHrNav(translated, lang);
}

/**
 * Top-level groups the signed-in role may see (at least one visible child).
 */
export function filterTopNavItems(permissions, lang = readHrLang()) {
  const filterChildren = (items) =>
    (items || []).map((item) => {
      if (item.children?.length) {
        if (item.featureFlag && !permissions?.feature_flags?.[item.featureFlag]) return null;
        const children = filterChildren(item.children);
        return children.length ? { ...item, children } : null;
      }
      return itemAllowed(item, permissions) ? item : null;
    }).filter(Boolean);
  const visible = TOP_NAV_GROUPS.map((group) => {
    const children = filterChildren(group.children);
    if (!children.length) return null;
    return { ...group, children };
  }).filter(Boolean);
  return localizeTopNav(visible, lang);
}
