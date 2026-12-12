/**
 * Driver document register → individual profile modal regression tests.
 *
 * Covers the CEO navigation path:
 *   Document register → View Profile → individual profile → Documents →
 *   per-document View / Approve / Reject / Request Info / Request Resubmission /
 *   Download / History controls.
 */
import React from "react";
import { fireEvent, render, screen } from "@testing-library/react";

import DriverDocumentsPage from "../DriverDocumentsPage";
import {
  getCourierApprovalQueue,
  getDriverApprovalQueue,
  getDriverDirectory,
} from "../driverAdminApi";

jest.mock("../driverAdminApi");

jest.mock("../../layouts/useOperatingCityOptions", () => ({
  useOperatingCityOptions: () => ({ nameFilterOptions: [] }),
}));

jest.mock("../../permissions/PermissionContext", () => ({
  PermissionProvider: ({ children }) => children,
  usePermissions: () => ({
    permissions: { role: "ceo", modules: ["drivers"], actions: {}, feature_flags: {} },
    loading: false,
    error: null,
    reloadPermissions: () => {},
    logout: () => {},
    canView: () => true,
    canAction: () => true,
    canApprove: () => true,
    canExport: () => true,
    canAccessCurrentPath: true,
  }),
  useOptionalPermissions: () => ({
    permissions: { role: "ceo", elevated: true, national_city_access: true },
    routeDenial: null,
    sessionWarningOpen: false,
    extendSession: () => {},
  }),
}));

const QUEUE_DRIVER = {
  id: 31,
  profile_id: 20,
  full_name: "Aissata Kelly",
  email: "aissata@yala.test",
  phone_number: "+22240000020",
  city_name: "Nouakchott",
  car_type: "Sedan",
  status: "approved",
  date_joined: "2026-01-01T00:00:00Z",
  documents: [
    {
      id: 52,
      document_type: "national_id",
      document_type_display: "National ID",
      file_url: "/media/signed/doc52",
      status: "pending_review",
      uploaded_at: "2026-11-01T10:00:00Z",
      reviewed_at: null,
      reviewed_by: null,
      rejection_reason: "",
    },
    {
      id: 58,
      document_type: "plate_number_photo",
      document_type_display: "License Plate Photograph",
      file_url: "/media/signed/doc58",
      status: "approved",
      uploaded_at: "2026-11-01T11:00:00Z",
      reviewed_at: "2026-11-16T09:00:00Z",
      reviewed_by: "Sakho Admin",
      rejection_reason: "",
    },
  ],
  approval_history: [],
};

const DIRECTORY_ROW = {
  id: 20,
  user_id: 31,
  driver_name: "Aissata Kelly",
  phone_number: "+22240000020",
  city_name: "Nouakchott",
  all_required_documents_uploaded: true,
  documents_under_review: true,
  missing_document_types: [],
  expired_document_types: [],
  expiring_soon_documents: [],
};

beforeEach(() => {
  jest.clearAllMocks();
  getDriverApprovalQueue.mockResolvedValue({ results: [QUEUE_DRIVER] });
  getCourierApprovalQueue.mockResolvedValue({ results: [] });
  getDriverDirectory.mockResolvedValue({ results: [DIRECTORY_ROW] });
});

test("register row exposes a View Profile action that opens the individual profile", async () => {
  render(<DriverDocumentsPage />);

  const button = await screen.findByRole("button", { name: "View Profile" });
  fireEvent.click(button);

  // The individual profile modal opens with personal information…
  expect(await screen.findByText(/Profile: Aissata Kelly/)).toBeInTheDocument();
  expect(screen.getByText("Personal Information")).toBeInTheDocument();
  expect(screen.getByText("Vehicle Information")).toBeInTheDocument();
  expect(screen.getByText("Documents & Verification")).toBeInTheDocument();

  // …and every document renders its full CEO control set.
  expect(screen.getByText("National ID")).toBeInTheDocument();
  expect(screen.getByText("License Plate Photograph")).toBeInTheDocument();
  expect(screen.getAllByRole("button", { name: "View" }).length).toBe(2);
  expect(screen.getAllByRole("button", { name: "Download" }).length).toBe(2);
  expect(screen.getAllByRole("button", { name: "Approve" }).length).toBe(2);
  expect(screen.getAllByRole("button", { name: "Reject" }).length).toBe(2);
  expect(screen.getAllByRole("button", { name: "History" }).length).toBe(2);
});

test("document controls are status-aware (approved doc cannot be re-approved)", async () => {
  render(<DriverDocumentsPage />);

  fireEvent.click(await screen.findByRole("button", { name: "View Profile" }));
  await screen.findByText("License Plate Photograph");

  const approvedCard = screen
    .getByText("License Plate Photograph")
    .closest(".doc-review-card");
  const pendingCard = screen.getByText("National ID").closest(".doc-review-card");

  const approveButtons = approvedCard.querySelectorAll("button");
  const approvedApprove = [...approveButtons].find((b) => b.textContent === "Approve");
  expect(approvedApprove).toBeDisabled();

  const pendingApprove = [...pendingCard.querySelectorAll("button")].find(
    (b) => b.textContent === "Approve"
  );
  expect(pendingApprove).not.toBeDisabled();

  // Reviewer + review date audit metadata is displayed.
  expect(approvedCard.textContent).toMatch(/Sakho Admin/);
});
