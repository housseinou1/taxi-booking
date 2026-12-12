/**
 * Driver Documents Management.
 *
 * Covers the driver-row merge (queue + review state), the KPI derivation, the
 * View Profile → individual profile modal flow with per-document audited
 * controls, and the explicit error state when the backend fails.
 */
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

jest.mock("../layouts/useOperatingCityOptions", () => ({
  useOperatingCityOptions: () => ({ nameFilterOptions: [] }),
}));

jest.mock("./driverAdminApi", () => {
  const actual = jest.requireActual("./driverAdminApi");
  return {
    ...actual,
    getDriverApprovalQueue: jest.fn(),
    getCourierApprovalQueue: jest.fn(),
    getDriverDirectory: jest.fn(),
    approveDriverDocument: jest.fn(),
    rejectDriverDocument: jest.fn(),
    requestDriverDocumentReplacement: jest.fn(),
    requestDriverDocumentInfo: jest.fn(),
  };
});

import React from "react";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";

import DriverDocumentsPage, {
  buildDocumentRows,
  computeDocumentKpis,
} from "./DriverDocumentsPage";
import {
  approveDriverDocument,
  getCourierApprovalQueue,
  getDriverApprovalQueue,
  getDriverDirectory,
  rejectDriverDocument,
  requestDriverDocumentReplacement,
} from "./driverAdminApi";

const QUEUE = [
  {
    id: 1,
    profile_id: 10,
    full_name: "Awa Diallo",
    email: "awa@example.com",
    phone_number: "22001122",
    city_name: "Nouakchott",
    car_type: "Taxi",
    status: "pending",
    date_joined: "2026-01-01T00:00:00Z",
    documents: [
      {
        id: 77,
        document_type: "license",
        document_type_display: "License",
        file_url: "/media/license.pdf",
        status: "pending_review",
        rejection_reason: "",
        expires_at: null,
      },
    ],
    approval_history: [
      { action: "submitted", admin_name: "system", reason: "", timestamp: "2026-01-02T00:00:00Z" },
    ],
  },
];

const DIRECTORY = [
  {
    id: 10,
    user_id: 1,
    driver_name: "Awa Diallo",
    city_name: "Nouakchott",
    status: "pending",
    all_required_documents_uploaded: false,
    documents_under_review: true,
    missing_document_types: ["insurance"],
    expired_document_types: ["license"],
    expiring_soon_documents: [],
    documents_alert_level: "error",
  },
];

beforeEach(() => {
  jest.clearAllMocks();
  getDriverApprovalQueue.mockResolvedValue(QUEUE);
  getCourierApprovalQueue.mockResolvedValue([]);
  getDriverDirectory.mockResolvedValue(DIRECTORY);
  approveDriverDocument.mockResolvedValue({ message: "Document approved." });
  rejectDriverDocument.mockResolvedValue({ message: "Document rejected." });
  requestDriverDocumentReplacement.mockResolvedValue({ message: "Replacement requested." });
});

describe("buildDocumentRows", () => {
  it("creates one row per driver carrying the document list and summary", () => {
    const rows = buildDocumentRows(QUEUE, DIRECTORY);
    expect(rows).toHaveLength(1);
    const row = rows[0];
    expect(row.driver_name).toBe("Awa Diallo");
    expect(row.city).toBe("Nouakchott");
    expect(row.driver_id).toBe(10);
    expect(row.documents).toHaveLength(1);
    expect(row.documents[0].id).toBe(77);
    expect(row.documents_pending).toBe(1);
    expect(row.doc_summary_text).toMatch(/1 pending/);
  });

  it("counts backend-reported missing document types in the summary", () => {
    const rows = buildDocumentRows(QUEUE, DIRECTORY);
    // 1 uploaded doc + 1 missing required type (insurance) = 2 total tracked.
    expect(rows[0].documents_total).toBe(2);
    expect(rows[0].documents_missing).toBe(1);
  });

  it("still emits a driver row when the queue lists the driver with no documents", () => {
    const rows = buildDocumentRows(
      [{ id: 2, profile_id: 20, full_name: "No Docs", documents: [] }],
      [{ id: 20, user_id: 2, missing_document_types: [] }]
    );
    expect(rows).toHaveLength(1);
    expect(rows[0].doc_summary_text).toBe("No documents");
    expect(rows[0].documents_total).toBe(0);
  });
});

describe("computeDocumentKpis", () => {
  it("derives every KPI from backend review state", () => {
    const rows = buildDocumentRows(QUEUE, DIRECTORY);
    const kpis = computeDocumentKpis(DIRECTORY, rows);
    expect(kpis.totalDrivers).toBe(1);
    expect(kpis.awaitingApproval).toBe(1);
    expect(kpis.expiredDrivers).toBe(1);
    expect(kpis.missingDrivers).toBe(1);
    expect(kpis.expiringSoon).toBe(0);
    expect(kpis.verifiedDrivers).toBe(0);
  });

  it("reports zeros for an empty fleet rather than throwing", () => {
    expect(computeDocumentKpis([], [])).toEqual({
      totalDrivers: 0,
      verifiedDrivers: 0,
      awaitingApproval: 0,
      rejectedDrivers: 0,
      expiredDrivers: 0,
      expiringSoon: 0,
      missingDrivers: 0,
    });
  });
});

