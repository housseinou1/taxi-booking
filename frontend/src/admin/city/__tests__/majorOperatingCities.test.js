import {
  buildWorkingCitySelectOptions,
  filterMajorOperatingLocationCities,
  filterPrincipalWorkingCities,
  isMajorOperatingCityName,
  isPrincipalWorkingCityName,
  MAJOR_OPERATING_CITIES,
  operatingChoicesFromGroupedCities,
  operatingCityKey,
  PRINCIPAL_WORKING_CITIES,
  PRINCIPAL_WORKING_CITY_NAMES,
} from "../majorOperatingCities";

const PRINCIPAL_NAMES = [
  "Nouakchott",
  "Nouadhibou",
  "Aïoun",
  "Akjoujt",
  "Aleg",
  "Atar",
  "Kaédi",
  "Kiffa",
  "Néma",
  "Rosso",
  "Sélibaby",
  "Tidjikja",
  "Zouérat",
];

describe("majorOperatingCities", () => {
  it("keeps Toulel in the ops catalog but not in principal working cities", () => {
    expect(MAJOR_OPERATING_CITIES).toHaveLength(14);
    expect(MAJOR_OPERATING_CITIES.map((row) => row.name)).toEqual([
      ...PRINCIPAL_NAMES.slice(0, 12),
      "Toulel",
      "Zouérat",
    ]);
    expect(MAJOR_OPERATING_CITIES.find((row) => row.name === "Toulel")).toMatchObject({
      name: "Toulel",
      region: "Gorgol",
      kind: "village",
    });
    expect(PRINCIPAL_WORKING_CITIES).toHaveLength(13);
    expect(PRINCIPAL_WORKING_CITY_NAMES).toEqual(PRINCIPAL_NAMES);
    expect(PRINCIPAL_WORKING_CITY_NAMES).not.toContain("Toulel");
    expect(isMajorOperatingCityName("Toulel")).toBe(true);
    expect(isPrincipalWorkingCityName("Toulel")).toBe(false);
    expect(isMajorOperatingCityName("Kaédi")).toBe(true);
    expect(isMajorOperatingCityName("Kaedi")).toBe(true);
    expect(isMajorOperatingCityName("Aïoun el-Atrouss")).toBe(true);
    expect(isMajorOperatingCityName("Ouadane")).toBe(false);
    expect(isPrincipalWorkingCityName("Ouadane")).toBe(false);
    expect(isMajorOperatingCityName("Nouakchott")).toBe(true);
    expect(isPrincipalWorkingCityName("Nouakchott")).toBe(true);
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
      { id: 6, name: "Toulel", is_active: true },
    ]);
    expect(rows.map((r) => r.name)).toEqual(["Nouakchott", "Kiffa", "Rosso", "Toulel"]);
    expect(rows.find((row) => row.name === "Nouakchott").registry_name).toBe("Nouakchott Nord");
  });

  it("exposes only the 13 principal cities for working-city selection", () => {
    const catalog = [
      { id: 1, name: "Ouadane", region: "Adrar", is_active: true },
      { id: 2, name: "Kiffa", region: "Assaba", is_active: true },
      { id: 3, name: "Nouakchott", region: "Nouakchott", is_active: true },
      { id: 4, name: "Toulel", region: "Gorgol", is_active: true },
      { id: 5, name: "Rosso", region: "Trarza", is_active: true },
      { id: 6, name: "Aïoun", region: "Hodh El Gharbi", is_active: true },
      { id: 7, name: "Akjoujt", region: "Inchiri", is_active: true },
      { id: 8, name: "Aleg", region: "Brakna", is_active: true },
      { id: 9, name: "Atar", region: "Adrar", is_active: true },
      { id: 10, name: "Kaédi", region: "Gorgol", is_active: true },
      { id: 11, name: "Néma", region: "Hodh Ech Chargui", is_active: true },
      { id: 12, name: "Nouadhibou", region: "Dakhlet Nouadhibou", is_active: true },
      { id: 13, name: "Sélibaby", region: "Guidimakha", is_active: true },
      { id: 14, name: "Tidjikja", region: "Tagant", is_active: true },
      { id: 15, name: "Zouérat", region: "Tiris Zemmour", is_active: true },
    ];

    const principal = filterPrincipalWorkingCities(catalog);
    expect(principal.map((row) => row.name)).toEqual(PRINCIPAL_NAMES);
    expect(principal.map((row) => row.name)).not.toContain("Toulel");
    expect(principal.map((row) => row.name)).not.toContain("Ouadane");

    const options = buildWorkingCitySelectOptions(catalog, {
      currentCityName: "Nouakchott",
      currentCityId: 3,
      disableCurrent: true,
    });
    expect(options).toHaveLength(13);
    expect(options.map((opt) => opt.label)).toEqual(PRINCIPAL_NAMES);
    expect(options.every((opt) => opt.label !== "Toulel")).toBe(true);
    expect(options.every((opt) => opt.label !== "Ouadane")).toBe(true);

    const nouakchott = options.find((opt) => opt.label === "Nouakchott");
    expect(nouakchott).toMatchObject({
      disabled: true,
      disabledReason: "Nouakchott is already the current authorized working city",
    });

    const selectable = options.filter((opt) => !opt.disabled).map((opt) => opt.label);
    expect(selectable).toEqual(PRINCIPAL_NAMES.filter((name) => name !== "Nouakchott"));
  });

  it("preserves a non-principal current city as disabled without removing history", () => {
    const options = buildWorkingCitySelectOptions(
      [
        { id: 2, name: "Kiffa", region: "Assaba", is_active: true },
        { id: 3, name: "Nouakchott", region: "Nouakchott", is_active: true },
        { id: 99, name: "Ouadane", region: "Adrar", is_active: true },
      ],
      { currentCityName: "Ouadane", currentCityId: 99 }
    );
    const preserved = options.find((opt) => opt.label === "Ouadane");
    expect(preserved).toMatchObject({
      disabled: true,
      preserved: true,
    });
    expect(preserved.disabledReason).toMatch(/not a principal regional city/i);
    expect(options.filter((opt) => !opt.disabled).map((opt) => opt.label)).toEqual([
      "Nouakchott",
      "Kiffa",
    ]);
  });

  it("limits operatingChoicesFromGroupedCities to principal cities only", () => {
    const choices = operatingChoicesFromGroupedCities([
      { id: 1, name: "Toulel", region: "Gorgol", is_active: true },
      { id: 2, name: "Rosso", region: "Trarza", is_active: true },
      { id: 3, name: "Ouadane", region: "Adrar", is_active: true },
      { id: 4, name: "Nouakchott", region: "Nouakchott", is_active: true },
    ]);
    expect(choices.map((city) => city.name)).toEqual(["Nouakchott", "Rosso"]);
  });
});
