import { PATH_MODULE_MAP, canAccessPath, getModuleForPath } from "../../layouts/permissions/adminRouteAccess";
import { TOP_NAV_GROUPS } from "../../layouts/permissions/topNavConfig";
import { SIDEBAR_NAV_ITEMS, flattenNavItems } from "../../layouts/permissions/sidebarNavConfig";

const PATHS = [
  "/admin/correspondence",
  "/admin/correspondence/create",
  "/admin/correspondence/templates",
  "/admin/correspondence/incoming",
  "/admin/correspondence/outgoing",
  "/admin/correspondence/pending",
  "/admin/correspondence/archives",
  "/admin/correspondence/letterhead",
  "/admin/correspondence/identity",
  "/admin/company-information",
];

describe("Administrative Correspondence routes", () => {
  it("maps every correspondence page to the system module", () => {
    PATHS.forEach((path) => {
      expect(PATH_MODULE_MAP[path]).toBe("system");
      expect(getModuleForPath(path)).toBe("system");
    });
    expect(getModuleForPath("/admin/correspondence/12")).toBe("system");
  });

  it("exposes the module under System Administration", () => {
    const group = TOP_NAV_GROUPS.find((item) => item.id === "administration");
    const labels = (group.children || []).flatMap((child) =>
      child.children?.length ? child.children.map((leaf) => leaf.label) : [child.label]
    );
    expect(labels).toEqual(
      expect.arrayContaining([
        "Correspondence Dashboard",
        "Create a Letter",
        "Document Templates",
        "Incoming Correspondence",
        "Outgoing Correspondence",
        "Pending Approvals",
        "Document Archives",
        "Company Information",
      ])
    );
    const sidebar = flattenNavItems(SIDEBAR_NAV_ITEMS).map((item) => item.label);
    expect(sidebar).toContain("Administrative Correspondence & Documents");
  });

  it("denies correspondence pages when the system module is missing", () => {
    const permissions = { role: "finance", modules: ["finance"] };
    expect(canAccessPath(permissions, "/admin/correspondence")).toBe(false);
    expect(canAccessPath({ role: "ops", modules: ["system"] }, "/admin/correspondence")).toBe(true);
  });
});
