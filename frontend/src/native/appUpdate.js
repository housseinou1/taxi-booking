/**
 * Automatic app update & version management (shared by Rider / Driver /
 * Delivery on Android and iOS).
 *
 * Design rules enforced here:
 *  - The installed version comes from the native binary (`App.getInfo()`),
 *    never from a stamped build flag, so each store package self-reports.
 *  - The latest *approved* version comes from the YALA backend
 *    (`/api/health/app-version/`). Ops only publish a version there after it is
 *    live on the store, which is what guarantees we never prompt for a build
 *    the user cannot actually get.
 *  - On Android the Google Play in-app-update plugin
 *    (`@capawesome/capacitor-app-update`, wrapping the official Play
 *    `app-update` library) additionally confirms availability per-user, so
 *    staged rollouts are respected automatically. Updates run exclusively
 *    through Play's own flows — no APKs are ever downloaded by this code.
 *  - On iOS Apple forbids programmatic installs: `Update Now` opens the
 *    official App Store listing via `openAppStore()`.
 *  - Fail-open: if the endpoint or the store check cannot be reached, the app
 *    keeps working with no prompt.
 *  - Never interrupt an active ride / delivery / payment: prompts are
 *    suppressed while a transaction flag is set or the user is on a payment
 *    route. Flow components register their active state via
 *    `setYalaTransactionActive(tag, active)`.
 */

import { API_URL } from "../apiConfig";
import { getAppType, getPlatform, isNative } from "./platform";
import { isVersionBelow } from "./appVersionCheck";

export const UPDATE_SEVERITY = {
  NONE: "none",
  NORMAL: "normal",
  IMPORTANT: "important",
  CRITICAL: "critical",
};

/** Matches @capawesome/capacitor-app-update AppUpdateAvailability. */
export const UPDATE_AVAILABILITY = {
  UNKNOWN: 0,
  NOT_AVAILABLE: 1,
  AVAILABLE: 2,
  IN_PROGRESS: 3,
};

/** Matches @capawesome/capacitor-app-update FlexibleUpdateInstallStatus. */
export const FLEXIBLE_INSTALL_STATUS = {
  UNKNOWN: 0,
  PENDING: 1,
  DOWNLOADING: 2,
  INSTALLING: 3,
  INSTALLED: 4,
  FAILED: 5,
  CANCELED: 6,
  DOWNLOADED: 11,
};

const UPDATE_CHECK_TIMEOUT_MS = 6000;
const RESUME_RECHECK_INTERVAL_MS = 30 * 60 * 1000;
/** How long "Later" defers a prompt, per severity. Critical never snoozes. */
const SNOOZE_HOURS = {
  normal: 24,
  important: 6,
};
const SNOOZE_STORAGE_KEY = "yala_app_update_snooze_v1";

/** Apple App Store numeric ids — used by openAppStore() on iOS. */
const APP_STORE_NUMERIC_IDS = {
  rider: "6840065640",
  driver: "6840620880",
  delivery: "6841044720",
};

const PLAY_STORE_URLS = {
  rider: "https://play.google.com/store/apps/details?id=com.yala.rider.mr",
  driver: "https://play.google.com/store/apps/details?id=com.yala.driver.mr",
  delivery: "https://play.google.com/store/apps/details?id=com.yala.delivery.mr",
};

const APP_STORE_URLS = {
  rider: "https://apps.apple.com/us/app/yala-rider/id6840065640",
  driver: "https://apps.apple.com/us/app/yala-driver/id6840620880",
  delivery: "https://apps.apple.com/us/app/yala-delivery-mauritania/id6841044720",
};

/**
 * Routes where an update prompt must never appear — payment/checkout flows.
 * Active rides and deliveries are suppressed via transaction flags instead
 * (they live inside dashboard screens, not dedicated routes).
 */
const SUPPRESSED_ROUTE_PREFIXES = [
  "/rider-payments",
  "/payment-setup",
  "/payments/",
  "/checkout",
  "/delivery/payment",
  "/driver/payment",
];

let cachedInstalledInfo = null;
let lastCheckAt = 0;
const transactionTags = new Set();

function getCapacitor() {
  return typeof window !== "undefined" ? window.Capacitor : null;
}

function getAppUpdatePlugin() {
  return getCapacitor()?.Plugins?.CapacitorAppUpdate || null;
}

