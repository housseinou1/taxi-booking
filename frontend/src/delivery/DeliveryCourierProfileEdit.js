import React, { useCallback, useEffect, useState } from "react";

import { API_URL } from "../apiConfig";
import { operatingChoicesFromGroupedCities } from "../admin/city/majorOperatingCities";
import authenticatedApi from "../auth/authenticatedApi";
import { DeliveryUberPage } from "./DeliveryUberLayout";
import { getDeliveryVehicleLabel } from "./deliveryVehicleTypes";
import { headersForFormData } from "./multipartRequest";
import "./delivery-uber.css";
import { tr } from "../i18nText";

export default function DeliveryCourierProfileEdit() {
  const [form, setForm] = useState({
    first_name: "",
    last_name: "",
    phone_number: "",
    city: "",
  });
  const [cities, setCities] = useState([]);
  const [courierType, setCourierType] = useState("");
  const [profilePhoto, setProfilePhoto] = useState(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const [profileResponse, cityResponse, onboardingResponse] = await Promise.all([
        authenticatedApi.get(`${API_URL}/drivers/me/`),
        authenticatedApi.get(`${API_URL}/cities/`),
        authenticatedApi.get(`${API_URL}/deliveries/courier/onboarding/`),
      ]);
      const profile = profileResponse.data || {};
      const user = profile.user || {};
      const groupedCities = cityResponse.data?.results || cityResponse.data || [];
      const availableCities = operatingChoicesFromGroupedCities(
        groupedCities,
        user.city_id || profile.city_id || ""
      );
      const currentCityName = user.city_name || profile.city_name || "";
      const currentCity = availableCities.find(
        (city) => String(city.name).toLowerCase() === String(currentCityName).toLowerCase()
      );

      setForm({
        first_name: user.first_name || profile.first_name || "",
        last_name: user.last_name || profile.last_name || "",
        phone_number: user.phone_number || profile.phone_number || "",
        city: String(user.city_id || profile.city_id || currentCity?.id || ""),
      });
      setCities(availableCities);
      setCourierType(onboardingResponse.data?.delivery_vehicle_type || "");
    } catch (err) {
      setError(err.response?.data?.detail || tr("ui.could_not_load_delivery_profile", "Could not load delivery profile."));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const updateForm = (event) => {
    const { name, value } = event.target;
    setForm((current) => ({ ...current, [name]: value }));
  };

  const save = async (event) => {
    event.preventDefault();
    setSaving(true);
    setError("");
    setNotice("");
    try {
      const body = new FormData();
      body.append("first_name", form.first_name.trim());
      body.append("last_name", form.last_name.trim());
      body.append("phone_number", form.phone_number.trim());
      body.append("city", form.city);
      if (profilePhoto) body.append("profile_picture", profilePhoto);

      await authenticatedApi.patch(`${API_URL}/auth/identity/update/`, body, {
        headers: headersForFormData(),
      });
      setNotice(tr("ui.delivery_courier_profile_updated", "Delivery courier profile updated."));
    } catch (err) {
      setError(err.response?.data?.detail || err.response?.data?.error || tr("ui.could_not_save_profile", "Could not save profile."));
    } finally {
      setSaving(false);
    }
  };

  return (
    <DeliveryUberPage
      title={tr("ui.courier_profile", "Courier profile")}
      onBack={() => {
        window.location.href = "/delivery/account";
      }}
    >
      <form className="delivery-uber__earnings" onSubmit={save}>
        {error ? <p className="delivery-uber__toast is-error">{error}</p> : null}
        {notice ? <p className="delivery-uber__toast">{notice}</p> : null}
        {loading ? <p className="delivery-uber__empty">{tr("ui.loading_delivery_profile", "Loading delivery profile...")}</p> : null}

        <div className="delivery-uber-card">
          <h2>{tr("ui.delivery_courier_information", "Delivery courier information")}</h2>
          <p>{tr("ui.update_the_profile_customers_and_yala_support_use_for_delive", "Update the profile customers and Yala support use for deliveries.")}</p>
          <p>
            <strong>{tr("ui.courier_type", "Courier type:")}</strong> {getDeliveryVehicleLabel(courierType || "motorcycle")}
          </p>
        </div>

        <label className="delivery-uber-field">{tr("auth.firstName", "First name")}<input name="first_name" value={form.first_name} onChange={updateForm} required />
        </label>
        <label className="delivery-uber-field">{tr("auth.lastName", "Last name")}<input name="last_name" value={form.last_name} onChange={updateForm} required />
        </label>
        <label className="delivery-uber-field">{tr("profile.phoneNumber", "Phone number")}<input name="phone_number" type="tel" value={form.phone_number} onChange={updateForm} required />
        </label>
        <label className="delivery-uber-field">{tr("savedPlaces.city", "City")}<select name="city" value={form.city} onChange={updateForm} required>
            <option value="">{tr("ui.select_city", "Select city")}</option>
            {cities.map((city) => (
              <option key={city.id} value={city.id}>
                {city.place_kind === "village" ? `${city.name} (village)` : city.name}
              </option>
            ))}
          </select>
        </label>
        <label className="delivery-uber-field">{tr("ui.profile_photo", "Profile photo")}<input
            type="file"
            accept="image/jpeg,image/png,image/webp"
            onChange={(event) => setProfilePhoto(event.target.files?.[0] || null)}
          />
          <small>{profilePhoto?.name || tr("ui.optional_jpg_png_or_webp", "Optional JPG, PNG, or WebP")}</small>
        </label>

        <button type="submit" className="delivery-uber__primary-btn" disabled={saving || loading}>
          {saving ? "Saving..." : "Save delivery profile"}
        </button>
      </form>
    </DeliveryUberPage>
  );
}
