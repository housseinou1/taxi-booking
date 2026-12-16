import React, { useState } from "react";
import { useTranslation } from "react-i18next";

import { API_URL } from "../apiConfig";
import { OPERATING_CITIES } from "./placeSearch";
import "./GeoAddressFields.css";

export default function SuggestPlaceForm({
  city = "",
  initialName = "",
  moughataa = "",
  sector = "",
  sourceApp = "rider",
  privatePosition = null,
  disclosure = false,
}) {
  const { t } = useTranslation();
  const [name, setName] = useState(initialName);
  React.useEffect(() => {
    setName(initialName);
  }, [initialName]);
  const [selectedCity, setSelectedCity] = useState(city || "Nouakchott");
  const [kind, setKind] = useState("neighborhood");
  const [sharePoint, setSharePoint] = useState(false);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const activeCity = city || selectedCity;

  const submit = async (event) => {
    event.preventDefault();
    const token = localStorage.getItem("access");
    if (!token) {
      setMessage(t("geo.suggestSignIn", "Sign in before sending a place for review."));
      return;
    }
    setBusy(true);
    setMessage("");
    try {
      const body = {
        city: activeCity,
        name_fr: name,
        moughataa,
        sector,
        kind,
        source_app: sourceApp,
      };
      if (sharePoint && privatePosition) {
        body.private_latitude = privatePosition.lat;
        body.private_longitude = privatePosition.lng;
      }
      const response = await fetch(`${API_URL}/locations/place-suggestions/`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(body),
      });
      const payload = await response.json().catch(() => ({}));
      if (response.status === 201) {
        setMessage(t("geo.suggestSent", "Sent for review. It is not on the official map until YALA verifies it."));
        return;
      }
      if (response.status === 409) {
        setMessage(t("geo.suggestDuplicate", "This name is already in the catalog or already waiting for review."));
        return;
      }
      if (response.status === 429) {
        setMessage(t("geo.suggestLimit", "You have reached the daily suggestion limit."));
        return;
      }
      setMessage(payload.detail || t("geo.suggestFailed", "The suggestion was not sent."));
    } catch (_err) {
      setMessage(t("geo.suggestFailed", "The suggestion was not sent."));
    } finally {
      setBusy(false);
    }
  };

  const form = (
    <form className="geo-suggest" onSubmit={submit}>
      <p>{t("geo.suggestHelp", "Suggest a public place. You cannot publish it yourself, and a suggestion is never used as a distance.")}</p>
      {city ? null : (
        <label>
          {t("geo.city", "City")}
          <select value={activeCity} onChange={(event) => setSelectedCity(event.target.value)}>
            {OPERATING_CITIES.map((item) => (
              <option key={item} value={item}>{item}</option>
            ))}
          </select>
        </label>
      )}
      <label>
        {t("geo.suggestName", "Public place name")}
        <input dir="auto" value={name} onChange={(event) => setName(event.target.value)} required minLength={2} maxLength={80} />
      </label>
      <label>
        {t("geo.suggestKind", "Type")}
        <select value={kind} onChange={(event) => setKind(event.target.value)}>
          <option value="neighborhood">{t("geo.kind.neighborhood", "Neighborhood")}</option>
          <option value="sector">{t("geo.kind.sector", "Sector")}</option>
          <option value="extension">{t("geo.kind.extension", "Extension")}</option>
          <option value="market">{t("geo.kind.market", "Market")}</option>
          <option value="intersection">{t("geo.kind.intersection", "Intersection")}</option>
          <option value="landmark">{t("geo.kind.landmark", "Landmark")}</option>
        </select>
      </label>
      {privatePosition ? (
        <label className="geo-suggest__check">
          <input type="checkbox" checked={sharePoint} onChange={(event) => setSharePoint(event.target.checked)} />
          {t("geo.suggestSharePoint", "Share my confirmed map point with the reviewer only")}
        </label>
      ) : null}
      <button type="submit" disabled={busy || name.trim().length < 2}>
        {busy ? t("geo.suggestSending", "Sending...") : t("geo.suggestAction", "Send for review")}
      </button>
      {message ? <p className="geo-suggest__message" role="status">{message}</p> : null}
    </form>
  );
  if (!disclosure) return form;
  return (
    <details className="geo-suggest-disclosure">
      <summary>{t("geo.suggestToggle", "Suggest this name for review")}</summary>
      {form}
    </details>
  );
}
