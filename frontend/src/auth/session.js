import { axiosWithApiFallback } from "../apiFallback";
import { getAppType } from "../native/platform";
import { getToken, removeToken, setToken } from "../native/storage";
import { getUserRole } from "./roleRouting";
import { tr } from "../i18nText";

const SESSION_KEYS = [
  "access",
  "refresh",
  "user",
  "selectedRideId",
  "needs_payment_setup",
  "needs_vehicle_setup",
];

/**
 * Hard ceilings for the startup verification round trip.
 *
 * Startup used to be unbounded: `/auth/token/refresh/` (15 s) and `/auth/me/`
 * (10 s) ran one after the other against three fallback hosts, so a slow mobile
 * path could hold the startup screen for 45-75 s. These budgets make the worst
 * case a few seconds and leave the rest of the budget for the retry screen.
 */
export const STARTUP_REFRESH_TIMEOUT_MS = 4000;
export const STARTUP_ME_TIMEOUT_MS = 4000;
export const STARTUP_RESTORE_BUDGET_MS = 8000;

/**
 * Verdict of the last successful verification in THIS app run, together with
 * the access token it was produced for. It lets a screen that mounts right after
 * the startup gate (for example the Driver dashboard) reuse the verdict instead
 * of firing a duplicate `/auth/me/` request. It is never trusted for a different
 * token and it expires quickly.
 */
let verifiedSession = null;

export function markSessionVerified(user) {
  let token = null;
  try {
    token = localStorage.getItem("access");
  } catch (error) {
    token = null;
  }
  verifiedSession = token && user ? { token, at: Date.now(), user } : null;
  return verifiedSession;
}

export function getVerifiedSession(maxAgeMs = 60000) {
  if (!verifiedSession) return null;
  let token = null;
  try {
    token = localStorage.getItem("access");
  } catch (error) {
    return null;
  }
  if (!token || token !== verifiedSession.token) return null;
  if (Date.now() - verifiedSession.at > maxAgeMs) return null;
  return verifiedSession;
}

export function clearVerifiedSession() {
  verifiedSession = null;
}

function logSession(step, detail = "") {
  try {
    // Device-side diagnosis: `adb logcat | findstr YALA_SESSION` shows exactly
    // which step of the session check ran, and how long it took to get there.
    console.info(`[YALA_SESSION] ${step}${detail ? ` ${detail}` : ""}`);
  } catch (error) {
    // Diagnostics must never affect startup.
  }
}

/**
 * Remaining budget for one API step, or null when the budget is already spent.
 */
function stepRequest(deadline, preferredMs) {
  const remainingMs = deadline - Date.now();
  if (remainingMs <= 0) return null;
  const timeout = Math.max(1200, Math.min(preferredMs, remainingMs));
  return { timeout, totalTimeoutMs: timeout };
}

export function clearAuthSession() {
  SESSION_KEYS.forEach((key) => localStorage.removeItem(key));
  clearVerifiedSession();
  removeToken("access").catch(() => {});
  removeToken("refresh").catch(() => {});
}

export function persistAuthTokens({ access, refresh, user } = {}) {
  if (access) {
    localStorage.setItem("access", access);
    setToken("access", access).catch(() => {});
  }
  if (refresh) {
    localStorage.setItem("refresh", refresh);
    setToken("refresh", refresh).catch(() => {});
  }
  if (user) {
    localStorage.setItem("user", JSON.stringify(user));
  }
}

export async function hydrateTokensFromSecureStorage() {
  try {
    const [secureAccess, secureRefresh] = await Promise.all([
      getToken("access"),
      getToken("refresh"),
    ]);

    if (secureAccess && !localStorage.getItem("access")) {
      localStorage.setItem("access", secureAccess);
    }

    if (secureRefresh && !hasRefreshToken()) {
      localStorage.setItem("refresh", secureRefresh);
    }
  } catch {
    // Secure storage is optional on web builds.
  }
}

/**
 * Returns true if valid credentials exist in EITHER localStorage OR secure
 * storage. On native Android the WebView can evict localStorage between
 * launches while the Keychain/Keystore copy survives; this hydrates the
 * secure copy back into localStorage first so a valid session is not wrongly
 * treated as missing (and then destroyed by clearAuthSession).
 */
export async function hasRestorableAuthCredentials() {
  if (hasStoredAuthCredentials()) {
    return true;
  }
  await hydrateTokensFromSecureStorage();
  return hasStoredAuthCredentials();
}

