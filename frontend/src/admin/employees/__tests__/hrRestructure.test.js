import { TOP_NAV_GROUPS } from "../../layouts/permissions/topNavConfig";
import { hrText, localizeHrNav } from "../hrCopy";
import { PAGES_COPY } from "../hrCopyPages";

const hrGroup = TOP_NAV_GROUPS.find((group) => group.id === "human-resources");

const EXPECTED_IDS = [
  "hr-dashboard",
  "hr-employees",
  "hr-recruitment",
  "hr-records",
  "hr-correspondence",
  "hr-attendance",
  "hr-payroll",
];

describe("HR navigation restructure", () => {
  test("one HR group exposes the seven sections in order", () => {
    expect(hrGroup.children.map((c) => c.id)).toEqual(EXPECTED_IDS);
  });

  test("no two HR navigation items point to the same page", () => {
    const paths = hrGroup.children.map((c) => c.path);
    expect(new Set(paths).size).toBe(paths.length);
  });

  test("every HR item is gated by the employees module", () => {
    hrGroup.children.forEach((child) => expect(child.module).toBe("employees"));
  });

  test.each(["en", "fr", "ar"])("%s has a distinct label for every HR item", (lang) => {
    const localized = localizeHrNav([hrGroup], lang)[0];
    const labels = localized.children.map((c) => c.label);
    labels.forEach((label, index) => {
      expect(label).toBeTruthy();
      // A missing translation falls back to the raw key.
      expect(label).not.toBe(EXPECTED_IDS[index]);
    });
    expect(new Set(labels).size).toBe(labels.length);
  });

  test("HR group navigation title is short in English, French and Arabic", () => {
    expect(localizeHrNav([hrGroup], "en")[0].label).toBe("HR Management");
    expect(localizeHrNav([hrGroup], "fr")[0].label).toBe("Gestion RH");
    expect(localizeHrNav([hrGroup], "ar")[0].label).toBe("إدارة الموارد البشرية");
    expect(hrGroup.children.map((c) => c.id)).toEqual(EXPECTED_IDS);
    expect(hrGroup.children.map((c) => c.path)).toEqual([
      "/admin/hr",
      "/admin/employees",
      "/admin/hr/recruitment",
      "/admin/hr/records",
      "/admin/hr/correspondence",
      "/admin/attendance",
      "/admin/hr/payroll",
    ]);
  });

  test("French and Arabic labels are actually translated", () => {
    EXPECTED_IDS.forEach((id) => {
      expect(hrText("ar", id)).toMatch(/[\u0600-\u06FF]/);
    });
    expect(hrText("fr", "hr-recruitment")).toBe("Recrutement et intégration");
    expect(hrText("en", "hr-records")).toBe("Employee Records & Identification");
  });

  test("page copy has the same keys in English, French and Arabic", () => {
    const enKeys = Object.keys(PAGES_COPY.en).sort();
    expect(Object.keys(PAGES_COPY.fr).sort()).toEqual(enKeys);
    expect(Object.keys(PAGES_COPY.ar).sort()).toEqual(enKeys);
  });
});
