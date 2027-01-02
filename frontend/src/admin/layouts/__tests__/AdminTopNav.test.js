/**
 * Keyboard behavior for the enterprise top navigation.
 */
import React from "react";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";

import AdminTopNav from "../AdminTopNav";

jest.mock("../../permissions/PermissionContext", () => ({
  usePermissions: () => ({
    permissions: {
      modules: ["home", "rides"],
      feature_flags: {},
      actions: {},
    },
  }),
}));

jest.mock("../permissions/topNavConfig", () => {
  const actual = jest.requireActual("../permissions/topNavConfig");
  return {
    ...actual,
    filterTopNavItems: () => [
      {
        id: "operations",
        label: "Operations",
        icon: "activity",
        children: [
          { id: "r1", module: "rides", label: "Rides", path: "/admin/rides", icon: "car" },
          { id: "r2", module: "rides", label: "Trip Monitoring", path: "/admin/rides/live", icon: "eye" },
        ],
      },
      {
        id: "administration",
        label: "System Administration",
        icon: "settings",
        children: [{ id: "s1", module: "system", label: "System Status", path: "/admin/status", icon: "sliders" }],
      },
      {
        id: "sectioned",
        label: "Sectioned Group",
        icon: "settings",
        children: [
          {
            id: "sub-bc",
            label: "Broadcast & Notifications",
            icon: "bell",
            children: [
              { id: "leaf-dash", module: "system", label: "Notifications Dashboard", path: "/admin/broadcast", icon: "layout" },
              { id: "leaf-create", module: "system", label: "Create Broadcast", path: "/admin/broadcast/create", icon: "file-plus" },
            ],
          },
        ],
      },
    ],
  };
});

const realLocation = window.location;

beforeEach(() => {
  delete window.location;
  window.location = {
    ...realLocation,
    href: realLocation.href,
    hostname: realLocation.hostname || "localhost",
    protocol: realLocation.protocol || "http:",
    host: realLocation.host || "localhost",
    origin: realLocation.origin || "http://localhost",
    assign: jest.fn(),
    replace: jest.fn(),
  };
});

afterAll(() => {
  delete window.location;
  window.location = realLocation;
});

test("ArrowDown on group button focuses first menu item", async () => {
  render(<AdminTopNav pathname="/admin" mobileOpen={false} />);
  const groupBtn = screen.getByRole("button", { name: /operations/i });
  groupBtn.focus();
  fireEvent.keyDown(groupBtn, { key: "ArrowDown" });
  const first = screen.getByRole("menuitem", { name: /rides/i });
  await waitFor(() => expect(document.activeElement).toBe(first));
});

test("Escape closes panel and returns focus to group button", () => {
  render(<AdminTopNav pathname="/admin" mobileOpen={false} />);
  const groupBtn = screen.getByRole("button", { name: /operations/i });
  fireEvent.click(groupBtn);
  const first = screen.getByRole("menuitem", { name: /rides/i });
  first.focus();
  fireEvent.keyDown(first, { key: "Escape" });
  expect(document.activeElement).toBe(groupBtn);
});

test("localized labels render in French and Arabic (RTL)", async () => {
  const { localizeTopNav, TOP_NAV_GROUPS } = jest.requireActual("../permissions/topNavConfig");
  const fr = localizeTopNav(TOP_NAV_GROUPS, "fr");
  expect(fr.find((g) => g.id === "national").label).toBe("Vue d'ensemble nationale");
  expect(fr.find((g) => g.id === "human-resources").label).toBe("Gestion RH");
  const admFr = fr.find((g) => g.id === "administration");
  const flatFr = admFr.children.flatMap((c) => (c.children?.length ? c.children : [c]));
  expect(flatFr.some((c) => c.label.includes("Modèles"))).toBe(true);
  expect(admFr.children.find((c) => c.id === "adm-sub-bc").label).toBe("Diffusion et notifications");
  const ar = localizeTopNav(TOP_NAV_GROUPS, "ar");
  expect(ar.find((g) => g.id === "human-resources").label).toBe("إدارة الموارد البشرية");
  const admAr = ar.find((g) => g.id === "administration");
  expect(admAr.label).toBe("إدارة النظام");
  expect(admAr.children.find((c) => c.id === "adm-sub-corr").label).toBe("المراسلات الإدارية");
});

test("nav element switches to rtl direction for Arabic", () => {
  localStorage.setItem("yala-admin-hr-lang", "ar");
  const { container } = render(<AdminTopNav pathname="/admin" mobileOpen={false} />);
  expect(container.querySelector("nav").getAttribute("dir")).toBe("rtl");
  localStorage.removeItem("yala-admin-hr-lang");
});

test("narrow widths move trailing groups into a More dropdown", () => {
  const { container } = render(<AdminTopNav pathname="/admin" mobileOpen={false} />);
  const nav = container.querySelector("nav");
  Object.defineProperty(nav, "clientWidth", { value: 220, configurable: true });
  nav.querySelectorAll(".admin-shell__nav-mega-wrap").forEach((el) => {
    Object.defineProperty(el, "offsetWidth", { value: 180, configurable: true });
  });
  fireEvent(window, new Event("resize"));
  // Only the first group fits in 220px minus the More reserve.
  expect(screen.getByRole("button", { name: /more/i })).toBeTruthy();
  const overflowed = nav.querySelectorAll(".admin-shell__nav-mega-wrap--overflowed");
  expect(overflowed.length).toBe(2);
  // Opening More exposes the overflowed group's children as menu items.
  fireEvent.click(screen.getByRole("button", { name: /more/i }));
  // Departments inside More open collapsed; expanding one reveals its items.
  const dept = screen.getByRole("button", { name: /system administration/i });
  expect(dept.getAttribute("aria-expanded")).toBe("false");
  expect(screen.queryByRole("menuitem", { name: /system status/i })).toBeNull();
  fireEvent.click(dept);
  expect(screen.getByRole("menuitem", { name: /system status/i })).toBeTruthy();
});

test("sub-sections stay collapsed by default and expand on click", () => {
  render(<AdminTopNav pathname="/admin" mobileOpen={false} />);
  fireEvent.click(screen.getByRole("button", { name: /sectioned group/i }));
  const heading = screen.getByRole("button", { name: /broadcast & notifications/i });
  expect(heading.getAttribute("aria-expanded")).toBe("false");
  expect(screen.queryByRole("menuitem", { name: /create broadcast/i })).toBeNull();
  fireEvent.click(heading);
  expect(heading.getAttribute("aria-expanded")).toBe("true");
  expect(screen.getByRole("menuitem", { name: /create broadcast/i })).toBeTruthy();
});

test("only the exact current page is highlighted inside a sub-section", () => {
  render(<AdminTopNav pathname="/admin/broadcast/create" mobileOpen={false} />);
  fireEvent.click(screen.getByRole("button", { name: /sectioned group/i }));
  // The section containing the active page auto-expands.
  const create = screen.getByRole("menuitem", { name: /create broadcast/i });
  const dash = screen.getByRole("menuitem", { name: /notifications dashboard/i });
  expect(create.getAttribute("aria-current")).toBe("page");
  expect(dash.getAttribute("aria-current")).toBeNull();
});
