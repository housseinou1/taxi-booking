/**
 * Single source of truth for browser tab titles.
 *
 * - Main website + Admin Dashboard → YALA Technologies – Mauritania (localized)
 * - Yala Delivery title only on the dedicated Delivery app / courier routes
 * - Yala Rider / Yala Driver only on their dedicated apps or matching login next=
 *
 * Sticky courier session flags must never rename the corporate website or Admin tab.
 */
import { CORPORATE_IDENTITY } from "./website/approvedCorporateIdentity";
import {
  getAppType,
  isDeliveryCourierPath,
  isDeliveryNativeApp,
  normalizeRoutePath,
} from "./native/platform";

export const PRODUCT_BROWSER_TITLES = Object.freeze({
  delivery: "Yala Delivery",
  driver: "Yala Driver",
  rider: "Yala Rider",
});

const WEBSITE_SIMPLE = new Set([
  "/",
  "/about",
  "/safety",
  "/contact",
  "/support",
  "/coverage",
  "/cities",
  "/website",
  "/website/rider",
  "/website/driver",
  "/website/delivery",
  "/website/support",
]);

export function corporateBrowserTitle(language = "en") {
  const code = String(language || "en").toLowerCase().slice(0, 2);
  return (
    CORPORATE_IDENTITY.browserTitle[code] || CORPORATE_IDENTITY.browserTitle.en
  );
}

export function isAdminPath(pathname) {
  const path = normalizeRoutePath(pathname);
  return (
    path === "/admin" ||
    path === "/admin-dashboard" ||
    path.startsWith("/admin/")
  );
}

export function isPublicWebsitePath(pathname) {
  const path = normalizeRoutePath(pathname);
  if (WEBSITE_SIMPLE.has(path)) return true;
  if (path.startsWith("/website/")) return true;
  if (path.startsWith("/taxi-")) return true;
  if (path.startsWith("/coverage/")) return true;
  return false;
}

function readNextRoute() {
  if (typeof window === "undefined") return "";
  try {
    const params = new URLSearchParams(window.location.search || "");
    return (
      params.get("next") ||
      (typeof localStorage !== "undefined"
        ? localStorage.getItem("sx_login_redirect") || ""
        : "")
    );
  } catch {
    return "";
  }
}

function titleFromNextRoute(nextPath) {
  const next = normalizeRoutePath(nextPath);
  if (!next) return null;
  if (isAdminPath(next) || isPublicWebsitePath(next)) {
    return "corporate";
  }
  if (isDeliveryCourierPath(next) || next === "/delivery") {
    return PRODUCT_BROWSER_TITLES.delivery;
  }
  if (next === "/driver" || next.startsWith("/driver/")) {
    return PRODUCT_BROWSER_TITLES.driver;
  }
  if (
    next === "/rider" ||
    next === "/rider-dashboard" ||
    next.startsWith("/rider-") ||
    next.startsWith("/rider/")
  ) {
    return PRODUCT_BROWSER_TITLES.rider;
  }
  return null;
}

/**
 * Resolve the browser tab title for the current surface.
 * Never returns "Yala Delivery" for the public website or Admin Dashboard.
 */
export function resolveDocumentTitle({
  pathname,
  language = "en",
  appType,
  nextRoute,
} = {}) {
  const path = normalizeRoutePath(
    pathname ||
      (typeof window !== "undefined" ? window.location.pathname : "/")
  );
  const type = appType || getAppType();
  const lang = language || "en";

  // Dedicated Delivery install (native or stamped delivery build).
  if (type === "delivery" || isDeliveryNativeApp()) {
    return PRODUCT_BROWSER_TITLES.delivery;
  }

  // Dedicated Rider / Driver installs.
  if (type === "rider") return PRODUCT_BROWSER_TITLES.rider;
  if (type === "driver") return PRODUCT_BROWSER_TITLES.driver;

  // Admin Dashboard is always the corporate identity.
  if (type === "admin" || isAdminPath(path)) {
    return corporateBrowserTitle(lang);
  }

  // Public marketing website is always the corporate identity.
  if (isPublicWebsitePath(path)) {
    return corporateBrowserTitle(lang);
  }

  // Courier app routes on the shared web build.
  if (isDeliveryCourierPath(path)) {
    return PRODUCT_BROWSER_TITLES.delivery;
  }

  // Shared /login and /register follow the destination, not a sticky courier flag.
  if (path === "/login" || path === "/register") {
    const fromNext = titleFromNextRoute(
      nextRoute !== undefined ? nextRoute : readNextRoute()
    );
    if (fromNext === "corporate") return corporateBrowserTitle(lang);
    if (fromNext) return fromNext;
    return corporateBrowserTitle(lang);
  }

  // Default web surfaces (settings, legal, dashboards without a product stamp).
  return corporateBrowserTitle(lang);
}

export function applyDocumentTitle(options = {}) {
  const title = resolveDocumentTitle(options);
  if (typeof document === "undefined") return title;

  document.title = title;

  const path = normalizeRoutePath(
    options.pathname || window.location.pathname || "/"
  );
  const type = options.appType || getAppType();
  const isDeliverySurface =
    type === "delivery" ||
    isDeliveryNativeApp() ||
    isDeliveryCourierPath(path);

  if (!isDeliverySurface) {
    const brand = corporateBrowserTitle(options.language || "en");
    const appName = document.querySelector('meta[name="application-name"]');
    if (appName) appName.setAttribute("content", brand);
    const apple = document.querySelector(
      'meta[name="apple-mobile-web-app-title"]'
    );
    if (apple) apple.setAttribute("content", brand);
  }

  return title;
}