/**
 * Flags a financial/operational transaction as active (or finished).
 * While any tag is registered, update prompts are suppressed.
 *
 * @param {string} tag  e.g. "rider-ride", "driver-trip", "courier-delivery"
 * @param {boolean} active
 */
export function setYalaTransactionActive(tag, active) {
  if (!tag) return;
  if (active) {
    transactionTags.add(tag);
  } else {
    transactionTags.delete(tag);
  }
}

/** Test helper: clears all registered transaction tags. */
export function clearYalaTransactionFlags() {
  transactionTags.clear();
}

/** Resets module state — mirrors resetSplashState() in ./splash for tests. */
export function resetAppUpdateState() {
  cachedInstalledInfo = null;
  lastCheckAt = 0;
  transactionTags.clear();
  clearUpdateSnooze();
}

/**
 * True when an update prompt would interrupt the user right now.
 * Checked again at display time, not only when the check runs.
 */
export function isUpdateSuppressed() {
  if (typeof window === "undefined") return false;
  if (window.__YALA_TRANSACTION_ACTIVE__ === true) return true;
  if (transactionTags.size > 0) return true;
  const path = window.location?.pathname || "";
  return SUPPRESSED_ROUTE_PREFIXES.some(
    (prefix) => path === prefix || path.startsWith(prefix)
  );
}

/**
 * Installed version + build from the native binary.
 * Also stamps window.__YALA_APP_VERSION__ so the existing readers
 * (appInfo.js, betaFeedbackApi.js, appVersionCheck.js) see the real version.
 */
export async function getInstalledAppInfo() {
  if (cachedInstalledInfo) return cachedInstalledInfo;

  const info = { version: "", build: 0 };
  if (isNative()) {
    try {
      const { App } = await import("@capacitor/app");
      const native = await App.getInfo();
      info.version = native?.version || "";
      info.build = Number(native?.build || 0) || 0;
    } catch (error) {
      console.warn("App.getInfo() failed:", error);
    }
  }
  if (!info.version) {
    info.version =
      (typeof window !== "undefined" && window.__YALA_APP_VERSION__) ||
      process.env.REACT_APP_BUILD_VERSION ||
      "";
  }
  if (info.version && typeof window !== "undefined") {
    window.__YALA_APP_VERSION__ = info.version;
  }
  cachedInstalledInfo = info;
  return info;
}

function fetchJsonWithTimeout(url, timeoutMs = UPDATE_CHECK_TIMEOUT_MS) {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), timeoutMs);
  return fetch(url, { signal: controller.signal })
    .then((response) => {
      if (!response.ok) return null;
      return response.json();
    })
    .catch(() => null)
    .finally(() => window.clearTimeout(timer));
}

/**
 * Ask the backend which version is approved for production on this app.
 * Returns the parsed payload, or null on any failure (fail-open).
 */
export async function fetchServerVersionInfo(installed) {
  const appType = getAppType();
  if (appType !== "rider" && appType !== "driver" && appType !== "delivery") {
    return null;
  }
  const platform = getPlatform();
  const params = new URLSearchParams({ app: appType, platform });
  if (installed?.version) params.set("version", installed.version);
  if (installed?.build) params.set("build", String(installed.build));

  const data = await fetchJsonWithTimeout(
    `${API_URL}/api/health/app-version/?${params.toString()}`
  );
  if (!data || typeof data !== "object") return null;
  return {
    minVersion: data.min_version || "0.0.0",
    latestVersion: data.latest_version || "",
    latestBuild: Number(data.latest_build || 0) || 0,
    updateAvailable: Boolean(data.update_available),
    updateRequired: Boolean(data.update_required),
    severity:
      data.severity === UPDATE_SEVERITY.IMPORTANT ||
      data.severity === UPDATE_SEVERITY.CRITICAL
        ? data.severity
        : data.severity === UPDATE_SEVERITY.NORMAL
          ? UPDATE_SEVERITY.NORMAL
          : UPDATE_SEVERITY.NONE,
    notes: typeof data.notes === "object" && data.notes ? data.notes : {},
    storeUrl: data.store_url || "",
  };
}

