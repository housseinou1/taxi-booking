const browserHost =
  typeof window !== "undefined" && window.location.hostname
    ? window.location.hostname
    : "127.0.0.1";

const browserProtocol =
  typeof window !== "undefined" && window.location.protocol === "https:"
    ? "https"
    : "http";

function isCapacitorNative() {
  return (
    typeof window !== "undefined" &&
    Boolean(window.Capacitor?.isNativePlatform?.())
  );
}

const DEFAULT_PRODUCTION_API_URL = "https://www.yalataxi.live";
const DEFAULT_PRODUCTION_WS_URL = "wss://www.yalataxi.live/ws/rides/";
const DEFAULT_PRODUCTION_DELIVERY_WS_URL = "wss://www.yalataxi.live/ws/deliveries/";
const PRODUCTION_API_BASES = [
  "https://www.yalataxi.live",
  "https://api.yalataxi.live",
  // Apex may lack an A record on some public resolvers; keep as last resort.
  "https://yalataxi.live",
];
const PRODUCTION_WS_BASES = [
  "wss://www.yalataxi.live/ws/rides/",
  "wss://yalataxi.live/ws/rides/",
  "wss://api.yalataxi.live/ws/rides/",
];
const PRODUCTION_DELIVERY_WS_BASES = [
  "wss://www.yalataxi.live/ws/deliveries/",
  "wss://yalataxi.live/ws/deliveries/",
  "wss://api.yalataxi.live/ws/deliveries/",
];

function isProductionWebHost(host) {
  const normalized = String(host || "").toLowerCase();
  return normalized === "yalataxi.live" || normalized === "www.yalataxi.live";
}

function resolveApiUrl() {
  if (typeof window !== "undefined" && isProductionWebHost(window.location.hostname)) {
    // Same-origin API on production web (nginx proxies /auth/, /rides/, etc.).
    return window.location.origin;
  }

  if (process.env.REACT_APP_API_URL) {
    return process.env.REACT_APP_API_URL;
  }

  return "";
}

function resolveWsUrl(pathSuffix) {
  if (typeof window !== "undefined" && isProductionWebHost(window.location.hostname)) {
    const protocol = window.location.protocol === "https:" ? "wss" : "ws";
    return `${protocol}://${window.location.host}/ws/${pathSuffix}/`;
  }

  if (pathSuffix === "rides" && process.env.REACT_APP_WS_URL) {
    return process.env.REACT_APP_WS_URL;
  }

  if (pathSuffix === "deliveries") {
    return (
      process.env.REACT_APP_DELIVERY_WS_URL ||
      process.env.REACT_APP_WS_URL ||
      ""
    );
  }

  return "";
}

const configuredApiUrl = resolveApiUrl();

const configuredWsUrl = resolveWsUrl("rides");

const configuredDeliveryWsUrl = resolveWsUrl("deliveries");

const isBrowserLocalDev =
  typeof window !== "undefined" &&
  process.env.NODE_ENV === "development" &&
  (window.location.hostname === "localhost" ||
    window.location.hostname === "127.0.0.1");

export function isLocalNetworkApiUrl(url) {
  if (!url) return true;

  if (/localhost|127\.0\.0\.1/i.test(url)) {
    return true;
  }

  try {
    const host = new URL(url).hostname;
    if (/^10\./.test(host)) return true;
    if (/^192\.168\./.test(host)) return true;
    if (/^172\.(1[6-9]|2\d|3[0-1])\./.test(host)) return true;
  } catch (error) {
    return false;
  }

  return false;
}

export const isRemoteApiConfigured =
  Boolean(configuredApiUrl) && !isLocalNetworkApiUrl(configuredApiUrl);

const preferLocalDevApi = isBrowserLocalDev && !isRemoteApiConfigured;

const localDevApiUrl = `${browserProtocol}://${browserHost}:8000`;
const localDevWsBase = `${browserProtocol === "https" ? "wss" : "ws"}://${browserHost}:8000/ws`;
const localDevWsUrl = `${localDevWsBase}/rides/`;
const localDevDeliveryWsUrl = `${localDevWsBase}/deliveries/`;

export const API_URL = preferLocalDevApi
  ? localDevApiUrl
  : configuredApiUrl || (isCapacitorNative() ? DEFAULT_PRODUCTION_API_URL : localDevApiUrl);

export const WS_URL = preferLocalDevApi
  ? localDevWsUrl
  : configuredWsUrl || (isCapacitorNative() ? DEFAULT_PRODUCTION_WS_URL : localDevWsUrl);

export const DELIVERY_WS_URL = preferLocalDevApi
  ? localDevDeliveryWsUrl
  : configuredDeliveryWsUrl || (isCapacitorNative() ? DEFAULT_PRODUCTION_DELIVERY_WS_URL : localDevDeliveryWsUrl);

function normalizeBaseUrl(url) {
  return String(url || "").replace(/\/$/, "");
}

