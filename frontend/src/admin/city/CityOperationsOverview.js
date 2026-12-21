import React, { useState } from "react";
import { useTranslation } from "react-i18next";

import authenticatedApi from "../../auth/authenticatedApi";
import { API_URL } from "../../apiConfig";
import CityPerformanceBoard from "./CityPerformanceBoard";
import { useOptionalPermissions } from "../permissions/PermissionContext";

function canViewUnassignedAccounts(permissions) {
  if (!permissions) return false;
  return Boolean(
    permissions.elevated ||
      permissions.role === "ceo" ||
      permissions.national_city_access === true
  );
}

export default function CityOperationsOverview({ onOpenCity: _onOpenCity }) {
  const { t } = useTranslation();
  const permissions = useOptionalPermissions()?.permissions;
  const [includeTest, setIncludeTest] = useState(false);
  const [selectedCityId, setSelectedCityId] = useState(null);

  return (
    <section className="cmc-op" aria-label="City operations">
      <div className="cmc-op-head">
        <div>
          <h3>
            {t("cityPerformance.title", {
              defaultValue: "City performance",
            })}
          </h3>
          <p className="cmc-hint">
            {t("cityPerformance.overviewHint", {
              defaultValue:
                "Select a city and reporting period to view operational and financial performance.",
            })}
          </p>
        </div>
        <label className="cmc-op-test">
          <input
            type="checkbox"
            checked={includeTest}
            onChange={(event) => setIncludeTest(event.target.checked)}
          />
          {t("cityPerformance.includeTest", {
            defaultValue: "Include confirmed test accounts",
          })}
        </label>
        <button
          type="button"
          className="cmc-btn cmc-btn-ghost"
          onClick={async () => {
            const response = await authenticatedApi.get(`${API_URL}/cities/management/operations/`, {
              params: { export: "csv", include_test: includeTest ? "1" : "0" },
              responseType: "blob",
            });
            const url = URL.createObjectURL(response.data);
            const link = document.createElement("a");
            link.href = url;
            link.download = "yala-city-operations.csv";
            link.click();
            URL.revokeObjectURL(url);
          }}
        >
          {t("cityPerformance.export", { defaultValue: "Export" })}
        </button>
      </div>

      <CityPerformanceBoard
        includeTest={includeTest}
        selectedCityId={selectedCityId}
        onSelectCity={setSelectedCityId}
        canViewUnassigned={canViewUnassignedAccounts(permissions)}
      />
    </section>
  );
}
