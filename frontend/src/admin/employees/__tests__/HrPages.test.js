import React from "react";
import { render, screen, waitFor } from "@testing-library/react";

import {
  HrContractsPage,
  HrDashboardPage,
  HrDepartmentsPage,
  HrDocumentsPage,
  HrLeavePage,
  HrPayrollPage,
  HrPerformancePage,
  HrRecruitmentPage,
  HrReportsPage,
} from "../HrPages";
import { hrText } from "../hrCopy";
import * as employeesApi from "../employeesApi";
import * as attendanceApi from "../attendanceApi";

jest.mock("../../layouts/AdminShell", () => ({
  AdminShellPage: ({ title, children }) => (
    <main>
      <h1>{title}</h1>
      {children}
    </main>
  ),
}));

jest.mock("../../permissions/PermissionContext", () => ({
  usePermissions: () => ({
    permissions: { role: "administrator", modules: ["employees"], actions: {}, feature_flags: {} },
    canView: () => true,
    canAction: () => true,
    canApprove: () => true,
    canExport: () => true,
  }),
}));

// CRA resets mock implementations between tests, so defaults are set in beforeEach.
jest.mock("../employeesApi", () => ({
  ...jest.requireActual("../employeesApi"),
  fetchContracts: jest.fn(),
  fetchDepartments: jest.fn(),
  fetchDocuments: jest.fn(),
  fetchPayrollPeriods: jest.fn(),
  fetchEmployees: jest.fn(),
  fetchIdCardDashboard: jest.fn(),
}));

jest.mock("../attendanceApi", () => ({
  ...jest.requireActual("../attendanceApi"),
  fetchDashboard: jest.fn(),
  fetchLeave: jest.fn(),
}));
jest.mock("../HrManagementCenter", () => () => <div data-testid="hr-center" />);
jest.mock("../EmployeeRecognitionCenter", () => () => <div data-testid="recognition" />);

const PAGES = [
  ["hr-dashboard", HrDashboardPage],
  ["hr-departments", HrDepartmentsPage],
  ["hr-contracts", HrContractsPage],
  ["hr-documents", HrDocumentsPage],
  ["hr-payroll", HrPayrollPage],
  ["hr-recruitment", HrRecruitmentPage],
  ["hr-leave", HrLeavePage],
  ["hr-performance", HrPerformancePage],
  ["hr-reports", HrReportsPage],
];

describe.each(["en", "fr", "ar"])("HR pages in %s", (lang) => {
  beforeEach(() => {
    const empty = () => Promise.resolve({ data: [] });
    employeesApi.fetchContracts.mockImplementation(empty);
    employeesApi.fetchDepartments.mockImplementation(empty);
    employeesApi.fetchDocuments.mockImplementation(empty);
    employeesApi.fetchPayrollPeriods.mockImplementation(empty);
    employeesApi.fetchEmployees.mockImplementation(() =>
      Promise.resolve({ data: { count: 0, next: null, results: [] } })
    );
    employeesApi.fetchIdCardDashboard.mockImplementation(() => Promise.resolve({ data: {} }));
    attendanceApi.fetchDashboard.mockImplementation(() => Promise.resolve({ data: {} }));
    attendanceApi.fetchLeave.mockImplementation(empty);
    window.localStorage.setItem("yala-admin-hr-lang", lang);
  });
  afterEach(() => window.localStorage.removeItem("yala-admin-hr-lang"));

  test.each(PAGES)("%s renders with its own title", async (id, Page) => {
    render(<Page />);
    const title = hrText(lang, id);
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(title);
    // Let the page's data requests settle.
    await waitFor(() => expect(screen.queryByText(hrText(lang, "loading"))).not.toBeInTheDocument());
  });
});

test("each HR page has a different title", () => {
  const titles = PAGES.map(([id]) => hrText("en", id));
  expect(new Set(titles).size).toBe(titles.length);
});
