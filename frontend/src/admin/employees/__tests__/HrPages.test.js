import React from "react";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";

import EmployeeManagementCenter from "../EmployeeManagementCenter";
import {
  HrAttendanceLeavePage,
  HrDashboardPage,
  HrPayrollPage,
  HrRecordsPage,
  HrRecruitmentPage,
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
  fetchCandidates: jest.fn(),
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
  employeesApi.fetchCandidates.mockImplementation(() => Promise.resolve({ data: { results: [], counts: {} } }));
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
    ["hr-recruitment", HrRecruitmentPage, "/admin/hr/recruitment"],
    ["hr-records", HrRecordsPage, "/admin/hr/records"],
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

  test("pending approvals count real work and link to the page that handles each", async () => {
    employeesApi.fetchIdCardDashboard.mockImplementation(() =>
      Promise.resolve({ data: { pending_approvals: { candidates_ceo_decision: 2, payroll_awaiting_ceo: 1, leave_requests: 0 } } })
    );
    setUrl("/admin/hr");
    render(<HrDashboardPage />);
    await settled("en");
    const ceo = (await screen.findByText(hrText("en", "approvalCandidatesCeo") + ":")).closest("li");
    expect(within(ceo).getByText("2")).toBeInTheDocument();
    expect(within(ceo).getByRole("link")).toHaveAttribute("href", "/admin/hr/recruitment?tab=ceo");
    const payroll = screen.getByText(hrText("en", "approvalPayroll") + ":").closest("li");
    expect(within(payroll).getByRole("link")).toHaveAttribute("href", "/admin/hr/payroll?tab=approvals");
    expect(screen.queryByText(hrText("en", "pendingLeave") + ":")).not.toBeInTheDocument();
  });

  test("with nothing waiting, the approvals panel says so instead of inventing figures", async () => {
    setUrl("/admin/hr");
    render(<HrDashboardPage />);
    await settled("en");
    expect(await screen.findByText(hrText("en", "noApprovals"))).toBeInTheDocument();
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
    const select = screen.getByRole("combobox", { name: hrText("en", "hr-attendance") });
    const values = Array.from(select.querySelectorAll("option")).map((o) => o.value);
    expect(values).toEqual(["attendance", "leave", "exit", "verification", "notices"]);
  });
});

describe("Employee Management", () => {
  const en = (key) => hrText("en", key);

  test("the directory is the default; performance and conduct are dropdown menus of the same page", async () => {
    setUrl("/admin/employees");
    render(<EmployeeManagementCenter />);
    expect(screen.getByTestId("directory")).toBeInTheDocument();
    expect(screen.queryByTestId("register")).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: new RegExp(en("menu_performance")) }));
    fireEvent.click(within(screen.getByRole("list")).getByRole("button", { name: en("hrTab_training") }));
    expect(screen.getByTestId("center-training")).toBeInTheDocument();
    expect(screen.queryByTestId("directory")).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: new RegExp(en("menu_performance")) }));
    fireEvent.click(within(screen.getByRole("list")).getByRole("button", { name: en("hrTab_certificates") }));
    expect(screen.getByTestId("certificates")).toBeInTheDocument();
    expect(screen.queryByTestId("center-training")).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: new RegExp(en("menu_conduct")) }));
    fireEvent.click(within(screen.getByRole("list")).getByRole("button", { name: en("hrTab_discipline") }));
    expect(screen.getByTestId("center-discipline")).toBeInTheDocument();
  });

  test("departments and positions are a tab, not a separate page", async () => {
    setUrl("/admin/employees?view=departments");
    render(<EmployeeManagementCenter />);
    await settled("en");
    expect(screen.queryByTestId("directory")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: en("hr-departments") })).toHaveAttribute("aria-current", "page");
  });

  test("an old link to a development tab opens it", () => {
    setUrl("/admin/employees?view=recognition");
    render(<EmployeeManagementCenter />);
    expect(screen.getByTestId("center-recognition")).toBeInTheDocument();
  });

  test.each(["register", "recruitment", "contracts", "documents"])(
    "old link ?view=%s is forwarded to the section that owns it",
    (view) => {
      setUrl(`/admin/employees?view=${view}`);
      render(<EmployeeManagementCenter />);
      // Hiring, contracts and documents no longer render here.
      expect(screen.queryByTestId("directory")).not.toBeInTheDocument();
      expect(screen.queryByTestId("register")).not.toBeInTheDocument();
    }
  );
});