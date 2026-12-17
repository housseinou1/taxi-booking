import React from "react";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";

import EmployeeManagementCenter from "../EmployeeManagementCenter";
import {
  HrAttendanceLeavePage,
  HrDashboardPage,
  HrOrganizationPage,
  HrPayrollPage,
} from "../HrSections";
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

jest.mock("../../components/library", () => ({
  useToast: () => ({ push: jest.fn() }),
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

// Each embedded centre is replaced by a marker so the tests prove which tab shows what.
jest.mock("../HrManagementCenter", () => ({ tabs }) => <div data-testid={`center-${(tabs || []).join("+")}`} />);
jest.mock("../EmployeeRecognitionCenter", () => () => <div data-testid="certificates" />);
jest.mock("../AttendanceManagementCenter", () => () => <div data-testid="attendance-center" />);
jest.mock("../VerificationCenter", () => () => <div data-testid="verification" />);
jest.mock("../BreakNotificationCenter", () => () => <div data-testid="notices" />);
jest.mock("../EmployeeDirectory", () => () => <div data-testid="directory" />);
jest.mock("../EmployeeRegistrationForm", () => () => <div data-testid="register" />);
jest.mock("../EmployeeProfile", () => () => <div data-testid="profile" />);

function setUrl(path) {
  window.history.replaceState({}, "", path);
}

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
  setUrl("/");
});

afterEach(() => {
  window.localStorage.removeItem("yala-admin-hr-lang");
  setUrl("/");
});

const settled = (lang) =>
  waitFor(() => expect(screen.queryByText(hrText(lang, "loading"))).not.toBeInTheDocument());

describe.each(["en", "fr", "ar"])("six HR sections in %s", (lang) => {
  beforeEach(() => window.localStorage.setItem("yala-admin-hr-lang", lang));

  test.each([
    ["hr-dashboard", HrDashboardPage, "/admin/hr"],
    ["hr-organization", HrOrganizationPage, "/admin/hr/organization"],
    ["hr-attendance", HrAttendanceLeavePage, "/admin/attendance"],
    ["hr-payroll", HrPayrollPage, "/admin/hr/payroll"],
    ["hr-employees", EmployeeManagementCenter, "/admin/employees"],
  ])("%s renders one page title in the selected language", async (id, Page, path) => {
    setUrl(path);
    render(<Page />);
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(hrText(lang, id));
    await settled(lang);
    expect(document.querySelector(".yala-hr")).toHaveAttribute("dir", lang === "ar" ? "rtl" : "ltr");
  });
});

describe("HR Dashboard", () => {
  test("Overview and Reports are tabs of the same page", async () => {
    setUrl("/admin/hr");
    render(<HrDashboardPage />);
    await settled("en");
    expect(screen.getByText("Workforce")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "HR Reports" }));
    await settled("en");
    expect(screen.queryByText("Workforce")).not.toBeInTheDocument();
    expect(screen.getByText("Downloadable reports")).toBeInTheDocument();
    expect(window.location.search).toBe("?tab=reports");
  });

  test("the workforce figures appear only once", async () => {
    setUrl("/admin/hr");
    render(<HrDashboardPage />);
    await settled("en");
    expect(screen.getAllByText("Employees by city")).toHaveLength(1);
    fireEvent.click(screen.getByRole("button", { name: "HR Reports" }));
    await settled("en");
    expect(screen.queryByText("Employees by city")).not.toBeInTheDocument();
  });
});

describe("Organization & Performance", () => {
  test("departments are the default tab; the performance menu opens each development tab", async () => {
    setUrl("/admin/hr/organization");
    render(<HrOrganizationPage />);
    await settled("en");
    expect(screen.queryByTestId("center-performance")).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /Performance & development/ }));
    const menu = screen.getByRole("list");
    fireEvent.click(within(menu).getByRole("button", { name: "Training" }));
    expect(screen.getByTestId("center-training")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /Performance & development/ }));
    fireEvent.click(within(screen.getByRole("list")).getByRole("button", { name: "Certificates" }));
    expect(screen.getByTestId("certificates")).toBeInTheDocument();
    expect(screen.queryByTestId("center-training")).not.toBeInTheDocument();
  });

  test("an old link opens the requested tab", async () => {
    setUrl("/admin/hr/organization?tab=recognition");
    render(<HrOrganizationPage />);
    expect(screen.getByTestId("center-recognition")).toBeInTheDocument();
  });
});

describe("Attendance & Leave", () => {
  test("attendance is the default; leave, exit and monitoring tabs are in dropdown menus", async () => {
    setUrl("/admin/attendance");
    render(<HrAttendanceLeavePage />);
    expect(screen.getByTestId("attendance-center")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /Leave & absence/ }));
    fireEvent.click(within(screen.getByRole("list")).getByRole("button", { name: "Leave Management" }));
    await settled("en");
    expect(screen.queryByTestId("attendance-center")).not.toBeInTheDocument();
    expect(screen.getByText("Leave requests")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /Leave & absence/ }));
    fireEvent.click(within(screen.getByRole("list")).getByRole("button", { name: /Exit/ }));
    expect(screen.getByTestId("center-exit+absence")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /Verification & notices/ }));
    fireEvent.click(within(screen.getByRole("list")).getByRole("button", { name: "Break Notifications" }));
    expect(screen.getByTestId("notices")).toBeInTheDocument();
  });

  test.each([
    ["?tab=leave", "Leave requests"],
    ["?section=verification", null],
    ["?tab=notices", null],
  ])("old link %s opens the right tab", async (query, text) => {
    setUrl(`/admin/attendance${query}`);
    render(<HrAttendanceLeavePage />);
    if (text) {
      await settled("en");
      expect(screen.getByText(text)).toBeInTheDocument();
    } else {
      expect(
        screen.getByTestId(query.includes("verification") ? "verification" : "notices")
      ).toBeInTheDocument();
    }
    expect(screen.queryByTestId("attendance-center")).not.toBeInTheDocument();
  });

  test("the narrow-screen list offers every tab", () => {
    setUrl("/admin/attendance");
    render(<HrAttendanceLeavePage />);
    const select = screen.getByRole("combobox", { name: "Attendance & Leave" });
    const values = Array.from(select.querySelectorAll("option")).map((o) => o.value);
    expect(values).toEqual(["attendance", "leave", "exit", "verification", "notices"]);
  });
});

describe("Employee Management", () => {
  test("hiring and records live in dropdown menus of the same page", async () => {
    setUrl("/admin/employees");
    render(<EmployeeManagementCenter />);
    expect(screen.getByTestId("directory")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Employee Registration" }));
    expect(screen.getByTestId("register")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /Hiring/ }));
    fireEvent.click(within(screen.getByRole("list")).getByRole("button", { name: "Recruitment" }));
    await settled("en");
    expect(screen.queryByTestId("register")).not.toBeInTheDocument();
    expect(screen.getByText("Recruitment decisions")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /Records/ }));
    fireEvent.click(within(screen.getByRole("list")).getByRole("button", { name: "Discipline" }));
    expect(screen.getByTestId("center-discipline")).toBeInTheDocument();
  });

  test.each(["recruitment", "contracts", "documents"])("old link ?view=%s opens that tab", async (view) => {
    setUrl(`/admin/employees?view=${view}`);
    render(<EmployeeManagementCenter />);
    await settled("en");
    expect(screen.queryByTestId("directory")).not.toBeInTheDocument();
  });
});