export function isJwtUsable(token) {
  if (!token || token === "null" || token === "undefined") return false;

  try {
    const [, payload] = token.split(".");
    if (!payload) return true;

    const decoded = JSON.parse(window.atob(payload.replace(/-/g, "+").replace(/_/g, "/")));
    if (!decoded.exp) return true;

    return decoded.exp * 1000 > Date.now() + 30000;
  } catch (error) {
    return Boolean(token);
  }
}

export function hasValidAccessToken() {
  return isJwtUsable(localStorage.getItem("access"));
}

export function hasRefreshToken() {
  const refresh = localStorage.getItem("refresh");
  return Boolean(refresh && refresh !== "null" && refresh !== "undefined");
}

export function hasStoredAuthCredentials() {
  return hasValidAccessToken() || hasRefreshToken();
}

export function getStoredUser() {
  try {
    return JSON.parse(localStorage.getItem("user") || "{}");
  } catch (error) {
    return {};
  }
}

export function isDriverAccount(user = getStoredUser()) {
  return getUserRole(user) === "driver";
}

let refreshPromise = null;

export async function refreshAccessToken({
  clearOnFailure = true,
  timeout = 15000,
  totalTimeoutMs = null,
} = {}) {
  if (refreshPromise) return refreshPromise;

  if (!hasRefreshToken()) {
    if (clearOnFailure) {
      clearAuthSession();
    }
    throw new Error(tr("ui.missing_refresh_token", "missing_refresh_token"));
  }

  const refresh = localStorage.getItem("refresh");
  const requestConfig = totalTimeoutMs > 0 ? { timeout, totalTimeoutMs } : { timeout };

  refreshPromise = axiosWithApiFallback(
    "post",
    "/auth/token/refresh/",
    { refresh },
    requestConfig,
  )
    .then((response) => {
      persistAuthTokens({
        access: response.data.access,
        refresh: response.data.refresh,
      });
      return response.data.access;
    })
    .catch((error) => {
      if (clearOnFailure) {
        clearAuthSession();
      }
      throw error;
    })
    .finally(() => {
      refreshPromise = null;
    });

  return refreshPromise;
}

export async function ensureValidAccessToken() {
  await hydrateTokensFromSecureStorage();

  if (hasValidAccessToken()) {
    return localStorage.getItem("access");
  }

  if (!hasRefreshToken()) {
    clearAuthSession();
    return null;
  }

  try {
    return await refreshAccessToken();
  } catch (error) {
    return null;
  }
}

export async function fetchAuthenticatedUser(
  accessToken,
  { timeout = 10000, totalTimeoutMs = null } = {},
) {
  const token = accessToken || localStorage.getItem("access");
  if (!token) {
    throw new Error(tr("ui.missing_access_token", "missing_access_token"));
  }

  const requestConfig =
    totalTimeoutMs > 0
      ? { headers: { Authorization: `Bearer ${token}` }, timeout, totalTimeoutMs }
      : { headers: { Authorization: `Bearer ${token}` }, timeout };

  const response = await axiosWithApiFallback("get", "/auth/me/", undefined, requestConfig);

  localStorage.setItem("user", JSON.stringify(response.data));
  return response.data;
}

/**
 * Verifies the stored session against the backend.
 *
 * Returns `{ authenticated, user }` for a definitive verdict, or
 * `{ authenticated: false, reason, retryable }`:
 *
 *   reason "none"     - no credentials on this device (normal first launch)
 *   reason "expired"  - the server rejected the access AND refresh token
 *   reason "role"     - valid session, wrong role for this app (a rider
 *                       opening YALA Driver, for example)
 *   reason "network"  - the server could not be reached, or the request timed out
 *   reason "timeout"  - the startup budget ran out before a verdict
 *
 * "network"/"timeout" are retryable and DO NOT delete the stored session: a
 * refresh token we could not verify is not a refresh token that is invalid.
 * Only an explicit 401/403 clears credentials.
 */
