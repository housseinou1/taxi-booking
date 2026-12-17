import React from "react";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";

import { HrPayrollPage, HrRecordsPage, HrRecruitmentPage } from "../HrSections";
import { hrText } from "../hrCopy";
import * as api from "../employeesApi";

const mockPerms = { current: null };

jest.mock("../../layouts/AdminShell", () => ({
  AdminShellPage: ({ title, children }) => (
    <main>
      <h1>{title}</h1>
      {children}
    </main>
  ),
}));

jest.mock("../../components/library", () => ({
  useToast: () => ({ push: jest.fn() }),
}));

jest.mock("../../permissions/PermissionContext", () => ({
  usePermissions: () => ({ permissions: mockPerms.current }),
}));

jest.mock("../../../config/backendFeatureGates", () => ({
  idCardAdminUiEnabled: () => true,
}));

jest.mock("../employeesApi", () => ({
  ...jest.requireActual("../employeesApi"),
  fetchCandidates: jest.fn(),
  fetchInterviews: jest.fn(),
  fetchOnboarding: jest.fn(),
  fetchEmployees: jest.fn(),
  fetchContracts: jest.fn(),
  fetchDocuments: jest.fn(),
  fetchCardRegister: jest.fn(),
  fetchBulkCardsPdf: jest.fn(),
  verifyCardValue: jest.fn(),
  fetchPayrollPeriods: jest.fn(),
  approvePayrollPeriod: jest.fn(),
  rejectPayrollPeriod: jest.fn(),
  submitPayrollPeriod: jest.fn(),
  recordPayrollPayment: jest.fn(),
}));

const HR_STAFF = { role: "hr", modules: ["employees"], actions: { "employees.manage_cards": false, "employees.administer": false } };
const HR_MANAGER = { role: "hr_manager", modules: ["employees"], actions: { "employees.manage_cards": true, "employees.administer": false } };
const CEO = { role: "ceo", modules: ["employees"], actions: { "employees.manage_cards": true, "employees.administer": true } };

const en = (key) => hrText("en", key);
const setUrl = (path) => window.history.replaceState({}, "", path);
const blobError = (status, body) => ({
  response: { status, data: new Blob([JSON.stringify(body)], { type: "application/json" }) },
});

const CARDS = [
  { id: 1, card_number: "YC-0001", employee_number: "E-1", employee_name: "Aminetou Sall", department: "Operations", status: "valid", printable: true, expires_at: "2027-12-01" },
  { id: 2, card_number: "YC-0002", employee_number: "E-2", employee_name: "Cheikh Ba", department: "Finance", status: "valid", printable: true, expires_at: "2027-12-01" },
];

beforeEach(() => {
  mockPerms.current = HR_MANAGER;
  window.open = jest.fn();
  window.URL.createObjectURL = jest.fn(() => "blob:pdf");
  window.URL.revokeObjectURL = jest.fn();
  api.fetchCandidates.mockImplementation(() => Promise.resolve({ data: { results: [], counts: {} } }));
  api.fetchInterviews.mockImplementation(() => Promise.resolve({ data: { results: [] } }));
  api.fetchOnboarding.mockImplementation(() => Promise.resolve({ data: { results: [] } }));
  api.fetchEmployees.mockImplementation(() => Promise.resolve({ data: { count: 0, next: null, results: [] } }));
  api.fetchContracts.mockImplementation(() => Promise.resolve({ data: [] }));
  api.fetchDocuments.mockImplementation(() => Promise.resolve({ data: [] }));
  api.fetchCardRegister.mockImplementation(() => Promise.resolve({ data: { count: CARDS.length, results: CARDS } }));
  api.fetchPayrollPeriods.mockImplementation(() => Promise.resolve({ data: [] }));
  api.approvePayrollPeriod.mockImplementation(() => Promise.resolve({ data: {} }));
  api.rejectPayrollPeriod.mockImplementation(() => Promise.resolve({ data: {} }));
  api.submitPayrollPeriod.mockImplementation(() => Promise.resolve({ data: {} }));
  api.recordPayrollPayment.mockImplementation(() => Promise.resolve({ data: {} }));
  setUrl("/");
});

afterEach(() => {
  window.localStorage.removeItem("yala-admin-hr-lang");
  setUrl("/");
});

