import React, { useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";

import { API_URL } from "../apiConfig";
import { listSavedAddresses } from "../security/securityApi";
import { getDeliveryCityCenter } from "../delivery/deliveryCities";
import {
  composeAddress,
  isInMauritania,
  moughataasForCity,
  nearbyLandmarks,
  OPERATING_CITIES,
  hasConfirmedPin,
  searchAddressPlaces,
} from "./placeSearch";
import SuggestPlaceForm from "./SuggestPlaceForm";
import "./GeoAddressFields.css";

const RECENT_KEY = "yala.recentPublicPlaces.v1";
const PlaceMap = React.lazy(() => import("./PlaceMap"));

function readRecent() {
  try {
    const parsed = JSON.parse(localStorage.getItem(RECENT_KEY) || "[]");
    return Array.isArray(parsed) ? parsed.slice(0, 6) : [];
  } catch (_err) {
    return [];
  }
}

function remember(entry) {
  if (!entry?.label) return;
  const next = [entry, ...readRecent().filter((item) => item.label !== entry.label)].slice(0, 6);
  localStorage.setItem(RECENT_KEY, JSON.stringify(next));
}

export default function GeoAddressFields({
  title,
  city,
  mode = "full",
  value = {},
  onChange,
}) {
  const { t, i18n } = useTranslation();
  const [query, setQuery] = useState(value.neighborhood || "");
  const [mapOpen, setMapOpen] = useState(false);
  const [saved, setSaved] = useState([]);
  const [recent, setRecent] = useState([]);
  const [approvedPlaces, setApprovedPlaces] = useState([]);
  const arabic = String(i18n.language || "").startsWith("ar");

  useEffect(() => {
    setRecent(readRecent());
    if (!localStorage.getItem("access")) return undefined;
    let cancelled = false;
    listSavedAddresses()
      .then((rows) => {
        if (!cancelled) setSaved(Array.isArray(rows) ? rows : []);
      })
      .catch(() => {
        if (!cancelled) setSaved([]);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!city) {
      setApprovedPlaces([]);
      return undefined;
    }
    let cancelled = false;
    fetch(`${API_URL}/locations/places/approved/?city=${encodeURIComponent(city)}`)
      .then((response) => (response.ok ? response.json() : { places: [] }))
      .then((payload) => {
        if (!cancelled) setApprovedPlaces(Array.isArray(payload.places) ? payload.places : []);
      })
      .catch(() => {
        if (!cancelled) setApprovedPlaces([]);
      });
    return () => {
      cancelled = true;
    };
  }, [city]);

  const cities = OPERATING_CITIES.includes(city) ? OPERATING_CITIES : [city, ...OPERATING_CITIES].filter(Boolean);
  const moughataas = useMemo(() => moughataasForCity(city), [city]);
  const results = useMemo(
    () => (query.trim() ? searchAddressPlaces({ city, query, limit: 12, extraPlaces: approvedPlaces }) : []),
    [approvedPlaces, city, query]
  );
  const nearby = useMemo(
    () => nearbyLandmarks(value.lat, value.lng, city, 4),
    [city, value.lat, value.lng]
  );
  const center = getDeliveryCityCenter(city) || [18.0735, -15.9582];

  const emit = (patch, source) => {
    const next = {
      neighborhood: value.neighborhood || "",
      moughataa: value.moughataa || "",
      sector: value.sector || "",
      landmark: value.landmark || "",
      exact: value.exact || "",
      lat: value.lat,
      lng: value.lng,
      ...patch,
    };
    const movesPin = source === "verified" || source === "gps" || source === "map" || source === "saved";
    if (source === "name") {
      next.lat = null;
      next.lng = null;
    }
    if (movesPin && !isInMauritania(next.lat, next.lng)) return;
    const label = composeAddress({ city, ...next });
    if (movesPin || source === "recent") {
      remember({ label, lat: next.lat, lng: next.lng, city });
      setRecent(readRecent());
    }
    onChange?.({
      ...next,
      city,
      label,
      source: source || "manual",
    });
  };

  const useCurrentLocation = () => {
    if (!navigator.geolocation) return;
    navigator.geolocation.getCurrentPosition((position) => {
      emit(
        {
          lat: position.coords.latitude,
          lng: position.coords.longitude,
          neighborhood: query || value.neighborhood || t("geo.currentLocation", "Current location"),
        },
        "gps"
      );
    });
  };

  return (
    <section className="geo-address" aria-label={title}>
      {title ? <h3 className="geo-address__title">{title}</h3> : null}
      {mode === "full" ? (
        <label>
          {t("geo.city", "City")}
          <select
            value={cities.includes(city) ? city : ""}
            onChange={(event) => onChange?.({ ...value, city: event.target.value, source: "manual", label: value.label || "" })}
          >
            {cities.map((item) => (
              <option key={item} value={item}>{item}</option>
            ))}
          </select>
        </label>
      ) : null}
      <div className="geo-address__grid">
        <label>
          {t("geo.moughataa", "Moughataa")}
          <select
            value={value.moughataa || ""}
            onChange={(event) => emit({ moughataa: event.target.value }, "manual")}
          >
            <option value="">{t("geo.chooseDistrict", "Choose a district")}</option>
            {moughataas.map((place) => (
              <option key={place.id} value={place.name_fr}>
                {arabic && place.name_ar ? place.name_ar : place.name_fr}
                {place.name_ar && !arabic ? ` — ${place.name_ar}` : ""}
              </option>
            ))}
          </select>
        </label>
        <label>
          {t("geo.neighborhood", "Neighborhood")}
          <input
            dir="auto"
            value={query}
            onChange={(event) => {
              setQuery(event.target.value);
              emit({ neighborhood: event.target.value }, "manual");
            }}
            placeholder={t("geo.searchPlaceholder", "Search a neighborhood or landmark")}
            aria-autocomplete="list"
          />
        </label>
      </div>
      {results.length ? (
        <ul className="geo-address__results" role="listbox">
          {results.map((place, index) => {
            const located = place.status === "verified_coordinates";
            const previousKind = index > 0 ? results[index - 1].kind : "";
            const kindLabel = t(`geo.kind.${place.kind}`, place.kind || "");
            return (
              <li key={place.id}>
                {place.kind !== previousKind ? (
                  <span className="geo-address__group">{kindLabel}</span>
                ) : null}
                <button
                  type="button"
                  className={located ? "" : "geo-address__unverified"}
                  onClick={() => {
                    setQuery(place.name_fr);
                    const neighborhood = place.kind === "moughataa" ? value.neighborhood : place.name_fr;
                    if (located) {
                      emit(
                        {
                          neighborhood,
                          moughataa: place.moughataa || (place.kind === "moughataa" ? place.name_fr : value.moughataa),
                          sector: place.sector || value.sector,
                          landmark: place.kind === "landmark" ? place.name_fr : value.landmark,
                          lat: place.lat,
                          lng: place.lng,
                        },
                        "verified"
                      );
                      return;
                    }
                    emit(
                      {
                        neighborhood,
                        moughataa: place.moughataa || value.moughataa,
                        sector: place.sector || value.sector,
                        lat: null,
                        lng: null,
                      },
                      "name"
                    );
                    setMapOpen(true);
                  }}
                >
                  <strong dir="auto">{arabic && place.name_ar ? place.name_ar : place.name_fr}</strong>
                  <small>
                    {[place.city, place.moughataa, kindLabel].filter(Boolean).join(" · ")}
                    {" · "}
                    {located
                      ? t("geo.verifiedCoordinates", "Verified location")
                      : place.status === "verified_name"
                        ? t("geo.verifiedName", "Verified name. Confirm the exact point on the map.")
                        : t("geo.needsResearch", "Not verified yet. Confirm the exact point on the map.")}
                  </small>
                </button>
              </li>
            );
          })}
        </ul>
      ) : null}
      <div className="geo-address__grid">
        <label>
          {t("geo.sector", "Sector")}
          <input
            dir="auto"
            value={value.sector || ""}
            onChange={(event) => emit({ sector: event.target.value }, "manual")}
          />
        </label>
        <label>
          {t("geo.landmark", "Landmark")}
          <input
            dir="auto"
            value={value.landmark || ""}
            onChange={(event) => emit({ landmark: event.target.value }, "manual")}
          />
        </label>
      </div>
      <label className="geo-address__exact">
        {t("geo.exact", "Exact address")}
        <input
          dir="auto"
          value={value.exact || ""}
          onChange={(event) => emit({ exact: event.target.value }, "manual")}
          placeholder={t("geo.exactPlaceholder", "House, building, or directions")}
        />
      </label>
      {mode === "full" && (saved.length || recent.length) ? (
        <div className="geo-address__chips">
          {saved.map((item) => (
            <button
              key={`saved-${item.id}`}
              type="button"
              onClick={() =>
                emit(
                  {
                    exact: item.address,
                    landmark: item.landmark || value.landmark,
                    lat: item.latitude,
                    lng: item.longitude,
                  },
                  item.latitude != null ? "saved" : "manual"
                )
              }
            >
              {item.label || t("geo.saved", "Saved")}
            </button>
          ))}
          {recent.map((item) => (
            <button
              key={`recent-${item.label}`}
              type="button"
              onClick={() => emit({ exact: item.label, lat: item.lat, lng: item.lng }, item.lat != null ? "recent" : "manual")}
            >
              {item.label}
            </button>
          ))}
        </div>
      ) : null}
      {nearby.length ? (
        <ul className="geo-address__nearby">
          {nearby.map((place) => (
            <li key={place.id}>
              <button type="button" onClick={() => emit({ landmark: place.name_fr }, "manual")}>
                <strong dir="auto">{arabic && place.name_ar ? place.name_ar : place.name_fr}</strong>
                <small>{place.distanceKm.toFixed(1)} km</small>
              </button>
            </li>
          ))}
        </ul>
      ) : null}
      <div className="geo-address__actions">
        <button type="button" onClick={useCurrentLocation}>{t("geo.gps", "Use current GPS")}</button>
        <button type="button" onClick={() => setMapOpen((open) => !open)}>{t("geo.map", "Choose on map")}</button>
      </div>
      {query.trim().length >= 2 ? (
        <details className="geo-suggest-disclosure">
          <summary>{t("geo.suggestToggle", "Suggest this name for review")}</summary>
          <SuggestPlaceForm
            city={city}
            initialName={query}
            moughataa={value.moughataa || ""}
            sector={value.sector || ""}
            sourceApp={process.env.REACT_APP_TYPE || "rider"}
            privatePosition={hasConfirmedPin(value.source, value.lat, value.lng) ? { lat: value.lat, lng: value.lng } : null}
          />
        </details>
      ) : null}
      {value.source === "name" ? (
        <p className="geo-address__note">
          {t("geo.nameOnlyNote", "This name does not set a map pin. Choose the exact point on the map or use GPS. Distance stays blank until then.")}
        </p>
      ) : null}
      {value.source === "manual" && !hasConfirmedPin(value.source, value.lat, value.lng) ? (
        <p className="geo-address__note">
          {t("geo.manualNote", "Typed text does not move the map pin. Choose a verified place, the map, or GPS before a distance is calculated.")}
        </p>
      ) : null}
      {mapOpen ? (
        <React.Suspense fallback={<p>{t("geo.loadingMap", "Loading map...")}</p>}>
          <PlaceMap
            center={center}
            position={isInMauritania(value.lat, value.lng) ? [value.lat, value.lng] : null}
            onPick={(lat, lng) => {
              if (!isInMauritania(lat, lng)) return;
              emit({ lat, lng }, "map");
            }}
          />
        </React.Suspense>
      ) : null}
    </section>
  );
}

export function placesUrl(city, query) {
  const params = new URLSearchParams();
  if (city) params.set("city", city);
  if (query) params.set("q", query);
  return `${API_URL}/locations/places/?${params.toString()}`;
}