const WORKING_API_BASE_KEY = "yala_working_api_base";

function extractBaseUrl(url) {
  try {
    const parsed = new URL(url);
    return normalizeBaseUrl(`${parsed.protocol}//${parsed.host}`);
  } catch (error) {
    return "";
  }
}

/**
 * Remembers which production API base last answered. The native apps try the
 * www/api/apex candidates serially with 10-15s timeouts each; without this,
 * every call — and every full-page WebView reload — re-probes dead hosts
 * first, stacking timeouts into the visible startup delay.
 */
export function rememberWorkingApiBase(url) {
  const base = extractBaseUrl(url);
  if (!base || isLocalNetworkApiUrl(base)) return;
  try {
    if (window.localStorage.getItem(WORKING_API_BASE_KEY) !== base) {
      window.localStorage.setItem(WORKING_API_BASE_KEY, base);
    }
  } catch (error) {
    // Storage unavailable — in-memory ordering still applies for this session.
  }
}

function getRememberedApiBase() {
  try {
    const stored = window.localStorage.getItem(WORKING_API_BASE_KEY);
    if (stored && !isLocalNetworkApiUrl(stored)) {
      return stored;
    }
  } catch (error) {
    // ignore
  }
  return "";
}

export function getProductionApiBases() {
  const bases = [];
  const add = (url) => {
    const normalized = normalizeBaseUrl(url);
    if (normalized && !isLocalNetworkApiUrl(normalized) && !bases.includes(normalized)) {
      bases.push(normalized);
    }
  };

  PRODUCTION_API_BASES.forEach(add);
  add(configuredApiUrl);
  if (bases.length === 0) {
    add(DEFAULT_PRODUCTION_API_URL);
  }

  // Put the last-working base first — but only if it is one of the known
  // candidates, so a stale value can reorder, never inject, an endpoint.
  const remembered = getRememberedApiBase();
  if (remembered && bases.includes(remembered)) {
    return [remembered, ...bases.filter((base) => base !== remembered)];
  }
  return bases;
}

export function getWsCandidates(kind = "rides") {
  if (preferLocalDevApi) {
    return kind === "deliveries" ? [localDevDeliveryWsUrl] : [localDevWsUrl];
  }

  const bases =
    kind === "deliveries" ? PRODUCTION_DELIVERY_WS_BASES : PRODUCTION_WS_BASES;
  const configured = kind === "deliveries" ? configuredDeliveryWsUrl : configuredWsUrl;

  // Same rule as getApiCandidates: a configured local-network WS URL (test
  // builds) is authoritative — never fall through to production sockets.
  if (
    configured &&
    isLocalNetworkApiUrl(configured.replace(/^wss?:\/\//, "https://"))
  ) {
    return [configured];
  }

  const candidates = [];

  if (configured && !isLocalNetworkApiUrl(configured.replace(/^wss?:\/\//, "https://"))) {
    candidates.push(configured);
  }

  for (const candidate of bases) {
    if (!candidates.includes(candidate)) {
      candidates.push(candidate);
    }
  }

  return candidates.length > 0
    ? candidates
    : [kind === "deliveries" ? DEFAULT_PRODUCTION_DELIVERY_WS_URL : DEFAULT_PRODUCTION_WS_URL];
}

export function getApiCandidates(path = "") {
  const normalizedPath = path.startsWith("/") ? path : `/${path}`;

  // On a production web host the page's OWN origin must be tried FIRST: the
  // cross-origin www/api candidates are blocked by CORS, which previously
  // stranded the login flow (the request never reached the API). The host is
  // read at call time rather than at import time so the ordering also holds
  // after a client-side navigation or a host change.
  if (
    !isCapacitorNative() &&
    typeof window !== "undefined" &&
    isProductionWebHost(window.location.hostname) &&
    window.location.origin
  ) {
    const candidates = [`${window.location.origin}${normalizedPath}`];

    for (const base of getProductionApiBases()) {
      const candidate = `${base}${normalizedPath}`;
      if (!candidates.includes(candidate)) {
        candidates.push(candidate);
      }
    }

    return candidates;
  }

  // A configured local-network API (emulator/device test builds via
  // REACT_APP_API_URL) must win over the production candidates — native
  // builds would otherwise ignore it and could never reach a non-production
  // backend.
  if (configuredApiUrl && isLocalNetworkApiUrl(configuredApiUrl)) {
    return [`${normalizeBaseUrl(configuredApiUrl)}${normalizedPath}`];
  }

  if (isRemoteApiConfigured || isCapacitorNative()) {
    return getProductionApiBases().map((base) => `${base}${normalizedPath}`);
  }

  const candidates = [`${API_URL}${normalizedPath}`];

  if (typeof window !== "undefined") {
    const localFallback = `${window.location.protocol}//${window.location.hostname}:8000${normalizedPath}`;
    if (!candidates.includes(localFallback)) {
      candidates.push(localFallback);
    }
  }

  return candidates;
}
