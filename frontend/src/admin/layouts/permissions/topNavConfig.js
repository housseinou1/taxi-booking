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
      {
        id: "nat-sub-exec",
        label: "Executive Command",
        icon: "gauge",
        children: [
          { id: "exec-master", module: "ceo", label: "CEO Command Center", path: "/admin/ceo-master", icon: "gauge" },
          { id: "exec-dash", module: "ceo", label: "Executive Dashboard", path: "/admin/ceo", icon: "chart" },
          { id: "exec-overview", module: "ceo", label: "Executive Overview", path: "/admin/executive", icon: "eye" },
          { id: "exec-control", module: "ceo", label: "CEO Control Center", path: "/admin/ceo-control", icon: "sliders" },
          { id: "exec-signature", module: "ceo", label: "Signature & Stamp", path: "/admin/ceo-signature", icon: "file-text" },
          { id: "exec-reports", module: "ceo", label: "CEO Reports", path: "/admin/ceo-reports", icon: "scroll" },
          { id: "exec-board", module: "ceo", label: "Board Reports", path: "/admin/board-reports", icon: "clipboard" },
        ],
      },
      {
        id: "nat-sub-ops",
        label: "Operations Centers",
        icon: "cpu",
        children: [
          { id: "nat-ops-center", module: "ops", label: "Ops Center Home", path: "/admin/ops-center", icon: "layout" },
          { id: "nat-ops-command", module: "ops", label: "Ops Command Center", path: "/admin/ops-center/command", icon: "map-pin" },
          { id: "nat-ops-control", module: "ops", label: "Operations Control Center", path: "/admin/operations-control", icon: "wrench" },
          { id: "nat-ops-overview", module: "ops", label: "Operations Overview", path: "/admin/operations", icon: "list" },
          { id: "nat-ai-ops", module: "ops", label: "AI Operations", path: "/admin/ai-operations", icon: "brain" },
          { id: "nat-launch", module: "launch", label: "Launch Command Center", path: "/admin/launch", icon: "send" },
        ],
      },
      {
        id: "nat-sub-analytics",
        label: "Analytics & Pricing",
        icon: "bar-chart",
        children: [
          { id: "nat-rides-live", module: "rides", label: "Live Rides", path: "/admin/rides/live", icon: "activity" },
          { id: "nat-rides-reports", module: "rides", label: "Ride Reports", path: "/admin/rides/reports", icon: "chart" },
          { id: "nat-bi-growth", module: "analytics", label: "Growth Intelligence", path: "/admin/bi-growth", icon: "trend-up" },
          { id: "nat-share", module: "analytics", label: "Share & Referral Analytics", path: "/admin/share-analytics", icon: "link" },
          { id: "nat-smart-pricing", module: "ops", label: "Smart Pricing Dispatch", path: "/admin/smart-pricing", icon: "percent" },
          { id: "nat-pricing", module: "ops", label: "Pricing & Dispatch Configuration", path: "/admin/pricing-dispatch", icon: "sliders" },
        ],
      },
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
      { id: "city-transfers", module: "ceo", label: "City Transfer Approvals", path: "/admin/administration/city-transfers", icon: "repeat" },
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
      {
        id: "drv-sub-perf",
        label: "Verification & Performance",
        icon: "gauge",
        children: [
          { id: "drv-overview", module: "drivers", label: "Driver Overview", path: "/admin/drivers/dashboard", icon: "layout" },
          { id: "drv-verification", module: "drivers", label: "Document Verification", path: "/admin/driver-verification", icon: "check-square" },
          { id: "drv-performance", module: "drivers", label: "Driver Performance", path: "/admin/driver-performance", icon: "trend-up" },
          { id: "drv-ratings", module: "drivers", label: "Driver Ratings", path: "/admin/driver-ratings", icon: "badge" },
          { id: "drv-activity", module: "drivers", label: "Driver Activity", path: "/admin/driver-activity", icon: "activity" },
        ],
      },
      {
        id: "drv-sub-fleet",
        label: "Fleet & Training",
        icon: "truck",
        children: [
          { id: "drv-fleet", module: "drivers", label: "Fleet Management", path: "/admin/fleet", icon: "layers", featureFlag: "fleet_center" },
          { id: "drv-vehicles", module: "drivers", label: "Vehicle Management", path: "/admin/vehicles", icon: "car" },
          { id: "drv-academy", module: "drivers", label: "Driver Academy", path: "/admin/academy", icon: "clipboard" },
          { id: "drv-hall", module: "drivers", label: "Hall of Fame", path: "/admin/hall-of-fame", icon: "badge" },
        ],
      },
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
      {
        id: "cust-sub-growth",
        label: "Growth & Loyalty",
        icon: "trend-up",
        children: [
          { id: "cust-dash", module: "riders", label: "Riders Dashboard", path: "/admin/riders/dashboard", icon: "layout" },
          { id: "cust-growth", module: "marketing", label: "Customer Growth", path: "/admin/customer-growth", icon: "pie" },
          { id: "cust-marketing", module: "marketing", label: "Marketing & Promotions", path: "/admin/growth", icon: "radio" },
          { id: "cust-launch-growth", module: "marketing", label: "Launch Growth", path: "/admin/launch-growth", icon: "send" },
        ],
      },
      {
        id: "cust-sub-care",
        label: "Customer Care",
        icon: "message",
        children: [
          { id: "cust-contact", module: "support", label: "Contact Messages", path: "/admin/contact-messages", icon: "mail" },
          { id: "cust-beta", module: "support", label: "Beta Program", path: "/admin/beta", icon: "check-square" },
          { id: "cust-beta-fb", module: "support", label: "Beta Feedback", path: "/admin/beta-feedback", icon: "message" },
        ],
      },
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
      {
        id: "del-sub-merchants",
        label: "Merchants & Support",
        icon: "store",
        children: [
          { id: "del-merchants", module: "delivery", label: "Merchant Management", path: "/admin/delivery/merchants", icon: "store" },
          { id: "del-platform", module: "business", label: "Merchant Platform", path: "/admin/merchant-platform", icon: "link" },
          { id: "del-support", module: "delivery", label: "Delivery Support", path: "/admin/delivery/support", icon: "message" },
          { id: "del-cities", module: "delivery", label: "City Analytics", path: "/admin/delivery/cities", icon: "pie" },
        ],
      },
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
      {
        id: "fin-sub-payouts",
        label: "Payouts & Approvals",
        icon: "wallet",
        children: [
          { id: "fin-approvals", module: "finance", label: "Refund & Payout Approvals", path: "/admin/finance-approvals", icon: "check-square" },
          { id: "fin-withdrawals", module: "finance", label: "Driver & Courier Payouts", path: "/admin/withdrawals", icon: "banknote" },
          { id: "fin-accounts", module: "finance", label: "Settlement Accounts", path: "/admin/withdrawal-accounts", icon: "credit-card" },
        ],
      },
      {
        id: "fin-sub-business",
        label: "Business & Partners",
        icon: "briefcase",
        children: [
          { id: "fin-incentives", module: "finance", label: "Driver Incentives", path: "/admin/incentives", icon: "percent" },
          { id: "fin-business", module: "business", label: "Business Hub", path: "/admin/business", icon: "store" },
          { id: "fin-biz-accounts", module: "business", label: "Business Accounts", path: "/admin/business-accounts", icon: "id" },
          { id: "fin-partners", module: "business", label: "Partner Platform", path: "/admin/partner-platform", icon: "link" },
          { id: "fin-zawaj", module: "ceo", label: "Zawaj Membership Finance", path: "/admin/zawaj-finance", icon: "scale" },
        ],
      },
    ],
  },
  {
    id: "safety",
    label: "Trust & Safety",
    icon: "shield",
    children: [
      { id: "safe-trust", module: "trust_safety", label: "Security Dashboard", path: "/admin/trust-safety", icon: "shield-alert" },
      { id: "safe-sec", module: "security", label: "System Security", path: "/admin/security", icon: "shield" },
      { id: "safe-incidents", module: "trust_safety", label: "Incident Management", path: "/admin/safety", icon: "alert-triangle" },
      { id: "safe-audit", module: "security", label: "Audit Logs", path: "/admin/security/audit", icon: "scroll" },
      { id: "safe-fraud", module: "security", label: "Fraud Monitoring", path: "/admin/security/fraud", icon: "eye" },
      { id: "safe-drivers", module: "trust_safety", label: "Driver Safety", path: "/admin/driver-safety", icon: "alert-triangle" },
      { id: "safe-compliance", module: "compliance", label: "Compliance & Governance", path: "/admin/compliance-governance", icon: "scale" },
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
          { id: "adm-corr-pending", module: "system", label: "Correspondence Approvals", path: "/admin/correspondence/pending", icon: "file-plus" },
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
          { id: "adm-bc-reports", module: "system", label: "Notification Delivery Reports", path: "/admin/broadcast/reports", icon: "scroll" },
        ],
      },
      {
        id: "adm-sub-platform",
        label: "Platform & Integrations",
        icon: "cpu",
        children: [
          { id: "adm-app-updates", module: "system", label: "App Update Management", path: "/admin/app-updates", icon: "download" },
          { id: "adm-api", module: "system", label: "API Gateway", path: "/admin/api-gateway", icon: "cpu" },
        ],
      },
      { id: "adm-roles", module: "employees", label: "Roles & Permissions", path: "/admin/roles", icon: "key" },
      { id: "adm-platform", module: "system", label: "System Status", path: "/admin/status", icon: "sliders" },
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
