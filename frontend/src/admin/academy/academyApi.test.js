/*
 * Regression tests for the production crash:
 *   "Something went wrong - h.forEach is not a function" on /admin/academy
 *
 * Root cause: nginx never proxied /academy/ to Django, so every Academy API
 * call resolved with the SPA's index.html (HTTP 200). Axios handed that HTML
 * string to the component, which stored it in state and crashed calling
 * .forEach on it.
 *
 * These tests pin the boundary contract:
 *  - HTML / non-JSON payloads throw a descriptive error (never flow into state)
 *  - wrapped list shapes ({results:[...]}, {items:[...]}) are normalised
 *  - null/malformed payloads degrade to safe empty values
 */

jest.mock("../../auth/authenticatedApi", () => ({
  __esModule: true,
  default: { get: jest.fn(), post: jest.fn(), patch: jest.fn(), delete: jest.fn() },
}));

import authenticatedApi from "../../auth/authenticatedApi";
import {
  fetchMyEnrollments,
  fetchLearningDashboard,
  fetchAdminCourses,
} from "./academyApi";

const SPA_HTML =
  '<!doctype html><html lang="en"><head><title>YALA</title></head><body></body></html>';

beforeEach(() => jest.clearAllMocks());

describe("requireJsonPayload - SPA fallback guard", () => {
  it("rejects with a descriptive error when the API returns index.html", async () => {
    authenticatedApi.get.mockResolvedValue({
      data: SPA_HTML,
      headers: { "content-type": "text/html" },
    });
    await expect(fetchMyEnrollments()).rejects.toThrow(/non-JSON/i);
  });

  it("rejects on an HTML string body even without an html content-type", async () => {
    authenticatedApi.get.mockResolvedValue({ data: SPA_HTML, headers: {} });
    await expect(fetchLearningDashboard()).rejects.toThrow(/non-JSON/i);
  });

  it("rejects on uppercase HTML doctype variants", async () => {
    authenticatedApi.get.mockResolvedValue({
      data: "  <!DOCTYPE HTML><html></html>",
      headers: {},
    });
    await expect(fetchAdminCourses()).rejects.toThrow(/non-JSON/i);
  });
});

describe("toArray normalisation", () => {
  it("unwraps {results:[...]} payloads", async () => {
    authenticatedApi.get.mockResolvedValue({ data: { results: [{ id: 1 }] }, headers: {} });
    await expect(fetchMyEnrollments()).resolves.toEqual([{ id: 1 }]);
  });

  it("returns [] for null payloads", async () => {
    authenticatedApi.get.mockResolvedValue({ data: null, headers: {} });
    await expect(fetchMyEnrollments()).resolves.toEqual([]);
  });

  it("returns [] for object payloads without a list key", async () => {
    authenticatedApi.get.mockResolvedValue({ data: { detail: "nope" }, headers: {} });
    await expect(fetchMyEnrollments()).resolves.toEqual([]);
  });

  it("passes bare arrays through unchanged", async () => {
    authenticatedApi.get.mockResolvedValue({ data: [{ id: 7 }], headers: {} });
    await expect(fetchMyEnrollments()).resolves.toEqual([{ id: 7 }]);
  });
});

describe("toObject normalisation", () => {
  it("returns the object for valid dashboard payloads", async () => {
    authenticatedApi.get.mockResolvedValue({ data: { assigned_courses: 3 }, headers: {} });
    await expect(fetchLearningDashboard()).resolves.toEqual({ assigned_courses: 3 });
  });
});
