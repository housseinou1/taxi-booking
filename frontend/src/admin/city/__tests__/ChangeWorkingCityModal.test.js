import React from "react";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";

import ChangeWorkingCityModal from "../ChangeWorkingCityModal";

jest.mock("../../../auth/authenticatedApi", () => ({
  __esModule: true,
  default: {
    get: jest.fn(),
    post: jest.fn(),
  },
}));

jest.mock("../../../apiConfig", () => ({
  API_URL: "http://test.local",
}));

const authenticatedApi = require("../../../auth/authenticatedApi").default;

const PRINCIPAL_NAMES = [
  "Aïoun",
  "Akjoujt",
  "Aleg",
  "Atar",
  "Kaédi",
  "Kiffa",
  "Néma",
  "Nouadhibou",
  "Nouakchott",
  "Rosso",
  "Sélibaby",
  "Tidjikja",
  "Zouérat",
];

function catalogPayload() {
  return PRINCIPAL_NAMES.map((name, index) => ({
    id: index + 1,
    name,
    region: "Mauritania",
    is_active: true,
  })).concat([
    { id: 100, name: "Toulel", region: "Gorgol", is_active: true },
    { id: 101, name: "Ouadane", region: "Adrar", is_active: true },
  ]);
}

describe("ChangeWorkingCityModal", () => {
  beforeEach(() => {
    authenticatedApi.get.mockReset();
    authenticatedApi.post.mockReset();
    authenticatedApi.get.mockResolvedValue({ data: catalogPayload() });
  });

  it("lists only the 13 principal cities and disables Nouakchott when current", async () => {
    render(
      <ChangeWorkingCityModal
        open
        onClose={jest.fn()}
        subject={{
          userId: 42,
          name: "Amadou Driver",
          kind: "driver",
          registeredCity: "Nouakchott",
          authorizedCity: "Nouakchott",
        }}
      />
    );

    await waitFor(() => {
      expect(authenticatedApi.get).toHaveBeenCalled();
    });

    fireEvent.click(screen.getByRole("combobox", { name: /New Working City/i }));

    for (const name of PRINCIPAL_NAMES) {
      expect(screen.getByRole("option", { name: new RegExp(name) })).toBeInTheDocument();
    }
    expect(screen.queryByRole("option", { name: /Toulel/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("option", { name: /Ouadane/i })).not.toBeInTheDocument();

    const nouakchott = screen.getByRole("option", { name: /Nouakchott/i });
    expect(nouakchott).toHaveAttribute("aria-disabled", "true");
    expect(nouakchott).toHaveAttribute(
      "title",
      "Nouakchott is already the current authorized working city"
    );
  });
});
