/**
 * Startup verification contract for YALA Driver / YALA Rider.
 *
 * Removing the visible intermediate screen must not weaken verification, so
 * these tests pin the two halves of the behaviour:
 *
 *   SECURITY  - an expired/invalid session never becomes authenticated, the
 *               role of the app is enforced, and an offline session is only
 *               accepted while the access token is still valid.
 *   TIMEOUTS  - every startup API step is bounded, so verification can never
 *               hold the splash screen indefinitely. A network failure keeps
 *               the stored session (it is unverified, not invalid) and asks the
 *               user to retry.
 */

const mockSecureStore = new Map();

jest.mock("../native/storage", () => ({
  __esModule: true,
  getToken: jest.fn(),
  setToken: jest.fn(),
  removeToken: jest.fn(),
}));

const mockAxiosFallback = jest.fn();
jest.mock("../apiFallback", () => ({
  __esModule: true,
  axiosWithApiFallback: (...args) => mockAxiosFallback(...args),
}));

jest.mock("../native/platform", () => ({
  __esModule: true,
  getAppType: () => "driver",
}));

import {
  STARTUP_ME_TIMEOUT_MS,
  STARTUP_REFRESH_TIMEOUT_MS,
  STARTUP_RESTORE_BUDGET_MS,
  clearAuthSession,
  getVerifiedSession,
  markSessionVerified,
  restoreAuthSession,
} from "./session";
import { getToken, removeToken, setToken } from "../native/storage";

function makeJwt(secondsFromNow, extra = {}) {
  const header = window.btoa(JSON.stringify({ alg: "HS256", typ: "JWT" }));
  const payload = window.btoa(
    JSON.stringify({ exp: Math.floor(Date.now() / 1000) + secondsFromNow, ...extra })
  );
  return `${header}.${payload}.sig`;
}

const VALID_ACCESS = makeJwt(3600);
const EXPIRED_ACCESS = makeJwt(-60);
const DRIVER_USER = { user_type: "driver", is_driver: true, first_name: "Yala" };
const RIDER_USER = { user_type: "rider", is_driver: false, first_name: "Yala" };

beforeEach(() => {
  localStorage.clear();
  mockSecureStore.clear();
  mockAxiosFallback.mockReset();

  getToken.mockImplementation((key) =>
    Promise.resolve(mockSecureStore.has(key) ? mockSecureStore.get(key) : null)
  );
  setToken.mockImplementation((key, value) => {
    mockSecureStore.set(key, value);
    return Promise.resolve();
  });
  removeToken.mockImplementation((key) => {
    mockSecureStore.delete(key);
    return Promise.resolve();
  });
});

describe("bounded startup timeouts", () => {
  test("the verification budget is a few seconds, not a minute", () => {
    expect(STARTUP_RESTORE_BUDGET_MS).toBeLessThanOrEqual(10000);
    expect(STARTUP_REFRESH_TIMEOUT_MS).toBeLessThanOrEqual(STARTUP_RESTORE_BUDGET_MS);
    expect(STARTUP_ME_TIMEOUT_MS).toBeLessThanOrEqual(STARTUP_RESTORE_BUDGET_MS);
  });

  test("refresh and /auth/me are bounded by a total budget, not one timeout per host", async () => {
    localStorage.setItem("access", EXPIRED_ACCESS);
    localStorage.setItem("refresh", "good-refresh");
    mockAxiosFallback
      .mockResolvedValueOnce({ data: { access: VALID_ACCESS, refresh: "rotated" } })
      .mockResolvedValueOnce({ data: DRIVER_USER });

    await restoreAuthSession({ requiredRole: "driver" });

    const [refreshCall, meCall] = mockAxiosFallback.mock.calls;
    expect(refreshCall[1]).toBe("/auth/token/refresh/");
    expect(refreshCall[3].totalTimeoutMs).toBeGreaterThan(0);
    expect(refreshCall[3].totalTimeoutMs).toBeLessThanOrEqual(STARTUP_REFRESH_TIMEOUT_MS);
    expect(meCall[1]).toBe("/auth/me/");
    expect(meCall[3].totalTimeoutMs).toBeGreaterThan(0);
    expect(meCall[3].totalTimeoutMs).toBeLessThanOrEqual(STARTUP_ME_TIMEOUT_MS);
  });

  test("an already-spent budget reports a timeout instead of waiting", async () => {
    localStorage.setItem("access", EXPIRED_ACCESS);
    localStorage.setItem("refresh", "good-refresh");

    const result = await restoreAuthSession({ requiredRole: "driver", budgetMs: -1 });

    expect(result.authenticated).toBe(false);
    expect(result.reason).toBe("timeout");
    expect(result.retryable).toBe(true);
    expect(mockAxiosFallback).not.toHaveBeenCalled();
    // Nothing was verified, so nothing may be deleted.
    expect(localStorage.getItem("refresh")).toBe("good-refresh");
  });
});


