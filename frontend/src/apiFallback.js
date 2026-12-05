import axios from "axios";
import { CapacitorHttp } from "@capacitor/core";

import {
  API_URL,
  getApiCandidates,
  isRemoteApiConfigured,
  rememberWorkingApiBase,
} from "./apiConfig";
import { isNative } from "./native/platform";

export function shouldUseApiFallback() {
  return isRemoteApiConfigured || isNative();
}

export function extractApiPath(urlOrPath) {
  if (!urlOrPath) return "/";
  if (urlOrPath.startsWith("/")) return urlOrPath;

  try {
    const parsed = new URL(urlOrPath);
    return `${parsed.pathname}${parsed.search}`;
  } catch (error) {
    return urlOrPath.startsWith("/") ? urlOrPath : `/${urlOrPath}`;
  }
}

export function getRequestUrlCandidates(urlOrPath) {
  const path = extractApiPath(urlOrPath);

  if (shouldUseApiFallback()) {
    return getApiCandidates(path);
  }

  if (typeof urlOrPath === "string" && /^https?:\/\//i.test(urlOrPath)) {
    return [urlOrPath];
  }

  return [`${API_URL}${path}`];
}

export function isNetworkRequestError(error) {
  if (error?.response?.status) return false;
  return Boolean(error?.request || !error?.response);
}

async function capacitorRequest(method, url, data, config = {}) {
  const headers = { ...(config.headers || {}) };
  const timeoutMs = config.timeout || 15000;
  const formData = typeof FormData !== "undefined" && data instanceof FormData;

  if (formData) {
    delete headers["Content-Type"];
    delete headers["content-type"];
  } else if (data != null && method !== "get" && method !== "delete" && !headers["Content-Type"] && !headers["content-type"]) {
    // Capacitor HTTP does not auto-detect JSON bodies.
    headers["Content-Type"] = "application/json";
  }

  const options = {
    url,
    headers,
    connectTimeout: timeoutMs,
    readTimeout: timeoutMs,
  };

  if (data != null && method !== "get" && method !== "delete") {
    options.data = data;
  }

  let response;
  if (method === "get") response = await CapacitorHttp.get(options);
  else if (method === "delete") response = await CapacitorHttp.delete(options);
  else if (method === "patch") response = await CapacitorHttp.patch(options);
  else if (method === "put") response = await CapacitorHttp.put(options);
  else response = await CapacitorHttp.post(options);

  let responseData = response?.data;
  if (typeof responseData === "string") {
    try {
      responseData = JSON.parse(responseData);
    } catch (error) {
      responseData = responseData || {};
    }
  }

  const status = Number(response?.status || 0);
  const axiosLike = {
    status,
    data: responseData ?? {},
    headers: response?.headers || {},
    config: { ...config, url },
  };

  if (status < 200 || status >= 300) {
    const httpError = new Error(`Request failed with status code ${status}`);
    httpError.response = axiosLike;
    httpError.request = true;
    throw httpError;
  }

  return axiosLike;
}

export async function axiosWithApiFallback(method, urlOrPath, data, config = {}) {
  const candidates = getRequestUrlCandidates(urlOrPath);
  // `totalTimeoutMs` bounds the WHOLE www -> api -> apex chain instead of every
  // single attempt. Startup used to fan out to three hosts with a 15 s timeout
  // each, so one stalled DNS entry or captive portal turned a healthy build into
  // a 45 s "checking session" stall. Callers that need a hard startup budget now
  // pass one number and every attempt shrinks to what is left of it.
  const { totalTimeoutMs, ...requestConfig } = config;
  const deadline = totalTimeoutMs > 0 ? Date.now() + totalTimeoutMs : 0;
  let lastError = null;
  const useNativeHttp = isNative();

  for (let index = 0; index < candidates.length; index += 1) {
    const url = candidates[index];
    let attemptConfig = requestConfig;

    if (deadline) {
      const remainingMs = deadline - Date.now();
      if (remainingMs <= 0) break;
      const baseTimeout =
        typeof requestConfig.timeout === "number" ? requestConfig.timeout : 15000;
      attemptConfig = { ...requestConfig, timeout: Math.min(baseTimeout, remainingMs) };
    }

    try {
      let response;
      if (useNativeHttp) {
        response = await capacitorRequest(method, url, data, attemptConfig);
      } else if (method === "get") {
        response = await axios.get(url, attemptConfig);
      } else if (method === "delete") {
        response = await axios.delete(url, attemptConfig);
      } else if (method === "patch") {
        response = await axios.patch(url, data, attemptConfig);
      } else if (method === "put") {
        response = await axios.put(url, data, attemptConfig);
      } else {
        response = await axios.post(url, data, attemptConfig);
      }
      rememberWorkingApiBase(url);
      return response;
    } catch (error) {
      lastError = error;
      const isLastCandidate = index === candidates.length - 1;
      const status = error?.response?.status;
      const isRetryableHttp =
        status === 503 || status === 502 || status === 504 || status === 429;

      if (isRetryableHttp && !isLastCandidate) {
        continue;
      }

      if (!isNetworkRequestError(error) || isLastCandidate) {
        throw error;
      }
    }
  }

  throw lastError || new Error("Network request failed");
}