/**
 * Ask the store (via the Capawesome plugin) whether an update is really
 * available to this user right now. Android: official Play app-update API
 * (respects staged rollouts). iOS: App Store lookup.
 * Returns null when the plugin is missing or the check fails.
 */
export async function fetchStoreUpdateState() {
  const plugin = getAppUpdatePlugin();
  if (!plugin || typeof plugin.getAppUpdateInfo !== "function") return null;
  try {
    const info = await plugin.getAppUpdateInfo();
    return {
      updateAvailability: Number(info?.updateAvailability ?? 0),
      availableVersionName: info?.availableVersionName || "",
      immediateUpdateAllowed: info?.immediateUpdateAllowed !== false,
      flexibleUpdateAllowed: info?.flexibleUpdateAllowed !== false,
      updatePriority: Number(info?.updatePriority || 0) || 0,
      installStatus: Number(info?.installStatus ?? 0),
    };
  } catch (error) {
    console.warn("Store update info unavailable:", error);
    return null;
  }
}

function readSnooze() {
  try {
    const raw = window.localStorage?.getItem(SNOOZE_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (parsed?.app !== getAppType()) return null;
    return parsed;
  } catch {
    return null;
  }
}

/**
 * Records that the user tapped "Later" for `latestVersion`.
 * The prompt stays hidden for that version until the snooze expires
 * (or a newer version appears, or the update becomes mandatory).
 */
export function snoozeUpdate(latestVersion, severity) {
  const hours = SNOOZE_HOURS[severity];
  if (!hours || typeof window === "undefined") return;
  try {
    window.localStorage?.setItem(
      SNOOZE_STORAGE_KEY,
      JSON.stringify({
        app: getAppType(),
        version: latestVersion,
        until: Date.now() + hours * 60 * 60 * 1000,
      })
    );
  } catch {
    // Storage unavailable — prompt simply reappears next launch.
  }
}

export function clearUpdateSnooze() {
  try {
    window.localStorage?.removeItem(SNOOZE_STORAGE_KEY);
  } catch {
    // ignore
  }
}

function isSnoozed(latestVersion, severity) {
  if (severity === UPDATE_SEVERITY.CRITICAL) return false;
  const snooze = readSnooze();
  if (!snooze?.version || !snooze?.until) return false;
  if (snooze.version !== latestVersion) return false;
  return Date.now() < Number(snooze.until);
}

/**
 * Runs the whole detection pipeline and returns a prompt descriptor, or null
 * when there is nothing to show (up to date, not on a store build, failed
 * open, snoozed, or an active transaction).
 */
export async function checkForAppUpdate({ force = false } = {}) {
  if (typeof window === "undefined" || !isNative()) return null;

  const now = Date.now();
  if (!force && now - lastCheckAt < RESUME_RECHECK_INTERVAL_MS && lastCheckAt !== 0) {
    return null;
  }

  const installed = await getInstalledAppInfo();
  if (!installed.version || installed.version === "0.0.0") return null;

  const [server, store] = await Promise.all([
    fetchServerVersionInfo(installed),
    fetchStoreUpdateState(),
  ]);
  lastCheckAt = now;
  if (!server || !server.latestVersion) return null;

  // The server is the source of truth for *approved* versions.
  let updateAvailable = isVersionBelow(installed.version, server.latestVersion);
  let severity = UPDATE_SEVERITY.NONE;

  if (updateAvailable) {
    const belowFloor = isVersionBelow(installed.version, server.minVersion);
    if (belowFloor || server.severity === UPDATE_SEVERITY.CRITICAL) {
      severity = UPDATE_SEVERITY.CRITICAL;
    } else if (server.severity === UPDATE_SEVERITY.IMPORTANT) {
      severity = UPDATE_SEVERITY.IMPORTANT;
    } else {
      severity = UPDATE_SEVERITY.NORMAL;
    }
  }

  // Cross-check with the store itself — the release must actually be
  // installable for this user (published, not staged-out of their cohort).
  if (updateAvailable && store) {
    const platform = getPlatform();
    if (platform === "android") {
      // Play says definitively whether this user can update right now.
      const playSaysAvailable =
        store.updateAvailability === UPDATE_AVAILABILITY.AVAILABLE ||
        store.updateAvailability === UPDATE_AVAILABILITY.IN_PROGRESS;
      if (!playSaysAvailable) updateAvailable = false;
    } else if (platform === "ios" && store.availableVersionName) {
      // App Store reachable and reports its storefront version — do not
      // prompt for a backend version Apple has not published to this user yet.
      if (isVersionBelow(store.availableVersionName, server.latestVersion)) {
        updateAvailable = false;
      }
    }
  }

  if (!updateAvailable || severity === UPDATE_SEVERITY.NONE) return null;
  if (isSnoozed(server.latestVersion, severity)) return null;

  const platform = getPlatform();
  return {
    severity,
    installedVersion: installed.version,
    latestVersion: server.latestVersion,
    notes: server.notes,
    storeUrl:
      server.storeUrl ||
      (platform === "ios" ? APP_STORE_URLS[getAppType()] : PLAY_STORE_URLS[getAppType()]),
    appStoreId: APP_STORE_NUMERIC_IDS[getAppType()] || null,
    android: {
      storeChecked: Boolean(store),
      immediateAllowed: store ? store.immediateUpdateAllowed : true,
      flexibleAllowed: store ? store.flexibleUpdateAllowed : true,
      updatePriority: store ? store.updatePriority : 0,
      // A flexible download may already be in progress from a previous run.
      installStatus: store ? store.installStatus : FLEXIBLE_INSTALL_STATUS.UNKNOWN,
    },
  };
}

/**
 * Launches the official update flow for the descriptor returned by
 * checkForAppUpdate(). Resolves to how the request ended:
 *   "started"    — store flow launched (immediate / App Store opened)
 *   "flexible"   — Android flexible download started (completion handled
 *                  via the onFlexibleUpdateStateChange listener)
 *   "cancelled"  — user declined the store flow
 *   "failed"     — flow could not start
 */
export async function runUpdate(update, { onDownloaded } = {}) {
  if (!update) return "failed";
  const platform = getPlatform();
  const plugin = getAppUpdatePlugin();

  if (platform === "ios") {
    if (plugin && typeof plugin.openAppStore === "function") {
      try {
        const options = update.appStoreId ? { appId: update.appStoreId } : undefined;
        await plugin.openAppStore(options);
        return "started";
      } catch (error) {
        console.warn("openAppStore failed:", error);
      }
    }
    if (update.storeUrl) {
      window.open(update.storeUrl, "_blank", "noopener");
      return "started";
    }
    return "failed";
  }

  // Android — official Play flows only.
  if (!plugin) {
    if (update.storeUrl) {
      window.open(update.storeUrl, "_blank", "noopener");
      return "started";
    }
    return "failed";
  }

  try {
    const wantsImmediate =
      update.severity === UPDATE_SEVERITY.CRITICAL && update.android?.immediateAllowed;
    if (wantsImmediate && typeof plugin.performImmediateUpdate === "function") {
      const result = await plugin.performImmediateUpdate();
      // If the user accepts, Play installs and relaunches the app — no return.
      return result?.code === 1 ? "cancelled" : result?.code === 0 ? "started" : "failed";
    }

    if (
      update.android?.flexibleAllowed === false ||
      typeof plugin.startFlexibleUpdate !== "function"
    ) {
      // Flexible not allowed for this release — fall back to the Play listing.
      if (typeof plugin.openAppStore === "function") {
        await plugin.openAppStore();
        return "started";
      }
      return "failed";
    }

    const listener =
      typeof plugin.addListener === "function"
        ? await plugin.addListener("onFlexibleUpdateStateChange", async (state) => {
            if (state?.installStatus === FLEXIBLE_INSTALL_STATUS.DOWNLOADED) {
              try {
                if (typeof onDownloaded === "function") onDownloaded();
                await plugin.completeFlexibleUpdate();
              } catch (error) {
                console.warn("completeFlexibleUpdate failed:", error);
              }
            }
          })
        : null;

    try {
      const result = await plugin.startFlexibleUpdate();
      if (result?.code === 1) {
        try {
          await listener?.remove?.();
        } catch {
          // listener cleanup is best-effort
        }
        return "cancelled";
      }
      if (result?.code === 0) return "flexible";
      return "failed";
    } catch (error) {
      console.warn("startFlexibleUpdate failed:", error);
      return "failed";
    }
  } catch (error) {
    console.warn("runUpdate failed:", error);
    return "failed";
  }
}
