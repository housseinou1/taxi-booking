import React, { useCallback, useEffect, useMemo, useState } from "react";

import { API_URL } from "../../apiConfig";
import { buildWorkingCitySelectOptions } from "../../admin/city/majorOperatingCities";
import { apiRequest } from "../DeliveryShared";
import { tr } from "../../i18nText";

/**
 * Official "Change Working City" request — reuses
 * POST /auth/operating-city/transfer-request/ (CEO approval required).
 * Does not change authorized cities until the CEO decides.
 * Selectable cities are limited to Mauritania’s 13 principal regional cities.
 */
export default function DeliveryCourierCityTransfer() {
  const [cityCatalog, setCityCatalog] = useState([]);
  const [me, setMe] = useState(null);
  const [toCityId, setToCityId] = useState("");
  const [reason, setReason] = useState("");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const [profile, cityRows] = await Promise.all([
        apiRequest(`${API_URL}/auth/me/`),
        apiRequest(`${API_URL}/cities/`),
      ]);
      setMe(profile);
      setCityCatalog(cityRows || []);
    } catch (err) {
      setError(err.message || tr("ui.could_not_load_city_transfer_form", "Could not load city transfer form."));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const currentCityId = me?.city || me?.city_id || "";
  const currentCityName = me?.city_name || "N/A";

  const cityOptions = useMemo(
    () =>
      buildWorkingCitySelectOptions(cityCatalog, {
        currentCityName: currentCityName === "N/A" ? "" : currentCityName,
        currentCityId,
        disableCurrent: true,
      }),
    [cityCatalog, currentCityName, currentCityId]
  );

  const selectableOptions = useMemo(
    () => cityOptions.filter((opt) => !opt.disabled),
    [cityOptions]
  );

  const submit = async (event) => {
    event.preventDefault();
    const trimmed = String(reason || "").trim();
    if (!toCityId) {
      setError(tr("ui.select_the_city_you_want_to_work_in", "Select the city you want to work in."));
      return;
    }
    if (trimmed.length < 5) {
      setError(tr("ui.explain_why_you_need_to_change_working_city_5_characters", "Explain why you need to change working city (5+ characters)."));
      return;
    }
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const data = await apiRequest(`${API_URL}/auth/operating-city/transfer-request/`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          to_city_id: Number(toCityId),
          reason: trimmed,
        }),
      });
      setMessage(
        tr("ui.request_id_submitted_your_authorized_city_stays_city_until_t", "Request #{{id}} submitted. Your authorized city stays {{city}} until the CEO decides.")
          .replace("{{id}}", String(data.id || ""))
          .replace("{{city}}", String(currentCityName))
      );
      setReason("");
      setToCityId("");
    } catch (err) {
      setError(err.message || tr("ui.could_not_submit_city_transfer_request", "Could not submit city transfer request."));
    } finally {
      setBusy(false);
    }
  };

  if (loading) {
    return (
      <div className="delivery-uber-card">
        <p>{tr("ui.loading_city_transfer", "Loading city transfer…")}</p>
      </div>
    );
  }

  return (
    <div className="delivery-uber-card" data-testid="courier-city-transfer">
      <h2>{tr("ui.change_working_city", "Change working city")}</h2>
      <p>
        {tr("ui.your_registered_city_is_your_authorized_delivery_area_to_work", "Your registered city is your authorized delivery area. To work elsewhere, submit a request for CEO approval. Pending requests do not change where you receive deliveries.")}
      </p>
      <p>
        {tr("ui.only_mauritania_s_principal_regional_cities_can_be_selected", "Only Mauritania’s principal regional cities can be selected.")}
      </p>
      <p>
        <strong>{tr("ui.current_authorized_city", "Current authorized city:")}</strong> {currentCityName}
      </p>
      <form onSubmit={submit} className="delivery-uber-offer__actions" style={{ flexDirection: "column", alignItems: "stretch", gap: 8 }}>
        <label>{tr("ui.requested_city", "Requested city")}<select
            aria-label={tr("ui.requested_working_city", "Requested working city")}
            value={toCityId}
            onChange={(e) => setToCityId(e.target.value)}
            disabled={busy}
          >
            <option value="">{tr("ui.select_city", "Select city…")}</option>
            {cityOptions
              .filter((opt) => opt.disabled)
              .map((opt) => (
                <option key={`disabled-${opt.value}`} value={opt.value} disabled>
                  {opt.label} — {opt.disabledReason}
                </option>
              ))}
            {selectableOptions.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>
        </label>
        <label>{tr("driverDocuments.review.reason", "Reason")}<textarea
            aria-label={tr("ui.reason_for_city_change", "Reason for city change")}
            rows={3}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder={tr("ui.why_do_you_need_to_change_your_working_city", "Why do you need to change your working city?")}
            disabled={busy}
          />
        </label>
        <button type="submit" className="delivery-uber__btn" disabled={busy}>
          {busy ? tr("ui.submitting", "Submitting…") : tr("ui.submit_city_transfer_request", "Submit city transfer request")}
        </button>
      </form>
      {message ? <p className="delivery-uber-trip__notes">{message}</p> : null}
      {error ? (
        <p className="delivery-uber-trip__notes" role="alert">
          {error}
        </p>
      ) : null}
    </div>
  );
}
