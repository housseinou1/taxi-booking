/**
 * Startup experience tests for the native applications.
 *
 * Requirement being pinned: on a real Android/iOS launch the user must see the
 * approved splash screen and then EITHER the dashboard (valid session) or the
 * login page (no session) — never an intermediate "Checking your secure
 * session..." screen, a blank frame, or a login flash before the dashboard.
 *
 * The native build is simulated the same way the packaged WebView does it: via
 * `window.__YALA_APP_TYPE__` (stamped into index.html by
 * scripts/stamp-native-app-type.js) which native/platform.js reads first.
 */

// Route destinations are replaced with sentinels so the assertion is about the
// startup decision, not about dashboard internals.
jest.mock("./auth/Login", () => () => <div data-testid="login-screen" />);
jest.mock("./driver/DriverDashboardNew", () => () => <div data-testid="driver-dashboard" />);
jest.mock("./rider/RiderApp", () => () => <div data-testid="rider-dashboard" />);

const mockRestoreAuthSession = jest.fn();
const mockHasRestorable = jest.fn();

jest.mock("./auth/session", () => {
  const actual = jest.requireActual("./auth/session");
  return {
    __esModule: true,
    ...actual,
    hasRestorableAuthCredentials: (...args) => mockHasRestorable(...args),
    restoreAuthSession: (...args) => mockRestoreAuthSession(...args),
  };
});

import { render, screen, waitFor } from "@testing-library/react";
import App from "./App";

const DRIVER_USER = { user_type: "driver", is_driver: true, first_name: "Yala" };
const RIDER_USER = { user_type: "rider", is_driver: false, first_name: "Yala" };

const FORBIDDEN_STARTUP_TEXT = /checking your secure session/i;

function startAs(appType, path) {
  window.__YALA_APP_TYPE__ = appType;
  window.history.pushState({}, "", path);
}

beforeEach(() => {
  localStorage.clear();
  mockRestoreAuthSession.mockReset();
  mockHasRestorable.mockReset();
  mockHasRestorable.mockResolvedValue(false);
});

afterEach(() => {
  delete window.__YALA_APP_TYPE__;
  window.history.pushState({}, "", "/");
});

test("a valid Driver session opens the dashboard without any startup card", async () => {
  startAs("driver", "/driver");
  localStorage.setItem("user", JSON.stringify(DRIVER_USER));
  mockHasRestorable.mockResolvedValue(true);
  mockRestoreAuthSession.mockResolvedValue({ authenticated: true, user: DRIVER_USER });

  render(<App />);

  expect(await screen.findByTestId("driver-dashboard")).toBeInTheDocument();
  expect(screen.queryByText(FORBIDDEN_STARTUP_TEXT)).toBeNull();
  expect(screen.queryByTestId("login-screen")).toBeNull();
});

test("a valid Rider session opens the Rider dashboard without any startup card", async () => {
  startAs("rider", "/rider-dashboard");
  localStorage.setItem("user", JSON.stringify(RIDER_USER));
  mockHasRestorable.mockResolvedValue(true);
  mockRestoreAuthSession.mockResolvedValue({ authenticated: true, user: RIDER_USER });

  render(<App />);

  expect(await screen.findByTestId("rider-dashboard")).toBeInTheDocument();
  expect(screen.queryByText(FORBIDDEN_STARTUP_TEXT)).toBeNull();
});

test("a signed-out Driver launch renders the login screen in place (no reload, no card)", async () => {
  startAs("driver", "/driver");
  mockHasRestorable.mockResolvedValue(false);

  render(<App />);

  expect(await screen.findByTestId("login-screen")).toBeInTheDocument();
  expect(screen.queryByText(FORBIDDEN_STARTUP_TEXT)).toBeNull();
  expect(mockRestoreAuthSession).not.toHaveBeenCalled();
});

test("a session that cannot be verified shows the retry screen, never a dashboard", async () => {
  startAs("driver", "/driver");
  localStorage.setItem("user", JSON.stringify(DRIVER_USER));
  mockHasRestorable.mockResolvedValue(true);
  mockRestoreAuthSession.mockResolvedValue({
    authenticated: false,
    reason: "network",
    retryable: true,
  });

  render(<App />);

  expect(await screen.findByRole("button", { name: /try again/i })).toBeInTheDocument();
  expect(screen.queryByTestId("driver-dashboard")).toBeNull();
  expect(screen.queryByTestId("login-screen")).toBeNull();
  expect(screen.getByRole("link", { name: /open login/i })).toBeInTheDocument();
});

test("an expired session still lands on the login screen", async () => {
  startAs("rider", "/rider-dashboard");
  mockHasRestorable.mockResolvedValue(true);
  mockRestoreAuthSession.mockResolvedValue({ authenticated: false, reason: "expired" });

  render(<App />);

  expect(await screen.findByTestId("login-screen")).toBeInTheDocument();
  expect(screen.queryByText(FORBIDDEN_STARTUP_TEXT)).toBeNull();
});

test("a store probe that throws does not trap the app (storage unavailable)", async () => {
  startAs("driver", "/driver");
  mockHasRestorable.mockRejectedValue(new Error("SecurityError"));

  render(<App />);

  // The restore rejection must still release the splash onto a usable screen.
  await waitFor(() => expect(screen.queryByText(FORBIDDEN_STARTUP_TEXT)).toBeNull());
  expect(await screen.findByRole("button", { name: /try again/i })).toBeInTheDocument();
});
