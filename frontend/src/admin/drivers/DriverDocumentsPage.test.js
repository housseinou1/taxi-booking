jest.mock("../permissions/PermissionContext", () => ({
  usePermissions: () => ({
    canView: () => true,
    canAction: () => true,
    canApprove: () => true,
    canExport: () => true,
  }),
  useOptionalPermissions: () => ({
    permissions: { role: "ceo", elevated: true, national_city_access: true },
  }),
}));

jest.mock("./driverAdminApi", () => {
  const actual = jest.requireActual("./driverAdminApi");
  return {
    ...actual,
    getAllDriverDocumentRegister: jest.fn(),
    getDriverDocumentProfile: jest.fn(),
    requestDriverDocumentAccess: jest.fn(),
    approveDriverDocument: jest.fn(),
    rejectDriverDocument: jest.fn(),
    requestDriverDocumentReplacement: jest.fn(),
    requestDriverDocumentInfo: jest.fn(),
    getDocumentHistory: jest.fn(),
    exportDriverDocumentRegister: jest.fn(),
  };
});

import React from "react";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { I18nextProvider } from "react-i18next";

import i18n from "../../i18n";
import DriverDocumentsPage, { computeDocumentKpis } from "./DriverDocumentsPage";
import {
  approveDriverDocument,
  getAllDriverDocumentRegister,
  getDriverDocumentProfile,
  rejectDriverDocument,
  requestDriverDocumentReplacement,
} from "./driverAdminApi";

const REGISTER_ROW = {
  driver_id: 10,
  identification_number: "MR123456",
  full_name: "Awa Diallo",
  phone_number: "22001122",
  city: "Nouakchott",
  vehicle_category: "Gold",
  required_documents: 7,
  uploaded_documents: 1,
  required_document_types: ["license", "insurance"],
  uploaded_document_types: ["license"],
  verification_status: "awaiting_verification",
  expiration_status: "none",
  last_updated: "2026-01-02T00:00:00Z",
  registered_at: "2026-01-01T00:00:00Z",
  flags: {
    documents_verified: false,
    awaiting_verification: true,
    rejected_documents: false,
    expired_documents: true,
    expiring_within_30_days: false,
    missing_required_documents: true,
  },
};

const EMPTY_UPLOAD_ROW = {
  ...REGISTER_ROW,
  driver_id: 11,
  identification_number: "MR999",
  full_name: "No Docs Driver",
  phone_number: "33001122",
  city: "Toulel",
  uploaded_documents: 0,
  uploaded_document_types: [],
  verification_status: "missing",
  flags: {
    documents_verified: false,
    awaiting_verification: false,
    rejected_documents: false,
    expired_documents: false,
    expiring_within_30_days: false,
    missing_required_documents: true,
  },
};

const REGISTER_PAYLOAD = {
  statistics: {
    registered_drivers: 2,
    documents_verified: 0,
    awaiting_verification: 1,
    rejected_documents: 0,
    expired_documents: 1,
    expiring_within_30_days: 0,
    missing_required_documents: 2,
    counting_rules: { registered_drivers: "exclusive" },
  },
  results: [REGISTER_ROW, EMPTY_UPLOAD_ROW],
  cities: [
    "Nouakchott",
    "Nouadhibou",
    "Aïoun",
    "Akjoujt",
    "Aleg",
    "Atar",
    "Kaédi",
    "Kiffa",
    "Néma",
    "Rosso",
    "Sélibaby",
    "Tidjikja",
    "Toulel",
    "Zouérat",
  ],
  categories: ["Gold"],
  document_types: [{ value: "license", label: "Driver's license" }],
};

const PROFILE = {
  driver: {
    full_name: "Awa Diallo",
    identification_number: "MR123456",
    phone_number: "22001122",
    city: "Nouakchott",
    vehicle_category: "Gold",
    account_status: "pending",
  },
  documents: [
    {
      id: 77,
      document_type: "license",
      document_type_display: "Driver's license",
      is_uploaded: true,
      status: "pending_review",
      display_status: "pending_review",
      file_url: "/media/signed/license",
      uploaded_at: "2026-01-02T00:00:00Z",
      required: true,
    },
    {
      id: null,
      document_type: "insurance",
      document_type_display: "Vehicle insurance",
      is_uploaded: false,
      status: "missing",
      display_status: "missing",
      required: true,
    },
  ],
};