describe("DriverDocumentsPage", () => {
  it("renders the register with real backend rows", async () => {
    render(<DriverDocumentsPage mode="documents" />);
    expect(await screen.findByRole("button", { name: "Refresh" })).toBeInTheDocument();
    expect(await screen.findAllByText("Awa Diallo")).not.toHaveLength(0);
    expect(screen.getByText("Missing required documents")).toBeInTheDocument();
    expect(screen.getByText(/1 pending/)).toBeInTheDocument();
  });

  it("opens the individual profile modal and approves a document through the audited endpoint", async () => {
    render(<DriverDocumentsPage mode="documents" />);
    fireEvent.click(await screen.findByRole("button", { name: "View Profile" }));
    await screen.findByText("Profile: Awa Diallo");

    fireEvent.click(screen.getByRole("button", { name: "Approve" }));
    await waitFor(() => expect(approveDriverDocument).toHaveBeenCalledWith(77));
  });

  it("requires a reason before rejecting, then posts it", async () => {
    render(<DriverDocumentsPage mode="documents" />);
    fireEvent.click(await screen.findByRole("button", { name: "View Profile" }));
    await screen.findByText("Profile: Awa Diallo");

    fireEvent.click(screen.getByRole("button", { name: "Reject" }));
    const confirm = screen.getByRole("button", { name: "Confirm rejection" });
    expect(confirm).toBeDisabled();
    expect(rejectDriverDocument).not.toHaveBeenCalled();

    fireEvent.change(screen.getByRole("textbox"), {
      target: { value: "Expired licence" },
    });
    expect(confirm).not.toBeDisabled();
    fireEvent.click(confirm);
    await waitFor(() =>
      expect(rejectDriverDocument).toHaveBeenCalledWith(77, "Expired licence")
    );
  });

  it("requests a resubmission with a required reason", async () => {
    render(<DriverDocumentsPage mode="documents" />);
    fireEvent.click(await screen.findByRole("button", { name: "View Profile" }));
    await screen.findByText("Profile: Awa Diallo");

    fireEvent.click(screen.getByRole("button", { name: "Request resubmission" }));
    const reasonBox = screen.getByText(/What must be replaced/).closest(".doc-review-card__reason");
    const confirm = within(reasonBox).getByRole("button", { name: "Request resubmission" });
    expect(confirm).toBeDisabled();
    expect(requestDriverDocumentReplacement).not.toHaveBeenCalled();

    fireEvent.change(screen.getByRole("textbox"), {
      target: { value: "Retake in daylight" },
    });
    expect(confirm).not.toBeDisabled();
    fireEvent.click(confirm);
    await waitFor(() =>
      expect(requestDriverDocumentReplacement).toHaveBeenCalledWith(77, "Retake in daylight")
    );
  });

  it("surfaces a backend failure instead of rendering a fake success", async () => {
    getDriverApprovalQueue.mockRejectedValue(new Error("Request failed (HTTP 500)."));
    render(<DriverDocumentsPage mode="documents" />);
    expect(
      await screen.findByText(/Document queue: Request failed \(HTTP 500\)\./)
    ).toBeInTheDocument();
  });

  it("shows only undecided drivers in verification mode", async () => {
    getDriverDirectory.mockResolvedValue([{ ...DIRECTORY[0], missing_document_types: [] }]);
    getDriverApprovalQueue.mockResolvedValue([
      { ...QUEUE[0], status: "approved", documents: [{ ...QUEUE[0].documents[0], status: "approved" }] },
    ]);
    render(<DriverDocumentsPage mode="verification" />);
    expect(await screen.findByText("Every approval and rejection is audited.")).toBeInTheDocument();
    await waitFor(() =>
      expect(screen.getByText("No drivers are waiting for document review.")).toBeInTheDocument()
    );
  });

  it("includes courier documents, which are excluded from the driver queue", async () => {
    getCourierApprovalQueue.mockResolvedValue([
      {
        id: 9,
        profile_id: 20,
        full_name: "Sy Aboubacri",
        phone_number: "22334455",
        documents: [
          {
            id: 58,
            document_type: "plate_number_photo",
            document_type_display: "Plate Number Photo",
            file_url: "/media/driver/documents/plate.jpg?e=1&s=sig",
            status: "rejected",
            rejection_reason: "Plate is unreadable",
            reviewed_by: "Housseinou Sakho",
            reviewed_at: "2026-10-02T10:05:00Z",
            expires_at: null,
          },
        ],
        approval_history: [],
      },
    ]);
    render(<DriverDocumentsPage mode="documents" />);
    const courierName = await screen.findAllByText("Sy Aboubacri");
    expect(courierName.length).toBeGreaterThan(0);
    // The rejected document stays visible inside the individual profile for audit.
    const courierRow = courierName[0].closest("tr");
    fireEvent.click(within(courierRow).getByRole("button", { name: "View Profile" }));
    expect(await screen.findByText("Plate Number Photo")).toBeInTheDocument();
    expect(screen.getByText(/Housseinou Sakho/)).toBeInTheDocument();
  });
});