describe("Employee Records & Identification — bulk printing", () => {
  async function openBulk() {
    setUrl("/admin/hr/records?tab=cardprint");
    render(<HrRecordsPage />);
    await screen.findByText("YC-0001");
  }

  test("only cards the server marks printable are listed, and nothing is selected by default", async () => {
    api.fetchCardRegister.mockImplementation(() =>
      Promise.resolve({ data: { count: 3, results: [...CARDS, { ...CARDS[0], id: 3, card_number: "YC-0003", printable: false }] } })
    );
    await openBulk();
    expect(screen.queryByText("YC-0003")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: en("printSelected") })).toBeDisabled();
    expect(screen.getByRole("button", { name: en("downloadSelected") })).toBeDisabled();
  });

  test("sends exactly the selected cards and opens the PDF for printing", async () => {
    api.fetchBulkCardsPdf.mockImplementation(() => Promise.resolve({ data: new Blob(["%PDF"]) }));
    await openBulk();
    fireEvent.click(screen.getByRole("checkbox", { name: `${en("selectCard")} YC-0002` }));
    fireEvent.click(screen.getByRole("button", { name: en("printSelected") }));
    await waitFor(() => expect(api.fetchBulkCardsPdf).toHaveBeenCalledWith([2]));
    await waitFor(() => expect(window.open).toHaveBeenCalled());
    expect(await screen.findByText(en("bulkDone"))).toBeInTheDocument();
  });

  test("a missing CEO signature is explained and nothing is opened", async () => {
    api.fetchBulkCardsPdf.mockImplementation(() => Promise.reject(blobError(409, { code: "ceo_signature_required" })));
    await openBulk();
    fireEvent.click(screen.getByRole("checkbox", { name: `${en("selectCard")} YC-0001` }));
    fireEvent.click(screen.getByRole("button", { name: en("printSelected") }));
    expect(await screen.findByText(en("ceoSignatureRequired"))).toBeInTheDocument();
    expect(window.open).not.toHaveBeenCalled();
  });

  test("cards that cannot be printed are named with the reason and the whole batch is refused", async () => {
    api.fetchBulkCardsPdf.mockImplementation(() =>
      Promise.reject(blobError(409, { code: "cards_not_printable", blocked: [{ card_number: "YC-0001", reason: "no_photo" }] }))
    );
    await openBulk();
    fireEvent.click(screen.getByRole("checkbox", { name: `${en("selectCard")} YC-0001` }));
    fireEvent.click(screen.getByRole("button", { name: en("downloadSelected") }));
    expect(await screen.findByText(en("cardsNotPrintable"))).toBeInTheDocument();
    expect(screen.getByText(`YC-0001: ${en("blockNoPhoto")}`)).toBeInTheDocument();
    expect(window.open).not.toHaveBeenCalled();
  });

  test("HR staff can see the list but cannot print", async () => {
    mockPerms.current = HR_STAFF;
    await openBulk();
    expect(screen.getByText(en("hrManagerOnly"))).toBeInTheDocument();
    fireEvent.click(screen.getByRole("checkbox", { name: `${en("selectCard")} YC-0001` }));
    expect(screen.getByRole("button", { name: en("printSelected") })).toBeDisabled();
  });
});

describe("Employee Records & Identification — verification", () => {
  async function verify(value, response) {
    api.verifyCardValue.mockImplementation(() => Promise.resolve({ data: response }));
    setUrl("/admin/hr/records?tab=cardverify");
    render(<HrRecordsPage />);
    fireEvent.change(await screen.findByLabelText(en("verifyInput")), { target: { value } });
    fireEvent.click(screen.getByRole("button", { name: en("verify") }));
  }

  test("a valid card shows the holder and the card state", async () => {
    await verify(" YC-0001 ", {
      found: true, result: "valid", is_valid: true, card_number: "YC-0001", employee_number: "E-1",
      employee_name: "Aminetou Sall", department: "Operations", job_title: "Dispatcher", expires_at: "2027-12-01",
    });
    expect(await screen.findByText(en("cardIsValid"))).toBeInTheDocument();
    expect(screen.getByText("Aminetou Sall")).toBeInTheDocument();
    expect(api.verifyCardValue).toHaveBeenCalledWith("YC-0001");
  });

  test("a suspended card is reported as suspended, never as valid", async () => {
    await verify("YC-0002", {
      found: true, result: "suspended", is_valid: false, card_number: "YC-0002", employee_number: "E-2",
      employee_name: "Cheikh Ba", department: "", job_title: "", expires_at: "2027-12-01",
    });
    expect(await screen.findByText(en("cardStatus_suspended"))).toBeInTheDocument();
    expect(screen.queryByText(en("cardIsValid"))).not.toBeInTheDocument();
  });

  test("an unknown value is reported as not found", async () => {
    await verify("nope", { found: false, result: "unknown" });
    expect(await screen.findByText(en("cardNotFound"))).toBeInTheDocument();
  });
});