export async function restoreAuthSession({
  requiredRole = null,
  budgetMs = STARTUP_RESTORE_BUDGET_MS,
} = {}) {
  const deadline = Date.now() + budgetMs;

  // One secure-storage hydration for the whole startup path. Each
  // Keychain/Keystore read is an async native round trip, and startup used to
  // perform four of them (two here plus two inside ensureValidAccessToken)
  // before the first API call was issued.
  await hydrateTokensFromSecureStorage();

  if (!hasStoredAuthCredentials()) {
    logSession("credentials:none");
    return { authenticated: false, reason: "none" };
  }

  let access = hasValidAccessToken() ? localStorage.getItem("access") : null;

  if (!access) {
    if (!hasRefreshToken()) {
      logSession("access:expired", "refresh:none");
      clearAuthSession();
      return { authenticated: false, reason: "expired" };
    }

    const request = stepRequest(deadline, STARTUP_REFRESH_TIMEOUT_MS);
    if (!request) {
      logSession("refresh:skipped", "budget_exhausted");
      return { authenticated: false, reason: "timeout", retryable: true };
    }

    try {
      access = await refreshAccessToken({ clearOnFailure: false, ...request });
      logSession("access:refreshed");
    } catch (error) {
      const status = error?.response?.status;
      logSession("refresh:failed", status ? `status=${status}` : String(error?.message || error));
      if (!status) {
        // Unreachable or too slow. Keep the session: it may still be valid and
        // the UI offers a retry instead of signing the user out.
        return { authenticated: false, reason: "network", retryable: true };
      }
      clearAuthSession();
      return { authenticated: false, reason: "expired" };
    }
  } else {
    logSession("access:valid");
  }

  const meRequest = stepRequest(deadline, STARTUP_ME_TIMEOUT_MS);
  if (!meRequest) {
    logSession("me:skipped", "budget_exhausted");
    return { authenticated: false, reason: "timeout", retryable: true };
  }

  let user = null;

  try {
    user = await fetchAuthenticatedUser(access, meRequest);
    logSession("me:ok");
  } catch (error) {
    const status = error?.response?.status;
    logSession("me:failed", status ? `status=${status}` : String(error?.message || error));

    if (status === 401 || status === 403) {
      if (!hasRefreshToken()) {
        clearAuthSession();
        return { authenticated: false, reason: "expired" };
      }

      const retry = stepRequest(deadline, STARTUP_REFRESH_TIMEOUT_MS);
      if (!retry) {
        return { authenticated: false, reason: "timeout", retryable: true };
      }

      try {
        const refreshed = await refreshAccessToken({ clearOnFailure: false, ...retry });
        const retryMe = stepRequest(deadline, STARTUP_ME_TIMEOUT_MS);
        if (!retryMe) {
          return { authenticated: false, reason: "timeout", retryable: true };
        }
        user = await fetchAuthenticatedUser(refreshed, retryMe);
        logSession("me:ok_after_refresh");
      } catch (refreshError) {
        const refreshStatus = refreshError?.response?.status;
        logSession(
          "refresh:failed",
          refreshStatus ? `status=${refreshStatus}` : String(refreshError?.message || refreshError),
        );
        if (!refreshStatus) {
          return { authenticated: false, reason: "network", retryable: true };
        }
        clearAuthSession();
        return { authenticated: false, reason: "expired" };
      }
    } else {
      // Offline / 5xx / timeout. A session may only be carried offline by an
      // access token that is still valid: an expired JWT is still a non-empty
      // string, which is how dead sessions used to reach the app shell.
      const cachedUser = getStoredUser();
      if (hasValidAccessToken() && cachedUser && Object.keys(cachedUser).length > 0) {
        if (requiredRole && getUserRole(cachedUser) !== requiredRole) {
          clearAuthSession();
          return {
            authenticated: false,
            reason: "role",
            wrongRole: getUserRole(cachedUser),
          };
        }
        logSession("me:offline_cache");
        markSessionVerified(cachedUser);
        return { authenticated: true, user: cachedUser, offline: true };
      }
      return { authenticated: false, reason: "network", retryable: true };
    }
  }

  if (requiredRole && getUserRole(user) !== requiredRole) {
    clearAuthSession();
    logSession("role:mismatch", `expected=${requiredRole} got=${getUserRole(user)}`);
    return { authenticated: false, reason: "role", wrongRole: getUserRole(user) };
  }

  markSessionVerified(user);
  return { authenticated: true, user };
}

export function buildLoginRedirectPath(nextPath = "") {
  if (!nextPath || nextPath === "/login") return "/login";
  return `/login?next=${encodeURIComponent(nextPath)}`;
}

export function redirectToLogin(nextPath = "") {
  const target = buildLoginRedirectPath(
    nextPath || `${window.location.pathname}${window.location.search}`
  );
  if (window.location.pathname === "/login") return;
  window.location.replace(target);
}

export function getRequiredRoleForApp(appType = getAppType()) {
  if (appType === "driver" || appType === "delivery") return "driver";
  if (appType === "rider") return "rider";
  if (appType === "admin") return "admin";
  return null;
}