function renderPage(mode = "documents") {
  return render(
    <I18nextProvider i18n={i18n}>
      <DriverDocumentsPage mode={mode} />
    </I18nextProvider>
  );
}

beforeEach(() => {
  jest.clearAllMocks();
  getAllDriverDocumentRegister.mockResolvedValue(REGISTER_PAYLOAD);
  getDriverDocumentProfile.mockResolvedValue(PROFILE);
  approveDriverDocument.mockResolvedValue({ message: "Document approved." });
  rejectDriverDocument.mockResolvedValue({ message: "Document rejected." });
  requestDriverDocumentReplacement.mockResolvedValue({ message: "Replacement requested." });
});

describe("computeDocumentKpis", () => {
  it("counts overlapping document statuses from backend flags", () => {
    const kpis = computeDocumentKpis(REGISTER_PAYLOAD.results);
    expect(kpis.totalDrivers).toBe(2);
    expect(kpis.awaitingApproval).toBe(1);
    expect(kpis.expiredDrivers).toBe(1);
    expect(kpis.missingDrivers).toBe(2);
    expect(kpis.verifiedDrivers).toBe(0);
  });
});

describe("DriverDocumentsPage", () => {
  it("lists every registered driver, including those without uploads", async () => {
    renderPage();
    expect(await screen.findByText("Awa Diallo")).toBeInTheDocument();
    expect(screen.getByText("No Docs Driver")).toBeInTheDocument();
    expect(screen.getByText("Registered Drivers")).toBeInTheDocument();
    expect(screen.getAllByText("2").length).toBeGreaterThan(0);
    expect(screen.getAllByRole("button", { name: "Refresh" })).toHaveLength(1);
  });

  it("filters the register when a statistics card is selected", async () => {
    renderPage();
    await screen.findByText("Awa Diallo");
    fireEvent.click(screen.getByRole("button", { name: /Awaiting Verification/i }));
    expect(screen.getByText("Awa Diallo")).toBeInTheDocument();
    expect(screen.queryByText("No Docs Driver")).not.toBeInTheDocument();
  });

  it("opens the document profile and verifies only after confirmation", async () => {
    renderPage();
    fireEvent.click(await screen.findByRole("button", { name: "Awa Diallo" }));
    expect(await screen.findByText("Driver's license")).toBeInTheDocument();
    expect(screen.getByText("Vehicle insurance")).toBeInTheDocument();

    const licenseCard = screen.getByText("Driver's license").closest(".doc-review-card");
    fireEvent.click(within(licenseCard).getByRole("button", { name: "Approve" }));
    expect(approveDriverDocument).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Confirm" }));
    await waitFor(() =>
      expect(approveDriverDocument).toHaveBeenCalledWith(77, "Verified by authorized reviewer")
    );
  });

  it("requires a reason before rejecting", async () => {
    renderPage();
    fireEvent.click(await screen.findByRole("button", { name: "Awa Diallo" }));
    await screen.findByText("Driver's license");
    const licenseCard = screen.getByText("Driver's license").closest(".doc-review-card");
    fireEvent.click(within(licenseCard).getByRole("button", { name: "Reject" }));
    const confirm = screen.getByRole("button", { name: "Confirm rejection" });
    expect(confirm).toBeDisabled();
    fireEvent.change(within(licenseCard).getByRole("textbox"), {
      target: { value: "Expired licence" },
    });
    fireEvent.click(confirm);
    await waitFor(() =>
      expect(rejectDriverDocument).toHaveBeenCalledWith(77, "Expired licence")
    );
  });

  it("surfaces a backend failure instead of an empty register", async () => {
    getAllDriverDocumentRegister.mockRejectedValue(new Error("Request failed (HTTP 500)."));
    renderPage();
    expect(await screen.findByText(/Request failed \(HTTP 500\)/)).toBeInTheDocument();
  });
});
