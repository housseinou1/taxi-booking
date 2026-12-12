import {
  filterMajorOperatingLocationCities,
  isMajorOperatingCityName,
  MAJOR_OPERATING_CITIES,
  operatingCityKey,
} from "../majorOperatingCities";

describe("majorOperatingCities", () => {
  it("recognises the 13 primary metros and common spellings", () => {
    expect(MAJOR_OPERATING_CITIES).toHaveLength(14);
    expect(MAJOR_OPERATING_CITIES[13]).toMatchObject({ name: "Toulel", region: "Gorgol", kind: "village" });
    expect(isMajorOperatingCityName("Toulel")).toBe(true);
    expect(isMajorOperatingCityName("Kaédi")).toBe(true);
    expect(isMajorOperatingCityName("Kaedi")).toBe(true);
    expect(isMajorOperatingCityName("Aïoun el-Atrouss")).toBe(true);
    expect(isMajorOperatingCityName("Ouadane")).toBe(false);
    expect(isMajorOperatingCityName("Nouakchott")).toBe(true);
    expect(isMajorOperatingCityName("Nouakchott Ouest")).toBe(false);
    expect(operatingCityKey("Nouakchott Ouest")).toBe("nouakchott");
  });

  it("filters location rows to majors and collapses Nouakchott", () => {
    const rows = filterMajorOperatingLocationCities([
      { id: 1, name: "Ouadane", is_active: true },
      { id: 2, name: "Kiffa", is_active: true },
      { id: 3, name: "Nouakchott Nord", is_active: true },
      { id: 4, name: "Nouakchott Sud", is_active: true },
      { id: 5, name: "Rosso", is_active: true },
    ]);
    expect(rows.map((r) => r.name)).toEqual(["Kiffa", "Nouakchott", "Rosso"]);
    expect(rows.find((row) => row.name === "Nouakchott").registry_name).toBe("Nouakchott Nord");
  });
});
