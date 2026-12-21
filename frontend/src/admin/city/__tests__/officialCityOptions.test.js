import {
  officialCityFilterOptions,
  officialCityNamesForAccess,
  operatingCityNamesForAccess,
} from "../officialCityOptions";

describe("officialCityNamesForAccess", () => {
  it("gives the CEO every principal regional city", () => {
    const names = officialCityNamesForAccess({ role: "ceo", national_city_access: true });
    expect(names).toHaveLength(13);
    expect(names).toContain("Nouakchott");
    expect(names).not.toContain("Toulel");
  });

  it("includes Toulel in the 14 operating locations for City Performance", () => {
    const names = operatingCityNamesForAccess({ role: "ceo", national_city_access: true });
    expect(names).toHaveLength(14);
    expect(names).toContain("Toulel");
  });

  it("limits a city administrator to authorized operating cities", () => {
    const names = officialCityNamesForAccess({
      role: "city_admin",
      elevated: false,
      national_city_access: false,
      authorized_city_names: ["Rosso", "Nouakchott Ouest"],
    });
    expect(names).toEqual(["Nouakchott", "Rosso"]);
    expect(officialCityFilterOptions({
      role: "city_admin",
      national_city_access: false,
      authorized_city_names: ["Rosso"],
    }).map((option) => option.label)).toEqual(["All cities", "Unassigned city", "Rosso"]);
  });

  it("uses the assigned city when no authorized list is present", () => {
    expect(officialCityNamesForAccess({
      role: "support",
      national_city_access: false,
      assigned_city: { name: "Kaédi" },
    })).toEqual(["Kaédi"]);
  });
});
