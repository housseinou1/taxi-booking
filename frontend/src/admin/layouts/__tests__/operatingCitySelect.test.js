import { mapOperatingCitiesToOptions } from "../operatingCitySelect";

describe("mapOperatingCitiesToOptions", () => {
  it("keeps Toulel as the 14th official location when the API omits it", () => {
    const options = mapOperatingCitiesToOptions([
      { id: 1, name: "Nouakchott", canonical_name: "Nouakchott", region: { name: "Nouakchott" } },
      { id: 2, name: "Rosso", canonical_name: "Rosso", region: { name: "Trarza" } },
    ]);
    const labels = options.map((option) => option.label);
    expect(labels[0]).toBe("All cities");
    expect(labels).toHaveLength(15);
    expect(labels[13]).toBe("Toulel (village) — Gorgol");
    expect(options[13].value).toBe("catalog:toulel");
    expect(labels[14]).toBe("Zouérat — Tiris Zemmour");
  });

  it("uses the operating-city id when Toulel is in the payload", () => {
    const options = mapOperatingCitiesToOptions([
      {
        id: 22,
        name: "Toulel",
        canonical_name: "Toulel",
        region: { name: "Gorgol" },
        registry_city_ids: [31],
        primary_registry_city_id: 31,
      },
    ]);
    const toulel = options.find((option) => option.cityName === "Toulel");
    expect(toulel).toMatchObject({
      value: "22",
      label: "Toulel (village) — Gorgol",
      primaryRegistryCityId: 31,
    });
    expect(options.filter((option) => option.cityName === "Toulel")).toHaveLength(1);
  });
});