describe("unverifiable sessions keep the user signed in for a retry", () => {
  test("an unreachable API on token refresh does NOT delete the session", async () => {
    localStorage.setItem("access", EXPIRED_ACCESS);
    localStorage.setItem("refresh", "good-refresh");
    mockAxiosFallback.mockRejectedValueOnce(new Error("Network Error"));

    const result = await restoreAuthSession({ requiredRole: "driver" });

    expect(result.authenticated).toBe(false);
    expect(result.reason).toBe("network");
    expect(result.retryable).toBe(true);
    expect(localStorage.getItem("refresh")).toBe("good-refresh");
  });

  test("a rejected refresh token (401) still signs the user out", async () => {
    localStorage.setItem("access", EXPIRED_ACCESS);
    localStorage.setItem("refresh", "revoked-refresh");
    mockAxiosFallback.mockRejectedValueOnce({ response: { status: 401 } });

    const result = await restoreAuthSession({ requiredRole: "driver" });

    expect(result.authenticated).toBe(false);
    expect(result.reason).toBe("expired");
    expect(localStorage.getItem("access")).toBeNull();
    expect(localStorage.getItem("refresh")).toBeNull();
  });

  test("an unreachable API with a valid access token opens the cached session offline", async () => {
    localStorage.setItem("access", VALID_ACCESS);
    localStorage.setItem("user", JSON.stringify(DRIVER_USER));
    mockAxiosFallback.mockRejectedValueOnce(new Error("Network Error"));

    const result = await restoreAuthSession({ requiredRole: "driver" });

    expect(result.authenticated).toBe(true);
    expect(result.offline).toBe(true);
  });

  test("an EXPIRED access token is never accepted offline (dead session regression)", async () => {
    localStorage.setItem("access", EXPIRED_ACCESS);
    localStorage.setItem("refresh", "good-refresh");
    localStorage.setItem("user", JSON.stringify(DRIVER_USER));
    // Refresh fails on the network, /auth/me is never reached.
    mockAxiosFallback.mockRejectedValueOnce(new Error("Network Error"));

    const result = await restoreAuthSession({ requiredRole: "driver" });

    expect(result.authenticated).toBe(false);
    expect(result.reason).toBe("network");
    expect(localStorage.getItem("refresh")).toBe("good-refresh");
  });
});


describe("security protections are unchanged", () => {
  test("a valid session for the wrong app role is rejected and cleared", async () => {
    localStorage.setItem("access", VALID_ACCESS);
    localStorage.setItem("refresh", "refresh");
    localStorage.setItem("user", JSON.stringify(RIDER_USER));
    mockAxiosFallback.mockResolvedValueOnce({ data: RIDER_USER });

    const result = await restoreAuthSession({ requiredRole: "driver" });

    expect(result.authenticated).toBe(false);
    expect(result.reason).toBe("role");
    expect(localStorage.getItem("access")).toBeNull();
  });

  test("a 401 from /auth/me is refreshed once and retried", async () => {
    localStorage.setItem("access", VALID_ACCESS);
    localStorage.setItem("refresh", "good-refresh");
    mockAxiosFallback
      .mockRejectedValueOnce({ response: { status: 401 } })
      .mockResolvedValueOnce({ data: { access: VALID_ACCESS, refresh: "rotated" } })
      .mockResolvedValueOnce({ data: DRIVER_USER });

    const result = await restoreAuthSession({ requiredRole: "driver" });

    expect(result.authenticated).toBe(true);
    expect(mockAxiosFallback).toHaveBeenCalledTimes(3);
  });

  test("a rejected refresh after a 401 signs the user out", async () => {
    localStorage.setItem("access", VALID_ACCESS);
    localStorage.setItem("refresh", "revoked");
    mockAxiosFallback
      .mockRejectedValueOnce({ response: { status: 401 } })
      .mockRejectedValueOnce({ response: { status: 401 } });

    const result = await restoreAuthSession({ requiredRole: "driver" });

    expect(result.authenticated).toBe(false);
    expect(localStorage.getItem("access")).toBeNull();
    expect(localStorage.getItem("refresh")).toBeNull();
  });

  test("a successful verification is recorded for reuse by the next screen", async () => {
    localStorage.setItem("access", VALID_ACCESS);
    localStorage.setItem("user", JSON.stringify(DRIVER_USER));
    mockAxiosFallback.mockResolvedValueOnce({ data: DRIVER_USER });

    await restoreAuthSession({ requiredRole: "driver" });

    const verified = getVerifiedSession();
    expect(verified).not.toBeNull();
    expect(verified.user.user_type).toBe("driver");
  });

  test("the recorded verdict is dropped as soon as the token changes or the app signs out", () => {
    localStorage.setItem("access", VALID_ACCESS);
    markSessionVerified(DRIVER_USER);
    expect(getVerifiedSession()).not.toBeNull();

    // A rotated/refreshed token must be verified again.
    localStorage.setItem("access", makeJwt(3600, { rotated: true }));
    expect(getVerifiedSession()).toBeNull();

    clearAuthSession();
    expect(getVerifiedSession()).toBeNull();
  });
});
