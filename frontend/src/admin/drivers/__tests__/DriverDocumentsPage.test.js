import React from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { I18nextProvider } from "react-i18next";

import i18n from "../../../i18n";
import DriverDocumentsPage from "../DriverDocumentsPage";
import { getAllDriverDocumentRegister, getDriverDocumentProfile } from "../driverAdminApi";

jest.mock("../driverAdminApi", () => {
  const actual = jest.requireActual("../driverAdminApi");
  return {
    ...actual,
    getAllDriverDocumentRegister: jest.fn(),
    getDriverDocumentProfile: jest.fn(),
    requestDriverDocumentAccess: jest.fn(),
    fetchDriverDocumentBlob: jest.fn(() => Promise.resolve(new Blob(["png"], { type: "image/png" }))),
    approveDriverDocument: jest.fn(),
    rejectDriverDocument: jest.fn(),
    requestDriverDocumentReplacement: jest.fn(),
    requestDriverDocumentInfo: jest.fn(),
    getDocumentHistory: jest.fn(),
  };
});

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

const ROW = {
  driver_id: 20,
  identification_number: "MR20",
  full_name: "Aissata Kelly",
  phone_number: "+22240000020",
  city: "Nouakchott",
  vehicle_category: "Gold",
  required_documents: 7,
  uploaded_documents: 2,
  required_document_types: ["national_id", "plate_number_photo"],
  uploaded_document_types: ["national_id", "plate_number_photo"],
  verification_status: "awaiting_verification",
  expiration_status: "valid",
  last_updated: "2026-11-16T09:00:00Z",
  registered_at: "2026-01-01T00:00:00Z",
  flags: {
    documents_verified: false,
    awaiting_verification: true,
    rejected_documents: false,
    expired_documents: false,
    expiring_within_30_days: false,
    missing_required_documents: false,
  },
};

beforeEach(() => {
  jest.clearAllMocks();
  getAllDriverDocumentRegister.mockResolvedValue({
    statistics: {
      registered_drivers: 1,
      documents_verified: 0,
      awaiting_verification: 1,
      rejected_documents: 0,
      expired_documents: 0,
      expiring_within_30_days: 0,
      missing_required_documents: 0,
    },
    results: [ROW],
    cities: ["Nouakchott", "Toulel"],
    categories: ["Gold"],
    document_types: [],
  });
  getDriverDocumentProfile.mockResolvedValue({
    driver: ROW,
    documents: [
      {
        id: 52,
        document_type: "national_id",
        document_type_display: "National ID",
        file_url: "/media/signed/doc52",
        status: "pending_review",
        display_status: "pending_review",
        is_uploaded: true,
      },
      {
        id: 58,
        document_type: "plate_number_photo",
        document_type_display: "License Plate Photograph",
        file_url: "/media/signed/doc58",
        status: "approved",
        display_status: "approved",
        is_uploaded: true,
        reviewed_by: "Sakho Admin",
        reviewed_at: "2026-11-16T09:00:00Z",
      },
    ],
  });
});

test("register row opens the individual profile with document controls", async () => {
  render(
    <I18nextProvider i18n={i18n}>
      <DriverDocumentsPage />
    </I18nextProvider>
  );

  fireEvent.click(await screen.findByRole("button", { name: "Aissata Kelly" }));
  expect(await screen.findByText(/Driver document profile: Aissata Kelly/)).toBeInTheDocument();
  expect(await screen.findByText("National identity card")).toBeInTheDocument();
  expect(screen.getByText("Plate number photograph")).toBeInTheDocument();
  expect(screen.getAllByRole("button", { name: "View" }).length).toBe(2);
  expect(screen.getAllByRole("button", { name: "Download" }).length).toBe(2);
  expect(screen.getAllByRole("button", { name: "Approve" }).length).toBe(2);
});

test("document controls are status-aware (approved doc cannot be re-approved)", async () => {
  render(
    <I18nextProvider i18n={i18n}>
      <DriverDocumentsPage />
    </I18nextProvider>
  );

  fireEvent.click(await screen.findByRole("button", { name: "Aissata Kelly" }));
  await screen.findByText("Plate number photograph");

  const approvedCard = screen.getByText("Plate number photograph").closest(".doc-review-card");
  const pendingCard = screen.getByText("National identity card").closest(".doc-review-card");
  const approvedApprove = [...approvedCard.querySelectorAll("button")].find(
    (button) => button.textContent === "Approve"
  );
  const pendingApprove = [...pendingCard.querySelectorAll("button")].find(
    (button) => button.textContent === "Approve"
  );
  expect(approvedApprove).toBeDisabled();
  expect(pendingApprove).not.toBeDisabled();
  expect(approvedCard.textContent).toMatch(/Sakho Admin/);
});