describe("Payroll Management — approvals", () => {
  const pending = {
    id: 7, label: "December 2026", status: "pending_ceo", decision_note: "",
    entries: [{ employee_number: "E-1", employee_name: "Aminetou Sall", gross_salary_mru: "1000", net_salary_mru: "900" }],
  };
  const open = {
    id: 8, label: "January 2027", status: "open", decision_note: "",
    entries: [{ employee_number: "E-1", gross_salary_mru: "1000", net_salary_mru: "900" }],
  };

  async function openApprovals(periods) {
    api.fetchPayrollPeriods.mockImplementation(() => Promise.resolve({ data: periods }));
    setUrl("/admin/hr/payroll?tab=approvals");
    render(<HrPayrollPage />);
    await screen.findByText(en("awaitingCeo"));
  }

  test("an HR manager submits a period but cannot approve it", async () => {
    mockPerms.current = HR_MANAGER;
    await openApprovals([open, pending]);
    fireEvent.click(screen.getByRole("button", { name: en("submitToCeo") }));
    await waitFor(() => expect(api.submitPayrollPeriod).toHaveBeenCalledWith(8));
    expect(screen.queryByRole("button", { name: en("ceoApprove") })).not.toBeInTheDocument();
    expect(screen.getAllByText(en("ceoOnlyNote")).length).toBeGreaterThan(0);
  });

  test("only the CEO sees approve and return, and a return carries the written reason", async () => {
    mockPerms.current = CEO;
    await openApprovals([pending]);
    fireEvent.change(screen.getByLabelText(en("decisionNote")), { target: { value: "Check overtime" } });
    fireEvent.click(screen.getByRole("button", { name: en("returnToHr") }));
    await waitFor(() => expect(api.rejectPayrollPeriod).toHaveBeenCalledWith(7, "Check overtime"));
    fireEvent.click(screen.getByRole("button", { name: en("ceoApprove") }));
    await waitFor(() => expect(api.approvePayrollPeriod).toHaveBeenCalledWith(7));
  });

  test("an approved period shows payments as not paid to HR and recordable by the CEO", async () => {
    const approved = { ...pending, id: 9, status: "ceo_approved" };
    mockPerms.current = HR_MANAGER;
    await openApprovals([approved]);
    expect(screen.getByText(en("notPaid"))).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: en("recordPayment") })).not.toBeInTheDocument();
  });

  test("the page states plainly that no money is sent from the system", async () => {
    await openApprovals([]);
    expect(screen.getByText(en("noPayment"))).toBeInTheDocument();
  });
});

describe("Recruitment & Onboarding", () => {
  test("the five steps are one page with the CEO decision step before onboarding", async () => {
    setUrl("/admin/hr/recruitment");
    render(<HrRecruitmentPage />);
    const labels = ["tabApplications", "tabVerification", "tabInterviews", "tabCeo", "tabOnboarding"].map(en);
    await waitFor(() => labels.forEach((label) => expect(screen.getAllByText(label).length).toBeGreaterThan(0)));
    const tabs = within(document.querySelector(".yala-hr__tabs")).getAllByRole("button").map((b) => b.textContent);
    labels.forEach((label, index) => expect(tabs[index]).toContain(label));
  });

  test("applications come from the server and the table is searchable", async () => {
    api.fetchCandidates.mockImplementation(() =>
      Promise.resolve({
        data: {
          results: [
            { id: 1, reference: "CAN-1", full_name: "Fatimetou Mint Ahmed", position: "Driver", department: "Operations", stage: "applied", phone: "", email: "" },
            { id: 2, reference: "CAN-2", full_name: "Sidi Ould Brahim", position: "Accountant", department: "Finance", stage: "applied", phone: "", email: "" },
          ],
          counts: { applied: 2 },
        },
      })
    );
    setUrl("/admin/hr/recruitment");
    render(<HrRecruitmentPage />);
    await screen.findByText("Fatimetou Mint Ahmed");
    fireEvent.change(screen.getAllByRole("searchbox")[0], { target: { value: "accountant" } });
    expect(screen.queryByText("Fatimetou Mint Ahmed")).not.toBeInTheDocument();
    expect(screen.getByText("Sidi Ould Brahim")).toBeInTheDocument();
  });
});

describe.each([
  ["Recruitment & Onboarding", HrRecruitmentPage, "/admin/hr/recruitment"],
  ["Employee Records & Identification", HrRecordsPage, "/admin/hr/records"],
  ["Payroll Management", HrPayrollPage, "/admin/hr/payroll"],
])("%s in Arabic", (_name, Page, path) => {
  test("is right-to-left and fully Arabic", async () => {
    window.localStorage.setItem("yala-admin-hr-lang", "ar");
    setUrl(path);
    render(<Page />);
    await waitFor(() => expect(document.querySelector(".yala-hr")).toHaveAttribute("dir", "rtl"));
    const title = screen.getByRole("heading", { level: 1 });
    expect(title.textContent).toMatch(/[\u0600-\u06FF]/);
    const tabs = within(document.querySelector(".yala-hr__tabs")).getAllByRole("button");
    tabs.forEach((tab) => expect(tab.textContent).toMatch(/[\u0600-\u06FF]/));
  });
});
